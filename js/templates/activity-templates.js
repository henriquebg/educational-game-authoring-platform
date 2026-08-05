import { ValidationResult } from "../core/validation/validation-result.js";
import { createId } from "../shared/utils.js";

const COMMON_ROLES = Object.freeze([
  ["presentation", "content-presentation"],
  ["attempts", "attempt-control"],
  ["evaluation", "evaluation"],
  ["feedback", "feedback"],
  ["score", "score"],
  ["progression", "progression"],
]);

function createMechanics(unitId, specificRoles) {
  return [...specificRoles, ...COMMON_ROLES].map(
    ([role, pluginId]) => ({
      id: `${unitId}-${role}`,
      role,
      pluginId,
      configuration: {},
    }),
  );
}

function baseActivity(templateId, name) {
  return {
    id: createId("activity"),
    kind: templateId === "scene" ? "scene" : "game",
    templateId,
    name,
    configuration: {
      maximumAttempts: 2,
      retryOnIncorrect: true,
      correctPoints: 10,
      incorrectPoints: 0,
      retryPenalty: 2,
    },
    interactionUnits: [],
  };
}

function flowEvent(type, label, description) {
  return Object.freeze({ type, label, description });
}

function allResultsCorrect(state) {
  const results = state?.results ?? [];
  return results.length > 0 &&
    results.every((result) => result.correct === true);
}

function validateBase(activity, path, expectedType) {
  const result = new ValidationResult();

  if (!activity?.id || !activity?.name) {
    result.error(
      "invalid_activity",
      path,
      "A atividade deve possuir id e nome.",
    );
  }

  if (!Array.isArray(activity?.interactionUnits)
      || activity.interactionUnits.length < 1) {
    result.error(
      "activity_without_units",
      `${path}.interactionUnits`,
      "A atividade deve possuir ao menos uma unidade de interação.",
    );
    return result;
  }

  activity.interactionUnits.forEach((unit, index) => {
    const unitPath = `${path}.interactionUnits[${index}]`;

    if (!unit.id || !unit.name || unit.type !== expectedType) {
      result.error(
        "invalid_interaction_unit",
        unitPath,
        `A unidade deve possuir id, nome e type=${expectedType}.`,
      );
    }

    if (!Array.isArray(unit.mechanics) || unit.mechanics.length < 1) {
      result.error(
        "unit_without_mechanics",
        `${unitPath}.mechanics`,
        "A unidade deve compor mecânicas.",
      );
    }
  });

  return result;
}

function quizUnit() {
  const id = createId("question");
  return {
    id,
    name: "Nova questão",
    type: "question",
    content: {
      prompt: "",
      options: [
        { id: createId("option"), text: "" },
        { id: createId("option"), text: "" },
      ],
      correctOptionId: "",
      feedback: {
        correct: "",
        incorrect: "",
      },
    },
    mechanics: createMechanics(id, [
      ["selection", "single-selection"],
    ]),
  };
}

function memoryUnit() {
  const id = createId("memory-board");
  return {
    id,
    name: "Novo tabuleiro",
    type: "memory-board",
    content: {
      instructions: "",
      pairs: [
        {
          id: createId("pair"),
          left: "",
          right: "",
        },
      ],
      feedback: {
        correct: "",
        incorrect: "",
      },
    },
    mechanics: createMechanics(id, [
      ["reveal", "pair-reveal"],
    ]),
  };
}

function sequenceUnit() {
  const id = createId("sequence");
  return {
    id,
    name: "Nova sequência",
    type: "sequence",
    content: {
      prompt: "",
      items: [
        { id: createId("sequence-item"), text: "" },
        { id: createId("sequence-item"), text: "" },
      ],
      correctOrder: [],
      feedback: {
        correct: "",
        incorrect: "",
      },
    },
    mechanics: createMechanics(id, [
      ["reorder", "reorder"],
    ]),
  };
}

function placementUnit() {
  const id = createId("placement");
  const zoneA = createId("zone");
  const zoneB = createId("zone");
  const itemA = createId("drag-item");
  const itemB = createId("drag-item");

  return {
    id,
    name: "Novo encaixe",
    type: "placement",
    content: {
      prompt: "",
      zones: [
        { id: zoneA, label: "" },
        { id: zoneB, label: "" },
      ],
      items: [
        { id: itemA, text: "" },
        { id: itemB, text: "" },
      ],
      expectedPlacements: {
        [itemA]: zoneA,
        [itemB]: zoneB,
      },
      feedback: {
        correct: "",
        incorrect: "",
      },
    },
    mechanics: createMechanics(id, [
      ["placement", "drag-and-drop"],
    ]),
  };
}

function sceneUnit() {
  const id = createId("scene-content");
  return {
    id,
    name: "Conteúdo da cena",
    type: "scene-content",
    content: {
      title: "Nova cena",
      body: "",
      mediaUrl: "",
      continueLabel: "Continuar",
    },
    mechanics: [
      {
        id: `${id}-presentation`,
        role: "presentation",
        pluginId: "content-presentation",
        configuration: {},
      },
      {
        id: `${id}-progression`,
        role: "progression",
        pluginId: "progression",
        configuration: {},
      },
    ],
  };
}

export const activityTemplates = Object.freeze([
  {
    id: "quiz",
    name: "Quiz",
    kind: "game",
    description: "Sequência de questões de escolha única.",
    flowEvents: Object.freeze([
      flowEvent(
        "quiz_completo_correto",
        "Quiz concluído corretamente",
        "Todas as questões foram concluídas com resultado correto.",
      ),
      flowEvent(
        "quiz_completo_errado",
        "Quiz concluído com erro",
        "Ao menos uma questão foi concluída com resultado incorreto.",
      ),
    ]),
    createActivity() {
      const activity = baseActivity(this.id, "Novo quiz");
      activity.interactionUnits.push(quizUnit());
      return activity;
    },
    createInteractionUnit: quizUnit,
    resolveFlowEvent(state) {
      return allResultsCorrect(state)
        ? "quiz_completo_correto"
        : "quiz_completo_errado";
    },
    validateActivity(activity, path) {
      const result = validateBase(activity, path, "question");

      activity.interactionUnits?.forEach((unit, index) => {
        const unitPath = `${path}.interactionUnits[${index}].content`;
        if (!unit.content?.prompt?.trim()) {
          result.error("missing_prompt", `${unitPath}.prompt`, "A questão precisa de enunciado.");
        }
        if (!Array.isArray(unit.content?.options) || unit.content.options.length < 2) {
          result.error("insufficient_options", `${unitPath}.options`, "A questão precisa de duas alternativas.");
        } else if (!unit.content.options.some(
          (option) => option.id === unit.content.correctOptionId,
        )) {
          result.error(
            "unknown_correct_option",
            `${unitPath}.correctOptionId`,
            "A alternativa correta deve existir.",
          );
        }
      });

      return result;
    },
  },
  {
    id: "memory",
    name: "Jogo da memória",
    kind: "game",
    description: "Associação de pares conceituais.",
    flowEvents: Object.freeze([
      flowEvent(
        "memoria_completa",
        "Memória concluída",
        "Todos os pares foram encontrados.",
      ),
    ]),
    createActivity() {
      const activity = baseActivity(this.id, "Novo jogo da memória");
      activity.interactionUnits.push(memoryUnit());
      return activity;
    },
    createInteractionUnit: memoryUnit,
    resolveFlowEvent() {
      return "memoria_completa";
    },
    validateActivity(activity, path) {
      const result = validateBase(activity, path, "memory-board");
      activity.interactionUnits?.forEach((unit, index) => {
        const pairs = unit.content?.pairs;
        if (!Array.isArray(pairs) || pairs.length < 1) {
          result.error(
            "memory_without_pairs",
            `${path}.interactionUnits[${index}].content.pairs`,
            "O tabuleiro precisa de ao menos um par.",
          );
        }
      });
      return result;
    },
  },
  {
    id: "sequencing",
    name: "Sequenciamento",
    kind: "game",
    description: "Ordenação de itens ou etapas.",
    flowEvents: Object.freeze([
      flowEvent(
        "sequenciamento_completo_correto",
        "Sequenciamento concluído corretamente",
        "Todas as sequências foram concluídas corretamente.",
      ),
      flowEvent(
        "sequenciamento_completo_errado",
        "Sequenciamento concluído com erro",
        "Ao menos uma sequência foi concluída incorretamente.",
      ),
    ]),
    createActivity() {
      const activity = baseActivity(this.id, "Novo sequenciamento");
      activity.interactionUnits.push(sequenceUnit());
      return activity;
    },
    createInteractionUnit: sequenceUnit,
    resolveFlowEvent(state) {
      return allResultsCorrect(state)
        ? "sequenciamento_completo_correto"
        : "sequenciamento_completo_errado";
    },
    validateActivity(activity, path) {
      const result = validateBase(activity, path, "sequence");
      activity.interactionUnits?.forEach((unit, index) => {
        const items = unit.content?.items;
        const correctOrder = unit.content?.correctOrder;
        const ids = new Set((items ?? []).map((item) => item.id));
        if (!Array.isArray(items) || items.length < 2) {
          result.error(
            "sequence_without_items",
            `${path}.interactionUnits[${index}].content.items`,
            "A sequência precisa de ao menos dois itens.",
          );
        }
        if (!Array.isArray(correctOrder)
            || correctOrder.length !== ids.size
            || correctOrder.some((id) => !ids.has(id))) {
          result.error(
            "invalid_correct_order",
            `${path}.interactionUnits[${index}].content.correctOrder`,
            "A ordem correta deve conter todos os itens exatamente uma vez.",
          );
        }
      });
      return result;
    },
  },
  {
    id: "drag-drop",
    name: "Arrastar e encaixar",
    kind: "game",
    description: "Posicionamento de itens em zonas de destino.",
    flowEvents: Object.freeze([
      flowEvent(
        "encaixe_completo_correto",
        "Encaixe concluído corretamente",
        "Todos os encaixes foram concluídos corretamente.",
      ),
      flowEvent(
        "encaixe_completo_errado",
        "Encaixe concluído com erro",
        "Ao menos um encaixe foi concluído incorretamente.",
      ),
    ]),
    createActivity() {
      const activity = baseActivity(this.id, "Novo arrastar e encaixar");
      activity.interactionUnits.push(placementUnit());
      return activity;
    },
    createInteractionUnit: placementUnit,
    resolveFlowEvent(state) {
      return allResultsCorrect(state)
        ? "encaixe_completo_correto"
        : "encaixe_completo_errado";
    },
    validateActivity(activity, path) {
      const result = validateBase(activity, path, "placement");
      activity.interactionUnits?.forEach((unit, index) => {
        const content = unit.content ?? {};
        const itemIds = new Set((content.items ?? []).map((item) => item.id));
        const zoneIds = new Set((content.zones ?? []).map((zone) => zone.id));

        if (itemIds.size < 1 || zoneIds.size < 1) {
          result.error(
            "placement_without_items_or_zones",
            `${path}.interactionUnits[${index}].content`,
            "A atividade precisa de itens e zonas.",
          );
        }

        for (const itemId of itemIds) {
          if (!zoneIds.has(content.expectedPlacements?.[itemId])) {
            result.error(
              "invalid_expected_placement",
              `${path}.interactionUnits[${index}].content.expectedPlacements`,
              `O item ${itemId} deve apontar para uma zona existente.`,
            );
          }
        }
      });
      return result;
    },
  },
  {
    id: "scene",
    name: "Cena",
    kind: "scene",
    description: "Apresentação narrativa, contextualização ou encerramento.",
    flowEvents: Object.freeze([
      flowEvent(
        "cena_concluida",
        "Cena concluída",
        "O aprendiz avançou após visualizar a cena.",
      ),
    ]),
    createActivity() {
      const activity = baseActivity(this.id, "Nova cena");
      activity.configuration = {};
      activity.interactionUnits.push(sceneUnit());
      return activity;
    },
    createInteractionUnit: sceneUnit,
    resolveFlowEvent() {
      return "cena_concluida";
    },
    validateActivity(activity, path) {
      const result = validateBase(activity, path, "scene-content");

      if (activity.interactionUnits?.length !== 1) {
        result.error(
          "scene_unit_count",
          `${path}.interactionUnits`,
          "Uma cena deve possuir exatamente uma unidade de conteúdo.",
        );
      }

      const content = activity.interactionUnits?.[0]?.content;
      if (!content?.title?.trim()) {
        result.error(
          "missing_scene_title",
          `${path}.interactionUnits[0].content.title`,
          "A cena precisa de um título.",
        );
      }
      if (!content?.body?.trim()) {
        result.warning(
          "empty_scene_body",
          `${path}.interactionUnits[0].content.body`,
          "A cena está sem texto de apresentação.",
        );
      }

      return result;
    },
  },
]);
