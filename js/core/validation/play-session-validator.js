import { ValidationResult } from "./validation-result.js";

export function validatePlaySession(session, gameDefinition) {
  const result = new ValidationResult();

  if (!session?.session || !Array.isArray(session.events)) {
    return result.error(
      "invalid_session",
      "$",
      "A sessão requer cabeçalho e events.",
    );
  }

  if (session.schemaVersion !== "5.0") {
    result.error(
      "invalid_session_schema",
      "$.schemaVersion",
      "A sessão deve usar o contrato 5.0.",
    );
  }

  if (
    session.session.gameId !== gameDefinition.game.id ||
    session.session.gameVersion !== gameDefinition.game.version
  ) {
    result.error(
      "game_mismatch",
      "$.session",
      "A sessão não pertence à mesma versão do jogo.",
    );
  }

  const player = session.session.player;
  if (!player?.id?.trim() || !player?.displayName?.trim()) {
    result.error(
      "invalid_player",
      "$.session.player",
      "A sessão requer id e nome do jogador.",
    );
  }

  const eventIds = new Set();

  session.events.forEach((event, index) => {
    const path = `$.events[${index}]`;

    if (eventIds.has(event.id)) {
      result.error(
        "duplicate_event_id",
        `${path}.id`,
        "Identificador de evento duplicado.",
      );
    }
    eventIds.add(event.id);

    if (event.sequence !== index) {
      result.error(
        "invalid_event_sequence",
        `${path}.sequence`,
        "A sequência deve ser global, contínua e iniciada em zero.",
      );
    }

    if (!event.timestamp || !event.type) {
      result.error(
        "invalid_event",
        path,
        "Evento requer timestamp e type.",
      );
    }

    let flowNode = null;
    if (event.flowNodeId) {
      flowNode = gameDefinition.experienceFlow.nodes.find(
        (candidate) => candidate.id === event.flowNodeId,
      );
      if (!flowNode) {
        result.error(
          "unknown_event_flow_node",
          `${path}.flowNodeId`,
          "O evento referencia um nó de fluxo inexistente.",
        );
      }
    }

    if (event.activityId) {
      const activity = gameDefinition.activities.find(
        (candidate) => candidate.id === event.activityId,
      );

      if (!activity) {
        result.error(
          "unknown_event_activity",
          `${path}.activityId`,
          "O evento referencia uma atividade inexistente.",
        );
      } else if (event.interactionUnitId) {
        const unit = activity.interactionUnits.find(
          (candidate) => candidate.id === event.interactionUnitId,
        );

        if (!unit) {
          result.error(
            "unknown_event_unit",
            `${path}.interactionUnitId`,
            "O evento referencia uma unidade inexistente.",
          );
        } else if (event.mechanicId
          && !unit.mechanics.some(
            (mechanic) => mechanic.id === event.mechanicId,
          )) {
          result.error(
            "unknown_event_mechanic",
            `${path}.mechanicId`,
            "O evento referencia uma mecânica inexistente na unidade.",
          );
        }
      }

      if (flowNode && flowNode.activityId !== event.activityId) {
        result.error(
          "flow_node_activity_mismatch",
          path,
          "O nó do fluxo não referencia a atividade registrada no evento.",
        );
      }
    }
  });

  if (
    session.session.status === "completed" &&
    !session.events.some((event) => event.type === "game_completed")
  ) {
    result.error(
      "missing_game_completed",
      "$.events",
      "Sessão concluída requer game_completed.",
    );
  }

  return result;
}
