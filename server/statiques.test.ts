import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { servirFichiersDuBuild } from "./statiques";

let url = ""; let s: http.Server; let dossier = "";
let passages = 0;
beforeAll(async () => {
  dossier = fs.mkdtempSync(path.join(os.tmpdir(), "naya-statiques-"));
  fs.mkdirSync(path.join(dossier, "assets"));
  fs.writeFileSync(path.join(dossier, "index.html"), "<!doctype html><p>app</p>");
  fs.writeFileSync(path.join(dossier, "assets", "index-abc123.js"), "console.log(1)");
  fs.writeFileSync(path.join(dossier, "robots.txt"), "User-agent: *");
  const app = express();
  servirFichiersDuBuild(app, dossier);
  app.use((_q, _r, next) => { passages++; next(); }); // la session et la base viennent après
  app.use("*", (_q, r) => r.sendFile(path.join(dossier, "index.html")));
  s = http.createServer(app); await new Promise<void>((ok) => s.listen(0, ok));
  url = `http://127.0.0.1:${(s.address() as any).port}`;
});
afterAll(() => { s.close(); fs.rmSync(dossier, { recursive: true, force: true }); });

describe("fichiers du build", () => {
  it("un fichier au nom unique est gardé un an par le navigateur, sans passer par la session", async () => {
    passages = 0;
    const r = await fetch(`${url}/assets/index-abc123.js`);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(passages).toBe(0);
  });

  it("la page d'accueil est toujours revérifiée (une nouvelle version se voit tout de suite)", async () => {
    passages = 0;
    const r = await fetch(`${url}/`);
    expect(r.headers.get("cache-control")).toBe("no-cache");
    expect(await r.text()).toContain("app");
    expect(passages).toBe(0);
  });

  it("un ancien fichier disparu après une mise en ligne répond 404, jamais la page de l'app", async () => {
    const r = await fetch(`${url}/assets/index-vieux.js`);
    expect(r.status).toBe(404);
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("le reste continue son chemin", async () => {
    expect((await fetch(`${url}/robots.txt`)).status).toBe(200);
    passages = 0;
    expect((await fetch(`${url}/planning`)).status).toBe(200);
    expect(passages).toBe(1);
  });
});
