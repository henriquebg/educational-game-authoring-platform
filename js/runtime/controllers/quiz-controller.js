import {
  createRuntimeEmitter,
  feedbackMessage,
  scoreForAttempt,
} from "./controller-utils.js";

export class QuizController {
  constructor(context) {
    this.context = context;
    this.units = context.activity.interactionUnits;
    this.index = 0;
    this.selectedOptionId = null;
    this.attempts = new Map();
    this.completed = new Map();
    this.feedback = null;
    this.phase = "ready";
    this.score = 0;
  }

  start() {
    this.phase = "active";
    this.#present();
    return this.getState();
  }

  select(optionId) {
    this.#assertActive();
    const unit = this.#current();
    if (!unit.content.options.some((option) => option.id === optionId)) {
      throw new Error("Alternativa inexistente.");
    }

    this.selectedOptionId = optionId;
    createRuntimeEmitter(this.context, unit)(
      "selection",
      "option_selected",
      { optionId },
    );
    return this.getState();
  }

  submit() {
    this.#assertActive();
    if (!this.selectedOptionId) {
      throw new Error("Selecione uma alternativa.");
    }

    const unit = this.#current();
    const emit = createRuntimeEmitter(this.context, unit);
    const attempt = (this.attempts.get(unit.id) ?? 0) + 1;
    this.attempts.set(unit.id, attempt);

    emit("attempts", "attempt_registered", {
      attempt,
      interactionUnitId: unit.id,
    });

    const correct =
      this.selectedOptionId === unit.content.correctOptionId;

    const evaluationPayload = {
      correct,
      attempt,
      selectedValue: this.selectedOptionId,
      expectedValue: unit.content.correctOptionId,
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
      this.completed.set(unit.id, {
        correct,
        attempts: attempt,
        scoreDelta,
      });

      emit("score", "score_changed", {
        scoreDelta,
        score: this.score,
      });
      emit("progression", "interaction_completed", {
        correct,
        attempts: attempt,
        scoreDelta,
      });

      this.phase = "feedback";
    } else {
      this.selectedOptionId = null;
    }

    return this.getState();
  }

  next() {
    if (this.phase !== "feedback") {
      throw new Error("A questão ainda não foi concluída.");
    }

    this.feedback = null;
    this.selectedOptionId = null;

    if (this.index >= this.units.length - 1) {
      this.phase = "completed";
      return this.getState();
    }

    this.index += 1;
    this.phase = "active";
    this.#present();
    return this.getState();
  }

  isCompleted() {
    return this.phase === "completed";
  }

  getState() {
    const unit = this.#current();
    return {
      templateId: "quiz",
      phase: this.phase,
      position: Math.min(this.index + 1, this.units.length),
      total: this.units.length,
      score: this.score,
      feedback: this.feedback,
      selectedOptionId: this.selectedOptionId,
      attempt: unit ? this.attempts.get(unit.id) ?? 0 : 0,
      maximumAttempts:
        this.context.activity.configuration.maximumAttempts,
      unit:
        unit && this.phase !== "completed"
          ? {
              id: unit.id,
              name: unit.name,
              prompt: unit.content.prompt,
              options: structuredClone(unit.content.options),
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

  #assertActive() {
    if (this.phase !== "active") {
      throw new Error("A questão não está disponível para resposta.");
    }
  }
}
