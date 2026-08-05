import {
  processEvidence,
  processLearningEvents,
  summarizeObjectives,
  validatePlaySession,
} from "../core/index.js";

function average(values) {
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : 0;
}

function groupBy(values, selector) {
  const groups = new Map();

  for (const value of values) {
    const key = selector(value);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(value);
  }

  return groups;
}

function firstAttemptEvaluations(events) {
  const byUnit = new Map();

  for (const event of events.filter(
    (candidate) => candidate.type === "evaluation_completed",
  )) {
    const key =
      `${event.flowNodeId ?? "no-node"}::${event.activityId}::${event.interactionUnitId}`;

    if (!byUnit.has(key)
        || Number(event.payload.attempt ?? 1)
          < Number(byUnit.get(key).payload.attempt ?? 1)) {
      byUnit.set(key, event);
    }
  }

  return [...byUnit.values()];
}

function activityDurations(events) {
  const starts = new Map();
  const results = [];

  for (const event of events) {
    if (event.type === "activity_started") {
      starts.set(
        event.flowNodeId ?? event.activityId,
        event.timestamp,
      );
    }

    if (event.type === "activity_completed") {
      const startedAt = starts.get(
        event.flowNodeId ?? event.activityId,
      );
      results.push({
        flowNodeId: event.flowNodeId,
        activityId: event.activityId,
        startedAt,
        completedAt: event.timestamp,
        durationMs:
          startedAt
            ? Math.max(
                0,
                new Date(event.timestamp) - new Date(startedAt),
              )
            : Number(event.payload.durationMs ?? 0),
        score: Number(event.payload.score ?? 0),
      });
    }
  }

  return results;
}

function sessionInsights(session) {
  const events = session.events;
  const evaluations = events.filter(
    (event) => event.type === "evaluation_completed",
  );
  const errors = evaluations.filter(
    (event) => event.payload.correct === false,
  );
  const feedback = events.filter(
    (event) => event.type === "feedback_presented",
  );

  let correctedAfterFeedback = 0;
  const lastIncorrectByUnit = new Map();

  for (const event of events) {
    const key =
      `${event.flowNodeId ?? "no-node"}::${event.activityId}::${event.interactionUnitId}`;

    if (
      event.type === "evaluation_completed" &&
      event.payload.correct === false
    ) {
      lastIncorrectByUnit.set(key, event);
    }

    if (
      event.type === "evaluation_completed" &&
      event.payload.correct === true &&
      lastIncorrectByUnit.has(key)
    ) {
      correctedAfterFeedback += 1;
      lastIncorrectByUnit.delete(key);
    }
  }

  const presented = events.filter(
    (event) => event.type === "interaction_presented",
  );
  const firstActionByUnit = new Map();

  for (const event of events) {
    const key =
      `${event.flowNodeId ?? "no-node"}::${event.activityId}::${event.interactionUnitId}`;
    if (
      event.interactionUnitId &&
      event.type !== "interaction_presented" &&
      !firstActionByUnit.has(key)
    ) {
      firstActionByUnit.set(key, event);
    }
  }

  const responseTimes = presented
    .map((event) => {
      const key =
        `${event.flowNodeId ?? "no-node"}::${event.activityId}::${event.interactionUnitId}`;
      const action = firstActionByUnit.get(key);
      return action
        ? Math.max(
            0,
            new Date(action.timestamp) - new Date(event.timestamp),
          )
        : null;
    })
    .filter((value) => value !== null);

  return {
    errorCount: errors.length,
    feedbackCount: feedback.length,
    correctedAfterFeedback,
    averageInitialResponseTimeMs: average(responseTimes),
    abandoned: session.session.status === "abandoned",
  };
}

export function analyzeSession(
  gameDefinition,
  session,
  dependencies = {},
) {
  validatePlaySession(session, gameDefinition)
    .throwIfInvalid("Sessão inválida");

  const learningEvents = processLearningEvents(
    gameDefinition,
    session.events,
    dependencies,
  );
  const evidences = processEvidence(
    gameDefinition,
    learningEvents,
    dependencies,
  );
  const objectiveSummaries = summarizeObjectives(
    gameDefinition,
    evidences,
  );

  return {
    session,
    learningEvents,
    evidences,
    objectiveSummaries,
    activityDurations: activityDurations(session.events),
    insights: sessionInsights(session),
  };
}

export function analyzeClass(gameDefinition, sessions) {
  const analyzedSessions = sessions.map(
    (session) => analyzeSession(gameDefinition, session),
  );
  const players = groupBy(
    analyzedSessions,
    (item) => item.session.session.player.id,
  );

  const completed = analyzedSessions.filter(
    (item) => item.session.session.status === "completed",
  );

  const classSummary = {
    sessionCount: analyzedSessions.length,
    playerCount: players.size,
    groupCount: new Set(
      analyzedSessions
        .map(
          (item) =>
            item.session.session.player.groupId ?? "ungrouped",
        ),
    ).size,
    completionRate:
      analyzedSessions.length
        ? completed.length / analyzedSessions.length
        : 0,
    averageAccuracy: average(
      analyzedSessions.map(
        (item) => Number(item.session.summary.accuracy ?? 0),
      ),
    ),
    averageDurationMs: average(
      analyzedSessions.map(
        (item) => Number(item.session.summary.durationMs ?? 0),
      ),
    ),
    totalEvents: analyzedSessions.reduce(
      (sum, item) => sum + item.session.events.length,
      0,
    ),
  };

  const objectiveResults = gameDefinition.learningObjectives.map(
    (objective) => {
      const results = analyzedSessions
        .map((item) =>
          item.objectiveSummaries.find(
            (summary) =>
              summary.objectiveId === objective.id,
          ),
        )
        .filter(Boolean);

      return {
        objectiveId: objective.id,
        statement: objective.statement,
        averageScore: average(results.map((result) => result.score)),
        achievedCount: results.filter(
          (result) => result.interpretation === "achieved",
        ).length,
        developingCount: results.filter(
          (result) => result.interpretation === "developing",
        ).length,
        insufficientCount: results.filter(
          (result) => result.interpretation === "insufficient",
        ).length,
      };
    },
  );

  const activityResults = gameDefinition.activities.map(
    (activity) => {
      const durations = analyzedSessions.flatMap(
        (item) =>
          item.activityDurations
            .filter(
              (duration) => duration.activityId === activity.id,
            )
            .map((duration) => duration.durationMs),
      );

      const evaluations = analyzedSessions.flatMap(
        (item) =>
          firstAttemptEvaluations(item.session.events).filter(
            (event) => event.activityId === activity.id,
          ),
      );

      return {
        activityId: activity.id,
        name: activity.name,
        templateId: activity.templateId,
        sessionCount: durations.length,
        averageDurationMs: average(durations),
        firstAttemptAccuracy:
          evaluations.length
            ? evaluations.filter(
                (event) => event.payload.correct === true,
              ).length / evaluations.length
            : 0,
      };
    },
  );

  const interactionUnitResults = gameDefinition.activities.flatMap(
    (activity) =>
      activity.interactionUnits.map((unit) => {
        const evaluations = analyzedSessions.flatMap(
          (item) =>
            firstAttemptEvaluations(item.session.events).filter(
              (event) =>
                event.activityId === activity.id &&
                event.interactionUnitId === unit.id,
            ),
        );

        return {
          activityId: activity.id,
          activityName: activity.name,
          interactionUnitId: unit.id,
          unitName: unit.name,
          attempts: evaluations.length,
          firstAttemptAccuracy:
            evaluations.length
              ? evaluations.filter(
                  (event) => event.payload.correct === true,
                ).length / evaluations.length
              : 0,
        };
      }),
  );

  const playerResults = [...players.entries()].map(
    ([playerId, items]) => {
      const ordered = [...items].sort(
        (left, right) =>
          new Date(left.session.session.startedAt)
          - new Date(right.session.session.startedAt),
      );
      const latest = ordered.at(-1);

      return {
        playerId,
        displayName:
          latest.session.session.player.displayName,
        groupId:
          latest.session.session.player.groupId ?? "",
        groupName:
          latest.session.session.player.groupName ?? "",
        sessionCount: items.length,
        completedSessions: items.filter(
          (item) =>
            item.session.session.status === "completed",
        ).length,
        averageAccuracy: average(
          items.map(
            (item) =>
              Number(item.session.summary.accuracy ?? 0),
          ),
        ),
        latestAccuracy:
          Number(latest.session.summary.accuracy ?? 0),
        sessions: ordered,
      };
    },
  );

  return {
    classSummary,
    objectiveResults,
    activityResults,
    interactionUnitResults,
    playerResults,
    analyzedSessions,
  };
}
