// Tiny zero-dependency static server for Fun Web.
// Camera access needs a secure context, so open it on http://127.0.0.1
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = __dirname;
const requested = Number(process.env.PORT);
const PORT = Number.isInteger(requested) && requested > 0 ? requested : 5173;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".tflite": "application/octet-stream",
};

function sendFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      return res.end("not found");
    }
    res.writeHead(200, {
      "content-type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream",
      "cache-control": "no-store",
    });
    res.end(data);
  });
}

http
  .createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    let rel = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    if (rel.endsWith("/")) rel += "index.html";

    const file = path.join(ROOT, rel);
    const resolved = path.resolve(file);

    if (resolved !== ROOT && !resolved.startsWith(ROOT + path.sep)) {
      res.writeHead(403);
      return res.end("forbidden");
    }

    fs.stat(resolved, (err, stat) => {
      if (!err && stat.isDirectory()) return sendFile(res, path.join(resolved, "index.html"));
      if (err && !path.extname(resolved)) return sendFile(res, path.join(resolved, "index.html"));
      sendFile(res, resolved);
    });
  })
  .listen(PORT, "127.0.0.1", () => {
    console.log(`Fun Web running → http://127.0.0.1:${PORT}`);
  });
