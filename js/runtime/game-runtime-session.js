import { clone, createId } from "../shared/utils.js";
import {
  EventBus,
  ExperienceFlowEngine,
  GameDefinition,
  SessionRecorder,
  validatePlaySession,
} from "../core/index.js";
import { createActivityController } from "./controllers/index.js";

function normalizePlayer(player) {
  const id = String(player?.id ?? "").trim();
  const displayName = String(player?.displayName ?? "").trim();

  if (!id || !displayName) {
    throw new Error(
      "Informe o identificador e o nome do jogador.",
    );
  }

  return {
    id,
    displayName,
    ...(String(player?.groupId ?? "").trim()
      ? { groupId: String(player.groupId).trim() }
      : {}),
    ...(String(player?.groupName ?? "").trim()
      ? { groupName: String(player.groupName).trim() }
      : {}),
  };
}

export class GameRuntimeSession {
  #game;
  #mechanicPluginRegistry;
  #activityTemplateRegistry;
  #clock;
  #idFactory;
  #random;
  #sessionId;
  #player;
  #eventBus;
  #recorder;
  #flow;
  #controller = null;
  #status = "created";
  #startedAt = null;
  #finishedAt = null;
  #activityStartedAt = null;
  #activityResults = [];
  #score = 0;

  constructor({
    gameDefinition,
    mechanicPluginRegistry,
    activityTemplateRegistry,
    player,
    clock = () => new Date().toISOString(),
    idFactory = (prefix) => createId(prefix),
    random = Math.random,
  }) {
    this.#game = GameDefinition.fromJSON(
      gameDefinition,
      {
        mechanicPluginRegistry,
        activityTemplateRegistry,
      },
    );
    this.#mechanicPluginRegistry = mechanicPluginRegistry;
    this.#activityTemplateRegistry = activityTemplateRegistry;
    this.#clock = clock;
    this.#idFactory = idFactory;
    this.#random = random;
    this.#player = normalizePlayer(player);
    this.#sessionId = idFactory("session");
    this.#eventBus = new EventBus();
    this.#flow = new ExperienceFlowEngine(this.#game);

    this.#recorder = new SessionRecorder({
      clock,
      idFactory,
      sessionContext: {
        gameId: this.#game.game.id,
        gameVersion: this.#game.game.version,
        sessionId: this.#sessionId,
        playerId: this.#player.id,
      },
    });

    this.#eventBus.subscribe(
      (event) => this.#recorder.record(event),
    );
  }

  start() {
    if (this.#status !== "created") {
      throw new Error("A sessão só pode ser iniciada uma vez.");
    }

    this.#startedAt = this.#clock();
    this.#status = "in_progress";

    this.#eventBus.emit({
      type: "game_started",
      payload: {
        title: this.#game.game.title,
      },
    });

    const activity = this.#flow.start();
    this.#startActivity(activity);
    return this.getState();
  }

  dispatch(action, payload = {}) {
    if (this.#status !== "in_progress") {
      throw new Error("A sessão não está em execução.");
    }

    if (!this.#controller) {
      throw new Error("Não há atividade ativa.");
    }

    if (action === "complete_activity") {
      return this.completeActivity();
    }

    const handler = this.#controller[action];
    if (typeof handler !== "function") {
      throw new Error(
        `Ação não suportada pela atividade: ${action}.`,
      );
    }

    handler.call(this.#controller, ...Object.values(payload));

    if (this.#controller.isCompleted()) {
      return this.completeActivity();
    }

    return this.getState();
  }

  completeActivity() {
    if (!this.#controller?.isCompleted()) {
      throw new Error("A atividade ainda não foi concluída.");
    }

    const activity = this.#flow.getCurrentActivity();
    const flowNode = this.#flow.getCurrentNode();
    const controllerState = this.#controller.getState();
    const completedAt = this.#clock();
    const durationMs = Math.max(
      0,
      new Date(completedAt) - new Date(this.#activityStartedAt),
    );

    const template = this.#activityTemplateRegistry.get(
      activity.templateId,
    );
    const flowEventType =
      template.resolveFlowEvent(controllerState);

    if (!template.flowEvents.some(
      (event) => event.type === flowEventType,
    )) {
      throw new Error(
        `O template ${template.id} produziu um evento de fluxo não declarado: ${flowEventType}.`,
      );
    }

    this.#score += Number(controllerState.score ?? 0);

    const result = {
      flowNodeId: flowNode.id,
      activityId: activity.id,
      templateId: activity.templateId,
      flowEventType,
      score: Number(controllerState.score ?? 0),
      startedAt: this.#activityStartedAt,
      completedAt,
      durationMs,
    };

    this.#activityResults.push(result);

    this.#eventBus.emit({
      type: "activity_completed",
      flowNodeId: flowNode.id,
      activityId: activity.id,
      payload: {
        templateId: activity.templateId,
        score: result.score,
        durationMs,
        completedUnits:
          activity.interactionUnits.length,
        totalUnits:
          activity.interactionUnits.length,
        flowEventType,
      },
    });

    this.#eventBus.emit({
      type: flowEventType,
      flowNodeId: flowNode.id,
      activityId: activity.id,
      payload: {
        templateId: activity.templateId,
        score: result.score,
        durationMs,
      },
    });

    const next = this.#flow.advance({
      eventType: flowEventType,
    });

    if (!next) {
      this.#completeGame();
    } else {
      this.#startActivity(next);
    }

    return this.getState();
  }

  finish() {
    if (this.#status !== "in_progress") {
      throw new Error("A sessão não está em execução.");
    }

    this.#eventBus.emit({
      type: "game_abandoned",
      flowNodeId: this.#flow.getCurrentNode()?.id,
      activityId: this.#flow.getCurrentActivity()?.id,
      payload: {
        reason: "manual_finish",
      },
    });

    this.#status = "abandoned";
    this.#finishedAt = this.#clock();
    return this.getState();
  }

  getState() {
    const activity = this.#flow.getCurrentActivity();
    const flowNode = this.#flow.getCurrentNode();

    return {
      sessionStatus: this.#status,
      game: {
        id: this.#game.game.id,
        title: this.#game.game.title,
      },
      player: clone(this.#player),
      activity: activity
        ? {
            id: activity.id,
            name: activity.name,
            templateId: activity.templateId,
            kind: activity.kind,
          }
        : null,
      flowNode: flowNode
        ? {
            id: flowNode.id,
            label: flowNode.label ?? "",
            activityId: flowNode.activityId,
          }
        : null,
      activityState: this.#controller
        ? this.#controller.getState()
        : null,
      score: this.#score,
      visitedFlowNodeIds:
        this.#flow.getVisitedNodeIds(),
      visitedActivityIds:
        this.#flow.getVisitedNodeIds()
          .map((nodeId) =>
            this.#game.findFlowNode(nodeId)?.activityId,
          )
          .filter(Boolean),
      completedActivities: clone(this.#activityResults),
    };
  }

  toJSON() {
    const events = this.#recorder.list();
    const completedActivities =
      this.#activityResults.length;
    const totalActivities =
      this.#game.experienceFlow.nodes.length;
    const correctEvaluations = events.filter(
      (event) =>
        event.type === "evaluation_completed" &&
        event.payload.correct === true,
    ).length;
    const totalEvaluations = events.filter(
      (event) => event.type === "evaluation_completed",
    ).length;

    return {
      schemaVersion: "5.0",
      session: {
        id: this.#sessionId,
        gameId: this.#game.game.id,
        gameVersion: this.#game.game.version,
        player: clone(this.#player),
        status: this.#status,
        startedAt: this.#startedAt ?? this.#clock(),
        ...(this.#finishedAt
          ? { finishedAt: this.#finishedAt }
          : {}),
        runtime: {
          type: "web",
          version: "5.0.0",
        },
      },
      events,
      derivedData: {
        learningEvents: [],
        evidences: [],
        objectiveSummaries: [],
      },
      summary: {
        score: this.#score,
        completedActivities,
        totalActivities,
        totalFlowNodes: totalActivities,
        completionRate:
          this.#status === "completed"
            ? 1
            : totalActivities > 0
            ? completedActivities / totalActivities
            : 0,
        correctEvaluations,
        totalEvaluations,
        accuracy:
          totalEvaluations > 0
            ? correctEvaluations / totalEvaluations
            : 0,
        durationMs:
          this.#startedAt && this.#finishedAt
            ? Math.max(
                0,
                new Date(this.#finishedAt)
                  - new Date(this.#startedAt),
              )
            : 0,
      },
    };
  }

  validate() {
    return validatePlaySession(this.toJSON(), this.#game);
  }

  #startActivity(activity) {
    this.#activityStartedAt = this.#clock();
    const flowNode = this.#flow.getCurrentNode();

    this.#eventBus.emit({
      type: "activity_started",
      flowNodeId: flowNode.id,
      activityId: activity.id,
      payload: {
        name: activity.name,
        templateId: activity.templateId,
        flowNodeLabel: flowNode.label ?? "",
      },
    });

    this.#controller = createActivityController({
      game: this.#game,
      flowNode,
      activity,
      mechanicPluginRegistry:
        this.#mechanicPluginRegistry,
      activityTemplateRegistry:
        this.#activityTemplateRegistry,
      eventBus: this.#eventBus,
      clock: this.#clock,
      idFactory: this.#idFactory,
      random: this.#random,
    });

    this.#controller.start();
  }

  #completeGame() {
    this.#status = "completed";
    this.#finishedAt = this.#clock();
    this.#controller = null;

    this.#eventBus.emit({
      type: "game_completed",
      payload: {
        score: this.#score,
        completedActivities:
          this.#activityResults.length,
        totalActivities:
          this.#game.experienceFlow.nodes.length,
      },
    });
  }
}
