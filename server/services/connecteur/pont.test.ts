import { describe, it, expect, vi } from "vitest";
import { cheminAutorise, creerPont } from "./pont";

function fauxFetch(reponses: Array<{ status: number; body?: any; cookie?: string; brut?: string }>) {
  const appels: Array<{ url: string; init: any }> = [];
  let i = 0;
  const f = vi.fn(async (url: string, init: any) => {
    appels.push({ url, init });
    const r = reponses[Math.min(i++, reponses.length - 1)];
    const texte = r.brut ?? (r.body === undefined ? "" : JSON.stringify(r.body));
    return {
      status: r.status,
      headers: { get: (k: string) => (k.toLowerCase() === "set-cookie" ? r.cookie ?? null : null) },
      text: async () => texte,
    } as any;
  });
  return { f, appels };
}

describe("cheminAutorise", () => {
  it("accepte les routes de prospection et de réponses", () => {
    expect(cheminAutorise("PATCH", "/api/leads/12")).toBe(true);
    expect(cheminAutorise("PUT", "/api/leads/12/step-messages/4")).toBe(true);
    expect(cheminAutorise("POST", "/api/reponses/3/envoyer")).toBe(true);
    expect(cheminAutorise("POST", "/api/prospection/campaigns/9/salves")).toBe(true);
    expect(cheminAutorise("DELETE", "/api/prospection/campaigns/9")).toBe(true);
    expect(cheminAutorise("GET", "/api/prospection/campaigns")).toBe(true);
    expect(cheminAutorise("POST", "/api/prospection/salves/2/arreter")).toBe(true);
    expect(cheminAutorise("GET", "/api/reponses?statut=a_traiter")).toBe(true);
    expect(cheminAutorise("GET", "/api/leads/3/suivi")).toBe(true);
    expect(cheminAutorise("GET", "/api/prospection/a-faire?campagneId=9")).toBe(true);
    expect(cheminAutorise("GET", "/api/prospection/a-faire")).toBe(true);
  });
  it("refuse tout le reste", () => {
    expect(cheminAutorise("GET", "/api/admin/x")).toBe(false);
    expect(cheminAutorise("DELETE", "/api/leads/12/../../admin")).toBe(false);
    expect(cheminAutorise("GET", "/api//leads")).toBe(false);
    expect(cheminAutorise("POST", "/api/prospection/campaigns/9/search")).toBe(false);
    expect(cheminAutorise("POST", "/mcp")).toBe(false);
    expect(cheminAutorise("POST", "/api/leads/3/suivi")).toBe(false);
  });
});

describe("creerPont", () => {
  it("refuse un chemin hors liste sans appel", async () => {
    const { f } = fauxFetch([{ status: 200 }]);
    const appeler = creerPont({ fetch: f as any, base: "http://x", jeton: () => "J" });
    expect(await appeler("u1", "GET", "/api/admin")).toEqual({ statut: 403, corps: { message: "chemin_refuse" } });
    expect(f).not.toHaveBeenCalled();
  });

  it("appelle avec le jeton, le corps JSON, et garde le cookie par utilisatrice", async () => {
    const { f, appels } = fauxFetch([
      { status: 200, body: [1], cookie: "connect.sid=abc; Path=/; HttpOnly" },
      { status: 200, body: { ok: true } },
      { status: 200, body: [] },
    ]);
    const appeler = creerPont({ fetch: f as any, base: "http://x", jeton: (u) => `J-${u}` });
    expect(await appeler("u1", "GET", "/api/leads")).toEqual({ statut: 200, corps: [1] });
    await appeler("u1", "PATCH", "/api/leads/3", { name: "A" });
    await appeler("u2", "GET", "/api/leads");
    expect(appels[0].url).toBe("http://x/api/leads");
    expect(appels[0].init.headers.Authorization).toBe("Bearer J-u1");
    // Cookie de session « secure » : sans ce relais, le serveur n'en pose jamais en http interne.
    expect(appels[0].init.headers["x-forwarded-proto"]).toBe("https");
    expect(appels[1].init.method).toBe("PATCH");
    expect(appels[1].init.body).toBe(JSON.stringify({ name: "A" }));
    expect(appels[1].init.headers["content-type"]).toBe("application/json");
    expect(appels[1].init.headers.cookie).toBe("connect.sid=abc");
    expect(appels[2].init.headers.cookie).toBeUndefined();
  });

  it("401 avec cookie : un seul nouvel essai sans cookie", async () => {
    const { f, appels } = fauxFetch([
      { status: 200, body: [], cookie: "connect.sid=old" },
      { status: 401, body: { message: "Unauthorized" } },
      { status: 200, body: { ok: 1 } },
    ]);
    const appeler = creerPont({ fetch: f as any, base: "http://x", jeton: () => "J" });
    await appeler("u1", "GET", "/api/leads");
    expect(await appeler("u1", "GET", "/api/leads")).toEqual({ statut: 200, corps: { ok: 1 } });
    expect(appels).toHaveLength(3);
    expect(appels[2].init.headers.cookie).toBeUndefined();
  });

  it("corps non JSON rendu tel quel", async () => {
    const { f } = fauxFetch([{ status: 500, brut: "boum" }]);
    const appeler = creerPont({ fetch: f as any, base: "http://x", jeton: () => "J" });
    expect(await appeler("u1", "GET", "/api/leads")).toEqual({ statut: 500, corps: "boum" });
  });
});
