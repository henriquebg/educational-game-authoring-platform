import { clone } from "../utils.js";
import { loadJson, saveJson } from "../storage.js";

export class JsonSessionRepository {
  constructor({ storageKey }) {
    this.storageKey = storageKey;
  }

  save(session) {
    const sessions = this.findAll();
    const index = sessions.findIndex(
      (candidate) => candidate.session.id === session.session.id,
    );

    if (index >= 0) {
      sessions[index] = clone(session);
    } else {
      sessions.push(clone(session));
    }

    saveJson(this.storageKey, sessions);
    return clone(session);
  }

  findAll() {
    return clone(loadJson(this.storageKey) ?? []);
  }

  findByPlayer(playerId) {
    return this.findAll().filter(
      (session) => session.session.player.id === playerId,
    );
  }

  findByGroup(groupId) {
    return this.findAll().filter(
      (session) => session.session.player.groupId === groupId,
    );
  }

  clear() {
    saveJson(this.storageKey, []);
  }
}
