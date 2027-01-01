import express from "express";
import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReelEdito } from "@shared/schema";
import { reel } from "./services/edition/reels/faux-reel";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "u1"; next(); } }));
const { registerEditionRoutes } = await import("./routes-edition");
const { registerEditionReelsRoutes } = await import("./routes-edition-reels");

const TEXTE = { titre: "PAS ENVIE.", sousTitre: "ASICS", pages: ["Une.", "Deux."], fin: { formule: "DEMAIN.", lignes: ["JMD"] } };
const sujet = (id: number, etat: string, jour = "2027-01-05") => ({ id, rang: id, etat, jour, marque: `M${id}`, campagne: `C${id}`, mecanisme: "", these: "", hypothese: "", decision: "", stade: "lance", dates: "", sources: [], raisonEcart: null });
let sujets: any[], reels: ReelEdito[], maintenant: Date, allume: boolean;
const top = { jour: "2027-01-05", morceaux: [{ rang: 1, audioId: "a1", titre: "T1", artiste: "A1", explicite: false }] };
const d = {
  actif: vi.fn(() => allume),
  reel: vi.fn(async (_u: string, id: number) => reels.find((r) => r.id === id) ?? null),
  sujet: vi.fn(async (id: number) => sujets.find((s) => s.id === id) ?? null),
  maj: vi.fn(async (r: ReelEdito, patch: any) => { reels = reels.map((x) => (x.id === r.id ? { ...x, ...patch } : x)); return true; }),
  top: vi.fn(async () => top), recentes: vi.fn(async () => new Set<string>()),
  valider: vi.fn(async () => ({ ok: true, etat: "programme", le: "2027-01-05T16:00:00.000Z" }) as any),
  annuler: vi.fn(async () => ({ ok: true, etat: "retire" }) as any), suivre: vi.fn(async () => ({ ok: true, etat: "programme" }) as any),
  now: () => maintenant,
};
const lecture = {
  deSujets: async (ids: number[]) => reels.filter((r) => ids.includes(r.sujetId)),
  ouverts: async () => reels.filter((r) => r.etat !== "publie" && r.etat !== "arrete").map((r) => ({ r, s: sujets.find((s) => s.id === r.sujetId) })),
  videos: async () => new Map([[4, "https://m/4.mp4"]]), occupees: async () => [], top: d.top, recentes: async () => new Set<string>(), direct: false,
};
const edition = {
  actif: () => true, reglages: async () => ({ id: 1, projectId: 15, jours: [1, 2, 3, 4, 5], sources: [] }) as any,
  edition: async (_u: string, _p: number, jour: string) => (jour === "2027-01-05" ? { id: 7, etape: "prete", essais: 0, raison: null, collecte: null } : null) as any,
  sujets: async () => sujets.filter((s) => s.jour === "2027-01-05"), precedents: async () => [],
  changerSujets: async (_u: string, id: number, calculer: any) => {
    const jour = sujets.find((s) => s.id === id)?.jour, l = calculer(sujets.filter((s) => s.jour === jour));
    if (!l) return "refuse";
    sujets = sujets.map((s) => ({ ...s, ...l.find((x: any) => x.id === s.id) }));
    return "fait";
  },
  changerMagazines: async () => "fait", telecharger: async () => "", reels: () => (allume ? lecture : null), now: () => maintenant,
};

let server: http.Server, port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  allume = true;
  maintenant = new Date("2027-01-05T08:10:00+01:00");
  sujets = [sujet(1, "a_relire"), sujet(2, "a_relire"), sujet(3, "a_relire"), sujet(4, "remplacant"), sujet(9, "a_relire", "2027-01-04")];
  const pret = { texte: TEXTE, versionTexte: 1, legende: "Pas envie." };
  reels = [
    reel({ id: 101, sujetId: 1, etat: "a_regarder", mediaId: 4, versionVideo: 1, videoLe: maintenant, ...pret }), reel({ id: 102, sujetId: 2, etat: "a_monter", ...pret }),
    reel({ id: 109, sujetId: 9, jour: "2027-01-04", etat: "a_regarder", mediaId: 9, versionVideo: 1, videoLe: new Date("2027-01-04T07:40:00+01:00"), ...pret }),
  ];
  const app = express(); app.use(express.json());
  registerEditionRoutes(app, edition as any);
  registerEditionReelsRoutes(app, d as any);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  port = (server.address() as any).port;
});
afterEach(async () => { server.closeAllConnections?.(); await new Promise<void>((r) => server.close(() => r())); });
const req = async (method: string, path: string, body?: any) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/edition${path}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, corps: await r.json() };
};
const etats = () => sujets.map((s) => s.etat);

describe("lire L'édito avec les Reels", () => {
  it("chaque sujet porte son Reel ; celui d'hier passe devant ; un sujet sans Reel reste simple", async () => {
    const { corps } = await req("GET", "");
    expect(corps.sujets.map((s: any) => [s.id, s.reel?.affichage ?? null])).toEqual([[1, "a_regarder"], [2, "texte_pret"], [3, null]]);
    expect(corps.reels.avant.map((s: any) => s.id)).toEqual([9]);
    expect(corps.reels.avant[0].reel.depart.le).toBe("2027-01-05T16:00:00.000Z");
    expect(corps.sujets[0].reel).toMatchObject({ video: { url: "https://m/4.mp4" }, depart: { le: "2027-01-05T18:00:00.000Z", choisi: false } });
  });
  it("éteint : la réponse est celle d'avant, sans Reel", async () => {
    allume = false;
    const { corps } = await req("GET", "");
    expect(corps.reels).toBeNull();
    expect(corps.sujets.every((s: any) => s.reel === null)).toBe(true);
  });
  it("le top du jour en panne n'empêche pas la page", async () => {
    d.top.mockRejectedValueOnce(new Error("panne"));
    expect((await req("GET", "")).status).toBe(200);
  });
});

describe("écarter avec les Reels", () => {
  it("avant 11 h le remplaçant monte ; après, la journée a deux Reels", async () => {
    await req("POST", "/sujets/1/ecarter", {});
    expect(etats().slice(0, 4)).toEqual(["ecarte", "a_relire", "a_relire", "a_relire"]);
    sujets[3].etat = "remplacant";
    maintenant = new Date("2027-01-05T11:00:00+01:00");
    await req("POST", "/sujets/2/ecarter", {});
    expect(etats().slice(0, 4)).toEqual(["ecarte", "ecarte", "a_relire", "remplacant"]);
  });
  it("écarter un sujet d'hier ne fait monter personne", async () => {
    sujets.push(sujet(10, "remplacant", "2027-01-04"));
    await req("POST", "/sujets/9/ecarter", {});
    expect(sujets.at(-1).etat).toBe("remplacant");
  });
  it("annuler l'écart : un remplaçant déjà pris par Claude reste", async () => {
    await req("POST", "/sujets/3/ecarter", {});
    reels.push(reel({ id: 104, sujetId: 4, etat: "en_montage", reserveJusqua: new Date("2027-01-05T09:10:00+01:00") }));
    await req("POST", "/sujets/3/reprendre");
    // Le moins bien classé des autres laisse sa place ; celui que Claude monte ne bouge pas.
    expect(etats()[3]).toBe("a_relire");
    expect(etats()[2]).toBe("a_relire");
  });
});

describe("les gestes", () => {
  it("éteint : 404 partout", async () => {
    allume = false;
    for (const [m, p] of [["PATCH", "/reels/101"], ["POST", "/reels/101/demander"], ["POST", "/reels/101/valider"], ["POST", "/reels/101/annuler"], ["GET", "/reels/101/musiques"]]) expect((await req(m, p, m === "GET" ? undefined : {})).status).toBe(404);
    expect(d.reel).not.toHaveBeenCalled();
  });
  it("le Reel d'une autre, un numéro abîmé : 404 ; un sujet écarté : 409", async () => {
    for (const p of ["/reels/999", "/reels/abc", "/reels/-1"]) expect((await req("PATCH", p, { legende: "x" })).status).toBe(404);
    sujets[0].etat = "ecarte";
    expect(await req("POST", "/reels/101/valider", {})).toEqual({ status: 409, corps: { ok: false, erreur: "ecarte" } });
    expect(d.valider).not.toHaveBeenCalled();
  });
  it("corriger une page redemande un montage, et l'ancienne vidéo reste à l'écran", async () => {
    expect((await req("PATCH", "/reels/101", { texte: { ...TEXTE, pages: ["Autre.", "Deux."] } })).status).toBe(200);
    expect((await req("GET", "")).corps.sujets[0].reel).toMatchObject({ affichage: "refaire", video: { url: "https://m/4.mp4" }, texte: { pages: ["Autre.", "Deux."] } });
    expect(d.suivre).not.toHaveBeenCalled();
  });
  it("le Reel a bougé entre-temps : rien n'est écrit, et c'est dit", async () => {
    d.maj.mockResolvedValueOnce(false);
    expect(await req("PATCH", "/reels/101", { legende: "Autre." })).toEqual({ status: 409, corps: { ok: false, erreur: "change" } });
  });
  it("une correction refusée n'écrit rien", async () => {
    expect((await req("PATCH", "/reels/101", { legende: "" })).corps).toEqual({ ok: false, erreur: "legende" });
    expect((await req("POST", "/reels/101/demander", { texte: " " })).corps).toEqual({ ok: false, erreur: "demande" });
    expect(d.maj).not.toHaveBeenCalled();
  });
  it("demander un changement", async () => {
    await req("POST", "/reels/101/demander", { texte: "Une autre photo." });
    expect((await req("GET", "")).corps.sujets[0].reel).toMatchObject({ affichage: "reprise_texte", demande: "Une autre photo." });
  });
  it("une légende corrigée après la validation part aussi dans Metricool", async () => {
    Object.assign(reels[0], { etat: "valide", prevuLe: new Date("2027-01-05T16:00:00Z"), envoiMetricool: { brouillon: true } });
    sujets[0].etat = "valide";
    expect((await req("PATCH", "/reels/101", { legende: "Autre." })).status).toBe(200);
    expect(d.suivre).toHaveBeenCalledWith("u1", 101);
  });
  it("valider et annuler rendent ce qui s'est passé ; un refus se lit", async () => {
    expect((await req("POST", "/reels/101/valider", {})).corps).toMatchObject({ ok: true, le: "2027-01-05T16:00:00.000Z" });
    expect((await req("POST", "/reels/101/annuler", {})).corps).toMatchObject({ ok: true, etat: "retire" });
    d.valider.mockResolvedValueOnce({ ok: false, etat: "echec", message: "Metricool n'a pas répondu." });
    expect(await req("POST", "/reels/101/valider", {})).toMatchObject({ status: 502, corps: { message: "Metricool n'a pas répondu." } });
    d.valider.mockResolvedValueOnce({ ok: false, etat: "refus", message: "La vidéo n'est pas prête." });
    expect((await req("POST", "/reels/101/valider", {})).status).toBe(409);
  });
  it("les musiques du jour", async () => expect((await req("GET", "/reels/101/musiques")).corps).toMatchObject({ jour: "2027-01-05", proposition: { audioId: "a1" } }));
});
