export class ValidationResult {
  constructor() {
    this.issues = [];
  }

  get errors() {
    return this.issues.filter((issue) => issue.severity === "error");
  }

  get warnings() {
    return this.issues.filter((issue) => issue.severity === "warning");
  }

  get isValid() {
    return this.errors.length === 0;
  }

  add(severity, code, path, message) {
    this.issues.push({ severity, code, path, message });
    return this;
  }

  error(code, path, message) {
    return this.add("error", code, path, message);
  }

  warning(code, path, message) {
    return this.add("warning", code, path, message);
  }

  merge(other) {
    this.issues.push(...other.issues);
    return this;
  }

  throwIfInvalid(prefix = "Validação falhou") {
    if (!this.isValid) {
      const details = this.errors
        .slice(0, 5)
        .map((issue) => `${issue.path}: ${issue.message}`)
        .join(" | ");
      throw new Error(`${prefix}. ${details}`);
    }
    return this;
  }

  toJSON() {
    return {
      isValid: this.isValid,
      errors: this.errors,
      warnings: this.warnings,
      issues: this.issues,
    };
  }
}
