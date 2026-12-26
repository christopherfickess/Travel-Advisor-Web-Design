// Serves dist/ (what gets published) with the site's real security headers, for the checks.
// `npm run dev` passes public instead, so edits to scripts and styles show without a new build.
import { createServer } from "node:http";
import { createSecureServer } from "node:http2";
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { RATES, SIGNED_OUT } from "./site.mjs";
const ROOT = resolve(process.argv[2] || process.env.SITE_ROOT || "dist");
const PORT = Number(process.env.PORT || 4489);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json", ".xml": "application/xml", ".txt": "text/plain" };
const headers = {};
let inAll = false;
for (const line of readFileSync(join(ROOT, "_headers"), "utf8").split("\n")) {
  if (/^\/\*\s*$/.test(line)) inAll = true;
  else if (/^\S/.test(line) && !line.startsWith("#")) inAll = false;
  else if (inAll && /^\s+\S+:/.test(line)) { const i = line.indexOf(":"); headers[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
}
// H2=1 serves over HTTP/2 with a throwaway certificate, like a real host does, so
// Lighthouse timings are not skewed by HTTP/1.1's six-connection limit.
const notFound = (res) => {
  const page = join(ROOT, "404.html");
  if (existsSync(page)) res.writeHead(404, { ...headers, "Content-Type": "text/html" }).end(readFileSync(page));
  else res.writeHead(404, headers).end("not found");
};
const handler = (req, res) => {
  if (req.url.startsWith(SIGNED_OUT.prefix)) return res.writeHead(200, { ...headers, "Content-Type": "application/json" }).end(SIGNED_OUT.body);
  if (req.url === RATES.path) return res.writeHead(200, { ...headers, "Content-Type": "application/json" }).end(RATES.body);
  let f = join(ROOT, decodeURIComponent(req.url.split("?")[0]));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!f.startsWith(ROOT) || !existsSync(f)) return notFound(res);
  const type = TYPES[extname(f)] || "application/octet-stream";
  const zip = process.env.H2 && /^text|json|xml/.test(type); // hosts compress text, and it changes the timings a lot
  res.writeHead(200, { ...headers, "Content-Type": type, "Cache-Control": process.env.H2 ? "public, max-age=3600" : "no-cache", ...(zip && { "Content-Encoding": "gzip" }) });
  res.end(zip ? gzipSync(readFileSync(f)) : readFileSync(f));
};
if (process.env.H2) {
  const dir = process.env.TMPDIR || "/tmp";
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", `${dir}/h2.key`, "-out", `${dir}/h2.crt`, "-days", "1", "-subj", "/CN=localhost"], { stdio: "ignore" });
  createSecureServer({ key: readFileSync(`${dir}/h2.key`), cert: readFileSync(`${dir}/h2.crt`), allowHTTP1: true }, handler).listen(PORT, () => console.log(`serving ${ROOT} on https://localhost:${PORT} (HTTP/2)`));
} else {
  createServer(handler).listen(PORT, () => console.log(`serving ${ROOT} on http://localhost:${PORT}`));
}
