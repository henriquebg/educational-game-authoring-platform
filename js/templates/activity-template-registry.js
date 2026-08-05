export class ActivityTemplateRegistry {
  #templates = new Map();

  constructor(templates = []) {
    templates.forEach((template) => this.register(template));
  }

  register(template) {
    for (const field of [
      "id",
      "name",
      "kind",
      "flowEvents",
      "createActivity",
      "createInteractionUnit",
      "resolveFlowEvent",
      "validateActivity",
    ]) {
      if (template?.[field] === undefined) {
        throw new TypeError(`Template de atividade incompleto: ${field}.`);
      }
    }

    if (this.#templates.has(template.id)) {
      throw new Error(`Template já registrado: ${template.id}.`);
    }

    this.#templates.set(template.id, Object.freeze(template));
    return this;
  }

  has(id) {
    return this.#templates.has(id);
  }

  get(id) {
    const template = this.#templates.get(id);
    if (!template) {
      throw new Error(`Template de atividade não encontrado: ${id}.`);
    }
    return template;
  }

  list() {
    return [...this.#templates.values()];
  }
}
