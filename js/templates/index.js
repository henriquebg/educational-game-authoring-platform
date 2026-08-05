import { ActivityTemplateRegistry } from "./activity-template-registry.js";
import { activityTemplates } from "./activity-templates.js";

export { ActivityTemplateRegistry } from "./activity-template-registry.js";
export { activityTemplates } from "./activity-templates.js";

export function createDefaultActivityTemplateRegistry() {
  return new ActivityTemplateRegistry(activityTemplates);
}
