import { clone } from "../utils.js";
import { loadJson, saveJson } from "../storage.js";

export class JsonGameRepository {
  constructor({ storageKey }) {
    this.storageKey = storageKey;
  }

  save(gameDefinition) {
    saveJson(this.storageKey, gameDefinition);
    return clone(gameDefinition);
  }

  find() {
    const value = loadJson(this.storageKey);
    return value ? clone(value) : null;
  }
}
