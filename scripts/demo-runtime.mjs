import {
  loadExampleGame,
  createRuntime,
  deterministicDependencies,
  playToEnd,
} from "./runtime-fixtures.mjs";
import {
  processLearningEvents,
  processEvidence,
  summarizeObjectives,
} from "../js/core/index.js";

const game = await loadExampleGame();
const runtime = createRuntime(
  game,
  {
    id: "student-demo",
    displayName: "Estudante de demonstração",
    groupId: "ads-2026-1",
    groupName: "ADS — Turma 2026",
  },
  deterministicDependencies(),
);

const session = playToEnd(runtime, game, {
  wrongQuizUnits: new Set(["question-adaptive"]),
  memoryMismatch: true,
  wrongSequence: true,
});

const validation = runtime.validate();
const learningEvents = processLearningEvents(
  game,
  session.events,
  {
    now: () => "2026-07-21T19:00:00.000Z",
    idFactory: (() => {
      let id = 0;
      return () => `learning-event-demo-${id++}`;
    })(),
  },
);
const evidences = processEvidence(
  game,
  learningEvents,
  {
    now: () => "2026-07-21T19:01:00.000Z",
    idFactory: (() => {
      let id = 0;
      return () => `evidence-demo-${id++}`;
    })(),
  },
);
const objectiveSummaries = summarizeObjectives(
  game,
  evidences,
);

console.log(
  JSON.stringify(
    {
      validation: validation.toJSON(),
      sessionSummary: session.summary,
      eventCount: session.events.length,
      learningEventCount: learningEvents.length,
      evidenceCount: evidences.length,
      objectiveSummaries,
    },
    null,
    2,
  ),
);

if (!validation.isValid) process.exitCode = 1;
