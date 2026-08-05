import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

async function collect(directory) {
  const entries = await readdir(directory, {
    withFileTypes: true,
  });
  const files = [];

  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collect(path)));
    } else if (
      entry.name.endsWith(".js") ||
      entry.name.endsWith(".mjs")
    ) {
      files.push(path);
    }
  }

  return files;
}

const files = [
  ...(await collect(join(root, "js"))),
  ...(await collect(join(root, "scripts"))),
];

for (const file of files) {
  const result = spawnSync(
    process.execPath,
    ["--check", file],
    { encoding: "utf8" },
  );

  if (result.status !== 0) {
    console.error(file);
    console.error(result.stdout);
    console.error(result.stderr);
    process.exit(result.status ?? 1);
  }
}

console.log(`${files.length} módulo(s) JavaScript verificados.`);
