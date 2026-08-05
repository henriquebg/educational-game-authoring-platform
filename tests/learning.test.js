import test from "node:test";
import assert from "node:assert/strict";
import {
  processEvidence,
  processLearningEvents,
  summarizeObjectives,
} from "../js/core/index.js";
import {
  createRuntime,
  deterministicDependencies,
  loadExampleGame,
  playToEnd,
} from "../scripts/runtime-fixtures.mjs";

test("gameplay events são convertidos em learning events pelas definições", async () => {
  const game = await loadExampleGame();
  const runtime = createRuntime(
    game,
    {
      id: "student-learning",
      displayName: "Estudante Learning",
    },
    deterministicDependencies(),
  );
  const session = playToEnd(runtime, game);
  const learningEvents = processLearningEvents(
    game,
    session.events,
  );

  assert.ok(learningEvents.length >= 6);
  assert.equal(
    learningEvents.every(
      (event) =>
        event.sourceEventId &&
        event.objectiveId &&
        event.mechanicId,
    ),
    true,
  );
});

test("evidências são derivadas sem modificar o event log bruto", async () => {
  const game = await loadExampleGame();
  const runtime = createRuntime(
    game,
    {
      id: "student-evidence",
      displayName: "Estudante Evidência",
    },
    deterministicDependencies(),
  );
  const session = playToEnd(runtime, game, {
    wrongQuizUnits: new Set(["question-corrective"]),
  });
  const originalEvents = structuredClone(session.events);

  const learningEvents = processLearningEvents(
    game,
    session.events,
  );
  const evidences = processEvidence(
    game,
    learningEvents,
  );
  const objectives = summarizeObjectives(
    game,
    evidences,
  );

  assert.equal(evidences.length, game.evidenceRules.length);
  assert.deepEqual(session.events, originalEvents);
  assert.equal(objectives.length, game.learningObjectives.length);
});

test("mapeamentos por unidade permitem objetivos diferentes no mesmo jogo", async () => {
  const game = await loadExampleGame();
  const objectiveIds = new Set(
    game.learningEventDefinitions.map(
      (definition) => definition.objectiveId,
    ),
  );

  assert.deepEqual(
    [...objectiveIds].sort(),
    [
      "objective-associate-maintenance",
      "objective-classify-maintenance",
      "objective-order-maintenance-process",
    ].sort(),
  );
});
