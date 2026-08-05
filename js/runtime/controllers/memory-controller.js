import {
  createRuntimeEmitter,
  feedbackMessage,
  scoreForAttempt,
} from "./controller-utils.js";

function shuffle(values, random) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

export class MemoryController {
  constructor(context) {
    this.context = context;
    this.unit = context.activity.interactionUnits[0];
    this.random = context.random;
    this.cards = shuffle(
      this.unit.content.pairs.flatMap((pair) => [
        {
          id: `${pair.id}-left`,
          pairId: pair.id,
          side: "left",
          text: pair.left,
        },
        {
          id: `${pair.id}-right`,
          pairId: pair.id,
          side: "right",
          text: pair.right,
        },
      ]),
      this.random,
    );
    this.revealed = [];
    this.matchedPairIds = new Set();
    this.attempt = 0;
    this.score = 0;
    this.feedback = null;
    this.phase = "ready";
    this.pendingMismatch = false;
  }

  start() {
    this.phase = "active";
    createRuntimeEmitter(this.context, this.unit)(
      "presentation",
      "interaction_presented",
      { totalPairs: this.unit.content.pairs.length },
    );
    return this.getState();
  }

  reveal(cardId) {
    if (this.phase !== "active") {
      throw new Error("O tabuleiro não está disponível.");
    }

    if (this.pendingMismatch) {
      throw new Error("Continue antes de selecionar novas cartas.");
    }

    const card = this.cards.find((candidate) => candidate.id === cardId);
    if (!card) throw new Error("Carta inexistente.");
    if (this.matchedPairIds.has(card.pairId)) return this.getState();
    if (this.revealed.some((candidate) => candidate.id === card.id)) {
      return this.getState();
    }

    const emit = createRuntimeEmitter(this.context, this.unit);
    this.revealed.push(card);

    emit("reveal", "card_revealed", {
      cardId: card.id,
      pairId: card.pairId,
      side: card.side,
    });

    if (this.revealed.length === 2) {
      this.#evaluatePair();
    }

    return this.getState();
  }

  continue() {
    if (!this.pendingMismatch) {
      return this.getState();
    }

    this.revealed = [];
    this.pendingMismatch = false;
    this.feedback = null;
    return this.getState();
  }

  isCompleted() {
    return this.phase === "completed";
  }

  getState() {
    return {
      templateId: "memory",
      phase: this.phase,
      score: this.score,
      feedback: this.feedback,
      pendingMismatch: this.pendingMismatch,
      matchedPairs: this.matchedPairIds.size,
      totalPairs: this.unit.content.pairs.length,
      cards: this.cards.map((card) => ({
        id: card.id,
        text: card.text,
        revealed:
          this.revealed.some((candidate) => candidate.id === card.id) ||
          this.matchedPairIds.has(card.pairId),
        matched: this.matchedPairIds.has(card.pairId),
      })),
      unit: {
        id: this.unit.id,
        name: this.unit.name,
        instructions: this.unit.content.instructions,
      },
    };
  }

  #evaluatePair() {
    const emit = createRuntimeEmitter(this.context, this.unit);
    const [first, second] = this.revealed;
    const correct =
      first.pairId === second.pairId &&
      first.side !== second.side;

    this.attempt += 1;

    emit("reveal", "pair_selected", {
      cardIds: [first.id, second.id],
      pairIds: [first.pairId, second.pairId],
    });

    emit("attempts", "attempt_registered", {
      attempt: this.attempt,
      interactionUnitId: this.unit.id,
    });

    const evaluationPayload = {
      correct,
      attempt: this.attempt,
      selectedValue: [first.id, second.id],
      expectedValue: correct ? first.pairId : null,
    };

    emit("evaluation", "evaluation_completed", evaluationPayload);
    emit(
      "evaluation",
      correct ? "evaluation_correct" : "evaluation_incorrect",
      evaluationPayload,
    );

    this.feedback = feedbackMessage(this.unit, correct);
    emit("feedback", "feedback_presented", {
      correct,
      attempt: this.attempt,
      message: this.feedback,
    });

    if (correct) {
      this.matchedPairIds.add(first.pairId);
      const scoreDelta = scoreForAttempt(
        this.context.activity.configuration,
        true,
        1,
      );
      this.score += scoreDelta;
      emit("score", "score_changed", {
        scoreDelta,
        score: this.score,
      });
      this.revealed = [];

      if (this.matchedPairIds.size === this.unit.content.pairs.length) {
        emit("progression", "interaction_completed", {
          correct: true,
          attempts: this.attempt,
          scoreDelta: this.score,
        });
        this.phase = "completed";
      }
    } else {
      this.pendingMismatch = true;
    }
  }
}
