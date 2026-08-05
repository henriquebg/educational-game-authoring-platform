import test from "node:test";
import assert from "node:assert/strict";
import {
  createRuntime,
  deterministicDependencies,
  loadBiologyExampleGame,
  loadExampleGame,
  playToEnd,
} from "../scripts/runtime-fixtures.mjs";

test("runtime percorre o caminho correto do fluxo heterogêneo", async () => {
  const game = await loadExampleGame();
  const runtime = createRuntime(
    game,
    {
      id: "student-test",
      displayName: "Estudante Teste",
      groupId: "ads-test",
      groupName: "Turma Teste",
    },
    deterministicDependencies(),
  );

  const session = playToEnd(runtime, game);

  assert.equal(session.session.status, "completed");
  assert.equal(session.summary.completedActivities, 6);
  assert.deepEqual(
    session.events
      .filter((event) => event.type === "activity_started")
      .map((event) => event.payload.templateId),
    ["scene", "quiz", "sequencing", "memory", "drag-drop", "scene"],
  );
  assert.ok(
    session.events.some(
      (event) => event.type === "quiz_completo_correto",
    ),
  );
  assert.equal(runtime.validate().isValid, true);
});

test("resultado incorreto do quiz percorre a cena de apoio e a ocorrência duplicada", async () => {
  const game = await loadExampleGame();
  const runtime = createRuntime(
    game,
    {
      id: "student-branch",
      displayName: "Estudante Branch",
    },
    deterministicDependencies(),
  );

  const session = playToEnd(runtime, game, {
    wrongQuizUnits: new Set(["question-corrective"]),
  });
  const startedNodeIds = session.events
    .filter((event) => event.type === "activity_started")
    .map((event) => event.flowNodeId);

  assert.ok(startedNodeIds.includes("flow-remediation"));
  assert.ok(startedNodeIds.includes("flow-sequence-supported"));
  assert.ok(!startedNodeIds.includes("flow-sequence-direct"));
  assert.ok(
    session.events.some(
      (event) => event.type === "quiz_completo_errado",
    ),
  );
});

test("sessão preserva jogador, turma e sequência integral de eventos", async () => {
  const game = await loadExampleGame();
  const runtime = createRuntime(
    game,
    {
      id: "student-001",
      displayName: "Ana Teste",
      groupId: "group-01",
      groupName: "Turma 01",
    },
    deterministicDependencies(),
  );

  const session = playToEnd(runtime, game, {
    memoryMismatch: true,
    wrongSequence: true,
  });

  assert.equal(session.session.player.id, "student-001");
  assert.equal(session.session.player.displayName, "Ana Teste");
  assert.equal(session.session.player.groupId, "group-01");
  assert.deepEqual(
    session.events.map((event) => event.sequence),
    session.events.map((_, index) => index),
  );
  assert.ok(
    session.events.some(
      (event) => event.type === "evaluation_incorrect",
    ),
  );
  assert.ok(
    session.events.some(
      (event) => event.type === "feedback_presented",
    ),
  );
});

test("runtime rejeita sessão sem identificação do jogador", async () => {
  const game = await loadExampleGame();

  assert.throws(
    () =>
      createRuntime(
        game,
        {
          id: "",
          displayName: "",
        },
        deterministicDependencies(),
      ),
    /identificador e o nome/,
  );
});

test("exemplo de biologia executa o caminho de revisão quando o diagnóstico falha", async () => {
  const game = await loadBiologyExampleGame();
  const runtime = createRuntime(
    game,
    {
      id: "student-biology",
      displayName: "Estudante Biologia",
    },
    deterministicDependencies(),
  );

  const session = playToEnd(runtime, game, {
    wrongQuizUnits: new Set([
      "bio-question-mitochondria",
    ]),
  });
  const visited = session.events
    .filter((event) => event.type === "activity_started")
    .map((event) => event.flowNodeId);

  assert.equal(session.session.status, "completed");
  assert.ok(visited.includes("bio-flow-review"));
  assert.ok(visited.includes("bio-flow-memory-supported"));
  assert.ok(!visited.includes("bio-flow-memory-direct"));
});
