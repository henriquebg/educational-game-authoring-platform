import { createId } from "../../shared/utils.js";

function selectAttempts(events, policy) {
  if (policy === "all") return events;

  const byUnit = new Map();

  for (const event of events) {
    const key =
      `${event.flowNodeId ?? "no-node"}::${event.activityId}::${event.interactionUnitId}`;

    const current = byUnit.get(key);
    const attempt = Number(event.payload?.attempt ?? 1);
    const currentAttempt = Number(current?.payload?.attempt ?? 1);

    if (
      !current ||
      (policy === "first" && attempt < currentAttempt) ||
      (policy === "last" && attempt > currentAttempt)
    ) {
      byUnit.set(key, event);
    }
  }

  return [...byUnit.values()];
}

function interpret(score, minimum) {
  if (score >= minimum) return "achieved";
  if (score >= minimum * 0.5) return "developing";
  return "insufficient";
}

export function processEvidence(
  gameDefinition,
  learningEvents,
  {
    now = () => new Date().toISOString(),
    idFactory = () => createId("evidence"),
  } = {},
) {
  return gameDefinition.evidenceRules
    .filter((rule) => rule.enabled !== false)
    .map((rule) => {
      const related = learningEvents.filter(
        (event) => event.definitionId === rule.learningEventDefinitionId,
      );

      let source = related;
      let value;
      let score;

      switch (rule.strategyId) {
        case "accuracy": {
          source = selectAttempts(
            related,
            rule.parameters?.attemptPolicy ?? "first",
          );
          const correct = source.filter(
            (event) => event.payload?.correct === true,
          ).length;
          const total = source.length;
          value = {
            correct,
            total,
            accuracy: total ? correct / total : 0,
          };
          score = value.accuracy;
          break;
        }

        case "completion": {
          value = source.length > 0;
          score = value ? 1 : 0;
          break;
        }

        case "attempts": {
          const attempts = source.map(
            (event) => Number(event.payload?.attempt ?? 1),
          );
          const average =
            attempts.length
              ? attempts.reduce((sum, item) => sum + item, 0)
                / attempts.length
              : 0;
          const target = Number(rule.parameters?.maximumAverage ?? 2);
          value = { average, count: attempts.length };
          score = average === 0
            ? 0
            : Math.max(0, Math.min(1, target / average));
          break;
        }

        case "count": {
          const minimumCount = Number(rule.parameters?.minimumCount ?? 1);
          value = source.length;
          score = minimumCount > 0
            ? Math.min(1, value / minimumCount)
            : 1;
          break;
        }

        default:
          throw new Error(
            `Estratégia de evidência desconhecida: ${rule.strategyId}.`,
          );
      }

      const minimum = Number(rule.parameters?.minimum ?? 0.8);

      return {
        id: idFactory(),
        ruleId: rule.id,
        learningEventDefinitionId: rule.learningEventDefinitionId,
        objectiveId: rule.objectiveId,
        evidenceType: rule.strategyId,
        value,
        score,
        interpretation: interpret(score, minimum),
        generatedAt: now(),
        sourceLearningEventIds: source.map((event) => event.id),
        sourceGameplayEventIds: source.map((event) => event.sourceEventId),
      };
    });
}

export function summarizeObjectives(gameDefinition, evidences) {
  return gameDefinition.learningObjectives.map((objective) => {
    const definitions = gameDefinition.learningEventDefinitions.filter(
      (definition) => definition.objectiveId === objective.id,
    );

    const weighted = definitions.map((definition) => {
      const evidence = evidences.find(
        (candidate) =>
          candidate.learningEventDefinitionId === definition.id,
      );

      return {
        weight: Number(definition.weight ?? 1),
        score: Number(evidence?.score ?? 0),
      };
    });

    const totalWeight = weighted.reduce(
      (sum, item) => sum + item.weight,
      0,
    );
    const score = totalWeight
      ? weighted.reduce(
          (sum, item) => sum + item.weight * item.score,
          0,
        ) / totalWeight
      : 0;
    const minimum =
      objective.successCriteria?.[0]?.value ?? 0.8;

    return {
      objectiveId: objective.id,
      statement: objective.statement,
      score,
      interpretation: interpret(score, minimum),
      evidenceCount: weighted.length,
    };
  });
}
