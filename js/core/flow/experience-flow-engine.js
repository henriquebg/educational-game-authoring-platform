export class ExperienceFlowEngine {
  #game;
  #currentNodeId = null;
  #visited = [];

  constructor(gameDefinition) {
    this.#game = gameDefinition;
  }

  start() {
    if (this.#currentNodeId) {
      throw new Error("O fluxo já foi iniciado.");
    }

    this.#currentNodeId =
      this.#game.experienceFlow.startNodeId;

    this.#visited.push(this.#currentNodeId);
    return this.getCurrentActivity();
  }

  getCurrentNode() {
    return this.#game.experienceFlow.nodes.find(
      (node) => node.id === this.#currentNodeId,
    ) ?? null;
  }

  getCurrentActivity() {
    const node = this.getCurrentNode();
    return node
      ? this.#game.activities.find(
          (activity) => activity.id === node.activityId,
        ) ?? null
      : null;
  }

  getVisitedNodeIds() {
    return [...this.#visited];
  }

  advance({ eventType } = {}) {
    if (!this.#currentNodeId) {
      throw new Error("O fluxo ainda não foi iniciado.");
    }
    if (!eventType) {
      throw new Error("Informe o evento que acionou a transição.");
    }

    const transition = this.#game.experienceFlow.transitions.find(
      (candidate) =>
        candidate.fromNodeId === this.#currentNodeId &&
        candidate.trigger?.type === "gameplay_event" &&
        candidate.trigger?.eventType === eventType,
    );

    if (!transition) {
      this.#currentNodeId = null;
      return null;
    }

    this.#currentNodeId = transition.toNodeId;
    this.#visited.push(this.#currentNodeId);
    return this.getCurrentActivity();
  }
}
