// server/securite-http.test.ts — en-têtes de sécurité et 404 de l'API (QA du 7 déc. 2026).
import express from "express";
import http from "node:http";
import { describe, it, expect, afterAll } from "vitest";
import { entetesSecurite, apiIntrouvable } from "./securite-http";

function serveur(production: boolean) {
  const app = express();
  app.use(entetesSecurite(production));
  app.get("/api/existe", (_q, r) => r.json({ ok: true }));
  app.use("/api", apiIntrouvable);
  app.get("*", (_q, r) => r.type("html").send("<!doctype html><p>app</p>"));
  const s = http.createServer(app);
  return new Promise<{ url: string; fermer: () => void }>((ok) => s.listen(0, () => ok({ url: `http://127.0.0.1:${(s.address() as any).port}`, fermer: () => s.close() })));
}

describe("en-têtes de sécurité", () => {
  const ouverts: Array<() => void> = [];
  afterAll(() => ouverts.forEach((f) => f()));

  it("toujours : nosniff, aucun cadre, referrer prudent, micro pour Naya seulement, opposition TDM", async () => {
    const { url, fermer } = await serveur(false); ouverts.push(fermer);
    const r = await fetch(`${url}/`);
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("x-frame-options")).toBe("DENY");
    expect(r.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
    expect(r.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(r.headers.get("permissions-policy")).toBe("camera=(), microphone=(self), geolocation=(), interest-cohort=()");
    expect(r.headers.get("tdm-reservation")).toBe("1");
    expect(r.headers.get("tdm-policy")).toBe("https://www.hellonaya.app/mentions-legales");
    expect(r.headers.get("strict-transport-security")).toBeNull();
  });

  it("robots : pages publiques indexables sans IA, tout le reste fermé (app, API, MCP)", async () => {
    const { url, fermer } = await serveur(false); ouverts.push(fermer);
    for (const p of ["/", "/privacy", "/terms/", "/mentions-legales"]) {
      expect((await fetch(`${url}${p}`)).headers.get("x-robots-tag"), p).toBe("noai, noimageai");
    }
    for (const p of ["/planning", "/api/existe", "/mcp", "/rapport/x"]) {
      expect((await fetch(`${url}${p}`)).headers.get("x-robots-tag"), p).toBe("noindex, nofollow, noai, noimageai");
    }
  });

  it("en production : https imposé un an (HSTS)", async () => {
    const { url, fermer } = await serveur(true); ouverts.push(fermer);
    const r = await fetch(`${url}/`);
    expect(r.headers.get("strict-transport-security")).toBe("max-age=31536000; includeSubDomains");
  });

  it("une adresse d'API inconnue : 404 en JSON, plus la page de l'app", async () => {
    const { url, fermer } = await serveur(true); ouverts.push(fermer);
    const r = await fetch(`${url}/api/nexiste-pas`);
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ message: "not_found" });
    expect((await fetch(`${url}/api/existe`)).status).toBe(200);
    expect((await fetch(`${url}/semaine`)).status).toBe(200);
  });
});
