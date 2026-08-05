export function findMechanic(unit, role) {
  const mechanic = unit.mechanics.find(
    (candidate) => candidate.role === role,
  );

  if (!mechanic) {
    throw new Error(
      `A unidade ${unit.id} não possui a mecânica com papel ${role}.`,
    );
  }

  return mechanic;
}

export function createRuntimeEmitter(context, unit) {
  return function emit(role, type, payload = {}) {
    const mechanic = findMechanic(unit, role);

    context.eventBus.emit({
      type,
      flowNodeId: context.flowNode.id,
      activityId: context.activity.id,
      interactionUnitId: unit.id,
      mechanicId: mechanic.id,
      payload,
    });
  };
}

export function scoreForAttempt(configuration, correct, attempt) {
  if (!correct) {
    return Number(configuration.incorrectPoints ?? 0);
  }

  const base = Number(configuration.correctPoints ?? 10);
  const penalty = Number(configuration.retryPenalty ?? 0);
  return Math.max(0, base - Math.max(0, attempt - 1) * penalty);
}

export function feedbackMessage(unit, correct) {
  const feedback = unit.content?.feedback ?? {};
  if (correct) {
    return feedback.correct || "Resposta correta.";
  }
  return feedback.incorrect || "Resposta incorreta.";
}
