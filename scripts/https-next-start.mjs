#!/usr/bin/env node
/**
 * Serve `next start` behind local HTTPS on :3000 for Cloudflare Tunnel
 * origin `https://localhost:3000` (self-signed — enable No TLS Verify on the route).
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import https from "node:https";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const webDir = path.join(root, "apps", "web");
const certDir = path.join(webDir, "certificates");
const keyPath = path.join(certDir, "localhost-key.pem");
const certPath = path.join(certDir, "localhost.pem");
const HTTPS_PORT = Number(process.env.RELAY_HTTPS_PORT || 3000);
const UPSTREAM = Number(process.env.RELAY_UPSTREAM_PORT || 3001);

async function ensureCerts() {
  fs.mkdirSync(certDir, { recursive: true });
  if (fs.existsSync(keyPath) && fs.existsSync(certPath)) return;
  const require = createRequire(import.meta.url);
  const { generate } = require("selfsigned");
  const pems = await generate([{ name: "commonName", value: "localhost" }], {
    days: 825,
    keySize: 2048,
    algorithm: "sha256",
    extensions: [
      { name: "basicConstraints", cA: true },
      {
        name: "subjectAltName",
        altNames: [
          { type: 2, value: "localhost" },
          { type: 7, ip: "127.0.0.1" },
          { type: 7, ip: "::1" },
        ],
      },
    ],
  });
  fs.writeFileSync(keyPath, pems.private);
  fs.writeFileSync(certPath, pems.cert);
  console.log(`Wrote TLS certs to ${certDir}`);
}

await ensureCerts();

const nextBin = path.join(webDir, "node_modules", "next", "dist", "bin", "next");
const child = spawn(process.execPath, [nextBin, "start", "--port", String(UPSTREAM)], {
  cwd: webDir,
  env: process.env,
  stdio: "inherit",
});
child.on("exit", (code) => process.exit(code ?? 1));

const key = fs.readFileSync(keyPath);
const cert = fs.readFileSync(certPath);

function proxy(req, res) {
  const opts = {
    hostname: "127.0.0.1",
    port: UPSTREAM,
    path: req.url,
    method: req.method,
    headers: { ...req.headers, host: `127.0.0.1:${UPSTREAM}` },
  };
  const p = http.request(opts, (up) => {
    res.writeHead(up.statusCode || 502, up.headers);
    up.pipe(res);
  });
  p.on("error", (err) => {
    res.writeHead(502, { "content-type": "text/plain" });
    res.end(`upstream error: ${err.message}`);
  });
  req.pipe(p);
}

https.createServer({ key, cert }, proxy).listen(HTTPS_PORT, "0.0.0.0", () => {
  console.log(`Relay HTTPS https://localhost:${HTTPS_PORT} → http://127.0.0.1:${UPSTREAM}`);
});
