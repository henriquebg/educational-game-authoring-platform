import { mkdir, writeFile } from "node:fs/promises";
import {
  loadExampleGame,
  createRuntime,
  deterministicDependencies,
  playToEnd,
} from "./runtime-fixtures.mjs";

const game = await loadExampleGame();
const output = new URL(
  "../examples/sessions/",
  import.meta.url,
);
await mkdir(output, { recursive: true });

const profiles = [
  {
    player: {
      id: "student-ana",
      displayName: "Ana Souza",
      groupId: "ads-2026-1",
      groupName: "ADS — Turma 2026",
    },
    options: {},
    start: "2026-07-20T18:00:00.000Z",
  },
  {
    player: {
      id: "student-bruno",
      displayName: "Bruno Lima",
      groupId: "ads-2026-1",
      groupName: "ADS — Turma 2026",
    },
    options: {
      wrongQuizUnits: new Set(["question-adaptive"]),
      memoryMismatch: true,
    },
    start: "2026-07-20T18:30:00.000Z",
  },
  {
    player: {
      id: "student-carla",
      displayName: "Carla Mendes",
      groupId: "ads-2026-1",
      groupName: "ADS — Turma 2026",
    },
    options: {
      wrongQuizUnits: new Set([
        "question-corrective",
        "question-preventive-review",
      ]),
      wrongSequence: true,
      wrongPlacement: true,
    },
    start: "2026-07-20T19:00:00.000Z",
  },
  {
    player: {
      id: "student-diego",
      displayName: "Diego Alves",
      groupId: "ads-2026-1",
      groupName: "ADS — Turma 2026",
    },
    options: {
      memoryMismatch: true,
      wrongSequence: true,
    },
    start: "2026-07-20T19:30:00.000Z",
  },
];

for (const profile of profiles) {
  const runtime = createRuntime(
    game,
    profile.player,
    deterministicDependencies({
      start: profile.start,
      secondsPerTick: 5,
      idNamespace: profile.player.id,
    }),
  );
  const session = playToEnd(
    runtime,
    game,
    profile.options,
  );

  await writeFile(
    new URL(
      `${profile.player.id}.play-session.json`,
      output,
    ),
    JSON.stringify(session, null, 2) + "\n",
    "utf8",
  );
}

console.log(`${profiles.length} sessões de exemplo geradas.`);
