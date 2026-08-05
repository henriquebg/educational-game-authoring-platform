export class MechanicPluginRegistry {
  #plugins = new Map();

  constructor(plugins = []) {
    plugins.forEach((plugin) => this.register(plugin));
  }

  register(plugin) {
    for (const field of ["id", "name", "events", "validateConfiguration"]) {
      if (plugin?.[field] === undefined) {
        throw new TypeError(`Plugin de mecânica incompleto: ${field}.`);
      }
    }

    if (!Array.isArray(plugin.events)) {
      throw new TypeError("O plugin deve declarar seus eventos.");
    }

    if (this.#plugins.has(plugin.id)) {
      throw new Error(`Plugin já registrado: ${plugin.id}.`);
    }

    this.#plugins.set(plugin.id, Object.freeze(plugin));
    return this;
  }

  has(id) {
    return this.#plugins.has(id);
  }

  get(id) {
    const plugin = this.#plugins.get(id);
    if (!plugin) {
      throw new Error(`Plugin de mecânica não encontrado: ${id}.`);
    }
    return plugin;
  }

  list() {
    return [...this.#plugins.values()];
  }

  listLearningCapable() {
    return this.list().filter(
      (plugin) => Array.isArray(plugin.learningCapabilities)
        && plugin.learningCapabilities.length > 0,
    );
  }
}
