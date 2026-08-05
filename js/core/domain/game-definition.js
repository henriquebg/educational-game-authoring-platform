import { clone } from "../../shared/utils.js";
import { validateGameDefinition } from "../validation/game-definition-validator.js";

export class GameDefinition {
  constructor(data) {
    Object.assign(this, clone(data));
  }

  static validate(data, context) {
    return validateGameDefinition(data, context);
  }

  static fromJSON(data, context) {
    validateGameDefinition(data, context)
      .throwIfInvalid("Definição de jogo inválida");
    return new GameDefinition(data);
  }

  findActivity(activityId) {
    return this.activities.find((activity) => activity.id === activityId) ?? null;
  }

  findFlowNode(flowNodeId) {
    return this.experienceFlow.nodes
      .find((node) => node.id === flowNodeId) ?? null;
  }

  findActivityForFlowNode(flowNodeId) {
    const node = this.findFlowNode(flowNodeId);
    return node ? this.findActivity(node.activityId) : null;
  }

  findInteractionUnit(activityId, interactionUnitId) {
    return this.findActivity(activityId)
      ?.interactionUnits
      ?.find((unit) => unit.id === interactionUnitId) ?? null;
  }

  findMechanic(activityId, interactionUnitId, mechanicId) {
    return this.findInteractionUnit(activityId, interactionUnitId)
      ?.mechanics
      ?.find((mechanic) => mechanic.id === mechanicId) ?? null;
  }

  toJSON() {
    return clone(this);
  }
}
