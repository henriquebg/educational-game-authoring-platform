export const STORAGE_KEYS = Object.freeze({
  authoringDraft: "educational-game-poc:authoring:v5",
  lastGame: "educational-game-poc:last-game:v5",
  lastSession: "educational-game-poc:last-session:v5",
  importedSessions: "educational-game-poc:analytics-sessions:v5",
});

export function saveJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function loadJson(key) {
  const serialized = localStorage.getItem(key);
  return serialized ? JSON.parse(serialized) : null;
}

export function removeJson(key) {
  localStorage.removeItem(key);
}
