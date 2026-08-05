import { clone } from "../../shared/utils.js";

export class SessionRecorder {
  #events = [];
  #clock;
  #idFactory;
  #sessionContext;

  constructor({
    clock,
    idFactory,
    sessionContext,
  }) {
    this.#clock = clock;
    this.#idFactory = idFactory;
    this.#sessionContext = clone(sessionContext);
  }

  record(rawEvent) {
    const event = {
      id: this.#idFactory("event"),
      sequence: this.#events.length,
      timestamp: this.#clock(),
      gameId: this.#sessionContext.gameId,
      gameVersion: this.#sessionContext.gameVersion,
      sessionId: this.#sessionContext.sessionId,
      playerId: this.#sessionContext.playerId,
      type: rawEvent.type,
      ...(rawEvent.flowNodeId
        ? { flowNodeId: rawEvent.flowNodeId }
        : {}),
      ...(rawEvent.activityId
        ? { activityId: rawEvent.activityId }
        : {}),
      ...(rawEvent.interactionUnitId
        ? { interactionUnitId: rawEvent.interactionUnitId }
        : {}),
      ...(rawEvent.mechanicId
        ? { mechanicId: rawEvent.mechanicId }
        : {}),
      payload: clone(rawEvent.payload ?? {}),
    };

    this.#events.push(event);
    return clone(event);
  }

  list() {
    return clone(this.#events);
  }
}
