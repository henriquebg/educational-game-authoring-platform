import { readFile } from "node:fs/promises";
import {
  GameDefinition,
} from "../js/core/index.js";
import {
  createDefaultMechanicPluginRegistry,
} from "../js/plugins/mechanics/index.js";
import {
  createDefaultActivityTemplateRegistry,
} from "../js/templates/index.js";

const mechanicPluginRegistry =
  createDefaultMechanicPluginRegistry();
const activityTemplateRegistry =
  createDefaultActivityTemplateRegistry();

const filenames = [
  "game-mixed-software-maintenance.json",
  "game-biology-cell.json",
];

for (const filename of filenames) {
  const game = JSON.parse(
    await readFile(
      new URL(`../examples/${filename}`, import.meta.url),
      "utf8",
    ),
  );
  const result = GameDefinition.validate(game, {
    mechanicPluginRegistry,
    activityTemplateRegistry,
  });

  console.log(
    JSON.stringify(
      {
        filename,
        ...result.toJSON(),
      },
      null,
      2,
    ),
  );

  if (!result.isValid) process.exitCode = 1;
}
