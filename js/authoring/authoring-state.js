import { clone, createId } from "../shared/utils.js";

export class AuthoringState {
  #document;
  #templateRegistry;
  #listeners = new Set();

  constructor({ document, templateRegistry }) {
    this.#document = clone(document);
    this.#templateRegistry = templateRegistry;
  }

  get document() {
    return this.#document;
  }

  replace(document, reason = "replace") {
    this.#document = clone(document);
    this.#emit(reason);
  }

  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  mutate(callback, reason = "change") {
    callback(this.#document);
    this.#emit(reason);
  }

  addObjective() {
    const id = createId("objective");
    this.mutate((document) => {
      document.learningObjectives.push({
        id,
        statement: "",
        verb: "",
        knowledgeObject: "",
        successCriteria: [
          {
            metric: "accuracy",
            operator: ">=",
            value: 0.8,
            unit: "ratio",
          },
        ],
      });
    }, "structural");
    return id;
  }

  removeObjective(objectiveId) {
    if (this.#document.learningObjectives.length <= 1) {
      throw new Error("O jogo precisa de ao menos um objetivo.");
    }

    this.mutate((document) => {
      const definitionIds = new Set(
        document.learningEventDefinitions
          .filter((definition) => definition.objectiveId === objectiveId)
          .map((definition) => definition.id),
      );

      document.learningObjectives =
        document.learningObjectives.filter(
          (objective) => objective.id !== objectiveId,
        );
      document.learningEventDefinitions =
        document.learningEventDefinitions.filter(
          (definition) => definition.objectiveId !== objectiveId,
        );
      document.evidenceRules =
        document.evidenceRules.filter(
          (rule) =>
            !definitionIds.has(rule.learningEventDefinitionId),
        );
    }, "structural");
  }

  addActivity(templateId) {
    const activity =
      this.#templateRegistry.get(templateId).createActivity();

    this.mutate((document) => {
      document.activities.push(activity);
    }, "structural");

    return activity.id;
  }

  removeActivity(activityId) {
    if (this.#document.activities.length <= 1) {
      throw new Error("O jogo precisa de ao menos uma atividade.");
    }

    this.mutate((document) => {
      const definitionIds = new Set(
        document.learningEventDefinitions
          .filter(
            (definition) =>
              definition.source.activityId === activityId,
          )
          .map((definition) => definition.id),
      );

      document.activities = document.activities.filter(
        (activity) => activity.id !== activityId,
      );
      document.learningEventDefinitions =
        document.learningEventDefinitions.filter(
          (definition) =>
            definition.source.activityId !== activityId,
        );
      document.evidenceRules =
        document.evidenceRules.filter(
          (rule) =>
            !definitionIds.has(rule.learningEventDefinitionId),
        );

      const removedNodeIds = new Set(
        document.experienceFlow.nodes
          .filter((node) => node.activityId === activityId)
          .map((node) => node.id),
      );
      document.experienceFlow.nodes =
        document.experienceFlow.nodes.filter(
          (node) => !removedNodeIds.has(node.id),
        );
      document.experienceFlow.transitions =
        document.experienceFlow.transitions.filter(
          (transition) =>
            !removedNodeIds.has(transition.fromNodeId) &&
            !removedNodeIds.has(transition.toNodeId),
        );
      if (
        removedNodeIds.has(document.experienceFlow.startNodeId)
      ) {
        document.experienceFlow.startNodeId =
          document.experienceFlow.nodes[0]?.id ?? "";
      }
    }, "structural");
  }

  moveActivity(activityId, direction) {
    this.mutate((document) => {
      const index = document.activities.findIndex(
        (activity) => activity.id === activityId,
      );
      const target =
        direction === "up" ? index - 1 : index + 1;

      if (
        index < 0 ||
        target < 0 ||
        target >= document.activities.length
      ) {
        return;
      }

      [
        document.activities[index],
        document.activities[target],
      ] = [
        document.activities[target],
        document.activities[index],
      ];

    }, "structural");
  }

  addFlowNode(activityId, {
    x = 0,
    y = 0,
    label = "",
  } = {}) {
    if (!this.#document.activities.some(
      (activity) => activity.id === activityId,
    )) {
      throw new Error("O jogo ou cena selecionado não existe.");
    }

    const id = createId("flow-node");
    this.mutate((document) => {
      document.experienceFlow.nodes.push({
        id,
        activityId,
        ...(label.trim() ? { label: label.trim() } : {}),
        position: {
          x: Number(x),
          y: Number(y),
        },
      });

      if (!document.experienceFlow.startNodeId) {
        document.experienceFlow.startNodeId = id;
      }
    }, "flow-structural");
    return id;
  }

  updateFlowNode(flowNodeId, updates) {
    this.mutate((document) => {
      const node = document.experienceFlow.nodes.find(
        (candidate) => candidate.id === flowNodeId,
      );
      if (!node) throw new Error("Nó do fluxo não encontrado.");

      if (updates.label !== undefined) {
        const label = String(updates.label).trim();
        if (label) node.label = label;
        else delete node.label;
      }
      if (updates.position) {
        node.position = {
          x: Number(updates.position.x),
          y: Number(updates.position.y),
        };
      }
    }, updates.position ? "flow-position" : "flow-structural");
  }

  removeFlowNode(flowNodeId) {
    this.mutate((document) => {
      document.experienceFlow.nodes =
        document.experienceFlow.nodes.filter(
          (node) => node.id !== flowNodeId,
        );
      document.experienceFlow.transitions =
        document.experienceFlow.transitions.filter(
          (transition) =>
            transition.fromNodeId !== flowNodeId &&
            transition.toNodeId !== flowNodeId,
        );
      if (document.experienceFlow.startNodeId === flowNodeId) {
        document.experienceFlow.startNodeId =
          document.experienceFlow.nodes[0]?.id ?? "";
      }
    }, "flow-structural");
  }

  setStartFlowNode(flowNodeId) {
    if (!this.#document.experienceFlow.nodes.some(
      (node) => node.id === flowNodeId,
    )) {
      throw new Error("Nó do fluxo não encontrado.");
    }
    this.mutate((document) => {
      document.experienceFlow.startNodeId = flowNodeId;
    }, "flow-structural");
  }

  addTransition({
    fromNodeId,
    toNodeId,
    eventType,
  }) {
    const nodes = this.#document.experienceFlow.nodes;
    if (!nodes.some((node) => node.id === fromNodeId)) {
      throw new Error("O nó de origem não existe.");
    }
    if (!nodes.some((node) => node.id === toNodeId)) {
      throw new Error("O nó de destino não existe.");
    }
    if (!eventType) {
      throw new Error("Selecione o evento que aciona a transição.");
    }

    const duplicate =
      this.#document.experienceFlow.transitions.some(
        (transition) =>
          transition.fromNodeId === fromNodeId &&
          transition.trigger?.eventType === eventType,
      );
    if (duplicate) {
      throw new Error(
        "Este nó já possui uma transição para o evento selecionado.",
      );
    }

    const id = createId("transition");
    this.mutate((document) => {
      document.experienceFlow.transitions.push({
        id,
        fromNodeId,
        toNodeId,
        trigger: {
          type: "gameplay_event",
          eventType,
        },
      });
    }, "flow-structural");
    return id;
  }

  updateTransition(transitionId, eventType) {
    this.mutate((document) => {
      const transition =
        document.experienceFlow.transitions.find(
          (candidate) => candidate.id === transitionId,
        );
      if (!transition) {
        throw new Error("Transição não encontrada.");
      }

      const duplicate =
        document.experienceFlow.transitions.some(
          (candidate) =>
            candidate.id !== transitionId &&
            candidate.fromNodeId === transition.fromNodeId &&
            candidate.trigger?.eventType === eventType,
        );
      if (duplicate) {
        throw new Error(
          "Este nó já possui uma transição para o evento selecionado.",
        );
      }
      transition.trigger = {
        type: "gameplay_event",
        eventType,
      };
    }, "flow-structural");
  }

  removeTransition(transitionId) {
    this.mutate((document) => {
      document.experienceFlow.transitions =
        document.experienceFlow.transitions.filter(
          (transition) => transition.id !== transitionId,
        );
    }, "flow-structural");
  }

  addInteractionUnit(activityId) {
    this.mutate((document) => {
      const activity = document.activities.find(
        (candidate) => candidate.id === activityId,
      );
      activity.interactionUnits.push(
        this.#templateRegistry
          .get(activity.templateId)
          .createInteractionUnit(),
      );
    }, "structural");
  }

  removeInteractionUnit(activityId, unitId) {
    this.mutate((document) => {
      const activity = document.activities.find(
        (candidate) => candidate.id === activityId,
      );

      if (activity.interactionUnits.length <= 1) {
        throw new Error(
          "A atividade precisa de ao menos uma unidade de interação.",
        );
      }

      const definitionIds = new Set(
        document.learningEventDefinitions
          .filter(
            (definition) =>
              definition.source.activityId === activityId &&
              definition.source.interactionUnitId === unitId,
          )
          .map((definition) => definition.id),
      );

      activity.interactionUnits =
        activity.interactionUnits.filter(
          (unit) => unit.id !== unitId,
        );
      document.learningEventDefinitions =
        document.learningEventDefinitions.filter(
          (definition) =>
            !definitionIds.has(definition.id),
        );
      document.evidenceRules =
        document.evidenceRules.filter(
          (rule) =>
            !definitionIds.has(rule.learningEventDefinitionId),
        );
    }, "structural");
  }

  addLearningEventDefinition({
    activityId,
    interactionUnitId,
    objectiveId,
    mechanicId,
    eventType,
  }) {
    const definitionId = createId("learning-definition");
    const ruleId = createId("evidence-rule");

    this.mutate((document) => {
      const duplicate =
        document.learningEventDefinitions.some(
          (definition) =>
            definition.objectiveId === objectiveId &&
            definition.source.activityId === activityId &&
            definition.source.interactionUnitId === interactionUnitId &&
            definition.source.mechanicId === mechanicId &&
            definition.source.eventType === eventType,
        );

      if (duplicate) {
        throw new Error("Este mapeamento já existe.");
      }

      document.learningEventDefinitions.push({
        id: definitionId,
        objectiveId,
        source: {
          activityId,
          interactionUnitId,
          mechanicId,
          eventType,
        },
        eventFilter: {},
        weight: 1,
        evidenceRuleId: ruleId,
      });

      document.evidenceRules.push({
        id: ruleId,
        learningEventDefinitionId: definitionId,
        objectiveId,
        strategyId: "accuracy",
        parameters: {
          minimum: 0.8,
          attemptPolicy: "first",
        },
        enabled: true,
      });
    }, "structural");

    return definitionId;
  }

  removeLearningEventDefinition(definitionId) {
    this.mutate((document) => {
      document.learningEventDefinitions =
        document.learningEventDefinitions.filter(
          (definition) => definition.id !== definitionId,
        );
      document.evidenceRules =
        document.evidenceRules.filter(
          (rule) =>
            rule.learningEventDefinitionId !== definitionId,
        );
    }, "structural");
  }

  updateLearningEventDefinition(definitionId, updates) {
    this.mutate((document) => {
      const definition =
        document.learningEventDefinitions.find(
          (candidate) => candidate.id === definitionId,
        );
      const rule = document.evidenceRules.find(
        (candidate) =>
          candidate.learningEventDefinitionId === definitionId,
      );

      if (!definition || !rule) {
        throw new Error("Mapeamento ou regra não encontrado.");
      }

      if (updates.objectiveId !== undefined) {
        definition.objectiveId = updates.objectiveId;
        rule.objectiveId = updates.objectiveId;
      }
      if (updates.mechanicId !== undefined) {
        definition.source.mechanicId = updates.mechanicId;
      }
      if (updates.eventType !== undefined) {
        definition.source.eventType = updates.eventType;
      }
      if (updates.weight !== undefined) {
        definition.weight = Number(updates.weight);
      }
      if (updates.strategyId !== undefined) {
        rule.strategyId = updates.strategyId;
      }
      if (updates.minimum !== undefined) {
        rule.parameters.minimum = Number(updates.minimum);
      }
      if (updates.attemptPolicy !== undefined) {
        rule.parameters.attemptPolicy = updates.attemptPolicy;
      }
    }, "change");
  }

  #emit(reason) {
    for (const listener of this.#listeners) {
      listener(this.#document, reason);
    }
  }
}
