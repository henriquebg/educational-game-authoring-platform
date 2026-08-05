import { readdir, readFile } from "node:fs/promises";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

async function readJson(url) {
  return JSON.parse(await readFile(url, "utf8"));
}

function report(validator, category, filename, document) {
  const isValid = validator(document);
  console.log(
    JSON.stringify(
      {
        category,
        filename,
        isValid,
        errors: validator.errors ?? [],
      },
      null,
      2,
    ),
  );
  return isValid;
}

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
});
addFormats(ajv);

const validateGame = ajv.compile(
  await readJson(
    new URL(
      "../schemas/game-definition.schema.json",
      import.meta.url,
    ),
  ),
);
const validateSession = ajv.compile(
  await readJson(
    new URL(
      "../schemas/play-session.schema.json",
      import.meta.url,
    ),
  ),
);

let isValid = true;

for (const filename of [
  "game-mixed-software-maintenance.json",
  "game-biology-cell.json",
]) {
  const document = await readJson(
    new URL(`../examples/${filename}`, import.meta.url),
  );
  isValid =
    report(validateGame, "game-definition", filename, document) &&
    isValid;
}

const sessionsUrl = new URL(
  "../examples/sessions/",
  import.meta.url,
);
const sessionFiles = (await readdir(sessionsUrl))
  .filter((filename) => filename.endsWith(".json"))
  .sort();

for (const filename of sessionFiles) {
  const document = await readJson(
    new URL(filename, sessionsUrl),
  );
  isValid =
    report(validateSession, "play-session", filename, document) &&
    isValid;
}

if (!isValid) process.exitCode = 1;
