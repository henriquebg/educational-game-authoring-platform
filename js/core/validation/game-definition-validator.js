import { ValidationResult } from "./validation-result.js";

function duplicates(items, selector = (item) => item?.id) {
  const seen = new Set();
  const result = new Set();

  for (const item of items ?? []) {
    const key = selector(item);
    if (seen.has(key)) result.add(key);
    seen.add(key);
  }

  return result;
}

export function validateGameDefinition(
  game,
  {
    mechanicPluginRegistry,
    activityTemplateRegistry,
  } = {},
) {
  const result = new ValidationResult();

  if (!game || typeof game !== "object") {
    return result.error(
      "expected_object",
      "$",
      "A definição do jogo deve ser um objeto.",
    );
  }

  if (game.schemaVersion !== "5.0") {
    result.error(
      "invalid_schema_version",
      "$.schemaVersion",
      "A versão esperada é 5.0.",
    );
  }

  if (!game.game?.id || !game.game?.title || !game.game?.version) {
    result.error(
      "invalid_game",
      "$.game",
      "Jogo requer id, title e version.",
    );
  }

  for (const collection of [
    "learningObjectives",
    "activities",
    "learningEventDefinitions",
    "evidenceRules",
  ]) {
    if (!Array.isArray(game[collection])) {
      result.error(
        "invalid_collection",
        `$.${collection}`,
        `${collection} deve ser um array.`,
      );
    }
  }

  if (!game.experienceFlow?.startNodeId
      || !Array.isArray(game.experienceFlow?.nodes)
      || !Array.isArray(game.experienceFlow?.transitions)) {
    result.error(
      "invalid_experience_flow",
      "$.experienceFlow",
      "O fluxo requer startNodeId, nodes e transitions.",
    );
  }

  if (!result.isValid) return result;

  if (game.learningObjectives.length < 1) {
    result.error(
      "missing_objectives",
      "$.learningObjectives",
      "O jogo precisa de ao menos um objetivo de aprendizagem.",
    );
  }

  if (game.activities.length < 1) {
    result.error(
      "missing_activities",
      "$.activities",
      "O jogo precisa de ao menos uma atividade.",
    );
  }

  for (const collection of [
    "learningObjectives",
    "activities",
    "learningEventDefinitions",
    "evidenceRules",
  ]) {
    for (const id of duplicates(game[collection])) {
      result.error(
        "duplicate_id",
        `$.${collection}`,
        `Identificador duplicado: ${id}.`,
      );
    }
  }

  const activityIds = new Set(game.activities.map((activity) => activity.id));
  const flowNodes = game.experienceFlow.nodes;
  const transitions = game.experienceFlow.transitions;

  for (const id of duplicates(flowNodes)) {
    result.error(
      "duplicate_flow_node_id",
      "$.experienceFlow.nodes",
      `Identificador de nó duplicado: ${id}.`,
    );
  }
  for (const id of duplicates(transitions)) {
    result.error(
      "duplicate_transition_id",
      "$.experienceFlow.transitions",
      `Identificador de transição duplicado: ${id}.`,
    );
  }

  const flowNodeIds = new Set(flowNodes.map((node) => node.id));

  if (!flowNodeIds.has(game.experienceFlow.startNodeId)) {
    result.error(
      "unknown_start_node",
      "$.experienceFlow.startNodeId",
      "O nó inicial não existe.",
    );
  }

  flowNodes.forEach((node, index) => {
    const path = `$.experienceFlow.nodes[${index}]`;
    if (!node.id || !activityIds.has(node.activityId)) {
      result.error(
        "invalid_flow_node",
        path,
        "O nó requer id e deve referenciar uma atividade existente.",
      );
    }
    if (
      node.position !== undefined &&
      (
        !Number.isFinite(Number(node.position?.x)) ||
        !Number.isFinite(Number(node.position?.y))
      )
    ) {
      result.error(
        "invalid_flow_node_position",
        `${path}.position`,
        "A posição do nó deve conter coordenadas x e y numéricas.",
      );
    }
  });

  const transitionKeys = new Set();
  for (const [index, transition] of transitions.entries()) {
    const path = `$.experienceFlow.transitions[${index}]`;
    if (!flowNodeIds.has(transition.fromNodeId)) {
      result.error(
        "unknown_transition_source",
        `${path}.fromNodeId`,
        "O nó de origem não existe.",
      );
    }
    if (!flowNodeIds.has(transition.toNodeId)) {
      result.error(
        "unknown_transition_target",
        `${path}.toNodeId`,
        "O nó de destino não existe.",
      );
    }
    if (
      transition.trigger?.type !== "gameplay_event" ||
      !transition.trigger?.eventType
    ) {
      result.error(
        "invalid_transition_trigger",
        `${path}.trigger`,
        "A transição requer um evento de gameplay.",
      );
      continue;
    }

    const routeKey =
      `${transition.fromNodeId}::${transition.trigger.eventType}`;
    if (transitionKeys.has(routeKey)) {
      result.error(
        "ambiguous_transition",
        path,
        "Um nó não pode possuir dois destinos para o mesmo evento.",
      );
    }
    transitionKeys.add(routeKey);

    const sourceNode = flowNodes.find(
      (node) => node.id === transition.fromNodeId,
    );
    const sourceActivity = game.activities.find(
      (activity) => activity.id === sourceNode?.activityId,
    );
    if (
      sourceActivity &&
      activityTemplateRegistry?.has(sourceActivity.templateId)
    ) {
      const template = activityTemplateRegistry.get(
        sourceActivity.templateId,
      );
      if (!template.flowEvents.some(
        (event) => event.type === transition.trigger.eventType,
      )) {
        result.error(
          "undeclared_flow_event",
          `${path}.trigger.eventType`,
          `O template ${template.id} não declara o evento ${transition.trigger.eventType}.`,
        );
      }
    }
  }

  if (flowNodeIds.has(game.experienceFlow.startNodeId)) {
    const reachable = new Set();
    const queue = [game.experienceFlow.startNodeId];
    while (queue.length) {
      const nodeId = queue.shift();
      if (reachable.has(nodeId)) continue;
      reachable.add(nodeId);
      transitions
        .filter((transition) => transition.fromNodeId === nodeId)
        .forEach((transition) => queue.push(transition.toNodeId));
    }

    flowNodes.forEach((node, index) => {
      if (!reachable.has(node.id)) {
        result.warning(
          "unreachable_flow_node",
          `$.experienceFlow.nodes[${index}]`,
          `O nó ${node.label || node.id} não é alcançável a partir do início.`,
        );
      }
    });
  }

  const usedActivityIds = new Set(
    flowNodes.map((node) => node.activityId),
  );
  game.activities.forEach((activity, index) => {
    if (!usedActivityIds.has(activity.id)) {
      result.warning(
        "activity_outside_flow",
        `$.activities[${index}]`,
        `A atividade ${activity.name || activity.id} não aparece no fluxo.`,
      );
    }
  });

  const objectiveIds = new Set(
    game.learningObjectives.map((objective) => objective.id),
  );

  game.learningObjectives.forEach((objective, index) => {
    if (!objective.id || !objective.statement?.trim()) {
      result.error(
        "invalid_objective",
        `$.learningObjectives[${index}]`,
        "Objetivo requer id e statement.",
      );
    }
  });

  const globalUnitIds = new Set();
  const globalMechanicIds = new Set();

  game.activities.forEach((activity, activityIndex) => {
    const activityPath = `$.activities[${activityIndex}]`;

    if (!activityTemplateRegistry?.has(activity.templateId)) {
      result.error(
        "unknown_activity_template",
        `${activityPath}.templateId`,
        `Template inexistente: ${activity.templateId}.`,
      );
      return;
    }

    const template =
      activityTemplateRegistry.get(activity.templateId);
    if (activity.kind !== template.kind) {
      result.error(
        "activity_kind_mismatch",
        `${activityPath}.kind`,
        `O template ${template.id} requer kind=${template.kind}.`,
      );
    }

    result.merge(
      template.validateActivity(activity, activityPath),
    );

    activity.interactionUnits?.forEach((unit, unitIndex) => {
      const unitPath =
        `${activityPath}.interactionUnits[${unitIndex}]`;

      if (globalUnitIds.has(unit.id)) {
        result.error(
          "duplicate_interaction_unit_id",
          `${unitPath}.id`,
          `Identificador de unidade duplicado: ${unit.id}.`,
        );
      }
      globalUnitIds.add(unit.id);

      const roleSet = new Set();
      unit.mechanics?.forEach((mechanic, mechanicIndex) => {
        const mechanicPath =
          `${unitPath}.mechanics[${mechanicIndex}]`;

        if (!mechanic.id || !mechanic.role || !mechanic.pluginId) {
          result.error(
            "invalid_mechanic",
            mechanicPath,
            "Mecânica requer id, role e pluginId.",
          );
          return;
        }

        if (globalMechanicIds.has(mechanic.id)) {
          result.error(
            "duplicate_mechanic_id",
            `${mechanicPath}.id`,
            `Identificador de mecânica duplicado: ${mechanic.id}.`,
          );
        }
        globalMechanicIds.add(mechanic.id);

        if (roleSet.has(mechanic.role)) {
          result.error(
            "duplicate_mechanic_role",
            `${mechanicPath}.role`,
            `Papel duplicado na unidade: ${mechanic.role}.`,
          );
        }
        roleSet.add(mechanic.role);

        if (!mechanicPluginRegistry?.has(mechanic.pluginId)) {
          result.error(
            "unknown_mechanic_plugin",
            `${mechanicPath}.pluginId`,
            `Plugin inexistente: ${mechanic.pluginId}.`,
          );
          return;
        }

        result.merge(
          mechanicPluginRegistry
            .get(mechanic.pluginId)
            .validateConfiguration(
              mechanic.configuration,
              `${mechanicPath}.configuration`,
            ),
        );
      });
    });
  });

  const definitionIds = new Set(
    game.learningEventDefinitions.map((definition) => definition.id),
  );

  game.learningEventDefinitions.forEach((definition, index) => {
    const path = `$.learningEventDefinitions[${index}]`;

    if (!objectiveIds.has(definition.objectiveId)) {
      result.error(
        "unknown_definition_objective",
        `${path}.objectiveId`,
        "O objetivo referenciado não existe.",
      );
    }

    const activity = game.activities.find(
      (candidate) => candidate.id === definition.source?.activityId,
    );
    const unit = activity?.interactionUnits?.find(
      (candidate) =>
        candidate.id === definition.source?.interactionUnitId,
    );
    const mechanic = unit?.mechanics?.find(
      (candidate) => candidate.id === definition.source?.mechanicId,
    );

    if (!activity || !unit || !mechanic) {
      result.error(
        "invalid_learning_event_source",
        `${path}.source`,
        "A origem deve referenciar atividade, unidade e mecânica existentes.",
      );
      return;
    }

    const plugin = mechanicPluginRegistry.get(mechanic.pluginId);
    const capability = plugin.learningCapabilities?.find(
      (candidate) =>
        candidate.eventType === definition.source.eventType,
    );

    if (!capability) {
      result.error(
        "event_not_learning_capable",
        `${path}.source.eventType`,
        `O evento ${definition.source.eventType} não é declarado como capacidade pedagógica pela mecânica ${mechanic.pluginId}.`,
      );
    }

    if (!Number.isFinite(Number(definition.weight))
        || Number(definition.weight) <= 0) {
      result.error(
        "invalid_definition_weight",
        `${path}.weight`,
        "O peso deve ser maior que zero.",
      );
    }
  });

  const ruleByDefinition = new Map();

  game.evidenceRules.forEach((rule, index) => {
    const path = `$.evidenceRules[${index}]`;

    if (!definitionIds.has(rule.learningEventDefinitionId)) {
      result.error(
        "unknown_learning_event_definition",
        `${path}.learningEventDefinitionId`,
        "A regra deve referenciar uma definição existente.",
      );
      return;
    }

    if (ruleByDefinition.has(rule.learningEventDefinitionId)) {
      result.error(
        "duplicate_evidence_rule",
        path,
        "Cada definição deve possuir uma única regra de evidência nesta PoC.",
      );
    }
    ruleByDefinition.set(rule.learningEventDefinitionId, rule.id);

    const definition = game.learningEventDefinitions.find(
      (candidate) =>
        candidate.id === rule.learningEventDefinitionId,
    );

    if (rule.objectiveId !== definition.objectiveId) {
      result.error(
        "rule_objective_mismatch",
        `${path}.objectiveId`,
        "O objetivo da regra deve coincidir com o da definição.",
      );
    }

    const strategies = ["accuracy", "completion", "attempts", "count"];
    if (!strategies.includes(rule.strategyId)) {
      result.error(
        "unknown_evidence_strategy",
        `${path}.strategyId`,
        `Estratégia desconhecida: ${rule.strategyId}.`,
      );
    }
  });

  for (const definition of game.learningEventDefinitions) {
    if (!ruleByDefinition.has(definition.id)) {
      result.error(
        "definition_without_rule",
        "$.learningEventDefinitions",
        `A definição ${definition.id} não possui regra de evidência.`,
      );
    }
  }

  return result;
}
