import {
  createDefaultMechanicPluginRegistry,
} from "../plugins/mechanics/index.js";
import {
  createDefaultActivityTemplateRegistry,
} from "../templates/index.js";
import {
  GameDefinition,
  validatePlaySession,
} from "../core/index.js";
import {
  analyzeClass,
} from "./class-analytics.js";
import {
  JsonSessionRepository,
} from "../shared/repositories/json-session-repository.js";
import {
  STORAGE_KEYS,
  loadJson,
} from "../shared/storage.js";
import {
  escapeHtml,
  formatDuration,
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
let sessions = [];
let importReport = [];
let analysis = null;
let selectedPlayerId = null;

async function loadUrl(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Não foi possível carregar ${url}.`);
  return response.json();
}

function setStatus(selector, message, type = "warning") {
  const element = $(selector);
  element.className = `status status--${type}`;
  element.textContent = message;
}

function loadGame(data, source) {
  game = GameDefinition.fromJSON(data, {
    mechanicPluginRegistry,
    activityTemplateRegistry,
  });
  gameData = structuredClone(data);
  setStatus(
    "#game-status",
    `${game.game.title} — ${game.game.version} (${source}).`,
    "success",
  );
  revalidateSessions();
}

function revalidateSessions() {
  if (!game) return;

  const valid = [];
  const nextReport = [];

  for (const item of sessions.map((session, index) => ({
    session,
    filename:
      importReport[index]?.filename ??
      `${session.session.id}.json`,
  }))) {
    const result = validatePlaySession(item.session, game);

    if (result.isValid) {
      valid.push(item.session);
      nextReport.push({
        filename: item.filename,
        valid: true,
        message:
          `${item.session.session.player.displayName} · ${item.session.session.id}`,
      });
    } else {
      nextReport.push({
        filename: item.filename,
        valid: false,
        message: result.errors[0]?.message ?? "Sessão inválida.",
      });
    }
  }

  sessions = valid;
  importReport = nextReport;
  renderImportReport();
  updateSessionStatus();
}

function addSessions(candidates) {
  const seen = new Set(
    sessions.map((session) => session.session.id),
  );

  for (const candidate of candidates) {
    if (seen.has(candidate.data?.session?.id)) {
      importReport.push({
        filename: candidate.filename,
        valid: false,
        message: "Sessão duplicada.",
      });
      continue;
    }

    if (!game) {
      sessions.push(candidate.data);
      seen.add(candidate.data?.session?.id);
      importReport.push({
        filename: candidate.filename,
        valid: true,
        message: "Carregada; aguarda validação com o jogo.",
      });
      continue;
    }

    const result = validatePlaySession(candidate.data, game);

    if (result.isValid) {
      sessions.push(candidate.data);
      seen.add(candidate.data.session.id);
      importReport.push({
        filename: candidate.filename,
        valid: true,
        message:
          `${candidate.data.session.player.displayName} · ${candidate.data.session.id}`,
      });
    } else {
      importReport.push({
        filename: candidate.filename,
        valid: false,
        message: result.errors[0]?.message ?? "Sessão inválida.",
      });
    }
  }

  renderImportReport();
  updateSessionStatus();
}

function updateSessionStatus() {
  const players = new Set(
    sessions.map((session) => session.session.player.id),
  );

  setStatus(
    "#session-status",
    sessions.length
      ? `${sessions.length} sessão(ões) válida(s), ${players.size} jogador(es).`
      : "Nenhuma sessão válida carregada.",
    sessions.length ? "success" : "warning",
  );
}

function renderImportReport() {
  $("#import-report").innerHTML = importReport.length
    ? importReport.map((item) => `
        <div class="import-item">
          <span>
            <strong>${escapeHtml(item.filename)}</strong>
            <small style="display:block">${escapeHtml(item.message)}</small>
          </span>
          <span class="badge ${
            item.valid ? "" : "badge--purple"
          }">${item.valid ? "válida" : "rejeitada"}</span>
        </div>
      `).join("")
    : '<div class="empty">Nenhum arquivo processado.</div>';
}

function processAnalytics() {
  if (!game || sessions.length === 0) {
    throw new Error(
      "Carregue uma definição de jogo e ao menos uma sessão válida.",
    );
  }

  analysis = analyzeClass(gameData, sessions);
  selectedPlayerId = null;
  renderDashboard();
  $("#dashboard").hidden = false;
}

function metric(label, value, detail = "") {
  return `
    <div class="metric">
      <strong>${escapeHtml(value)}</strong>
      <span>${escapeHtml(label)}</span>
      ${
        detail
          ? `<small style="display:block">${escapeHtml(detail)}</small>`
          : ""
      }
    </div>
  `;
}

function renderDashboard() {
  const summary = analysis.classSummary;

  $("#class-metrics").innerHTML = [
    metric("jogadores", summary.playerCount),
    metric("sessões", summary.sessionCount),
    metric("turmas", summary.groupCount),
    metric("conclusão", formatPercent(summary.completionRate)),
    metric("acurácia média", formatPercent(summary.averageAccuracy)),
    metric("eventos", summary.totalEvents),
  ].join("");

  $("#objective-results").innerHTML =
    analysis.objectiveResults.map((result) => {
      const level =
        result.averageScore >= .8
          ? "high"
          : result.averageScore >= .4
            ? "medium"
            : "low";

      return `
        <article class="objective-result objective-result--${level}">
          <strong>${escapeHtml(result.statement)}</strong>
          <div class="helper">
            média ${formatPercent(result.averageScore)}
            · atingido ${result.achievedCount}
            · em desenvolvimento ${result.developingCount}
            · insuficiente ${result.insufficientCount}
          </div>
        </article>
      `;
    }).join("");

  $("#activity-results").innerHTML =
    analysis.activityResults.map((result) => `
      <tr>
        <td>${escapeHtml(result.name)}</td>
        <td>${escapeHtml(result.templateId)}</td>
        <td>${formatPercent(result.firstAttemptAccuracy)}</td>
        <td>${formatDuration(result.averageDurationMs)}</td>
      </tr>
    `).join("");

  $("#player-results").innerHTML =
    analysis.playerResults.map((player) => `
      <tr>
        <td>
          <strong>${escapeHtml(player.displayName)}</strong>
          <small style="display:block">${escapeHtml(player.playerId)}</small>
        </td>
        <td>${escapeHtml(player.groupName || player.groupId || "—")}</td>
        <td>${player.sessionCount}</td>
        <td>${player.completedSessions}</td>
        <td>${formatPercent(player.averageAccuracy)}</td>
        <td>${formatPercent(player.latestAccuracy)}</td>
        <td>
          <button
            class="button button--secondary button--small"
            type="button"
            data-player-id="${escapeHtml(player.playerId)}"
          >Abrir</button>
        </td>
      </tr>
    `).join("");

  $("#unit-results").innerHTML =
    [...analysis.interactionUnitResults]
      .sort(
        (left, right) =>
          left.firstAttemptAccuracy - right.firstAttemptAccuracy,
      )
      .map((result) => `
        <tr>
          <td>${escapeHtml(result.activityName)}</td>
          <td>
            <strong>${escapeHtml(result.unitName)}</strong>
            <small style="display:block">${escapeHtml(result.interactionUnitId)}</small>
          </td>
          <td>${result.attempts}</td>
          <td>${formatPercent(result.firstAttemptAccuracy)}</td>
        </tr>
      `).join("");

  $("#player-detail-title").textContent =
    "Selecione um jogador";
  $("#player-detail").innerHTML =
    '<div class="empty">Use a tabela de jogadores para abrir os detalhes.</div>';
  $("#trace-session-select").disabled = true;
  $("#trace-session-select").innerHTML =
    "<option>Selecione uma sessão</option>";
  $("#session-insights").innerHTML = "";
  $("#session-trace").innerHTML =
    '<div class="empty">Nenhuma sessão selecionada.</div>';
}

function openPlayer(playerId) {
  const player = analysis.playerResults.find(
    (candidate) => candidate.playerId === playerId,
  );
  if (!player) return;

  selectedPlayerId = playerId;
  $("#player-detail-title").textContent =
    player.displayName;

  const firstAccuracy =
    Number(player.sessions[0]?.session.summary.accuracy ?? 0);
  const lastAccuracy =
    Number(player.sessions.at(-1)?.session.summary.accuracy ?? 0);
  const evolution = lastAccuracy - firstAccuracy;

  $("#player-detail").innerHTML = `
    <div class="metric-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
      ${metric("sessões", player.sessionCount)}
      ${metric("acurácia média", formatPercent(player.averageAccuracy))}
      ${metric(
        "evolução",
        `${evolution >= 0 ? "+" : ""}${formatPercent(evolution)}`,
      )}
    </div>
    <div class="stack" style="margin-top:.8rem">
      ${player.sessions.map((item, index) => `
        <article class="panel">
          <strong>Sessão ${index + 1}</strong>
          <small style="display:block">
            ${new Date(item.session.session.startedAt).toLocaleString("pt-BR")}
            · ${item.session.session.status}
          </small>
          <div class="helper">
            acurácia ${formatPercent(item.session.summary.accuracy)}
            · ${formatDuration(item.session.summary.durationMs)}
            · ${item.session.events.length} eventos
          </div>
        </article>
      `).join("")}
    </div>
  `;

  $("#trace-session-select").disabled = false;
  $("#trace-session-select").innerHTML =
    player.sessions.map((item, index) => `
      <option value="${escapeHtml(item.session.session.id)}">
        Sessão ${index + 1} — ${new Date(
          item.session.session.startedAt,
        ).toLocaleString("pt-BR")}
      </option>
    `).join("");

  openTrace(player.sessions[0].session.session.id);
}

function openTrace(sessionId) {
  const analyzed = analysis.analyzedSessions.find(
    (item) => item.session.session.id === sessionId,
  );
  if (!analyzed) return;

  const learningSourceIds = new Set(
    analyzed.learningEvents.map((event) => event.sourceEventId),
  );

  $("#session-insights").innerHTML = `
    <div class="insight-grid">
      <div class="insight">
        <strong>${analyzed.insights.errorCount}</strong>
        erros
      </div>
      <div class="insight">
        <strong>${analyzed.insights.correctedAfterFeedback}</strong>
        correções após erro
      </div>
      <div class="insight">
        <strong>${analyzed.insights.feedbackCount}</strong>
        feedbacks
      </div>
      <div class="insight">
        <strong>${formatDuration(
          analyzed.insights.averageInitialResponseTimeMs,
        )}</strong>
        resposta inicial média
      </div>
    </div>
  `;

  $("#session-trace").innerHTML =
    analyzed.session.events.map((event) => `
      <div class="trace-event ${
        learningSourceIds.has(event.id)
          ? "trace-event--learning"
          : ""
      }">
        <time>
          ${new Date(event.timestamp).toLocaleTimeString("pt-BR")}
        </time>
        <span>
          <strong>${escapeHtml(event.type)}</strong>
          <small style="display:block">
            ${escapeHtml(event.activityId ?? "sessão")}
            ${
              event.interactionUnitId
                ? ` · ${escapeHtml(event.interactionUnitId)}`
                : ""
            }
          </small>
        </span>
        <code>${escapeHtml(JSON.stringify(event.payload))}</code>
      </div>
    `).join("");
}

$("#analytics-game").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  if (!file) return;

  try {
    loadGame(
      JSON.parse(await file.text()),
      file.name,
    );
  } catch (error) {
    setStatus("#game-status", error.message, "error");
  } finally {
    event.target.value = "";
  }
});

$("#analytics-draft").addEventListener("click", () => {
  try {
    const data =
      loadJson(STORAGE_KEYS.lastGame)
      ?? loadJson(STORAGE_KEYS.authoringDraft);
    if (!data) throw new Error("Jogo local não encontrado.");
    loadGame(data, "armazenamento local");
  } catch (error) {
    setStatus("#game-status", error.message, "error");
  }
});

$("#analytics-example").addEventListener("click", async () => {
  try {
    const paths = {
      software:
        "./examples/game-mixed-software-maintenance.json",
      biology:
        "./examples/game-biology-cell.json",
    };
    loadGame(
      await loadUrl(
        paths[$("#analytics-example-select").value],
      ),
      "exemplo",
    );
  } catch (error) {
    setStatus("#game-status", error.message, "error");
  }
});

$("#session-files").addEventListener("change", async (event) => {
  const files = [...event.target.files];
  const candidates = [];

  for (const file of files) {
    try {
      candidates.push({
        filename: file.name,
        data: JSON.parse(await file.text()),
      });
    } catch (error) {
      importReport.push({
        filename: file.name,
        valid: false,
        message: `JSON inválido: ${error.message}`,
      });
    }
  }

  addSessions(candidates);
  event.target.value = "";
});

$("#load-local-sessions").addEventListener("click", () => {
  const local = sessionRepository.findAll();
  addSessions(
    local.map((session) => ({
      filename: `${session.session.id}.local.json`,
      data: session,
    })),
  );
});


$("#load-example-sessions").addEventListener("click", async () => {
  const filenames = [
    "student-ana.play-session.json",
    "student-bruno.play-session.json",
    "student-carla.play-session.json",
    "student-diego.play-session.json",
  ];

  const candidates = [];

  for (const filename of filenames) {
    try {
      candidates.push({
        filename,
        data: await loadUrl(
          `./examples/sessions/${filename}`,
        ),
      });
    } catch (error) {
      importReport.push({
        filename,
        valid: false,
        message: error.message,
      });
    }
  }

  addSessions(candidates);
});

$("#clear-sessions").addEventListener("click", () => {
  sessions = [];
  importReport = [];
  analysis = null;
  selectedPlayerId = null;
  $("#dashboard").hidden = true;
  renderImportReport();
  updateSessionStatus();
});

$("#process-analytics").addEventListener("click", () => {
  try {
    processAnalytics();
  } catch (error) {
    alert(error.message);
  }
});

$("#player-results").addEventListener("click", (event) => {
  const button = event.target.closest("[data-player-id]");
  if (button) openPlayer(button.dataset.playerId);
});

$("#trace-session-select").addEventListener("change", (event) => {
  openTrace(event.target.value);
});

renderImportReport();
updateSessionStatus();
