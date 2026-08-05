import { QuizController } from "./quiz-controller.js";
import { MemoryController } from "./memory-controller.js";
import { SequencingController } from "./sequencing-controller.js";
import { DragDropController } from "./drag-drop-controller.js";
import { SceneController } from "./scene-controller.js";

export function createActivityController(context) {
  switch (context.activity.templateId) {
    case "quiz":
      return new QuizController(context);
    case "memory":
      return new MemoryController(context);
    case "sequencing":
      return new SequencingController(context);
    case "drag-drop":
      return new DragDropController(context);
    case "scene":
      return new SceneController(context);
    default:
      throw new Error(
        `Controlador não implementado para ${context.activity.templateId}.`,
      );
  }
}
