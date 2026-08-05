import { MechanicPluginRegistry } from "./mechanic-plugin-registry.js";
import { mechanicPlugins } from "./plugins.js";

export { MechanicPluginRegistry } from "./mechanic-plugin-registry.js";
export { mechanicPlugins } from "./plugins.js";

export function createDefaultMechanicPluginRegistry() {
  return new MechanicPluginRegistry(mechanicPlugins);
}
