import {
  createRuntimeEmitter,
  feedbackMessage,
  scoreForAttempt,
} from "./controller-utils.js";

export class SequencingController {
  constructor(context) {
    this.context = context;
    this.units = context.activity.interactionUnits;
    this.index = 0;
    this.orders = new Map();
    this.attempts = new Map();
    this.completed = new Map();
    this.score = 0;
    this.feedback = null;
    this.phase = "ready";
  }

  start() {
    this.phase = "active";
    this.#ensureOrder();
    this.#present();
    return this.getState();
  }

  move(itemId, direction) {
    if (this.phase !== "active") {
      throw new Error("A sequência não está disponível.");
    }

    const unit = this.#current();
    const order = this.orders.get(unit.id);
    const index = order.indexOf(itemId);
    const target = direction === "up" ? index - 1 : index + 1;

    if (index < 0 || target < 0 || target >= order.length) {
      return this.getState();
    }

    [order[index], order[target]] = [order[target], order[index]];

    createRuntimeEmitter(this.context, unit)(
      "reorder",
      "sequence_changed",
      { order: [...order] },
    );

    return this.getState();
  }

  submit() {
    if (this.phase !== "active") {
      throw new Error("A sequência não está disponível.");
    }

    const unit = this.#current();
    const emit = createRuntimeEmitter(this.context, unit);
    const order = this.orders.get(unit.id);
    const attempt = (this.attempts.get(unit.id) ?? 0) + 1;
    this.attempts.set(unit.id, attempt);

    emit("reorder", "sequence_submitted", {
      order: [...order],
    });
    emit("attempts", "attempt_registered", {
      attempt,
      interactionUnitId: unit.id,
    });

    const correct =
      JSON.stringify(order) === JSON.stringify(unit.content.correctOrder);

    const evaluationPayload = {
      correct,
      attempt,
      selectedValue: [...order],
      expectedValue: [...unit.content.correctOrder],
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
      throw new Error("A sequência ainda não foi concluída.");
    }

    this.feedback = null;

    if (this.index >= this.units.length - 1) {
      this.phase = "completed";
      return this.getState();
    }

    this.index += 1;
    this.phase = "active";
    this.#ensureOrder();
    this.#present();
    return this.getState();
  }

  isCompleted() {
    return this.phase === "completed";
  }

  getState() {
    const unit = this.#current();
    const order = unit ? this.orders.get(unit.id) ?? [] : [];

    return {
      templateId: "sequencing",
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
              items: order.map((id) =>
                structuredClone(
                  unit.content.items.find((item) => item.id === id),
                ),
              ),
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

  #ensureOrder() {
    const unit = this.#current();
    if (!this.orders.has(unit.id)) {
      this.orders.set(
        unit.id,
        unit.content.items.map((item) => item.id),
      );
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
