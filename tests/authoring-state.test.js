import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  AuthoringState,
} from "../js/authoring/authoring-state.js";
import {
  createDefaultActivityTemplateRegistry,
} from "../js/templates/index.js";

async function emptyGame() {
  return JSON.parse(
    await readFile(
      new URL(
        "../examples/game-empty.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
}

test("autoria separa catálogo de atividades das ocorrências no fluxo", async () => {
  const state = new AuthoringState({
    document: await emptyGame(),
    templateRegistry:
      createDefaultActivityTemplateRegistry(),
  });

  const memoryId = state.addActivity("memory");
  const firstNodeCount =
    state.document.experienceFlow.nodes.length;
  const firstMemoryNode = state.addFlowNode(memoryId, {
    x: 120,
    y: -80,
  });
  const secondMemoryNode = state.addFlowNode(memoryId, {
    x: 120,
    y: 80,
  });

  assert.equal(
    state.document.experienceFlow.nodes.length,
    firstNodeCount + 2,
  );
  assert.deepEqual(
    state.document.experienceFlow.nodes
      .filter((node) => node.activityId === memoryId)
      .map((node) => node.id),
    [firstMemoryNode, secondMemoryNode],
  );
});

test("autoria cria vínculo objetivo-evento sem promover a unidade a template ou LGM monolítica", async () => {
  const state = new AuthoringState({
    document: await emptyGame(),
    templateRegistry:
      createDefaultActivityTemplateRegistry(),
  });

  const activityId = state.addActivity("quiz");
  const activity = state.document.activities.find(
    (candidate) => candidate.id === activityId,
  );
  const unit = activity.interactionUnits[0];
  const evaluation = unit.mechanics.find(
    (mechanic) => mechanic.role === "evaluation",
  );

  state.addLearningEventDefinition({
    activityId: activity.id,
    interactionUnitId: unit.id,
    objectiveId: state.document.learningObjectives[0].id,
    mechanicId: evaluation.id,
    eventType: "evaluation_completed",
  });

  assert.equal(
    state.document.learningEventDefinitions.length,
    1,
  );
  assert.equal(state.document.evidenceRules.length, 1);
  assert.equal(
    state.document.learningEventDefinitions[0].source.mechanicId,
    evaluation.id,
  );
  assert.equal(unit.learning, undefined);
});
