import test from "node:test";
import assert from "node:assert/strict";
import {
  GameDefinition,
} from "../js/core/index.js";
import {
  createDefaultMechanicPluginRegistry,
} from "../js/plugins/mechanics/index.js";
import {
  createDefaultActivityTemplateRegistry,
} from "../js/templates/index.js";
import {
  loadBiologyExampleGame,
  loadExampleGame,
} from "../scripts/runtime-fixtures.mjs";

const context = () => ({
  mechanicPluginRegistry:
    createDefaultMechanicPluginRegistry(),
  activityTemplateRegistry:
    createDefaultActivityTemplateRegistry(),
});

test("exemplo de engenharia é válido e contém cenas e quatro estilos de gameplay", async () => {
  const game = await loadExampleGame();
  const result = GameDefinition.validate(game, context());

  assert.equal(result.isValid, true);
  assert.deepEqual(
    game.activities.map((activity) => activity.templateId),
    [
      "scene",
      "quiz",
      "scene",
      "sequencing",
      "memory",
      "drag-drop",
      "scene",
    ],
  );
});

test("questão é unidade de interação composta por várias mecânicas", async () => {
  const game = await loadExampleGame();
  const question =
    game.activities
      .find((activity) => activity.templateId === "quiz")
      .interactionUnits[0];

  assert.equal(question.type, "question");
  assert.ok(question.mechanics.length >= 7);
  assert.ok(
    question.mechanics.some(
      (mechanic) => mechanic.pluginId === "feedback",
    ),
  );
  assert.ok(
    question.mechanics.some(
      (mechanic) => mechanic.pluginId === "evaluation",
    ),
  );
});

test("feedback é reutilizado em todos os templates avaliativos", async () => {
  const game = await loadExampleGame();

  assert.equal(
    game.activities
      .filter((activity) => activity.kind === "game")
      .every((activity) =>
      activity.interactionUnits.every((unit) =>
        unit.mechanics.some(
          (mechanic) => mechanic.pluginId === "feedback",
        ),
      ),
    ),
    true,
  );
});

test("definição de evento de aprendizagem referencia mecânica capaz", async () => {
  const game = await loadExampleGame();
  const definition = game.learningEventDefinitions[0];
  const result = GameDefinition.validate(game, context());

  assert.equal(result.isValid, true);
  assert.match(definition.source.mechanicId, /evaluation/);
  assert.equal(definition.source.eventType, "evaluation_completed");
});

test("evento de mecânica sem capacidade pedagógica é rejeitado", async () => {
  const game = await loadExampleGame();
  const definition = game.learningEventDefinitions[0];
  const activity = game.activities.find(
    (candidate) => candidate.id === definition.source.activityId,
  );
  const unit = activity.interactionUnits.find(
    (candidate) =>
      candidate.id === definition.source.interactionUnitId,
  );
  const presentation = unit.mechanics.find(
    (mechanic) => mechanic.role === "presentation",
  );

  definition.source.mechanicId = presentation.id;
  definition.source.eventType = "interaction_presented";

  const result = GameDefinition.validate(game, context());

  assert.equal(result.isValid, false);
  assert.ok(
    result.errors.some(
      (issue) => issue.code === "event_not_learning_capable",
    ),
  );
});

test("exemplo de biologia é válido e reutiliza a mesma atividade em dois nós", async () => {
  const game = await loadBiologyExampleGame();
  const result = GameDefinition.validate(game, context());
  const memoryNodes = game.experienceFlow.nodes.filter(
    (node) => node.activityId === "bio-memory-organelles",
  );

  assert.equal(result.isValid, true);
  assert.equal(result.warnings.length, 0);
  assert.equal(memoryNodes.length, 2);
  assert.notEqual(memoryNodes[0].id, memoryNodes[1].id);
});
