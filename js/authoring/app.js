import {
  createDefaultMechanicPluginRegistry,
} from "../plugins/mechanics/index.js";
import {
  createDefaultActivityTemplateRegistry,
} from "../templates/index.js";
import {
  GameDefinition,
} from "../core/index.js";
import {
  AuthoringState,
} from "./authoring-state.js";
import {
  ExperienceFlowEditor,
} from "./experience-flow-editor.js";
import {
  STORAGE_KEYS,
  loadJson,
  saveJson,
} from "../shared/storage.js";
import {
  createId,
  downloadJson,
  escapeHtml,
  getByPath,
  setByPath,
} from "../shared/utils.js";

const mechanicPluginRegistry =
  createDefaultMechanicPluginRegistry();
const activityTemplateRegistry =
  createDefaultActivityTemplateRegistry();

const $ = (selector) => document.querySelector(selector);

let state;
let flowEditor;

async function loadJsonFile(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Não foi possível carregar ${url}.`);
  }
  return response.json();
}

function findActivity(activityId) {
  return state.document.activities.find(
    (activity) => activity.id === activityId,
  );
}

function findUnit(activityId, unitId) {
  return findActivity(activityId)?.interactionUnits.find(
    (unit) => unit.id === unitId,
  );
}

function findDefinition(definitionId) {
  return state.document.learningEventDefinitions.find(
    (definition) => definition.id === definitionId,
  );
}

function findRule(definitionId) {
  return state.document.evidenceRules.find(
    (rule) =>
      rule.learningEventDefinitionId === definitionId,
  );
}

function setStaticFields() {
  document.querySelectorAll("[data-path]").forEach((input) => {
    input.value = getByPath(state.document, input.dataset.path) ?? "";
  });
}

function renderObjectives() {
  const target = $("#objective-list");

  target.innerHTML = state.document.learningObjectives
    .map((objective, index) => `
      <article class="panel objective-card">
        <div class="panel__header">
          <div>
            <strong>Objetivo ${index + 1}</strong>
            <small style="display:block">${escapeHtml(objective.id)}</small>
          </div>
          <button
            class="button button--danger button--small"
            type="button"
            data-action="remove-objective"
            data-objective-id="${escapeHtml(objective.id)}"
          >Remover</button>
        </div>

        <div class="field">
          <label>Formulação</label>
          <textarea
            data-objective-id="${escapeHtml(objective.id)}"
            data-objective-field="statement"
          >${escapeHtml(objective.statement)}</textarea>
        </div>

        <div class="grid grid--3" style="margin-top:.7rem">
          <div class="field">
            <label>Verbo</label>
            <input
              data-objective-id="${escapeHtml(objective.id)}"
              data-objective-field="verb"
              value="${escapeHtml(objective.verb)}"
            >
          </div>
          <div class="field">
            <label>Objeto de conhecimento</label>
            <input
              data-objective-id="${escapeHtml(objective.id)}"
              data-objective-field="knowledgeObject"
              value="${escapeHtml(objective.knowledgeObject)}"
            >
          </div>
          <div class="field">
            <label>Acurácia mínima</label>
            <input
              type="number"
              min="0"
              max="1"
              step=".05"
              data-objective-id="${escapeHtml(objective.id)}"
              data-objective-field="minimum"
              value="${escapeHtml(objective.successCriteria?.[0]?.value ?? .8)}"
            >
          </div>
        </div>
      </article>
    `)
    .join("");
}

function objectiveOptions(selectedId) {
  return state.document.learningObjectives
    .map((objective) => `
      <option
        value="${escapeHtml(objective.id)}"
        ${objective.id === selectedId ? "selected" : ""}
      >
        ${escapeHtml(objective.statement || objective.id)}
      </option>
    `)
    .join("");
}

function capableEventOptions(unit, selectedMechanicId, selectedEventType) {
  const options = [];

  for (const mechanic of unit.mechanics) {
    const plugin = mechanicPluginRegistry.get(mechanic.pluginId);
    for (const capability of plugin.learningCapabilities ?? []) {
      const value = `${mechanic.id}::${capability.eventType}`;
      options.push(`
        <option
          value="${escapeHtml(value)}"
          ${
            mechanic.id === selectedMechanicId &&
            capability.eventType === selectedEventType
              ? "selected"
              : ""
          }
        >
          ${escapeHtml(plugin.name)} — ${escapeHtml(capability.eventType)}
        </option>
      `);
    }
  }

  return options.join("");
}

function renderMappings(activity, unit) {
  const definitions =
    state.document.learningEventDefinitions.filter(
      (definition) =>
        definition.source.activityId === activity.id &&
        definition.source.interactionUnitId === unit.id,
    );

  const defaultOption = (() => {
    for (const mechanic of unit.mechanics) {
      const plugin = mechanicPluginRegistry.get(mechanic.pluginId);
      const capability = plugin.learningCapabilities?.[0];
      if (capability) {
        return `${mechanic.id}::${capability.eventType}`;
      }
    }
    return "";
  })();

  return `
    <div class="mapping-box">
      <div class="panel__header">
        <div>
          <span class="badge badge--purple">Mapeamento pedagógico</span>
          <p class="helper" style="margin:.35rem 0 0">
            O objetivo é ligado a um evento emitido por uma mecânica com capacidade pedagógica.
          </p>
        </div>
        <button
          class="button button--secondary button--small"
          type="button"
          data-action="add-definition"
          data-activity-id="${escapeHtml(activity.id)}"
          data-unit-id="${escapeHtml(unit.id)}"
          data-default-source="${escapeHtml(defaultOption)}"
        >Adicionar vínculo</button>
      </div>

      ${
        definitions.length
          ? definitions.map((definition) => {
              const rule = findRule(definition.id);
              return `
                <div class="mapping-row">
                  <div class="field">
                    <label>Objetivo</label>
                    <select
                      data-definition-id="${escapeHtml(definition.id)}"
                      data-definition-field="objectiveId"
                    >
                      ${objectiveOptions(definition.objectiveId)}
                    </select>
                  </div>
                  <div class="field">
                    <label>Mecânica e evento</label>
                    <select
                      data-definition-id="${escapeHtml(definition.id)}"
                      data-definition-field="source"
                    >
                      ${capableEventOptions(
                        unit,
                        definition.source.mechanicId,
                        definition.source.eventType,
                      )}
                    </select>
                  </div>
                  <div class="field">
                    <label>Estratégia</label>
                    <select
                      data-definition-id="${escapeHtml(definition.id)}"
                      data-definition-field="strategyId"
                    >
                      <option value="accuracy" ${rule?.strategyId === "accuracy" ? "selected" : ""}>Acurácia</option>
                      <option value="completion" ${rule?.strategyId === "completion" ? "selected" : ""}>Conclusão</option>
                      <option value="attempts" ${rule?.strategyId === "attempts" ? "selected" : ""}>Tentativas</option>
                      <option value="count" ${rule?.strategyId === "count" ? "selected" : ""}>Contagem</option>
                    </select>
                  </div>
                  <div class="field">
                    <label>Peso</label>
                    <input
                      type="number"
                      min=".1"
                      step=".1"
                      data-definition-id="${escapeHtml(definition.id)}"
                      data-definition-field="weight"
                      value="${escapeHtml(definition.weight ?? 1)}"
                    >
                  </div>
                  <button
                    class="button button--danger button--small"
                    type="button"
                    data-action="remove-definition"
                    data-definition-id="${escapeHtml(definition.id)}"
                  >Remover</button>
                </div>

                <div class="mapping-row mapping-row--details">
                  <div class="field">
                    <label>Limiar</label>
                    <input
                      type="number"
                      min="0"
                      max="1"
                      step=".05"
                      data-definition-id="${escapeHtml(definition.id)}"
                      data-definition-field="minimum"
                      value="${escapeHtml(rule?.parameters?.minimum ?? .8)}"
                    >
                  </div>
                  <div class="field">
                    <label>Política de tentativas</label>
                    <select
                      data-definition-id="${escapeHtml(definition.id)}"
                      data-definition-field="attemptPolicy"
                    >
                      <option value="first" ${rule?.parameters?.attemptPolicy === "first" ? "selected" : ""}>Primeira</option>
                      <option value="last" ${rule?.parameters?.attemptPolicy === "last" ? "selected" : ""}>Última</option>
                      <option value="all" ${rule?.parameters?.attemptPolicy === "all" ? "selected" : ""}>Todas</option>
                    </select>
                  </div>
                  <div class="field">
                    <label>Definição</label>
                    <input value="${escapeHtml(definition.id)}" readonly>
                  </div>
                  <div class="field">
                    <label>Regra</label>
                    <input value="${escapeHtml(rule?.id)}" readonly>
                  </div>
                </div>
              `;
            }).join("")
          : '<div class="empty">Nenhum evento desta unidade está associado a um objetivo.</div>'
      }
    </div>
  `;
}

function renderQuizUnit(activity, unit) {
  return `
    <div class="field">
      <label>Enunciado</label>
      <textarea
        data-unit-value
        data-activity-id="${escapeHtml(activity.id)}"
        data-unit-id="${escapeHtml(unit.id)}"
        data-unit-path="content.prompt"
      >${escapeHtml(unit.content.prompt)}</textarea>
    </div>

    <div style="margin-top:.75rem">
      <strong>Alternativas</strong>
      ${unit.content.options.map((option) => `
        <div class="option-row">
          <label>
            <input
              type="radio"
              name="correct-${escapeHtml(unit.id)}"
              data-correct-option
              data-activity-id="${escapeHtml(activity.id)}"
              data-unit-id="${escapeHtml(unit.id)}"
              value="${escapeHtml(option.id)}"
              ${unit.content.correctOptionId === option.id ? "checked" : ""}
            >
            correta
          </label>
          <input
            data-option-text
            data-activity-id="${escapeHtml(activity.id)}"
            data-unit-id="${escapeHtml(unit.id)}"
            data-option-id="${escapeHtml(option.id)}"
            value="${escapeHtml(option.text)}"
          >
          <button
            class="button button--danger button--small"
            type="button"
            data-action="remove-option"
            data-activity-id="${escapeHtml(activity.id)}"
            data-unit-id="${escapeHtml(unit.id)}"
            data-option-id="${escapeHtml(option.id)}"
          >×</button>
        </div>
      `).join("")}
      <button
        class="button button--secondary button--small"
        type="button"
        data-action="add-option"
        data-activity-id="${escapeHtml(activity.id)}"
        data-unit-id="${escapeHtml(unit.id)}"
        style="margin-top:.55rem"
      >Adicionar alternativa</button>
    </div>

    ${renderFeedbackFields(activity, unit)}
  `;
}

function renderMemoryUnit(activity, unit) {
  return `
    <div class="field">
      <label>Instruções</label>
      <textarea
        data-unit-value
        data-activity-id="${escapeHtml(activity.id)}"
        data-unit-id="${escapeHtml(unit.id)}"
        data-unit-path="content.instructions"
      >${escapeHtml(unit.content.instructions)}</textarea>
    </div>

    <div style="margin-top:.75rem">
      <strong>Pares</strong>
      ${unit.content.pairs.map((pair) => `
        <div class="grid grid--2" style="margin-top:.55rem">
          <input
            data-pair-field="left"
            data-activity-id="${escapeHtml(activity.id)}"
            data-unit-id="${escapeHtml(unit.id)}"
            data-pair-id="${escapeHtml(pair.id)}"
            value="${escapeHtml(pair.left)}"
            placeholder="Lado A"
          >
          <div class="toolbar">
            <input
              data-pair-field="right"
              data-activity-id="${escapeHtml(activity.id)}"
              data-unit-id="${escapeHtml(unit.id)}"
              data-pair-id="${escapeHtml(pair.id)}"
              value="${escapeHtml(pair.right)}"
              placeholder="Lado B"
            >
            <button
              class="button button--danger button--small"
              type="button"
              data-action="remove-pair"
              data-activity-id="${escapeHtml(activity.id)}"
              data-unit-id="${escapeHtml(unit.id)}"
              data-pair-id="${escapeHtml(pair.id)}"
            >×</button>
          </div>
        </div>
      `).join("")}
      <button
        class="button button--secondary button--small"
        type="button"
        data-action="add-pair"
        data-activity-id="${escapeHtml(activity.id)}"
        data-unit-id="${escapeHtml(unit.id)}"
        style="margin-top:.55rem"
      >Adicionar par</button>
    </div>

    ${renderFeedbackFields(activity, unit)}
  `;
}

function renderSequenceUnit(activity, unit) {
  return `
    <div class="field">
      <label>Enunciado</label>
      <textarea
        data-unit-value
        data-activity-id="${escapeHtml(activity.id)}"
        data-unit-id="${escapeHtml(unit.id)}"
        data-unit-path="content.prompt"
      >${escapeHtml(unit.content.prompt)}</textarea>
    </div>

    <div style="margin-top:.75rem">
      <strong>Itens e ordem correta</strong>
      ${unit.content.items.map((item) => {
        const order = unit.content.correctOrder.indexOf(item.id);
        return `
          <div class="repeat-row">
            <div class="grid grid--2">
              <input
                data-sequence-text
                data-activity-id="${escapeHtml(activity.id)}"
                data-unit-id="${escapeHtml(unit.id)}"
                data-item-id="${escapeHtml(item.id)}"
                value="${escapeHtml(item.text)}"
              >
              <input
                type="number"
                min="1"
                max="${unit.content.items.length}"
                data-sequence-order
                data-activity-id="${escapeHtml(activity.id)}"
                data-unit-id="${escapeHtml(unit.id)}"
                data-item-id="${escapeHtml(item.id)}"
                value="${order >= 0 ? order + 1 : ""}"
                aria-label="Posição correta"
              >
            </div>
            <button
              class="button button--danger button--small"
              type="button"
              data-action="remove-sequence-item"
              data-activity-id="${escapeHtml(activity.id)}"
              data-unit-id="${escapeHtml(unit.id)}"
              data-item-id="${escapeHtml(item.id)}"
            >×</button>
          </div>
        `;
      }).join("")}
      <button
        class="button button--secondary button--small"
        type="button"
        data-action="add-sequence-item"
        data-activity-id="${escapeHtml(activity.id)}"
        data-unit-id="${escapeHtml(unit.id)}"
        style="margin-top:.55rem"
      >Adicionar item</button>
    </div>

    ${renderFeedbackFields(activity, unit)}
  `;
}

function renderDragDropUnit(activity, unit) {
  return `
    <div class="field">
      <label>Enunciado</label>
      <textarea
        data-unit-value
        data-activity-id="${escapeHtml(activity.id)}"
        data-unit-id="${escapeHtml(unit.id)}"
        data-unit-path="content.prompt"
      >${escapeHtml(unit.content.prompt)}</textarea>
    </div>

    <div class="grid grid--2" style="margin-top:.75rem">
      <div>
        <strong>Zonas</strong>
        ${unit.content.zones.map((zone) => `
          <div class="repeat-row">
            <input
              data-zone-label
              data-activity-id="${escapeHtml(activity.id)}"
              data-unit-id="${escapeHtml(unit.id)}"
              data-zone-id="${escapeHtml(zone.id)}"
              value="${escapeHtml(zone.label)}"
            >
            <button
              class="button button--danger button--small"
              type="button"
              data-action="remove-zone"
              data-activity-id="${escapeHtml(activity.id)}"
              data-unit-id="${escapeHtml(unit.id)}"
              data-zone-id="${escapeHtml(zone.id)}"
            >×</button>
          </div>
        `).join("")}
        <button
          class="button button--secondary button--small"
          type="button"
          data-action="add-zone"
          data-activity-id="${escapeHtml(activity.id)}"
          data-unit-id="${escapeHtml(unit.id)}"
          style="margin-top:.55rem"
        >Adicionar zona</button>
      </div>

      <div>
        <strong>Itens e destino correto</strong>
        ${unit.content.items.map((item) => `
          <div class="repeat-row">
            <div class="grid grid--2">
              <input
                data-drag-item-text
                data-activity-id="${escapeHtml(activity.id)}"
                data-unit-id="${escapeHtml(unit.id)}"
                data-item-id="${escapeHtml(item.id)}"
                value="${escapeHtml(item.text)}"
              >
              <select
                data-drag-item-zone
                data-activity-id="${escapeHtml(activity.id)}"
                data-unit-id="${escapeHtml(unit.id)}"
                data-item-id="${escapeHtml(item.id)}"
              >
                ${unit.content.zones.map((zone) => `
                  <option
                    value="${escapeHtml(zone.id)}"
                    ${
                      unit.content.expectedPlacements[item.id] === zone.id
                        ? "selected"
                        : ""
                    }
                  >${escapeHtml(zone.label || zone.id)}</option>
                `).join("")}
              </select>
            </div>
            <button
              class="button button--danger button--small"
              type="button"
              data-action="remove-drag-item"
              data-activity-id="${escapeHtml(activity.id)}"
              data-unit-id="${escapeHtml(unit.id)}"
              data-item-id="${escapeHtml(item.id)}"
            >×</button>
          </div>
        `).join("")}
        <button
          class="button button--secondary button--small"
          type="button"
          data-action="add-drag-item"
          data-activity-id="${escapeHtml(activity.id)}"
          data-unit-id="${escapeHtml(unit.id)}"
          style="margin-top:.55rem"
        >Adicionar item</button>
      </div>
    </div>

    ${renderFeedbackFields(activity, unit)}
  `;
}

function renderSceneUnit(activity, unit) {
  return `
    <div class="grid grid--2">
      <div class="field">
        <label>Título apresentado</label>
        <input
          data-unit-value
          data-activity-id="${escapeHtml(activity.id)}"
          data-unit-id="${escapeHtml(unit.id)}"
          data-unit-path="content.title"
          value="${escapeHtml(unit.content.title)}"
        >
      </div>
      <div class="field">
        <label>Texto do botão</label>
        <input
          data-unit-value
          data-activity-id="${escapeHtml(activity.id)}"
          data-unit-id="${escapeHtml(unit.id)}"
          data-unit-path="content.continueLabel"
          value="${escapeHtml(unit.content.continueLabel)}"
        >
      </div>
      <div class="field field--span-2">
        <label>Texto da cena</label>
        <textarea
          data-unit-value
          data-activity-id="${escapeHtml(activity.id)}"
          data-unit-id="${escapeHtml(unit.id)}"
          data-unit-path="content.body"
        >${escapeHtml(unit.content.body)}</textarea>
      </div>
      <div class="field field--span-2">
        <label>URL de mídia (opcional)</label>
        <input
          type="url"
          data-unit-value
          data-activity-id="${escapeHtml(activity.id)}"
          data-unit-id="${escapeHtml(unit.id)}"
          data-unit-path="content.mediaUrl"
          value="${escapeHtml(unit.content.mediaUrl ?? "")}"
          placeholder="https://..."
        >
        <small>O runtime aceita imagem remota; a cena continua funcional sem mídia.</small>
      </div>
    </div>
  `;
}

function renderFeedbackFields(activity, unit) {
  return `
    <div class="grid grid--2" style="margin-top:.75rem">
      <div class="field">
        <label>Feedback de acerto</label>
        <input
          data-unit-value
          data-activity-id="${escapeHtml(activity.id)}"
          data-unit-id="${escapeHtml(unit.id)}"
          data-unit-path="content.feedback.correct"
          value="${escapeHtml(unit.content.feedback?.correct)}"
        >
      </div>
      <div class="field">
        <label>Feedback de erro</label>
        <input
          data-unit-value
          data-activity-id="${escapeHtml(activity.id)}"
          data-unit-id="${escapeHtml(unit.id)}"
          data-unit-path="content.feedback.incorrect"
          value="${escapeHtml(unit.content.feedback?.incorrect)}"
        >
      </div>
    </div>
  `;
}

function renderUnit(activity, unit, index) {
  let editor = "";

  if (unit.type === "question") {
    editor = renderQuizUnit(activity, unit);
  } else if (unit.type === "memory-board") {
    editor = renderMemoryUnit(activity, unit);
  } else if (unit.type === "sequence") {
    editor = renderSequenceUnit(activity, unit);
  } else if (unit.type === "placement") {
    editor = renderDragDropUnit(activity, unit);
  } else if (unit.type === "scene-content") {
    editor = renderSceneUnit(activity, unit);
  }

  return `
    <article class="panel unit-card ${
      unit.type === "scene-content" ? "unit-card--scene" : ""
    }">
      <div class="panel__header">
        <div>
          <div class="activity-card__title">
            <strong>Unidade ${index + 1}</strong>
            <span class="badge">${escapeHtml(unit.type)}</span>
          </div>
          <small>${escapeHtml(unit.id)}</small>
        </div>
        ${
          activity.templateId === "scene"
            ? ""
            : `
              <button
                class="button button--danger button--small"
                type="button"
                data-action="remove-unit"
                data-activity-id="${escapeHtml(activity.id)}"
                data-unit-id="${escapeHtml(unit.id)}"
              >Remover unidade</button>
            `
        }
      </div>

      <div class="field">
        <label>Nome da unidade</label>
        <input
          data-unit-value
          data-activity-id="${escapeHtml(activity.id)}"
          data-unit-id="${escapeHtml(unit.id)}"
          data-unit-path="name"
          value="${escapeHtml(unit.name)}"
        >
      </div>

      <details style="margin-top:.75rem">
        <summary>
          <strong>Mecânicas compostas</strong>
          <span class="helper">
            ${unit.mechanics.map((mechanic) => mechanic.role).join(" · ")}
          </span>
        </summary>
        <div class="toolbar" style="margin-top:.65rem">
          ${unit.mechanics.map((mechanic) => `
            <span class="badge">
              ${escapeHtml(mechanic.role)} → ${escapeHtml(mechanic.pluginId)}
            </span>
          `).join("")}
        </div>
      </details>

      <div style="margin-top:.9rem">${editor}</div>
      ${renderMappings(activity, unit)}
    </article>
  `;
}

function renderActivities() {
  const target = $("#activities");
  const openActivityIds = new Set(
    [...target.querySelectorAll("details[open][data-activity-details]")]
      .map((details) => details.dataset.activityDetails),
  );

  target.innerHTML = state.document.activities
    .map((activity, index) => {
      const template = activityTemplateRegistry.get(
        activity.templateId,
      );
      const occurrenceCount =
        state.document.experienceFlow.nodes.filter(
          (node) => node.activityId === activity.id,
        ).length;
      const isOpen = openActivityIds.has(activity.id);

      return `
        <details
          class="card activity-card"
          id="activity-${escapeHtml(activity.id)}"
          data-activity-details="${escapeHtml(activity.id)}"
          ${isOpen ? "open" : ""}
        >
          <summary>
            <span class="activity-card__summary-main">
              <span class="activity-index ${
                activity.kind === "scene"
                  ? "activity-index--scene"
                  : ""
              }">${index + 1}</span>
              <span>
                <strong>${escapeHtml(activity.name)}</strong>
                <small>${escapeHtml(activity.id)}</small>
              </span>
            </span>
            <span class="activity-card__summary-meta">
              <span class="badge ${
                activity.kind === "scene"
                  ? ""
                  : "badge--purple"
              }">${escapeHtml(template.name)}</span>
              <span class="flow-flag">
                ${occurrenceCount} ocorrência(s) no fluxo
              </span>
            </span>
          </summary>

          <div class="activity-card__content">
            <div class="grid ${
              activity.kind === "scene" ? "grid--2" : "grid--3"
            }">
              <div class="field">
                <label>Nome no catálogo</label>
                <input
                  data-activity-value
                  data-activity-id="${escapeHtml(activity.id)}"
                  data-activity-path="name"
                  value="${escapeHtml(activity.name)}"
                >
              </div>
              ${
                activity.kind === "scene"
                  ? `
                    <div class="field">
                      <label>Tipo</label>
                      <input value="Cena narrativa / informativa" readonly>
                    </div>
                  `
                  : `
                    <div class="field">
                      <label>Máximo de tentativas</label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        data-activity-value
                        data-number
                        data-activity-id="${escapeHtml(activity.id)}"
                        data-activity-path="configuration.maximumAttempts"
                        value="${escapeHtml(activity.configuration.maximumAttempts)}"
                      >
                    </div>
                    <div class="field">
                      <label>Pontos por acerto</label>
                      <input
                        type="number"
                        step="1"
                        data-activity-value
                        data-number
                        data-activity-id="${escapeHtml(activity.id)}"
                        data-activity-path="configuration.correctPoints"
                        value="${escapeHtml(activity.configuration.correctPoints)}"
                      >
                    </div>
                  `
              }
            </div>

            ${
              activity.kind === "scene"
                ? ""
                : `
                  <label style="display:flex;gap:.5rem;align-items:center;margin-top:.75rem">
                    <input
                      type="checkbox"
                      style="width:auto"
                      data-activity-boolean
                      data-activity-id="${escapeHtml(activity.id)}"
                      data-activity-path="configuration.retryOnIncorrect"
                      ${activity.configuration.retryOnIncorrect ? "checked" : ""}
                    >
                    Permitir nova tentativa
                  </label>
                `
            }

            <div class="panel" style="margin-top:1rem">
              <strong>Eventos de saída declarados pelo template</strong>
              <div class="toolbar" style="margin-top:.55rem">
                ${template.flowEvents.map((event) => `
                  <span class="badge" title="${escapeHtml(event.description)}">
                    ${escapeHtml(event.type)}
                  </span>
                `).join("")}
              </div>
            </div>

            <div class="stack" style="margin-top:1rem">
              ${activity.interactionUnits
                .map((unit, unitIndex) =>
                  renderUnit(activity, unit, unitIndex),
                )
                .join("")}
            </div>

            <div class="activity-actions">
              ${
                activity.kind === "scene"
                  ? ""
                  : `
                    <button
                      class="button button--secondary button--small"
                      type="button"
                      data-action="add-unit"
                      data-activity-id="${escapeHtml(activity.id)}"
                    >Adicionar unidade</button>
                  `
              }
              <button
                class="button button--danger button--small"
                type="button"
                data-action="remove-activity"
                data-activity-id="${escapeHtml(activity.id)}"
              >Remover jogo ou cena</button>
            </div>
          </div>
        </details>
      `;
    })
    .join("");
}

function renderPreview() {
  $("#json-preview").textContent = JSON.stringify(
    state.document,
    null,
    2,
  );
}

function renderAll() {
  setStaticFields();
  renderObjectives();
  renderActivities();
  flowEditor?.render(state.document);
  renderPreview();
  $("#workspace-title").textContent =
    state.document.game.title || "Experiência sem título";
}

function validateGame() {
  const result = GameDefinition.validate(state.document, {
    mechanicPluginRegistry,
    activityTemplateRegistry,
  });

  const status = $("#validation-status");
  status.className = `status ${
    result.isValid
      ? result.warnings.length
        ? "status--warning"
        : "status--success"
      : "status--error"
  }`;

  status.textContent = result.isValid
    ? result.warnings.length
      ? `Definição válida com ${result.warnings.length} aviso(s).`
      : "Definição válida e pronta para o runtime."
    : `${result.errors.length} erro(s) impedem a execução.`;

  $("#validation-issues").innerHTML = result.issues.length
    ? result.issues
        .map((issue) => `
          <div class="issue issue--${escapeHtml(issue.severity)}">
            <strong>${escapeHtml(issue.message)}</strong>
            <small style="display:block">
              ${escapeHtml(issue.path)} · ${escapeHtml(issue.code)}
            </small>
          </div>
        `)
        .join("")
    : "";

  return result;
}

function updateSequenceOrder(unit, itemId, requestedPosition) {
  const ids = unit.content.items.map((item) => item.id);
  const without = unit.content.correctOrder.filter((id) => id !== itemId);
  const position = Math.max(
    0,
    Math.min(without.length, Number(requestedPosition) - 1),
  );
  without.splice(position, 0, itemId);

  for (const id of ids) {
    if (!without.includes(id)) without.push(id);
  }

  unit.content.correctOrder = without;
}

function mutateUnit(activityId, unitId, callback, reason = "change") {
  state.mutate((document) => {
    const activity = document.activities.find(
      (candidate) => candidate.id === activityId,
    );
    const unit = activity.interactionUnits.find(
      (candidate) => candidate.id === unitId,
    );
    callback(unit, activity, document);
  }, reason);
}

function handleInput(target) {
  if (target.dataset.path) {
    state.mutate((document) => {
      setByPath(document, target.dataset.path, target.value);
    });
    return;
  }

  if (target.dataset.objectiveId && target.dataset.objectiveField) {
    state.mutate((document) => {
      const objective = document.learningObjectives.find(
        (candidate) => candidate.id === target.dataset.objectiveId,
      );

      if (target.dataset.objectiveField === "minimum") {
        objective.successCriteria[0].value = Number(target.value);
      } else {
        objective[target.dataset.objectiveField] = target.value;
      }
    });
    return;
  }

  if (target.hasAttribute("data-activity-value")) {
    state.mutate((document) => {
      const activity = document.activities.find(
        (candidate) => candidate.id === target.dataset.activityId,
      );
      setByPath(
        activity,
        target.dataset.activityPath,
        target.hasAttribute("data-number")
          ? Number(target.value)
          : target.value,
      );
    });
    return;
  }

  if (target.hasAttribute("data-unit-value")) {
    mutateUnit(
      target.dataset.activityId,
      target.dataset.unitId,
      (unit) => {
        setByPath(unit, target.dataset.unitPath, target.value);
      },
    );
    return;
  }

  if (target.dataset.optionText !== undefined) {
    mutateUnit(
      target.dataset.activityId,
      target.dataset.unitId,
      (unit) => {
        unit.content.options.find(
          (option) => option.id === target.dataset.optionId,
        ).text = target.value;
      },
    );
    return;
  }

  if (target.dataset.pairField) {
    mutateUnit(
      target.dataset.activityId,
      target.dataset.unitId,
      (unit) => {
        unit.content.pairs.find(
          (pair) => pair.id === target.dataset.pairId,
        )[target.dataset.pairField] = target.value;
      },
    );
    return;
  }

  if (target.dataset.sequenceText !== undefined) {
    mutateUnit(
      target.dataset.activityId,
      target.dataset.unitId,
      (unit) => {
        unit.content.items.find(
          (item) => item.id === target.dataset.itemId,
        ).text = target.value;
      },
    );
    return;
  }

  if (target.dataset.sequenceOrder !== undefined) {
    mutateUnit(
      target.dataset.activityId,
      target.dataset.unitId,
      (unit) =>
        updateSequenceOrder(
          unit,
          target.dataset.itemId,
          target.value,
        ),
      "structural",
    );
    return;
  }

  if (target.dataset.zoneLabel !== undefined) {
    mutateUnit(
      target.dataset.activityId,
      target.dataset.unitId,
      (unit) => {
        unit.content.zones.find(
          (zone) => zone.id === target.dataset.zoneId,
        ).label = target.value;
      },
    );
    return;
  }

  if (target.dataset.dragItemText !== undefined) {
    mutateUnit(
      target.dataset.activityId,
      target.dataset.unitId,
      (unit) => {
        unit.content.items.find(
          (item) => item.id === target.dataset.itemId,
        ).text = target.value;
      },
    );
    return;
  }
}

function handleChange(target) {
  if (target.hasAttribute("data-activity-boolean")) {
    state.mutate((document) => {
      const activity = document.activities.find(
        (candidate) => candidate.id === target.dataset.activityId,
      );
      setByPath(
        activity,
        target.dataset.activityPath,
        target.checked,
      );
    });
    return;
  }

  if (target.hasAttribute("data-correct-option")) {
    mutateUnit(
      target.dataset.activityId,
      target.dataset.unitId,
      (unit) => {
        unit.content.correctOptionId = target.value;
      },
    );
    return;
  }

  if (target.hasAttribute("data-drag-item-zone")) {
    mutateUnit(
      target.dataset.activityId,
      target.dataset.unitId,
      (unit) => {
        unit.content.expectedPlacements[target.dataset.itemId] =
          target.value;
      },
    );
    return;
  }

  if (target.dataset.definitionId && target.dataset.definitionField) {
    const field = target.dataset.definitionField;
    const updates = {};

    if (field === "source") {
      const [mechanicId, eventType] = target.value.split("::");
      updates.mechanicId = mechanicId;
      updates.eventType = eventType;
    } else if (["weight", "minimum"].includes(field)) {
      updates[field] = Number(target.value);
    } else {
      updates[field] = target.value;
    }

    state.updateLearningEventDefinition(
      target.dataset.definitionId,
      updates,
    );
  }
}

function handleAction(button) {
  const action = button.dataset.action;

  switch (action) {
    case "remove-objective":
      state.removeObjective(button.dataset.objectiveId);
      break;
    case "move-activity-up":
      state.moveActivity(button.dataset.activityId, "up");
      break;
    case "move-activity-down":
      state.moveActivity(button.dataset.activityId, "down");
      break;
    case "remove-activity":
      {
        const activity = findActivity(button.dataset.activityId);
        const occurrenceCount =
          state.document.experienceFlow.nodes.filter(
            (node) => node.activityId === button.dataset.activityId,
          ).length;
        if (
          !confirm(
            `Remover “${activity?.name}”? ${occurrenceCount} nó(s) e suas transições também serão removidos do fluxo.`,
          )
        ) {
          break;
        }
      }
      state.removeActivity(button.dataset.activityId);
      break;
    case "add-unit":
      state.addInteractionUnit(button.dataset.activityId);
      break;
    case "remove-unit":
      state.removeInteractionUnit(
        button.dataset.activityId,
        button.dataset.unitId,
      );
      break;
    case "add-definition": {
      const [mechanicId, eventType] =
        button.dataset.defaultSource.split("::");
      state.addLearningEventDefinition({
        activityId: button.dataset.activityId,
        interactionUnitId: button.dataset.unitId,
        objectiveId: state.document.learningObjectives[0].id,
        mechanicId,
        eventType,
      });
      break;
    }
    case "remove-definition":
      state.removeLearningEventDefinition(
        button.dataset.definitionId,
      );
      break;
    case "add-option":
      mutateUnit(
        button.dataset.activityId,
        button.dataset.unitId,
        (unit) => {
          unit.content.options.push({
            id: createId("option"),
            text: "",
          });
        },
        "structural",
      );
      break;
    case "remove-option":
      mutateUnit(
        button.dataset.activityId,
        button.dataset.unitId,
        (unit) => {
          if (unit.content.options.length <= 2) {
            throw new Error(
              "Uma questão precisa de ao menos duas alternativas.",
            );
          }
          unit.content.options = unit.content.options.filter(
            (option) => option.id !== button.dataset.optionId,
          );
          if (unit.content.correctOptionId === button.dataset.optionId) {
            unit.content.correctOptionId = unit.content.options[0].id;
          }
        },
        "structural",
      );
      break;
    case "add-pair":
      mutateUnit(
        button.dataset.activityId,
        button.dataset.unitId,
        (unit) => {
          unit.content.pairs.push({
            id: createId("pair"),
            left: "",
            right: "",
          });
        },
        "structural",
      );
      break;
    case "remove-pair":
      mutateUnit(
        button.dataset.activityId,
        button.dataset.unitId,
        (unit) => {
          if (unit.content.pairs.length <= 1) {
            throw new Error("O tabuleiro precisa de ao menos um par.");
          }
          unit.content.pairs = unit.content.pairs.filter(
            (pair) => pair.id !== button.dataset.pairId,
          );
        },
        "structural",
      );
      break;
    case "add-sequence-item":
      mutateUnit(
        button.dataset.activityId,
        button.dataset.unitId,
        (unit) => {
          const item = {
            id: createId("sequence-item"),
            text: "",
          };
          unit.content.items.push(item);
          unit.content.correctOrder.push(item.id);
        },
        "structural",
      );
      break;
    case "remove-sequence-item":
      mutateUnit(
        button.dataset.activityId,
        button.dataset.unitId,
        (unit) => {
          if (unit.content.items.length <= 2) {
            throw new Error("A sequência precisa de ao menos dois itens.");
          }
          unit.content.items = unit.content.items.filter(
            (item) => item.id !== button.dataset.itemId,
          );
          unit.content.correctOrder =
            unit.content.correctOrder.filter(
              (id) => id !== button.dataset.itemId,
            );
        },
        "structural",
      );
      break;
    case "add-zone":
      mutateUnit(
        button.dataset.activityId,
        button.dataset.unitId,
        (unit) => {
          const zone = {
            id: createId("zone"),
            label: "",
          };
          unit.content.zones.push(zone);
        },
        "structural",
      );
      break;
    case "remove-zone":
      mutateUnit(
        button.dataset.activityId,
        button.dataset.unitId,
        (unit) => {
          if (unit.content.zones.length <= 1) {
            throw new Error("O encaixe precisa de ao menos uma zona.");
          }
          const zoneId = button.dataset.zoneId;
          unit.content.zones = unit.content.zones.filter(
            (zone) => zone.id !== zoneId,
          );
          const fallback = unit.content.zones[0].id;
          for (const item of unit.content.items) {
            if (unit.content.expectedPlacements[item.id] === zoneId) {
              unit.content.expectedPlacements[item.id] = fallback;
            }
          }
        },
        "structural",
      );
      break;
    case "add-drag-item":
      mutateUnit(
        button.dataset.activityId,
        button.dataset.unitId,
        (unit) => {
          const item = {
            id: createId("drag-item"),
            text: "",
          };
          unit.content.items.push(item);
          unit.content.expectedPlacements[item.id] =
            unit.content.zones[0]?.id ?? "";
        },
        "structural",
      );
      break;
    case "remove-drag-item":
      mutateUnit(
        button.dataset.activityId,
        button.dataset.unitId,
        (unit) => {
          if (unit.content.items.length <= 1) {
            throw new Error("O encaixe precisa de ao menos um item.");
          }
          unit.content.items = unit.content.items.filter(
            (item) => item.id !== button.dataset.itemId,
          );
          delete unit.content.expectedPlacements[
            button.dataset.itemId
          ];
        },
        "structural",
      );
      break;
    default:
      return;
  }
}

async function bootstrap() {
  const stored = loadJson(STORAGE_KEYS.authoringDraft);
  const initial =
    stored ?? await loadJsonFile("./examples/game-empty.json");

  state = new AuthoringState({
    document: initial,
    templateRegistry: activityTemplateRegistry,
  });

  flowEditor = new ExperienceFlowEditor({
    state,
    templateRegistry: activityTemplateRegistry,
    container: $("#flow-network"),
  });

  state.subscribe((documentData, reason) => {
    saveJson(STORAGE_KEYS.authoringDraft, documentData);
    $("#autosave-status").textContent =
      `Rascunho salvo às ${new Date().toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })}.`;
    $("#workspace-title").textContent =
      documentData.game.title || "Experiência sem título";

    if (reason === "structural" || reason === "replace") {
      renderAll();
    } else if (reason === "flow-structural") {
      renderActivities();
      flowEditor.render(documentData);
      renderPreview();
    } else if (reason === "flow-position") {
      renderPreview();
    } else {
      flowEditor.render(documentData);
      renderPreview();
    }

    validateGame();
  });

  document.addEventListener("input", (event) => {
    try {
      handleInput(event.target);
    } catch (error) {
      alert(error.message);
    }
  });

  document.addEventListener("change", (event) => {
    try {
      handleChange(event.target);
    } catch (error) {
      alert(error.message);
    }
  });

  document.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    try {
      handleAction(button);
    } catch (error) {
      alert(error.message);
    }
  });

  $("#add-objective").addEventListener("click", () => {
    state.addObjective();
  });

  $("#add-activity").addEventListener("click", () => {
    const activityId =
      state.addActivity($("#activity-template").value);
    requestAnimationFrame(() => {
      const details = document.querySelector(
        `[data-activity-details="${CSS.escape(activityId)}"]`,
      );
      if (details) {
        details.open = true;
        details.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }
    });
  });

  $("#validate-game").addEventListener("click", validateGame);

  $("#load-example").addEventListener("click", async () => {
    try {
      const paths = {
        software:
          "./examples/game-mixed-software-maintenance.json",
        biology:
          "./examples/game-biology-cell.json",
      };
      const example = await loadJsonFile(
        paths[$("#example-select").value],
      );
      GameDefinition.fromJSON(example, {
        mechanicPluginRegistry,
        activityTemplateRegistry,
      });
      state.replace(example);
    } catch (error) {
      alert(error.message);
    }
  });

  $("#new-game").addEventListener("click", async () => {
    if (!confirm("Substituir o rascunho atual por um jogo vazio?")) return;
    state.replace(
      await loadJsonFile("./examples/game-empty.json"),
    );
  });

  $("#import-game").addEventListener("change", async (event) => {
    const [file] = event.target.files;
    if (!file) return;

    try {
      const data = JSON.parse(await file.text());
      GameDefinition.fromJSON(data, {
        mechanicPluginRegistry,
        activityTemplateRegistry,
      });
      state.replace(data);
    } catch (error) {
      alert(error.message);
    } finally {
      event.target.value = "";
    }
  });

  $("#export-game").addEventListener("click", () => {
    const result = validateGame();
    if (!result.isValid) return;

    downloadJson(
      `${state.document.game.id}.game-definition.json`,
      state.document,
    );
  });

  const activateTab = (tabName) => {
    document.querySelectorAll("[data-tab-target]").forEach(
      (button) => {
        const active = button.dataset.tabTarget === tabName;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-selected", String(active));
      },
    );
    document.querySelectorAll("[data-tab-panel]").forEach(
      (panel) => {
        const active = panel.dataset.tabPanel === tabName;
        panel.hidden = !active;
        panel.classList.toggle("is-active", active);
      },
    );
    if (tabName === "flow") {
      requestAnimationFrame(() => flowEditor.focus());
    }
  };

  document.querySelectorAll("[data-tab-target]").forEach(
    (button) => {
      button.addEventListener("click", () => {
        activateTab(button.dataset.tabTarget);
      });
    },
  );

  renderAll();
  validateGame();
}

bootstrap().catch((error) => {
  document.body.innerHTML = `
    <main style="padding:2rem">
      <div class="status status--error">
        Falha ao iniciar a autoria: ${escapeHtml(error.message)}
      </div>
    </main>
  `;
});
