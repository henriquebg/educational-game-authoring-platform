import { clone, createId } from "../../shared/utils.js";

function getPath(object, path) {
  return path
    .split(".")
    .reduce((value, key) => value?.[key], object);
}

function matchesFilter(event, filter = {}) {
  return Object.entries(filter).every(
    ([path, expected]) => getPath(event, path) === expected,
  );
}

export function processLearningEvents(
  gameDefinition,
  gameplayEvents,
  {
    now = () => new Date().toISOString(),
    idFactory = () => createId("learning-event"),
  } = {},
) {
  const learningEvents = [];

  for (const event of gameplayEvents) {
    const definitions = gameDefinition.learningEventDefinitions.filter(
      (definition) =>
        definition.source.activityId === event.activityId &&
        definition.source.interactionUnitId === event.interactionUnitId &&
        definition.source.mechanicId === event.mechanicId &&
        definition.source.eventType === event.type &&
        matchesFilter(event, definition.eventFilter),
    );

    for (const definition of definitions) {
      learningEvents.push({
        id: idFactory(),
        definitionId: definition.id,
        sourceEventId: event.id,
        objectiveId: definition.objectiveId,
        ...(event.flowNodeId
          ? { flowNodeId: event.flowNodeId }
          : {}),
        activityId: event.activityId,
        interactionUnitId: event.interactionUnitId,
        mechanicId: event.mechanicId,
        eventType: event.type,
        occurredAt: event.timestamp,
        generatedAt: now(),
        payload: clone(event.payload),
      });
    }
  }

  return learningEvents;
}
