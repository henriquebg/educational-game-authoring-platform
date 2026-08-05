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
  GameRuntimeSession,
} from "./game-runtime-session.js";
import {
  STORAGE_KEYS,
  loadJson,
  saveJson,
} from "../shared/storage.js";
import {
  JsonSessionRepository,
} from "../shared/repositories/json-session-repository.js";
import {
  downloadJson,
  escapeHtml,
  formatPercent,
} from "../shared/utils.js";

const mechanicPluginRegistry =
  createDefaultMechanicPluginRegistry();
const activityTemplateRegistry =
  createDefaultActivityTemplateRegistry();
const sessionRepository = new JsonSessionRepository({
  storageKey: STORAGE_KEYS.importedSessions,
});

const $ = (selector) => document.querySelector(selector);

let gameData = null;
let game = null;
let runtime = null;
let selectedDragItemId = null;

function setLoadStatus(message, type = "warning") {
  const element = $("#load-status");
  element.className = `status status--${type}`;
  element.textContent = message;
}

async function loadUrl(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Não foi possível carregar ${url}.`);
  return response.json();
}

function loadGame(data, source) {
  game = GameDefinition.fromJSON(data, {
    mechanicPluginRegistry,
    activityTemplateRegistry,
  });
  gameData = structuredClone(data);
  saveJson(STORAGE_KEYS.lastGame, gameData);

  $("#overview-title").textContent = game.game.title;
  $("#overview-description").textContent =
    game.game.description ?? "";
  const nodeLabels = new Map(
    game.experienceFlow.nodes.map((node) => {
      const activity = game.findActivity(node.activityId);
      return [
        node.id,
        node.label || activity?.name || node.id,
      ];
    }),
  );
  $("#overview-flow").innerHTML = `
    <div class="runtime-flow__summary">
      <span><strong>${game.experienceFlow.nodes.length}</strong> nós possíveis</span>
      <span><strong>${game.experienceFlow.transitions.length}</strong> transições por evento</span>
    </div>
    <div class="runtime-route-list">
      ${game.experienceFlow.transitions.map((transition) => `
        <div class="runtime-route">
          <span>${escapeHtml(nodeLabels.get(transition.fromNodeId))}</span>
          <code>${escapeHtml(transition.trigger.eventType)}</code>
          <span>${escapeHtml(nodeLabels.get(transition.toNodeId))}</span>
        </div>
      `).join("")}
    </div>
  `;

  $("#game-overview").hidden = false;
  $("#play-section").hidden = true;
  $("#completion-section").hidden = true;
  renderEvents([]);
  setLoadStatus(
    `${game.game.title} carregado (${source}).`,
    "success",
  );
}

function playerData() {
  return {
    id: $("#player-id").value,
    displayName: $("#player-name").value,
    groupId: $("#group-id").value,
    groupName: $("#group-name").value,
  };
}

function startGame() {
  runtime = new GameRuntimeSession({
    gameDefinition: gameData,
    mechanicPluginRegistry,
    activityTemplateRegistry,
    player: playerData(),
  });

  runtime.start();

  $("#game-overview").hidden = true;
  $("#completion-section").hidden = true;
  $("#play-section").hidden = false;
  render();
}

function dispatch(action, payload = {}) {
  runtime.dispatch(action, payload);
  render();
}

function render() {
  const state = runtime.getState();
  const session = runtime.toJSON();

  renderEvents(session.events);
  $("#event-count").textContent =
    `${session.events.length} evento(s) registrado(s)`;

  if (state.sessionStatus === "completed"
      || state.sessionStatus === "abandoned") {
    showCompletion(session);
    return;
  }

  const visitedCount = state.visitedFlowNodeIds.length;
  const possibleNodes = game.experienceFlow.nodes.length;
  const progress = Math.min(
    1,
    visitedCount / Math.max(1, possibleNodes),
  );

  $("#activity-progress").style.width = `${progress * 100}%`;
  $("#activity-progress-text").textContent =
    `Etapa ${visitedCount} · ${possibleNodes} nó(s) possíveis no fluxo`;
  $("#session-score").textContent = `${state.score} pontos`;
  $("#session-player").textContent =
    `${state.player.displayName} · ${state.player.id}`;
  $("#activity-type").textContent = state.activity.templateId;
  $("#activity-name").textContent =
    state.flowNode?.label || state.activity.name;

  const target = $("#activity-runtime");

  switch (state.activity.templateId) {
    case "scene":
      target.innerHTML = renderScene(state.activityState);
      break;
    case "quiz":
      target.innerHTML = renderQuiz(state.activityState);
      break;
    case "memory":
      target.innerHTML = renderMemory(state.activityState);
      break;
    case "sequencing":
      target.innerHTML = renderSequencing(state.activityState);
      break;
    case "drag-drop":
      target.innerHTML = renderDragDrop(state.activityState);
      installDragDropHandlers();
      break;
    default:
      target.innerHTML =
        '<div class="status status--error">Atividade não suportada.</div>';
  }
}

function feedbackBlock(state) {
  const message =
    state.feedback ?? "Realize a interação para continuar.";
  const correct = message.toLowerCase().includes("corret");

  return `
    <div class="status runtime-feedback ${
      state.feedback
        ? correct
          ? "status--success"
          : "status--warning"
        : "status--warning"
    }">
      ${escapeHtml(message)}
    </div>
  `;
}

function safeMediaUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value, window.location.href);
    return ["http:", "https:"].includes(url.protocol)
      ? url.href
      : "";
  } catch {
    return "";
  }
}

function renderScene(state) {
  const mediaUrl = safeMediaUrl(state.unit.mediaUrl);
  return `
    <article class="scene-panel">
      ${
        mediaUrl
          ? `
            <img
              class="scene-panel__media"
              src="${escapeHtml(mediaUrl)}"
              alt=""
            >
          `
          : ""
      }
      <div class="scene-panel__content">
        <span class="badge">Cena</span>
        <h3>${escapeHtml(state.unit.title)}</h3>
        <p>${escapeHtml(state.unit.body).replaceAll("\n", "<br>")}</p>
        <div class="runtime-actions">
          <button
            class="button"
            type="button"
            data-runtime-action="scene-continue"
          >${escapeHtml(state.unit.continueLabel)}</button>
        </div>
      </div>
    </article>
  `;
}

function renderQuiz(state) {
  return `
    <div class="panel">
      <div class="grid grid--2">
        <div>
          <small>Questão ${state.position} de ${state.total}</small>
          <h3>${escapeHtml(state.unit.prompt)}</h3>
        </div>
        <div style="text-align:right">
          <small>Tentativa ${Math.min(
            state.attempt + 1,
            state.maximumAttempts,
          )} de ${state.maximumAttempts}</small>
        </div>
      </div>

      <div class="option-grid">
        ${state.unit.options.map((option) => `
          <button
            class="option-button ${
              state.selectedOptionId === option.id
                ? "is-selected"
                : ""
            }"
            type="button"
            data-runtime-action="quiz-select"
            data-option-id="${escapeHtml(option.id)}"
            ${state.phase !== "active" ? "disabled" : ""}
          >${escapeHtml(option.text)}</button>
        `).join("")}
      </div>

      ${feedbackBlock(state)}

      <div class="runtime-actions">
        ${
          state.phase === "active"
            ? `
              <button
                class="button"
                type="button"
                data-runtime-action="quiz-submit"
              >Confirmar resposta</button>
            `
            : `
              <button
                class="button"
                type="button"
                data-runtime-action="next"
              >Continuar</button>
            `
        }
      </div>
    </div>
  `;
}

function renderMemory(state) {
  return `
    <div class="panel">
      <div class="grid grid--2">
        <div>
          <h3>${escapeHtml(state.unit.name)}</h3>
          <p>${escapeHtml(state.unit.instructions)}</p>
        </div>
        <div style="text-align:right">
          <strong>${state.matchedPairs}/${state.totalPairs} pares</strong>
        </div>
      </div>

      <div class="memory-grid">
        ${state.cards.map((card) => `
          <button
            class="memory-card ${
              card.matched
                ? "is-matched"
                : card.revealed
                  ? ""
                  : "is-hidden"
            }"
            type="button"
            data-runtime-action="memory-reveal"
            data-card-id="${escapeHtml(card.id)}"
            ${card.matched || state.pendingMismatch ? "disabled" : ""}
          >
            ${card.revealed ? escapeHtml(card.text) : "Carta"}
          </button>
        `).join("")}
      </div>

      ${feedbackBlock(state)}

      ${
        state.pendingMismatch
          ? `
            <div class="runtime-actions">
              <button
                class="button"
                type="button"
                data-runtime-action="memory-continue"
              >Continuar</button>
            </div>
          `
          : ""
      }
    </div>
  `;
}

function renderSequencing(state) {
  return `
    <div class="panel">
      <div class="grid grid--2">
        <div>
          <small>Sequência ${state.position} de ${state.total}</small>
          <h3>${escapeHtml(state.unit.prompt)}</h3>
        </div>
        <div style="text-align:right">
          <small>Tentativa ${Math.min(
            state.attempt + 1,
            state.maximumAttempts,
          )} de ${state.maximumAttempts}</small>
        </div>
      </div>

      <div class="sequence-list">
        ${state.unit.items.map((item, index) => `
          <div class="sequence-item">
            <strong>${index + 1}</strong>
            <span>${escapeHtml(item.text)}</span>
            <div class="toolbar">
              <button
                class="button button--secondary button--small"
                type="button"
                data-runtime-action="sequence-move"
                data-item-id="${escapeHtml(item.id)}"
                data-direction="up"
                ${index === 0 || state.phase !== "active" ? "disabled" : ""}
              >↑</button>
              <button
                class="button button--secondary button--small"
                type="button"
                data-runtime-action="sequence-move"
                data-item-id="${escapeHtml(item.id)}"
                data-direction="down"
                ${
                  index === state.unit.items.length - 1 ||
                  state.phase !== "active"
                    ? "disabled"
                    : ""
                }
              >↓</button>
            </div>
          </div>
        `).join("")}
      </div>

      ${feedbackBlock(state)}

      <div class="runtime-actions">
        ${
          state.phase === "active"
            ? `
              <button
                class="button"
                type="button"
                data-runtime-action="sequence-submit"
              >Verificar sequência</button>
            `
            : `
              <button
                class="button"
                type="button"
                data-runtime-action="next"
              >Continuar</button>
            `
        }
      </div>
    </div>
  `;
}

function renderDragDrop(state) {
  const zoneItems = Object.entries(
    state.unit.placements ?? {},
  ).reduce((result, [itemId, zoneId]) => {
    result[zoneId] ??= [];
    result[zoneId].push(itemId);
    return result;
  }, {});

  return `
    <div class="panel">
      <div class="grid grid--2">
        <div>
          <small>Encaixe ${state.position} de ${state.total}</small>
          <h3>${escapeHtml(state.unit.prompt)}</h3>
        </div>
        <div style="text-align:right">
          <small>Tentativa ${Math.min(
            state.attempt + 1,
            state.maximumAttempts,
          )} de ${state.maximumAttempts}</small>
        </div>
      </div>

      <div class="placement-board">
        <div>
          <strong>Itens</strong>
          <p class="helper">
            Arraste ou selecione um item e depois uma zona.
          </p>
          <div class="drag-items">
            ${state.unit.items.map((item) => {
              const placed = Boolean(
                state.unit.placements[item.id],
              );
              return `
                <button
                  class="drag-item ${
                    placed ? "is-placed" : ""
                  }"
                  type="button"
                  draggable="${state.phase === "active"}"
                  data-runtime-action="select-drag-item"
                  data-drag-item-id="${escapeHtml(item.id)}"
                  ${state.phase !== "active" ? "disabled" : ""}
                >${escapeHtml(item.text)}</button>
              `;
            }).join("")}
          </div>
        </div>

        <div>
          <strong>Zonas</strong>
          <div class="drop-zones">
            ${state.unit.zones.map((zone) => `
              <button
                class="drop-zone"
                type="button"
                data-runtime-action="place-selected-item"
                data-zone-id="${escapeHtml(zone.id)}"
                ${state.phase !== "active" ? "disabled" : ""}
              >
                <strong>${escapeHtml(zone.label)}</strong>
                <div class="drop-zone__items">
                  ${(zoneItems[zone.id] ?? []).map((itemId) => {
                    const item = state.unit.items.find(
                      (candidate) => candidate.id === itemId,
                    );
                    return `
                      <span class="drop-zone__item">
                        ${escapeHtml(item?.text)}
                      </span>
                    `;
                  }).join("")}
                </div>
              </button>
            `).join("")}
          </div>
        </div>
      </div>

      ${feedbackBlock(state)}

      <div class="runtime-actions">
        ${
          state.phase === "active"
            ? `
              <button
                class="button"
                type="button"
                data-runtime-action="placement-submit"
              >Verificar encaixes</button>
            `
            : `
              <button
                class="button"
                type="button"
                data-runtime-action="next"
              >Continuar</button>
            `
        }
      </div>
    </div>
  `;
}

function installDragDropHandlers() {
  document.querySelectorAll("[data-drag-item-id]").forEach((item) => {
    item.addEventListener("dragstart", (event) => {
      selectedDragItemId = item.dataset.dragItemId;
      event.dataTransfer?.setData(
        "text/plain",
        selectedDragItemId,
      );
    });
  });

  document.querySelectorAll("[data-zone-id]").forEach((zone) => {
    zone.addEventListener("dragover", (event) => {
      event.preventDefault();
      zone.classList.add("is-over");
    });

    zone.addEventListener("dragleave", () => {
      zone.classList.remove("is-over");
    });

    zone.addEventListener("drop", (event) => {
      event.preventDefault();
      zone.classList.remove("is-over");
      const itemId =
        event.dataTransfer?.getData("text/plain") ||
        selectedDragItemId;

      if (itemId) {
        dispatch("place", {
          itemId,
          zoneId: zone.dataset.zoneId,
        });
      }
    });
  });
}

function renderEvents(events) {
  $("#event-log").innerHTML = events.length
    ? events
        .map((event) => `
          <div class="event-row">
            <strong>#${event.sequence}</strong>
            <span>
              ${escapeHtml(event.type)}
              ${
                event.activityId
                  ? `<small style="display:block">${escapeHtml(event.activityId)}</small>`
                  : ""
              }
            </span>
            <code>${escapeHtml(
              JSON.stringify({
                flowNodeId: event.flowNodeId,
                interactionUnitId: event.interactionUnitId,
                mechanicId: event.mechanicId,
                payload: event.payload,
              }),
            )}</code>
          </div>
        `)
        .join("")
    : '<div class="empty">A sessão ainda não produziu eventos.</div>';
}

function showCompletion(session) {
  $("#play-section").hidden = true;
  $("#completion-section").hidden = false;
  $("#completion-title").textContent =
    session.session.status === "completed"
      ? "Experiência concluída"
      : "Sessão encerrada";

  $("#metric-score").textContent = session.summary.score;
  $("#metric-activities").textContent =
    String(session.summary.completedActivities);
  $("#metric-accuracy").textContent =
    formatPercent(session.summary.accuracy);
  $("#metric-events").textContent = session.events.length;

  saveJson(STORAGE_KEYS.lastSession, session);
  sessionRepository.save(session);
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-runtime-action]");
  if (!button || !runtime) return;

  try {
    switch (button.dataset.runtimeAction) {
      case "scene-continue":
        dispatch("continue");
        break;
      case "quiz-select":
        dispatch("select", {
          optionId: button.dataset.optionId,
        });
        break;
      case "quiz-submit":
        dispatch("submit");
        break;
      case "memory-reveal":
        dispatch("reveal", {
          cardId: button.dataset.cardId,
        });
        break;
      case "memory-continue":
        dispatch("continue");
        break;
      case "sequence-move":
        dispatch("move", {
          itemId: button.dataset.itemId,
          direction: button.dataset.direction,
        });
        break;
      case "sequence-submit":
        dispatch("submit");
        break;
      case "select-drag-item":
        selectedDragItemId = button.dataset.dragItemId;
        document.querySelectorAll("[data-drag-item-id]")
          .forEach((item) => {
            item.classList.toggle(
              "is-selected",
              item === button,
            );
          });
        break;
      case "place-selected-item":
        if (!selectedDragItemId) {
          throw new Error("Selecione um item antes da zona.");
        }
        dispatch("place", {
          itemId: selectedDragItemId,
          zoneId: button.dataset.zoneId,
        });
        selectedDragItemId = null;
        break;
      case "placement-submit":
        dispatch("submit");
        break;
      case "next":
        dispatch("next");
        break;
      default:
        break;
    }
  } catch (error) {
    alert(error.message);
  }
});

$("#game-file").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  if (!file) return;

  try {
    loadGame(
      JSON.parse(await file.text()),
      file.name,
    );
  } catch (error) {
    setLoadStatus(error.message, "error");
  } finally {
    event.target.value = "";
  }
});

$("#load-draft").addEventListener("click", () => {
  try {
    const draft = loadJson(STORAGE_KEYS.authoringDraft);
    if (!draft) {
      throw new Error("Nenhum rascunho foi encontrado.");
    }
    loadGame(draft, "rascunho da autoria");
  } catch (error) {
    setLoadStatus(error.message, "error");
  }
});

$("#load-example").addEventListener("click", async () => {
  try {
    const paths = {
      software:
        "./examples/game-mixed-software-maintenance.json",
      biology:
        "./examples/game-biology-cell.json",
    };
    loadGame(
      await loadUrl(
        paths[$("#runtime-example-select").value],
      ),
      "exemplo",
    );
  } catch (error) {
    setLoadStatus(error.message, "error");
  }
});

$("#start-game").addEventListener("click", () => {
  try {
    startGame();
  } catch (error) {
    setLoadStatus(error.message, "error");
  }
});

$("#finish-session").addEventListener("click", () => {
  if (!confirm("Encerrar esta sessão antes de concluir o fluxo?")) {
    return;
  }

  try {
    runtime.finish();
    render();
  } catch (error) {
    alert(error.message);
  }
});

$("#export-session").addEventListener("click", () => {
  const session = runtime?.toJSON();
  if (!session) return;

  downloadJson(
    `${session.session.gameId}.${session.session.player.id}.${session.session.id}.play-session.json`,
    session,
  );
});

$("#restart-session").addEventListener("click", () => {
  runtime = null;
  selectedDragItemId = null;
  $("#completion-section").hidden = true;
  $("#game-overview").hidden = false;
  renderEvents([]);
});

const lastGame = loadJson(STORAGE_KEYS.lastGame);
if (lastGame) {
  try {
    loadGame(lastGame, "último jogo utilizado");
  } catch {
    // Contratos antigos podem não ser compatíveis.
  }
}
