import express from "express";
import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
const { constatRetenu, registerCeQuiMarcheRoutes, texteDuConstat } = await import("./routes-ce-qui-marche");

const stat = (type: "reel" | "post", interactions: number) => ({ reseau: "instagram", type, publieLe: "2026-12-02T10:00:00.000Z", texte: "x", url: null, portee: 100, vues: null, interactions, enregistrements: null, partages: null });
const statsBonnes = [stat("reel", 7), stat("reel", 7), stat("reel", 7), stat("post", 2), stat("post", 2), stat("post", 2)];
const deps = {
  actif: vi.fn(() => true),
  projets: vi.fn(async () => [{ id: 15, nom: "Agence JMD" }, { id: 16, nom: "Jeanne" }]),
  stats: vi.fn(async (): Promise<any> => statsBonnes),
  postsNaya: vi.fn(async () => [] as any[]),
  masques: vi.fn(async () => ({})),
  masquer: vi.fn(async () => {}),
  reglesRetenues: vi.fn(async () => [] as { texte: string; sourceRef: string | null }[]),
  propositionEnAttente: vi.fn(async () => null as any),
  proposerRegle: vi.fn(async () => ({ id: 77 }) as any),
  aujourdhui: () => "2026-12-20",
};

let server: http.Server; let port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  deps.stats.mockImplementation(async () => statsBonnes);
  const app = express(); app.use(express.json());
  registerCeQuiMarcheRoutes(app, deps);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  const a = server.address(); port = typeof a === "object" && a ? a.port : 0;
});
afterEach(async () => { server.closeAllConnections?.(); await new Promise<void>((r) => server.close(() => r())); });
const req = (method: string, path: string, body?: any) => fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

describe("ce qui marche — routes", () => {
  it("hors interrupteur : 403", async () => {
    deps.actif.mockReturnValueOnce(false);
    expect((await req("GET", "/api/atelier-v2/ce-qui-marche?projet=tout")).status).toBe(403);
  });
  it("projet d'un autre compte : 404", async () => {
    expect((await req("GET", "/api/atelier-v2/ce-qui-marche?projet=99")).status).toBe(404);
  });
  it("sans connexion : bloc « non connecté », aucun constat", async () => {
    deps.stats.mockImplementation(async () => "non_connecte");
    const r: any = await (await req("GET", "/api/atelier-v2/ce-qui-marche?projet=15")).json();
    expect(r.blocs).toEqual([{ projectId: 15, nom: "Agence JMD", etat: { statut: "non_connecte" }, linkedin: false }]);
  });
  it("« tout » : un bloc par projet lisible ou publié, pas les autres", async () => {
    deps.stats.mockImplementation(async (_u: string, p: number) => (p === 15 ? statsBonnes : "non_connecte"));
    const r: any = await (await req("GET", "/api/atelier-v2/ce-qui-marche?projet=tout")).json();
    expect(r.blocs.map((b: any) => b.projectId)).toEqual([15]);
    expect(r.blocs[0].etat.statut).toBe("ok");
  });
  it("retenir un constat inconnu : 404, rien proposé", async () => {
    expect((await req("POST", "/api/atelier-v2/constats/retenir", { projetId: 15, cle: "format:story:suivre" })).status).toBe(404);
    expect(deps.proposerRegle).not.toHaveBeenCalled();
  });
  it("retenir un constat : la règle est recalculée côté serveur et proposée avec son sens", async () => {
    const r: any = await (await req("POST", "/api/atelier-v2/constats/retenir", { projetId: 15, cle: "format:reel:suivre" })).json();
    expect(deps.proposerRegle).toHaveBeenCalledWith("user-1", { projetId: 15, sens: "suivre", texte: "Faire plus de reels : 7 % d'engagement contre 4,5 % en moyenne.", sourceRef: "constat:format:reel:suivre" });
    expect(r).toEqual({ id: 77 });
  });
  it("masquer : 30 jours, pour ce projet seulement", async () => {
    expect((await req("POST", "/api/atelier-v2/constats/masquer", { projetId: 15, cle: "format:reel:suivre" })).status).toBe(200);
    expect(deps.masquer).toHaveBeenCalledWith("user-1", "15:format:reel:suivre", "2027-01-19");
  });
  it("un constat masqué dans un projet reste visible dans un autre", async () => {
    deps.masques.mockResolvedValueOnce({ "16:format:reel:suivre": "2027-01-19" } as any);
    const r: any = await (await req("GET", "/api/atelier-v2/ce-qui-marche?projet=15")).json();
    expect(r.blocs[0].etat.constats.map((c: any) => c.cle)).toContain("format:reel:suivre");
    deps.masques.mockResolvedValueOnce({ "15:format:reel:suivre": "2027-01-19" } as any);
    const r2: any = await (await req("GET", "/api/atelier-v2/ce-qui-marche?projet=15")).json();
    expect((r2.blocs[0].etat.constats ?? []).map((c: any) => c.cle)).not.toContain("format:reel:suivre");
  });
});

// 16 déc. 2026 : « Oui » sur un constat dont la règle était déjà retenue → deux fois
// 409 « deja_retenue », la carte restait là et reproposait la même chose.
describe("ce qui marche — un constat déjà retenu", () => {
  const cles = async () => {
    const r: any = await (await req("GET", "/api/atelier-v2/ce-qui-marche?projet=15")).json();
    return (r.blocs[0].etat.constats ?? []).map((c: any) => c.cle);
  };
  const retenir = () => req("POST", "/api/atelier-v2/constats/retenir", { projetId: 15, cle: "format:reel:suivre" });

  it("n'est plus proposé, même si les chiffres ont changé depuis", async () => {
    expect(await cles()).toContain("format:reel:suivre");
    deps.reglesRetenues.mockResolvedValueOnce([{ texte: "Faire plus de reels : 9,3 % d'engagement contre 5 % en moyenne.", sourceRef: null }]);
    expect(await cles()).not.toContain("format:reel:suivre");
    expect(deps.reglesRetenues).toHaveBeenCalledWith("user-1", 15);
  });
  it("n'est plus proposé quand la règle a été réécrite : elle garde la référence du constat", async () => {
    deps.reglesRetenues.mockResolvedValueOnce([{ texte: "Davantage de vidéos verticales", sourceRef: "constat:format:reel:suivre" }]);
    expect(await cles()).not.toContain("format:reel:suivre");
  });
  it("règles illisibles : les constats restent visibles", async () => {
    deps.reglesRetenues.mockRejectedValueOnce(new Error("base"));
    expect(await cles()).toContain("format:reel:suivre");
  });
  it("« Oui » sur un constat déjà retenu se conclut sans erreur ni nouvelle proposition", async () => {
    deps.reglesRetenues.mockResolvedValueOnce([{ texte: "Faire plus de reels : 9,3 % d'engagement contre 5 % en moyenne.", sourceRef: null }]);
    const r = await retenir();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ deja: true });
    expect(deps.proposerRegle).not.toHaveBeenCalled();
  });
  it("la même consigne avec d'autres mots (jugée « deja_retenue ») : conclu, et plus jamais reproposé", async () => {
    deps.proposerRegle.mockResolvedValueOnce({ erreur: "deja_retenue" });
    const r = await retenir();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ deja: true });
    expect(deps.masquer).toHaveBeenCalledWith("user-1", "15:format:reel:suivre", "2027-12-20");
  });
  it("déjà proposé et pas encore répondu : la même carte revient, pas une erreur", async () => {
    const attente = { id: 25, resume: "x", changements: [], expireA: "2026-12-30T00:00:00.000Z" };
    deps.propositionEnAttente.mockResolvedValueOnce(attente);
    const r = await retenir();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(attente);
    expect(deps.proposerRegle).not.toHaveBeenCalled();
  });
  it("une autre règle attend déjà, dite autrement : conclu, rangé 30 jours", async () => {
    deps.proposerRegle.mockResolvedValueOnce({ erreur: "deja_proposee" });
    const r = await retenir();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ deja: true });
    expect(deps.masquer).toHaveBeenCalledWith("user-1", "15:format:reel:suivre", "2027-01-19");
  });
  it("un vrai refus (plafond de règles) reste une erreur, rien n'est masqué", async () => {
    deps.proposerRegle.mockResolvedValueOnce({ erreur: "plafond_atteint" });
    const r = await retenir();
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ message: "plafond_atteint" });
    expect(deps.masquer).not.toHaveBeenCalled();
  });
  it("le constat est affiché parce qu'un autre est rangé : « Oui » le trouve quand même", async () => {
    // Trois groupes au-dessus de la moyenne (2 affichés au plus) : le troisième apparaît quand un premier est rangé.
    const naya = (postFormat: string, j: number) => ({ id: j, platform: "instagram", postFormat, pillar: null, essaiId: null, scheduledFor: `2026-12-0${j}T10:00:00.000Z`, body: `un texte assez long pour le jour ${j}` });
    const st = (j: number, interactions: number) => Array.from({ length: 3 }, () => ({ ...stat("post", interactions), publieLe: `2026-12-0${j}T10:00:00.000Z`, texte: `un texte assez long pour le jour ${j}` }));
    const monter = () => {
      deps.stats.mockResolvedValueOnce([...st(1, 30), ...st(2, 28), ...st(3, 26), ...Array.from({ length: 20 }, () => stat("reel", 1))]);
      deps.postsNaya.mockResolvedValueOnce([naya("carousel", 1), naya("text", 2), naya("story", 3)]);
    };
    monter();
    expect(await cles()).not.toContain("format:story:suivre");
    monter();
    deps.masques.mockResolvedValueOnce({ "15:format:carrousel:suivre": "2027-01-19" } as any);
    expect(await cles()).toContain("format:story:suivre");
    monter();
    expect((await req("POST", "/api/atelier-v2/constats/retenir", { projetId: 15, cle: "format:story:suivre" })).status).toBe(200);
  });
});

describe("constatRetenu", () => {
  const c = (valeur: string, dimension: "format" | "pilier" = "format", sens: "suivre" | "eviter" = "suivre") =>
    ({ cle: `${dimension}:${valeur}:${sens}`, sens, groupe: { dimension, valeur }, n: 3, engagement: 0.07, moyenne: 0.045, comparaison: null });
  const regle = (texte: string, sourceRef: string | null = null) => [{ texte, sourceRef }];
  it("une règle sur un autre groupe ou dans l'autre sens ne compte pas", () => {
    expect(constatRetenu(c("post"), regle("Faire plus de posts du pilier « Coulisses » : 7 % d'engagement contre 4 % en moyenne."))).toBe(false);
    expect(constatRetenu(c("reel"), regle("Faire moins de reels : 1 % d'engagement contre 4 % en moyenne."))).toBe(false);
    expect(constatRetenu(c("reel"), regle("Faire plus de reels", "constat:format:image:suivre"))).toBe(true);
  });
  it("majuscules, accents, espaces et ponctuation finale ne comptent pas", () => {
    expect(constatRetenu(c("reel"), regle("  faire plus  de REELS. "))).toBe(true);
  });
});

describe("texteDuConstat", () => {
  it("pilier et sens éviter", () => {
    expect(texteDuConstat({ cle: "pilier:Coulisses:eviter", sens: "eviter", groupe: { dimension: "pilier", valeur: "Coulisses" }, n: 3, engagement: 0.012, moyenne: 0.031, comparaison: null }))
      .toBe("Faire moins de posts du pilier « Coulisses » : 1,2 % d'engagement contre 3,1 % en moyenne.");
  });
});
