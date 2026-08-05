import {
  createRuntimeEmitter,
  feedbackMessage,
  scoreForAttempt,
} from "./controller-utils.js";

export class DragDropController {
  constructor(context) {
    this.context = context;
    this.units = context.activity.interactionUnits;
    this.index = 0;
    this.placements = new Map();
    this.attempts = new Map();
    this.completed = new Map();
    this.score = 0;
    this.feedback = null;
    this.phase = "ready";
  }

  start() {
    this.phase = "active";
    this.#ensurePlacements();
    this.#present();
    return this.getState();
  }

  place(itemId, zoneId) {
    if (this.phase !== "active") {
      throw new Error("O encaixe não está disponível.");
    }

    const unit = this.#current();
    if (!unit.content.items.some((item) => item.id === itemId)) {
      throw new Error("Item inexistente.");
    }
    if (!unit.content.zones.some((zone) => zone.id === zoneId)) {
      throw new Error("Zona inexistente.");
    }

    this.placements.get(unit.id)[itemId] = zoneId;

    createRuntimeEmitter(this.context, unit)(
      "placement",
      "item_placed",
      { itemId, zoneId },
    );

    return this.getState();
  }

  submit() {
    if (this.phase !== "active") {
      throw new Error("O encaixe não está disponível.");
    }

    const unit = this.#current();
    const emit = createRuntimeEmitter(this.context, unit);
    const placements = this.placements.get(unit.id);
    const attempt = (this.attempts.get(unit.id) ?? 0) + 1;
    this.attempts.set(unit.id, attempt);

    emit("placement", "placement_submitted", {
      placements: structuredClone(placements),
    });
    emit("attempts", "attempt_registered", {
      attempt,
      interactionUnitId: unit.id,
    });

    const expected = unit.content.expectedPlacements;
    const correct = unit.content.items.every(
      (item) => placements[item.id] === expected[item.id],
    );

    const evaluationPayload = {
      correct,
      attempt,
      selectedValue: structuredClone(placements),
      expectedValue: structuredClone(expected),
    };

    emit("evaluation", "evaluation_completed", evaluationPayload);
    emit(
      "evaluation",
      correct ? "evaluation_correct" : "evaluation_incorrect",
      evaluationPayload,
    );

    this.feedback = feedbackMessage(unit, correct);
    emit("feedback", "feedback_presented", {
      correct,
      attempt,
      message: this.feedback,
    });

    const maximumAttempts =
      Number(this.context.activity.configuration.maximumAttempts ?? 1);
    const finishUnit =
      correct ||
      !this.context.activity.configuration.retryOnIncorrect ||
      attempt >= maximumAttempts;

    if (finishUnit) {
      const scoreDelta = scoreForAttempt(
        this.context.activity.configuration,
        correct,
        attempt,
      );
      this.score += scoreDelta;

      emit("score", "score_changed", {
        scoreDelta,
        score: this.score,
      });
      emit("progression", "interaction_completed", {
        correct,
        attempts: attempt,
        scoreDelta,
      });
      this.completed.set(unit.id, {
        correct,
        attempts: attempt,
        scoreDelta,
      });
      this.phase = "feedback";
    }

    return this.getState();
  }

  next() {
    if (this.phase !== "feedback") {
      throw new Error("O encaixe ainda não foi concluído.");
    }

    this.feedback = null;

    if (this.index >= this.units.length - 1) {
      this.phase = "completed";
      return this.getState();
    }

    this.index += 1;
    this.phase = "active";
    this.#ensurePlacements();
    this.#present();
    return this.getState();
  }

  isCompleted() {
    return this.phase === "completed";
  }

  getState() {
    const unit = this.#current();
    const placements = unit
      ? this.placements.get(unit.id) ?? {}
      : {};

    return {
      templateId: "drag-drop",
      phase: this.phase,
      position: Math.min(this.index + 1, this.units.length),
      total: this.units.length,
      score: this.score,
      feedback: this.feedback,
      attempt: unit ? this.attempts.get(unit.id) ?? 0 : 0,
      maximumAttempts:
        this.context.activity.configuration.maximumAttempts,
      unit:
        unit && this.phase !== "completed"
          ? {
              id: unit.id,
              name: unit.name,
              prompt: unit.content.prompt,
              items: structuredClone(unit.content.items),
              zones: structuredClone(unit.content.zones),
              placements: structuredClone(placements),
            }
          : null,
      results: [...this.completed.entries()].map(
        ([interactionUnitId, value]) => ({
          interactionUnitId,
          ...value,
        }),
      ),
    };
  }

  #current() {
    return this.units[this.index] ?? null;
  }

  #ensurePlacements() {
    const unit = this.#current();
    if (!this.placements.has(unit.id)) {
      this.placements.set(unit.id, {});
    }
  }

  #present() {
    const unit = this.#current();
    createRuntimeEmitter(this.context, unit)(
      "presentation",
      "interaction_presented",
      {
        position: this.index + 1,
        total: this.units.length,
      },
    );
  }
}
