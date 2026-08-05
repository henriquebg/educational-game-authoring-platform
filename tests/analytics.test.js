import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeClass,
  analyzeSession,
} from "../js/analytics/class-analytics.js";
import {
  createRuntime,
  deterministicDependencies,
  loadExampleGame,
  playToEnd,
} from "../scripts/runtime-fixtures.mjs";

async function sessionFor(game, id, name, options, start) {
  const runtime = createRuntime(
    game,
    {
      id,
      displayName: name,
      groupId: "ads-2026-1",
      groupName: "ADS — Turma 2026",
    },
    deterministicDependencies({ start }),
  );

  return playToEnd(runtime, game, options);
}

test("analytics agrega múltiplas sessões e jogadores", async () => {
  const game = await loadExampleGame();
  const sessions = [
    await sessionFor(
      game,
      "student-a",
      "Ana",
      {},
      "2026-07-20T18:00:00.000Z",
    ),
    await sessionFor(
      game,
      "student-b",
      "Bruno",
      { memoryMismatch: true },
      "2026-07-20T19:00:00.000Z",
    ),
    await sessionFor(
      game,
      "student-a",
      "Ana",
      { wrongSequence: true },
      "2026-07-21T18:00:00.000Z",
    ),
  ];

  const result = analyzeClass(game, sessions);

  assert.equal(result.classSummary.sessionCount, 3);
  assert.equal(result.classSummary.playerCount, 2);
  assert.equal(result.classSummary.groupCount, 1);
  assert.equal(result.playerResults.length, 2);
  assert.equal(
    result.playerResults.find(
      (player) => player.playerId === "student-a",
    ).sessionCount,
    2,
  );
});

test("análise individual mantém traço e gera insights", async () => {
  const game = await loadExampleGame();
  const session = await sessionFor(
    game,
    "student-trace",
    "Trace",
    {
      wrongQuizUnits: new Set(["question-adaptive"]),
      memoryMismatch: true,
    },
    "2026-07-20T20:00:00.000Z",
  );

  const analyzed = analyzeSession(game, session);

  assert.equal(
    analyzed.session.events.length,
    session.events.length,
  );
  assert.ok(analyzed.insights.errorCount >= 2);
  assert.ok(analyzed.insights.correctedAfterFeedback >= 1);
  assert.ok(analyzed.learningEvents.length > 0);
});
