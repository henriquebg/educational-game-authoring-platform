import { ValidationResult } from "../../core/validation/validation-result.js";

function validObject(configuration, path) {
  const result = new ValidationResult();
  if (
    configuration !== undefined &&
    (
      !configuration ||
      typeof configuration !== "object" ||
      Array.isArray(configuration)
    )
  ) {
    result.error(
      "invalid_mechanic_configuration",
      path,
      "A configuração da mecânica deve ser um objeto.",
    );
  }
  return result;
}

function plugin({
  id,
  name,
  description,
  events,
  learningCapabilities = [],
}) {
  return Object.freeze({
    id,
    name,
    description,
    events: Object.freeze([...events]),
    learningCapabilities: Object.freeze(
      learningCapabilities.map((capability) =>
        Object.freeze({
          ...capability,
          observableFields: Object.freeze(
            [...(capability.observableFields ?? [])],
          ),
          compatibleEvidenceStrategies: Object.freeze(
            [...(capability.compatibleEvidenceStrategies ?? [])],
          ),
        }),
      ),
    ),
    validateConfiguration(configuration, path) {
      return validObject(configuration, path);
    },
  });
}

export const mechanicPlugins = Object.freeze([
  plugin({
    id: "content-presentation",
    name: "Apresentação de conteúdo",
    description: "Apresenta o enunciado, cartas, itens ou instruções da unidade.",
    events: ["interaction_presented"],
  }),
  plugin({
    id: "single-selection",
    name: "Seleção única",
    description: "Permite selecionar uma alternativa.",
    events: ["option_selected"],
  }),
  plugin({
    id: "pair-reveal",
    name: "Revelação e seleção de pares",
    description: "Revela cartas e seleciona pares em uma atividade de memória.",
    events: ["card_revealed", "pair_selected"],
  }),
  plugin({
    id: "reorder",
    name: "Reordenação",
    description: "Permite alterar a ordem de uma sequência.",
    events: ["sequence_changed", "sequence_submitted"],
  }),
  plugin({
    id: "drag-and-drop",
    name: "Arrastar e encaixar",
    description: "Permite posicionar itens em zonas de destino.",
    events: ["item_placed", "placement_submitted"],
  }),
  plugin({
    id: "attempt-control",
    name: "Controle de tentativas",
    description: "Registra tentativas realizadas.",
    events: ["attempt_registered"],
    learningCapabilities: [
      {
        eventType: "attempt_registered",
        observableFields: ["attempt", "interactionUnitId"],
        compatibleEvidenceStrategies: ["attempts", "count"],
      },
    ],
  }),
  plugin({
    id: "evaluation",
    name: "Avaliação da interação",
    description: "Avalia resposta, par, sequência ou posicionamento.",
    events: [
      "evaluation_completed",
      "evaluation_correct",
      "evaluation_incorrect",
    ],
    learningCapabilities: [
      {
        eventType: "evaluation_completed",
        observableFields: [
          "correct",
          "attempt",
          "score",
          "selectedValue",
          "expectedValue",
        ],
        compatibleEvidenceStrategies: [
          "accuracy",
          "completion",
          "attempts",
          "count",
        ],
      },
      {
        eventType: "evaluation_correct",
        observableFields: ["correct", "attempt", "score"],
        compatibleEvidenceStrategies: ["completion", "count"],
      },
      {
        eventType: "evaluation_incorrect",
        observableFields: ["correct", "attempt"],
        compatibleEvidenceStrategies: ["count", "attempts"],
      },
    ],
  }),
  plugin({
    id: "feedback",
    name: "Feedback",
    description: "Apresenta feedback a partir do resultado de uma avaliação.",
    events: ["feedback_presented"],
    learningCapabilities: [
      {
        eventType: "feedback_presented",
        observableFields: ["correct", "message", "attempt"],
        compatibleEvidenceStrategies: ["count", "completion"],
      },
    ],
  }),
  plugin({
    id: "score",
    name: "Pontuação",
    description: "Atualiza a pontuação da sessão.",
    events: ["score_changed"],
  }),
  plugin({
    id: "progression",
    name: "Progressão",
    description: "Conclui unidades de interação e atividades.",
    events: ["interaction_completed", "activity_completed"],
    learningCapabilities: [
      {
        eventType: "interaction_completed",
        observableFields: ["correct", "attempts", "scoreDelta"],
        compatibleEvidenceStrategies: ["completion", "accuracy", "attempts"],
      },
      {
        eventType: "activity_completed",
        observableFields: ["score", "completedUnits", "totalUnits"],
        compatibleEvidenceStrategies: ["completion", "count"],
      },
    ],
  }),
]);
