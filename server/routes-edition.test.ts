import express from "express";
import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Magazine } from "@shared/edition";
import { AdresseRefusee, ReponseSansPage } from "./services/edition/adresse-sure";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
const { registerEditionRoutes } = await import("./routes-edition");

const MAG: Magazine = { nom: "Vogue", url: "https://www.vogue.com/feed/rss", type: "flux", langue: "en", actif: true };
const rss = "<rss><item><title>Un titre</title><link>https://m.fr/1</link></item></rss>";
const sujet = (id: number, etat: string) => ({ id, rang: id, etat, marque: `M${id}`, campagne: `C${id}`, mecanisme: "", these: "", hypothese: "", decision: "", stade: "lance", dates: "", sources: [], raisonEcart: null });
let sujets: any[]; let sources: Magazine[]; let edition: any; let maintenant: Date;
const deps = {
  actif: vi.fn(() => true),
  reglages: vi.fn(async () => ({ id: 1, projectId: 15, jours: [1, 2, 3, 4, 5], sources }) as any),
  edition: vi.fn(async (_u: string, _p: number, jour: string) => (jour === "2026-12-23" ? edition : null)),
  sujets: vi.fn(async () => sujets),
  precedents: vi.fn(async () => ["2026-12-23", "2026-12-22"]),
  // Le même contrat que la base : introuvable pour le sujet d'une autre, sinon ce que rend le calcul.
  changerSujets: vi.fn(async (_u: string, id: number, calculer: any) => {
    if (!sujets.some((s) => s.id === id)) return "introuvable";
    const l = calculer(sujets);
    if (!l) return "refuse";
    sujets = sujets.map((s) => ({ ...s, ...l.find((x: any) => x.id === s.id) }));
    return "fait";
  }),
  changerMagazines: vi.fn(async (_u: string, calculer: any) => { const l = calculer(sources); if (!l) return "refuse"; sources = l; return "fait"; }),
  telecharger: vi.fn(async (_: string) => rss),
  reels: () => null,
  now: () => maintenant,
};

let server: http.Server; let port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  deps.actif.mockReturnValue(true);
  deps.telecharger.mockResolvedValue(rss);
  maintenant = new Date("2026-12-23T09:00:00Z");
  sujets = [sujet(1, "a_relire"), sujet(2, "a_relire"), sujet(3, "a_relire"), sujet(4, "remplacant"), sujet(5, "remplacant")];
  sources = [MAG, { ...MAG, nom: "WWD", url: "https://wwd.com/feed/" }];
  edition = { id: 7, etape: "prete", essais: 0, raison: null, collecte: { pistes: [], muets: ["WWD"], lus: 212, unes: [] } };
  const app = express(); app.use(express.json());
  registerEditionRoutes(app, deps as any);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  const a = server.address(); port = typeof a === "object" && a ? a.port : 0;
});
afterEach(async () => { server.closeAllConnections?.(); await new Promise<void>((r) => server.close(() => r())); });
const req = async (method: string, path: string, body?: any) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/edition${path}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, corps: await r.json() };
};
const etats = () => sujets.map((s) => s.etat);

it("interrupteur éteint : 404 partout, sauf la question « actif ? »", async () => {
  deps.actif.mockReturnValue(false);
  expect(await req("GET", "/actif")).toEqual({ status: 200, corps: { actif: false } });
  for (const [m, p] of [["GET", ""], ["POST", "/sujets/1/ecarter"], ["POST", "/sujets/1/reprendre"], ["POST", "/magazines"], ["PATCH", "/magazines"]]) expect((await req(m, p, m === "GET" ? undefined : {})).status).toBe(404);
  expect(deps.reglages).not.toHaveBeenCalled();
});

describe("GET /api/edition", () => {
  it("le jour même : sujets, remplaçants, magazines muets, autres jours", async () => {
    const { corps } = await req("GET", "");
    expect(corps).toMatchObject({ jour: "2026-12-23", reglee: true, statut: "prete", raison: null, lus: 212, precedents: ["2026-12-22"] });
    expect(corps.sujets.map((s: any) => s.id)).toEqual([1, 2, 3]);
    expect(corps.remplacants.map((s: any) => s.id)).toEqual([4, 5]);
    expect(corps.magazines.map((m: any) => [m.nom, m.muet])).toEqual([["Vogue", false], ["WWD", true]]);
  });
  it.each(["hier", "2026-13-01", "2026-02-30", ""])("jour illisible « %s » : 400", async (j) => expect((await req("GET", `?jour=${j}`)).status).toBe(400));
  it("un jour sans édition, et aucun projet réglé", async () => {
    expect((await req("GET", "?jour=2026-12-20")).corps).toMatchObject({ statut: "absente", sujets: [] });
    deps.reglages.mockResolvedValueOnce(null);
    expect((await req("GET", "")).corps).toMatchObject({ reglee: false, statut: "absente", magazines: [] });
  });
  it("en préparation pendant la fenêtre, arrêtée ensuite ou après trois essais", async () => {
    Object.assign(edition, { etape: "choix", essais: 1 });
    maintenant = new Date("2026-12-23T06:00:00Z");
    expect((await req("GET", "")).corps).toMatchObject({ statut: "en_preparation", raison: null });
    maintenant = new Date("2026-12-23T09:00:00Z");
    expect((await req("GET", "")).corps).toMatchObject({ statut: "arretee", raison: "Naya n'a pas eu le temps de finir cette édition." });
    maintenant = new Date("2026-12-23T06:00:00Z");
    Object.assign(edition, { essais: 3, raison: "La presse n'a pas pu être lue." });
    expect((await req("GET", "")).corps).toMatchObject({ statut: "arretee", raison: "La presse n'a pas pu être lue." });
  });
});

describe("écarter et reprendre", () => {
  it("écarter fait monter le premier remplaçant ; reprendre rend l'état d'avant", async () => {
    const avant = etats();
    expect((await req("POST", "/sujets/2/ecarter", { raison: "  trop vu " })).status).toBe(200);
    expect(etats()).toEqual(["a_relire", "ecarte", "a_relire", "a_relire", "remplacant"]);
    expect(sujets[1].raisonEcart).toBe("trop vu");
    expect((await req("GET", "")).corps.ecartes.map((s: any) => s.id)).toEqual([2]);
    await req("POST", "/sujets/2/reprendre");
    expect(etats()).toEqual(avant);
    expect(sujets[1].raisonEcart).toBeNull();
  });
  it("sans remplaçant, la place reste vide ; reprendre ne renvoie personne", async () => {
    sujets = [sujet(1, "a_relire"), sujet(2, "a_relire")];
    await req("POST", "/sujets/1/ecarter", {});
    expect(etats()).toEqual(["ecarte", "a_relire"]);
    await req("POST", "/sujets/1/reprendre");
    expect(etats()).toEqual(["a_relire", "a_relire"]);
  });
  it("sujet inconnu : 404 ; déjà écarté ou remplaçant : 409", async () => {
    expect((await req("POST", "/sujets/99/ecarter", {})).status).toBe(404);
    expect((await req("POST", "/sujets/abc/ecarter", {})).status).toBe(404);
    expect((await req("POST", "/sujets/4/ecarter", {})).status).toBe(409);
    expect((await req("POST", "/sujets/1/reprendre", {})).status).toBe(409);
  });
  it("la raison peut venir après coup, sans faire monter un second remplaçant", async () => {
    await req("POST", "/sujets/1/ecarter", {});
    const apres = etats();
    expect((await req("POST", "/sujets/1/ecarter", {})).status).toBe(409);
    expect((await req("POST", "/sujets/1/ecarter", { raison: "trop vu" })).status).toBe(200);
    expect(etats()).toEqual(apres);
    expect(sujets[0].raisonEcart).toBe("trop vu");
  });
});

describe("magazines", () => {
  it("un flux est reconnu ; sans nom, celui du site", async () => {
    expect((await req("POST", "/magazines", { url: "exemple.fr/rss" })).status).toBe(200);
    expect(sources.at(-1)).toEqual({ nom: "exemple.fr", url: "https://exemple.fr/rss", type: "flux", langue: "", actif: true });
  });
  it("une page d'accueil qui annonce son flux : c'est le flux qui est gardé", async () => {
    deps.telecharger.mockImplementation(async (u) => (u.endsWith("/feed") ? rss : `<html lang="fr-FR"><link rel="alternate" type="application/rss+xml" href="/feed">`));
    await req("POST", "/magazines", { nom: "Exemple", url: "https://exemple.fr" });
    expect(sources.at(-1)).toEqual({ nom: "Exemple", url: "https://exemple.fr/feed", type: "flux", langue: "fr", actif: true });
  });
  it("sans flux : la page d'accueil si elle a des titres, sinon refus", async () => {
    deps.telecharger.mockResolvedValue([1, 2, 3].map((n) => `<a href="/a/${n}">Un titre d'article assez long numéro ${n}</a>`).join(""));
    await req("POST", "/magazines", { url: "https://une.fr/" });
    expect(sources.at(-1)).toMatchObject({ type: "une", url: "https://une.fr/" });
    deps.telecharger.mockResolvedValue("<html></html>");
    expect((await req("POST", "/magazines", { url: "https://vide.fr/" })).corps.erreur).toBe("illisible");
    deps.telecharger.mockRejectedValue(new Error("getaddrinfo ENOTFOUND"));
    expect((await req("POST", "/magazines", { url: "https://faute-de-frappe.fr/" })).status).toBe(422);
  });
  it("un site qui refuse les lectures automatiques passe par la recherche ; une page absente, non", async () => {
    for (const statut of [202, 403]) {
      deps.telecharger.mockRejectedValue(new ReponseSansPage(statut));
      expect((await req("POST", "/magazines", { url: `https://refus${statut}.fr/` })).status).toBe(200);
      expect(sources.at(-1)).toMatchObject({ type: "recherche", url: `https://refus${statut}.fr/` });
    }
    deps.telecharger.mockRejectedValue(new ReponseSansPage(404));
    expect((await req("POST", "/magazines", { url: "https://absente.fr/" })).corps.erreur).toBe("illisible");
  });
  it("« http:// » passe en https ; liste pleine : dit clairement, sans rien télécharger", async () => {
    await req("POST", "/magazines", { url: "http://exemple.fr/rss" });
    expect(deps.telecharger).toHaveBeenCalledWith("https://exemple.fr/rss");
    deps.telecharger.mockClear();
    sources = Array.from({ length: 80 }, (_, i) => ({ ...MAG, url: `https://m${i}.fr/` }));
    expect(await req("POST", "/magazines", { url: "https://nouveau.fr/" })).toEqual({ status: 409, corps: { ok: false, erreur: "pleine" } });
    expect(deps.telecharger).not.toHaveBeenCalled();
  });
  it("un compte Instagram, sans rien télécharger", async () => {
    await req("POST", "/magazines", { url: "https://instagram.com/exemple?igsh=1" });
    expect(sources.at(-1)).toMatchObject({ nom: "@exemple", url: "https://www.instagram.com/exemple/", type: "instagram" });
    expect(deps.telecharger).not.toHaveBeenCalled();
  });
  it("adresse privée ou illisible : 400 ; déjà là : 409", async () => {
    deps.telecharger.mockRejectedValue(new AdresseRefusee("adresse non publique"));
    expect((await req("POST", "/magazines", { url: "https://interne.fr/" })).status).toBe(400);
    for (const url of ["", "pas une adresse", "localhost", "javascript:alert(1)"]) expect((await req("POST", "/magazines", { url })).status).toBe(400);
    expect((await req("POST", "/magazines", { url: "https://vogue.com/feed/rss/" })).status).toBe(409);
    expect(sources).toHaveLength(2);
  });
  it("se désactive et se réactive", async () => {
    expect((await req("PATCH", "/magazines", { url: MAG.url, actif: false })).status).toBe(200);
    expect(sources[0].actif).toBe(false);
    expect((await req("PATCH", "/magazines", { url: "https://inconnu.fr/", actif: true })).status).toBe(404);
    expect((await req("PATCH", "/magazines", { url: MAG.url })).status).toBe(400);
  });
});
