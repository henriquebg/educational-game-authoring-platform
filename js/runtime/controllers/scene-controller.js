import {
  createRuntimeEmitter,
} from "./controller-utils.js";

export class SceneController {
  constructor(context) {
    this.context = context;
    this.unit = context.activity.interactionUnits[0];
    this.phase = "ready";
  }

  start() {
    this.phase = "active";
    createRuntimeEmitter(this.context, this.unit)(
      "presentation",
      "interaction_presented",
      {
        contentType: "scene",
        title: this.unit.content.title,
      },
    );
    return this.getState();
  }

  continue() {
    if (this.phase !== "active") {
      throw new Error("A cena não está disponível para avanço.");
    }

    createRuntimeEmitter(this.context, this.unit)(
      "progression",
      "interaction_completed",
      {
        correct: true,
        attempts: 1,
        scoreDelta: 0,
      },
    );
    this.phase = "completed";
    return this.getState();
  }

  isCompleted() {
    return this.phase === "completed";
  }

  getState() {
    return {
      templateId: "scene",
      phase: this.phase,
      score: 0,
      unit: this.phase === "completed"
        ? null
        : {
            id: this.unit.id,
            name: this.unit.name,
            title: this.unit.content.title,
            body: this.unit.content.body,
            mediaUrl: this.unit.content.mediaUrl ?? "",
            continueLabel:
              this.unit.content.continueLabel || "Continuar",
          },
      results: [
        {
          interactionUnitId: this.unit.id,
          correct: true,
          attempts: 1,
          scoreDelta: 0,
        },
      ],
    };
  }
}
