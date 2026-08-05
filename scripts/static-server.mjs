import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(
  fileURLToPath(new URL("../", import.meta.url)),
);
const port = Number(process.env.PORT ?? 8080);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function safePath(urlPath) {
  const decoded = decodeURIComponent(
    (urlPath || "/").split("?")[0],
  );
  const relative = decoded === "/"
    ? "index.html"
    : decoded.replace(/^\/+/, "");
  const candidate = resolve(root, normalize(relative));

  if (!candidate.startsWith(root)) {
    throw new Error("Caminho inválido.");
  }

  return candidate;
}

const server = createServer(async (request, response) => {
  try {
    let path = safePath(request.url);

    try {
      const info = await stat(path);
      if (info.isDirectory()) {
        path = join(path, "index.html");
      }
    } catch {
      // readFile produzirá 404.
    }

    const content = await readFile(path);
    response.writeHead(200, {
      "Content-Type":
        mimeTypes[extname(path)] ??
        "application/octet-stream",
      "Cache-Control": "no-store",
    });
    response.end(content);
  } catch {
    response.writeHead(404, {
      "Content-Type": "text/plain; charset=utf-8",
    });
    response.end("Arquivo não encontrado.");
  }
});

server.listen(port, () => {
  console.log(`Servidor disponível em http://localhost:${port}`);
});
