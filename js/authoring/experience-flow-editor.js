import { escapeHtml } from "../shared/utils.js";

const NODE_COLORS = Object.freeze({
  scene: {
    background: "#e8f7f5",
    border: "#16756f",
    highlight: "#d3f1ed",
  },
  game: {
    background: "#eaf0ff",
    border: "#2457c5",
    highlight: "#d8e4ff",
  },
});

function activityForNode(document, node) {
  return document.activities.find(
    (activity) => activity.id === node?.activityId,
  ) ?? null;
}

function flowEventForTransition(
  document,
  transition,
  templateRegistry,
) {
  const sourceNode = document.experienceFlow.nodes.find(
    (node) => node.id === transition.fromNodeId,
  );
  const activity = activityForNode(document, sourceNode);
  if (!activity || !templateRegistry.has(activity.templateId)) {
    return null;
  }
  return templateRegistry
    .get(activity.templateId)
    .flowEvents
    .find(
      (event) =>
        event.type === transition.trigger?.eventType,
    ) ?? null;
}

export class ExperienceFlowEditor {
  #state;
  #templateRegistry;
  #nodes;
  #edges;
  #network;
  #selectedNodeId = null;
  #selectedEdgeId = null;
  #linkSourceNodeId = null;
  #editingTransitionId = null;
  #lastGraphSignature = "";

  constructor({
    state,
    templateRegistry,
    container,
  }) {
    if (!window.vis?.Network || !window.vis?.DataSet) {
      throw new Error(
        "A biblioteca vis-network não foi carregada.",
      );
    }

    this.#state = state;
    this.#templateRegistry = templateRegistry;
    this.#nodes = new window.vis.DataSet([]);
    this.#edges = new window.vis.DataSet([]);

    this.#network = new window.vis.Network(
      container,
      {
        nodes: this.#nodes,
        edges: this.#edges,
      },
      {
        autoResize: true,
        interaction: {
          hover: true,
          multiselect: false,
          navigationButtons: true,
          keyboard: {
            enabled: true,
            bindToWindow: false,
          },
        },
        physics: false,
        nodes: {
          borderWidth: 2,
          borderWidthSelected: 4,
          margin: 14,
          widthConstraint: {
            minimum: 150,
            maximum: 230,
          },
          font: {
            color: "#17213a",
            face: "Inter, system-ui, sans-serif",
            size: 15,
            multi: "html",
          },
          shadow: {
            enabled: true,
            color: "rgba(25, 48, 98, .14)",
            size: 10,
            x: 0,
            y: 4,
          },
        },
        edges: {
          arrows: {
            to: {
              enabled: true,
              scaleFactor: .75,
            },
          },
          color: {
            color: "#6e7e9e",
            highlight: "#2457c5",
            hover: "#2457c5",
          },
          width: 2,
          selectionWidth: 2,
          smooth: {
            enabled: true,
            type: "cubicBezier",
            forceDirection: "horizontal",
            roundness: .35,
          },
          font: {
            align: "top",
            color: "#35415c",
            face: "Cascadia Code, monospace",
            size: 11,
            strokeWidth: 5,
            strokeColor: "#ffffff",
          },
        },
      },
    );

    this.#bindNetwork();
    this.#bindUi();
  }

  render(document = this.#state.document, {
    fit = false,
  } = {}) {
    this.#renderActivitySelector(document);

    const outgoing = new Map();
    for (const transition of document.experienceFlow.transitions) {
      outgoing.set(
        transition.fromNodeId,
        (outgoing.get(transition.fromNodeId) ?? 0) + 1,
      );
    }

    const occurrenceCounts = new Map();
    document.experienceFlow.nodes.forEach((node) => {
      occurrenceCounts.set(
        node.activityId,
        (occurrenceCounts.get(node.activityId) ?? 0) + 1,
      );
    });
    const occurrenceIndexes = new Map();

    const nodeData = document.experienceFlow.nodes.map(
      (node, index) => {
        const activity = activityForNode(document, node);
        const template = activity &&
          this.#templateRegistry.has(activity.templateId)
          ? this.#templateRegistry.get(activity.templateId)
          : null;
        const kind = activity?.kind ?? template?.kind ?? "game";
        const colors = NODE_COLORS[kind] ?? NODE_COLORS.game;
        const occurrence =
          (occurrenceIndexes.get(node.activityId) ?? 0) + 1;
        occurrenceIndexes.set(node.activityId, occurrence);
        const repeated =
          (occurrenceCounts.get(node.activityId) ?? 0) > 1;
        const baseLabel =
          node.label || activity?.name || "Elemento ausente";
        const markers = [
          node.id === document.experienceFlow.startNodeId
            ? "INÍCIO"
            : "",
          !outgoing.has(node.id) ? "FIM" : "",
        ].filter(Boolean);
        const instance =
          repeated && !node.label
            ? `\nocorrência ${occurrence}`
            : "";
        const markerLabel = markers.length
          ? `\n<b>${markers.join(" · ")}</b>`
          : "";

        return {
          id: node.id,
          label:
            `<b>${baseLabel}</b>` +
            `\n${template?.name ?? activity?.templateId ?? "inválido"}` +
            instance +
            markerLabel,
          title:
            `${activity?.name ?? "Elemento ausente"}\n` +
            `${node.id}\n` +
            `Referência: ${node.activityId}`,
          shape: kind === "scene" ? "box" : "ellipse",
          color: {
            background: colors.background,
            border:
              node.id === document.experienceFlow.startNodeId
                ? "#14753b"
                : colors.border,
            highlight: {
              background: colors.highlight,
              border: colors.border,
            },
            hover: {
              background: colors.highlight,
              border: colors.border,
            },
          },
          borderWidth:
            node.id === document.experienceFlow.startNodeId
              ? 4
              : 2,
          x: Number(node.position?.x ?? index * 220),
          y: Number(node.position?.y ?? 0),
          physics: false,
        };
      },
    );

    const pairCounts = new Map();
    const pairIndexes = new Map();
    document.experienceFlow.transitions.forEach((transition) => {
      const key = `${transition.fromNodeId}::${transition.toNodeId}`;
      pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
    });

    const edgeData = document.experienceFlow.transitions.map(
      (transition) => {
        const declaredEvent = flowEventForTransition(
          document,
          transition,
          this.#templateRegistry,
        );
        const pairKey =
          `${transition.fromNodeId}::${transition.toNodeId}`;
        const pairIndex = pairIndexes.get(pairKey) ?? 0;
        pairIndexes.set(pairKey, pairIndex + 1);
        const repeatedPair = (pairCounts.get(pairKey) ?? 0) > 1;
        return {
          id: transition.id,
          from: transition.fromNodeId,
          to: transition.toNodeId,
          label:
            transition.trigger?.eventType ?? "evento ausente",
          title:
            declaredEvent?.description ??
            "Evento não declarado pelo template de origem.",
          smooth: repeatedPair
            ? {
                enabled: true,
                type:
                  pairIndex % 2 === 0
                    ? "curvedCW"
                    : "curvedCCW",
                roundness: .16 + Math.floor(pairIndex / 2) * .08,
              }
            : {
                enabled: true,
                type: "cubicBezier",
                forceDirection: "horizontal",
                roundness: .35,
              },
          dashes: !declaredEvent,
          color: !declaredEvent
            ? {
                color: "#b3261e",
                highlight: "#b3261e",
                hover: "#b3261e",
              }
            : undefined,
        };
      },
    );

    this.#nodes.clear();
    this.#edges.clear();
    if (nodeData.length) this.#nodes.add(nodeData);
    if (edgeData.length) this.#edges.add(edgeData);

    if (
      this.#selectedNodeId &&
      this.#nodes.get(this.#selectedNodeId)
    ) {
      this.#network.selectNodes([this.#selectedNodeId]);
    } else if (
      this.#selectedEdgeId &&
      this.#edges.get(this.#selectedEdgeId)
    ) {
      this.#network.selectEdges([this.#selectedEdgeId]);
    } else {
      this.#selectedNodeId = null;
      this.#selectedEdgeId = null;
    }

    const signature = JSON.stringify({
      nodes: document.experienceFlow.nodes.map(
        (node) => [node.id, node.activityId],
      ),
      transitions: document.experienceFlow.transitions.map(
        (transition) => [
          transition.id,
          transition.fromNodeId,
          transition.toNodeId,
        ],
      ),
    });
    const graphChanged = signature !== this.#lastGraphSignature;
    this.#lastGraphSignature = signature;

    this.#renderSelection(document);
    this.#renderSummary(document);

    if ((fit || graphChanged) && nodeData.length) {
      requestAnimationFrame(() => {
        this.#network.fit({
          animation: {
            duration: 280,
            easingFunction: "easeInOutQuad",
          },
        });
      });
    }
  }

  focus() {
    this.#network.redraw();
    if (this.#nodes.length) {
      this.#network.fit({
        animation: {
          duration: 240,
          easingFunction: "easeInOutQuad",
        },
      });
    }
  }

  #bindNetwork() {
    this.#network.on("selectNode", ({ nodes }) => {
      this.#selectedNodeId = nodes[0] ?? null;
      this.#selectedEdgeId = null;
      this.#renderSelection(this.#state.document);
    });

    this.#network.on("selectEdge", ({ edges, nodes }) => {
      if (nodes.length) return;
      this.#selectedEdgeId = edges[0] ?? null;
      this.#selectedNodeId = null;
      this.#renderSelection(this.#state.document);
    });

    this.#network.on("deselectNode", () => {
      if (!this.#network.getSelectedEdges().length) {
        this.#selectedNodeId = null;
        this.#renderSelection(this.#state.document);
      }
    });

    this.#network.on("deselectEdge", () => {
      if (!this.#network.getSelectedNodes().length) {
        this.#selectedEdgeId = null;
        this.#renderSelection(this.#state.document);
      }
    });

    this.#network.on("click", ({ nodes }) => {
      this.#hideContextMenu();
      if (!this.#linkSourceNodeId || nodes.length !== 1) {
        return;
      }
      const targetId = nodes[0];
      const sourceId = this.#linkSourceNodeId;
      this.#cancelLinkMode();
      this.#openTransitionModal(sourceId, targetId);
    });

    this.#network.on("dragEnd", ({ nodes }) => {
      if (!nodes.length) return;
      const positions = this.#network.getPositions(nodes);
      this.#state.mutate((document) => {
        for (const [nodeId, position] of Object.entries(positions)) {
          const node = document.experienceFlow.nodes.find(
            (candidate) => candidate.id === nodeId,
          );
          if (node) {
            node.position = {
              x: Math.round(position.x),
              y: Math.round(position.y),
            };
          }
        }
      }, "flow-position");
    });

    const canvas = document.querySelector("#flow-network");
    canvas.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const pointer = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      const nodeId = this.#network.getNodeAt(pointer);
      const edgeId = nodeId
        ? null
        : this.#network.getEdgeAt(pointer);
      this.#showContextMenu(
        event.clientX,
        event.clientY,
        nodeId,
        edgeId,
      );
    });
  }

  #bindUi() {
    document
      .querySelector("#flow-add-node")
      .addEventListener("click", () => {
        const activityId =
          document.querySelector("#flow-activity-select").value;
        if (!activityId) {
          alert("Adicione e selecione um jogo ou cena primeiro.");
          return;
        }
        const center = this.#network.getViewPosition();
        const offset =
          this.#state.document.experienceFlow.nodes.length * 26;
        const id = this.#state.addFlowNode(activityId, {
          x: center.x + offset,
          y: center.y + (offset % 120) - 60,
        });
        this.#selectedNodeId = id;
        this.#selectedEdgeId = null;
      });

    document
      .querySelector("#flow-connect-selected")
      .addEventListener("click", () => {
        if (!this.#selectedNodeId) {
          alert("Selecione o nó de origem.");
          return;
        }
        this.#enterLinkMode(this.#selectedNodeId);
      });

    document
      .querySelector("#flow-set-start")
      .addEventListener("click", () => {
        if (!this.#selectedNodeId) {
          alert("Selecione um nó.");
          return;
        }
        this.#state.setStartFlowNode(this.#selectedNodeId);
      });

    document
      .querySelector("#flow-delete-selected")
      .addEventListener("click", () => {
        this.#deleteSelected();
      });

    document
      .querySelector("#flow-auto-layout")
      .addEventListener("click", () => {
        this.#autoLayout();
      });

    document
      .querySelector("#flow-fit")
      .addEventListener("click", () => {
        this.focus();
      });

    const selection = document.querySelector("#flow-selection");
    selection.addEventListener("change", (event) => {
      if (
        event.target.matches("[data-flow-node-label]") &&
        this.#selectedNodeId
      ) {
        this.#state.updateFlowNode(
          this.#selectedNodeId,
          { label: event.target.value },
        );
      }
    });
    selection.addEventListener("click", (event) => {
      const action = event.target.closest("[data-flow-action]")
        ?.dataset.flowAction;
      if (!action) return;
      if (action === "connect") {
        this.#enterLinkMode(this.#selectedNodeId);
      } else if (action === "start") {
        this.#state.setStartFlowNode(this.#selectedNodeId);
      } else if (action === "edit-transition") {
        this.#editSelectedTransition();
      } else if (action === "delete") {
        this.#deleteSelected();
      }
    });

    document
      .querySelector("#flow-transition-cancel")
      .addEventListener("click", () => {
        this.#closeTransitionModal();
      });
    document
      .querySelector("#flow-transition-confirm")
      .addEventListener("click", () => {
        this.#confirmTransition();
      });
    document
      .querySelector("#flow-transition-event")
      .addEventListener("change", () => {
        this.#renderTransitionEventDescription();
      });
    document
      .querySelector("#flow-transition-backdrop")
      .addEventListener("click", (event) => {
        if (event.target === event.currentTarget) {
          this.#closeTransitionModal();
        }
      });

    document.addEventListener("click", (event) => {
      const menu = document.querySelector("#flow-context-menu");
      if (!menu.contains(event.target)) {
        this.#hideContextMenu();
      }
    });

    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        this.#cancelLinkMode();
        this.#closeTransitionModal();
        this.#hideContextMenu();
      }
      if (
        (event.key === "Delete" || event.key === "Backspace") &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        this.#deleteSelected();
      }
    });
  }

  #renderActivitySelector(documentData) {
    const select =
      document.querySelector("#flow-activity-select");
    const previous = select.value;
    select.innerHTML = documentData.activities.length
      ? documentData.activities
          .map((activity) => {
            const template =
              this.#templateRegistry.has(activity.templateId)
                ? this.#templateRegistry.get(activity.templateId)
                : null;
            return `
              <option value="${escapeHtml(activity.id)}">
                ${escapeHtml(activity.name)} · ${escapeHtml(template?.name ?? activity.templateId)}
              </option>
            `;
          })
          .join("")
      : '<option value="">Nenhum jogo ou cena configurado</option>';
    if (
      documentData.activities.some(
        (activity) => activity.id === previous,
      )
    ) {
      select.value = previous;
    }
  }

  #renderSummary(documentData) {
    const terminals = documentData.experienceFlow.nodes.filter(
      (node) =>
        !documentData.experienceFlow.transitions.some(
          (transition) => transition.fromNodeId === node.id,
        ),
    ).length;
    document.querySelector("#flow-node-count").textContent =
      String(documentData.experienceFlow.nodes.length);
    document.querySelector("#flow-edge-count").textContent =
      String(documentData.experienceFlow.transitions.length);
    document.querySelector("#flow-terminal-count").textContent =
      String(terminals);
  }

  #renderSelection(documentData) {
    const target = document.querySelector("#flow-selection");
    const connectButton =
      document.querySelector("#flow-connect-selected");
    const startButton =
      document.querySelector("#flow-set-start");
    const deleteButton =
      document.querySelector("#flow-delete-selected");

    connectButton.disabled = !this.#selectedNodeId;
    startButton.disabled = !this.#selectedNodeId;
    deleteButton.disabled =
      !this.#selectedNodeId && !this.#selectedEdgeId;

    if (this.#selectedNodeId) {
      const node = documentData.experienceFlow.nodes.find(
        (candidate) => candidate.id === this.#selectedNodeId,
      );
      const activity = activityForNode(documentData, node);
      const outgoing = documentData.experienceFlow.transitions.filter(
        (transition) =>
          transition.fromNodeId === this.#selectedNodeId,
      );
      const initial =
        documentData.experienceFlow.startNodeId === node?.id;
      const terminal = outgoing.length === 0;

      target.innerHTML = `
        <div class="selection-heading">
          <div>
            <span class="badge">${escapeHtml(activity?.kind === "scene" ? "Cena" : "Jogo")}</span>
            <strong>${escapeHtml(node?.label || activity?.name || "Nó")}</strong>
          </div>
          <small>${escapeHtml(node?.id)}</small>
        </div>
        <div class="field">
          <label for="selected-flow-node-label">Rótulo desta ocorrência (opcional)</label>
          <input
            id="selected-flow-node-label"
            data-flow-node-label
            value="${escapeHtml(node?.label ?? "")}"
            placeholder="${escapeHtml(activity?.name ?? "")}"
          >
          <small>O conteúdo continua referenciando ${escapeHtml(activity?.name ?? node?.activityId)}.</small>
        </div>
        <div class="flow-selection-flags">
          ${initial ? '<span class="flow-flag flow-flag--start">Nó inicial</span>' : ""}
          ${terminal ? '<span class="flow-flag flow-flag--terminal">Finaliza a experiência</span>' : ""}
          <span class="flow-flag">${outgoing.length} saída(s)</span>
        </div>
        <div class="toolbar">
          <button class="button button--small" type="button" data-flow-action="connect">
            Criar transição
          </button>
          ${
            initial
              ? ""
              : `
                <button class="button button--secondary button--small" type="button" data-flow-action="start">
                  Definir como início
                </button>
              `
          }
          <button class="button button--danger button--small" type="button" data-flow-action="delete">
            Excluir nó
          </button>
        </div>
      `;
      return;
    }

    if (this.#selectedEdgeId) {
      const transition = documentData.experienceFlow.transitions.find(
        (candidate) => candidate.id === this.#selectedEdgeId,
      );
      const from = documentData.experienceFlow.nodes.find(
        (node) => node.id === transition?.fromNodeId,
      );
      const to = documentData.experienceFlow.nodes.find(
        (node) => node.id === transition?.toNodeId,
      );
      const fromActivity = activityForNode(documentData, from);
      const toActivity = activityForNode(documentData, to);

      target.innerHTML = `
        <div class="selection-heading">
          <div>
            <span class="badge badge--purple">Transição</span>
            <strong>${escapeHtml(transition?.trigger?.eventType)}</strong>
          </div>
          <small>${escapeHtml(transition?.id)}</small>
        </div>
        <div class="transition-route">
          <span>${escapeHtml(from?.label || fromActivity?.name || transition?.fromNodeId)}</span>
          <strong>→</strong>
          <span>${escapeHtml(to?.label || toActivity?.name || transition?.toNodeId)}</span>
        </div>
        <div class="toolbar">
          <button class="button button--secondary button--small" type="button" data-flow-action="edit-transition">
            Alterar evento
          </button>
          <button class="button button--danger button--small" type="button" data-flow-action="delete">
            Excluir transição
          </button>
        </div>
      `;
      return;
    }

    target.innerHTML = `
      <div class="empty">
        Selecione um nó ou uma transição. Arraste os nós para ajustar o layout.
      </div>
    `;
  }

  #enterLinkMode(sourceNodeId) {
    if (!sourceNodeId) return;
    this.#linkSourceNodeId = sourceNodeId;
    const node = this.#state.document.experienceFlow.nodes.find(
      (candidate) => candidate.id === sourceNodeId,
    );
    const activity = activityForNode(this.#state.document, node);
    const status = document.querySelector("#flow-mode-status");
    status.hidden = false;
    status.textContent =
      `Criando transição a partir de “${node?.label || activity?.name}”. Clique no nó de destino ou pressione Esc para cancelar.`;
    document
      .querySelector("#flow-network")
      .classList.add("is-linking");
  }

  #cancelLinkMode() {
    this.#linkSourceNodeId = null;
    document.querySelector("#flow-mode-status").hidden = true;
    document
      .querySelector("#flow-network")
      .classList.remove("is-linking");
  }

  #openTransitionModal(
    fromNodeId,
    toNodeId,
    transitionId = null,
  ) {
    const documentData = this.#state.document;
    const fromNode = documentData.experienceFlow.nodes.find(
      (node) => node.id === fromNodeId,
    );
    const toNode = documentData.experienceFlow.nodes.find(
      (node) => node.id === toNodeId,
    );
    const fromActivity = activityForNode(documentData, fromNode);
    const toActivity = activityForNode(documentData, toNode);
    const template =
      this.#templateRegistry.get(fromActivity.templateId);
    const transition =
      documentData.experienceFlow.transitions.find(
        (candidate) => candidate.id === transitionId,
      );

    this.#editingTransitionId = transitionId;
    const backdrop =
      document.querySelector("#flow-transition-backdrop");
    backdrop.dataset.fromNodeId = fromNodeId;
    backdrop.dataset.toNodeId = toNodeId;
    document.querySelector("#flow-transition-title").textContent =
      transitionId ? "Alterar evento da transição" : "Criar transição";
    document.querySelector("#flow-transition-from").value =
      fromNode.label || fromActivity.name;
    document.querySelector("#flow-transition-to").value =
      toNode.label || toActivity.name;

    const eventSelect =
      document.querySelector("#flow-transition-event");
    eventSelect.innerHTML = template.flowEvents
      .map((event) => `
        <option
          value="${escapeHtml(event.type)}"
          ${
            transition?.trigger?.eventType === event.type
              ? "selected"
              : ""
          }
        >
          ${escapeHtml(event.label)} · ${escapeHtml(event.type)}
        </option>
      `)
      .join("");

    backdrop.hidden = false;
    backdrop.setAttribute("aria-hidden", "false");
    this.#renderTransitionEventDescription();
    eventSelect.focus();
  }

  #renderTransitionEventDescription() {
    const backdrop =
      document.querySelector("#flow-transition-backdrop");
    const source = this.#state.document.experienceFlow.nodes.find(
      (node) => node.id === backdrop.dataset.fromNodeId,
    );
    const activity =
      activityForNode(this.#state.document, source);
    const eventType =
      document.querySelector("#flow-transition-event").value;
    const event = activity
      ? this.#templateRegistry
          .get(activity.templateId)
          .flowEvents
          .find((candidate) => candidate.type === eventType)
      : null;
    document.querySelector(
      "#flow-transition-description",
    ).textContent = event?.description ?? "";
  }

  #confirmTransition() {
    const backdrop =
      document.querySelector("#flow-transition-backdrop");
    const eventType =
      document.querySelector("#flow-transition-event").value;
    try {
      if (this.#editingTransitionId) {
        this.#state.updateTransition(
          this.#editingTransitionId,
          eventType,
        );
      } else {
        this.#state.addTransition({
          fromNodeId: backdrop.dataset.fromNodeId,
          toNodeId: backdrop.dataset.toNodeId,
          eventType,
        });
      }
      this.#closeTransitionModal();
    } catch (error) {
      alert(error.message);
    }
  }

  #closeTransitionModal() {
    const backdrop =
      document.querySelector("#flow-transition-backdrop");
    backdrop.hidden = true;
    backdrop.setAttribute("aria-hidden", "true");
    delete backdrop.dataset.fromNodeId;
    delete backdrop.dataset.toNodeId;
    this.#editingTransitionId = null;
  }

  #editSelectedTransition() {
    const transition =
      this.#state.document.experienceFlow.transitions.find(
        (candidate) => candidate.id === this.#selectedEdgeId,
      );
    if (!transition) return;
    this.#openTransitionModal(
      transition.fromNodeId,
      transition.toNodeId,
      transition.id,
    );
  }

  #deleteSelected() {
    if (this.#selectedNodeId) {
      const nodeId = this.#selectedNodeId;
      const connected =
        this.#state.document.experienceFlow.transitions.filter(
          (transition) =>
            transition.fromNodeId === nodeId ||
            transition.toNodeId === nodeId,
        ).length;
      if (
        !confirm(
          `Excluir este nó e ${connected} transição(ões) conectada(s)? O jogo ou cena configurado será mantido.`,
        )
      ) {
        return;
      }
      this.#selectedNodeId = null;
      this.#state.removeFlowNode(nodeId);
      return;
    }

    if (this.#selectedEdgeId) {
      const transitionId = this.#selectedEdgeId;
      if (!confirm("Excluir a transição selecionada?")) return;
      this.#selectedEdgeId = null;
      this.#state.removeTransition(transitionId);
    }
  }

  #showContextMenu(x, y, nodeId, edgeId) {
    const menu = document.querySelector("#flow-context-menu");
    const items = [];

    if (nodeId) {
      items.push(
        [
          "Criar transição a partir deste nó",
          () => this.#enterLinkMode(nodeId),
        ],
        [
          "Definir como nó inicial",
          () => this.#state.setStartFlowNode(nodeId),
        ],
        [
          "Excluir nó",
          () => {
            this.#selectedNodeId = nodeId;
            this.#selectedEdgeId = null;
            this.#deleteSelected();
          },
          true,
        ],
      );
    } else if (edgeId) {
      items.push(
        [
          "Alterar evento",
          () => {
            this.#selectedEdgeId = edgeId;
            this.#selectedNodeId = null;
            this.#editSelectedTransition();
          },
        ],
        [
          "Excluir transição",
          () => {
            this.#selectedEdgeId = edgeId;
            this.#selectedNodeId = null;
            this.#deleteSelected();
          },
          true,
        ],
      );
    } else {
      items.push([
        "Ajustar visualização",
        () => this.focus(),
      ]);
    }

    menu.innerHTML = "";
    items.forEach(([label, action, danger = false]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.className = danger ? "is-danger" : "";
      button.addEventListener("click", () => {
        this.#hideContextMenu();
        action();
      });
      menu.appendChild(button);
    });

    menu.hidden = false;
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    requestAnimationFrame(() => {
      const rect = menu.getBoundingClientRect();
      if (rect.right > window.innerWidth - 8) {
        menu.style.left =
          `${Math.max(8, window.innerWidth - rect.width - 8)}px`;
      }
      if (rect.bottom > window.innerHeight - 8) {
        menu.style.top =
          `${Math.max(8, window.innerHeight - rect.height - 8)}px`;
      }
    });
  }

  #hideContextMenu() {
    document.querySelector("#flow-context-menu").hidden = true;
  }

  #autoLayout() {
    if (!this.#nodes.length) return;
    this.#network.setOptions({
      layout: {
        hierarchical: {
          enabled: true,
          direction: "LR",
          sortMethod: "directed",
          levelSeparation: 250,
          nodeSpacing: 150,
          treeSpacing: 190,
        },
      },
      physics: false,
    });
    this.#network.fit({
      animation: {
        duration: 280,
        easingFunction: "easeInOutQuad",
      },
    });

    window.setTimeout(() => {
      const positions = this.#network.getPositions();
      this.#network.setOptions({
        layout: {
          hierarchical: {
            enabled: false,
          },
        },
      });
      this.#state.mutate((documentData) => {
        for (const node of documentData.experienceFlow.nodes) {
          const position = positions[node.id];
          if (position) {
            node.position = {
              x: Math.round(position.x),
              y: Math.round(position.y),
            };
          }
        }
      }, "flow-position");
    }, 320);
  }
}
