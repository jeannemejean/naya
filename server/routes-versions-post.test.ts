// Un même post sur plusieurs réseaux : lire ses versions, reprendre l'une dans l'autre, ajouter un
// réseau. Dépendances injectées, aucune base ; rien n'est jamais validé ni envoyé ici.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("./db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));
vi.mock("./storage", () => ({ storage: {} }));
vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "u1"; next(); } }));

const { registerVersionsPostRoutes } = await import("./routes-versions-post");

const LINKEDIN = {
  id: 283, userId: "u1", projectId: 15, title: "3 façons", body: "Trois façons. Le détail est dans le document.", platform: "linkedin",
  postFormat: "document", linkedinDocument: true, contentType: "post", pillar: "p", goal: "g", contentStatus: "ready", postStatus: "pending",
  autoPost: false, publishedAt: null, supprimeLe: null, origine: null, crossPostGroupId: null, campaignId: null, sourceId: null, consigne: null,
  scheduledFor: new Date("2030-12-31T07:30:00Z"), mediaIds: [1, 2, 3], metricoolRef: "491", envoiMetricool: { blogId: "9" }, premierCommentaire: null,
};
const INSTA = {
  ...LINKEDIN, id: 284, platform: "instagram", postFormat: "carousel", linkedinDocument: null, body: "", contentStatus: "idea",
  scheduledFor: new Date("2030-12-31T18:00:00Z"), mediaIds: [], metricoolRef: null, envoiMetricool: null,
};

function fauxDeps(lignes: any[]) {
  let n = 900;
  const posts = new Map<number, any>(lignes.map((l) => [l.id, { ...l }]));
  return {
    posts,
    post: vi.fn(async (id: number, userId: string) => { const p = posts.get(id); return p && p.userId === userId && !p.supprimeLe ? p : undefined; }),
    voisins: vi.fn(async (userId: string, post: any) => Array.from(posts.values()).filter((p) => p.userId === userId && p.id !== post.id)),
    medias: vi.fn(async (_u: string, p: any) => (p.mediaIds ?? []).map(() => "image" as const)),
    enregistrer: vi.fn(async (_u: string, p: any, patch: any) => { Object.assign(posts.get(p.id), patch); return true; }),
    relier: vi.fn(async (_u: string, ids: number[], g: string) => { for (const id of ids) posts.get(id).crossPostGroupId = g; }),
    creer: vi.fn(async (row: any) => { const p = { supprimeLe: null, metricoolRef: null, ...row, id: ++n }; posts.set(p.id, p); return p; }),
    journaliser: vi.fn(async () => {}),
    parMetricool: vi.fn(async () => true),
    reseauxDeLaMarque: vi.fn(async () => ["linkedin", "instagram", "facebook"] as string[] | null),
    nouveauGroupe: vi.fn(() => "groupe-1"),
    maintenant: () => new Date("2030-12-29T08:00:00Z"),
  };
}

let deps: ReturnType<typeof fauxDeps>;
let server: http.Server;
let port: number;
async function demarrer(lignes: any[]) {
  deps = fauxDeps(lignes);
  const app = express();
  app.use(express.json());
  registerVersionsPostRoutes(app, deps as any);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as any).port;
}
beforeEach(() => demarrer([LINKEDIN, INSTA]));
afterEach(async () => { server.closeAllConnections?.(); await new Promise<void>((r) => server.close(() => r())); });

const req = async (method: string, path: string, body?: any) => {
  const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json() };
};

describe("GET /api/content/:id/versions", () => {
  it("dit où sort le post, l'état de chaque version et les réseaux qui restent", async () => {
    const { status, json } = await req("GET", "/api/content/283/versions");
    expect(status).toBe(200);
    expect(json.post).toMatchObject({ id: 283, reseau: "linkedin", nom: "LinkedIn", etat: "programme", date: "2030-12-31T07:30:00.000Z" });
    expect(json.versions).toEqual([{
      id: 284, reseau: "instagram", nom: "Instagram", titre: "3 façons", format: "carousel", date: "2030-12-31T18:00:00.000Z", etat: "vide", recevoir: "oui", donner: "non",
    }]);
    expect(json.possibles).toEqual([{ reseau: "facebook", nom: "Facebook" }]);
  });
  it("ouvert depuis la version vide : c'est l'autre qui peut donner son texte", async () => {
    const { json } = await req("GET", "/api/content/284/versions");
    expect(json.versions[0]).toMatchObject({ id: 283, recevoir: "non", donner: "oui" });
  });
  it("marque illisible ou hors Metricool : les réseaux courants", async () => {
    deps.reseauxDeLaMarque.mockResolvedValue(null);
    expect((await req("GET", "/api/content/283/versions")).json.possibles.map((r: any) => r.reseau)).toEqual(["facebook", "tiktok"]);
  });
  it("un réseau qui ne peut pas prendre ces visuels n'est pas proposé", async () => {
    deps.reseauxDeLaMarque.mockResolvedValue(["linkedin", "instagram", "youtube", "substack"]);
    expect((await req("GET", "/api/content/283/versions")).json.possibles).toEqual([]);
  });
  it("un e-mail ou un post écrit dans Metricool : rien à montrer ; le post d'une autre : introuvable", async () => {
    deps.posts.get(283).platform = "email";
    expect((await req("GET", "/api/content/283/versions")).json).toEqual({ post: null, versions: [], possibles: [] });
    deps.posts.get(284).origine = "metricool";
    expect((await req("GET", "/api/content/284/versions")).json.post).toBeNull();
    deps.posts.get(284).userId = "u2";
    expect((await req("GET", "/api/content/284/versions")).status).toBe(404);
    expect((await req("GET", "/api/content/abc/versions")).status).toBe(404);
  });
});

describe("POST /api/content/:id/versions/:cible/reprendre", () => {
  it("remplit Instagram avec LinkedIn, dit ce qui a changé, garde sa date et relie les deux", async () => {
    const { status, json } = await req("POST", "/api/content/283/versions/284/reprendre");
    expect(status).toBe(200);
    expect(json).toEqual({ id: 284, reseau: "instagram", nom: "Instagram", format: "carousel", texte: true, visuels: 3, commentaire: false, changements: [{ avant: "dans le document", apres: "dans le carrousel" }], aRevoir: [] });
    const p = deps.posts.get(284);
    expect(p.body).toBe("Trois façons. Le détail est dans le carrousel.");
    expect(p.mediaIds).toEqual([1, 2, 3]);
    expect(p.scheduledFor).toEqual(INSTA.scheduledFor);
    expect([p.contentStatus, p.autoPost]).toEqual(["idea", false]); // l'état suit enregistrerPost, jamais une validation
    expect(deps.relier).toHaveBeenCalledWith("u1", [283, 284], "groupe-1");
  });
  it("prend le texte affiché, même pas encore enregistré", async () => {
    await req("POST", "/api/content/283/versions/284/reprendre", { texte: "Mon texte à l'écran." });
    expect(deps.posts.get(284).body).toBe("Mon texte à l'écran.");
    expect(deps.posts.get(283).body).toBe(LINKEDIN.body);
  });
  it("un texte affiché suffit, même si le post enregistré est encore vide", async () => {
    Object.assign(deps.posts.get(283), { body: "", contentStatus: "idea", metricoolRef: null });
    const { status } = await req("POST", "/api/content/283/versions/284/reprendre", { texte: "Écrit à l'instant." });
    expect(status).toBe(200);
    expect(deps.posts.get(284).body).toBe("Écrit à l'instant.");
  });
  it("jamais par-dessus un texte déjà écrit sans son accord", async () => {
    Object.assign(deps.posts.get(284), { body: "Mon texte Instagram", contentStatus: "draft" });
    const non = await req("POST", "/api/content/283/versions/284/reprendre");
    expect([non.status, non.json.message]).toEqual([409, "deja_ecrit"]);
    expect(deps.enregistrer).not.toHaveBeenCalled();
    const oui = await req("POST", "/api/content/283/versions/284/reprendre", { remplacer: true });
    expect(oui.status).toBe(200);
    expect(deps.posts.get(284).body).toContain("dans le carrousel");
  });
  it("jamais sur une version validée, ni validée pendant le clic", async () => {
    deps.enregistrer.mockResolvedValueOnce(false);
    expect((await req("POST", "/api/content/283/versions/284/reprendre")).json.message).toBe("deja_valide");
    expect(deps.relier).not.toHaveBeenCalled();
    Object.assign(deps.posts.get(284), { body: "Prêt", contentStatus: "ready" });
    const r = await req("POST", "/api/content/283/versions/284/reprendre", { remplacer: true });
    expect([r.status, r.json.message]).toEqual([409, "deja_valide"]);
  });
  it("seulement vers une version de ce post, à elle", async () => {
    deps.posts.set(500, { ...INSTA, id: 500, title: "Autre chose" });
    expect((await req("POST", "/api/content/283/versions/500/reprendre")).json.message).toBe("pas_le_meme_post");
    deps.posts.set(501, { ...INSTA, id: 501, userId: "u2" });
    expect((await req("POST", "/api/content/283/versions/501/reprendre")).status).toBe(404);
    expect(deps.enregistrer).not.toHaveBeenCalled();
  });
  it("rien à reprendre d'un post vide", async () => {
    const r = await req("POST", "/api/content/284/versions/283/reprendre");
    expect([r.status, r.json.message]).toEqual([409, "rien_a_reprendre"]);
  });
});

describe("POST /api/content/:id/versions", () => {
  it("crée la version Facebook remplie, en brouillon, reliée, hors du budget de production", async () => {
    const { status, json } = await req("POST", "/api/content/283/versions", { reseaux: ["facebook"] });
    expect(status).toBe(201);
    expect(json.crees).toEqual([{ id: 901, reseau: "facebook", nom: "Facebook", format: "carousel", texte: true, visuels: 3, commentaire: false, changements: [{ avant: "dans le document", apres: "dans le carrousel" }], aRevoir: [] }]);
    const p = deps.posts.get(901);
    expect(p).toMatchObject({
      userId: "u1", projectId: 15, title: "3 façons", platform: "facebook", postFormat: "carousel", contentStatus: "draft", autoPost: false,
      postStatus: "pending", publishedAt: null, campaignId: null, sourceId: 283, mediaIds: [1, 2, 3], crossPostGroupId: "groupe-1", linkedinDocument: null,
    });
    expect(p.metricoolRef).toBeNull();
    expect(p).not.toHaveProperty("envoiMetricool");
    expect(p.scheduledFor).toEqual(LINKEDIN.scheduledFor);
    expect(deps.journaliser).toHaveBeenCalledWith("u1", 901, "cree", { depuis: 283 });
  });
  it("prend le texte affiché, même pas encore enregistré", async () => {
    await req("POST", "/api/content/283/versions", { reseaux: ["facebook"], texte: "Mon texte à l'écran." });
    expect(deps.posts.get(901).body).toBe("Mon texte à l'écran.");
    expect(deps.posts.get(283).body).toBe(LINKEDIN.body);
  });
  it("un réseau où le post sort déjà n'est pas doublé", async () => {
    const { json } = await req("POST", "/api/content/283/versions", { reseaux: ["instagram", "linkedin", "facebook", "facebook"] });
    expect(json.crees.map((c: any) => c.reseau)).toEqual(["facebook"]);
    expect(deps.creer).toHaveBeenCalledTimes(1);
  });
  it("un post pas encore écrit : la version attend, avec la même idée", async () => {
    Object.assign(deps.posts.get(283), { body: "L'idée du plan", contentStatus: "idea", campaignId: 4, mediaIds: [], metricoolRef: null });
    const { json } = await req("POST", "/api/content/283/versions", { reseaux: ["facebook"] });
    expect(json.crees[0]).toMatchObject({ texte: false, visuels: 0, changements: [], aRevoir: [] });
    expect(deps.posts.get(901)).toMatchObject({ body: "", consigne: "L'idée du plan", contentStatus: "idea", campaignId: null });
    expect((await req("GET", "/api/content/283/versions")).json.versions.find((v: any) => v.id === 901).etat).toBe("vide");
  });
  it("une date passée ne se reprend pas", async () => {
    deps.posts.get(283).scheduledFor = new Date("2030-12-20T08:00:00Z");
    await req("POST", "/api/content/283/versions", { reseaux: ["facebook"] });
    expect(deps.posts.get(901).scheduledFor).toBeNull();
  });
  it("une version d'une version reste rattachée au premier post", async () => {
    deps.posts.get(283).sourceId = 77;
    await req("POST", "/api/content/283/versions", { reseaux: ["facebook"] });
    expect(deps.posts.get(901).sourceId).toBe(77);
  });
  it("une story ne sort pas sur LinkedIn : dit, rien de créé", async () => {
    Object.assign(deps.posts.get(284), { postFormat: "story", mediaIds: [4], title: "Story" });
    deps.posts.delete(283);
    const { status, json } = await req("POST", "/api/content/284/versions", { reseaux: ["linkedin"] });
    expect(status).toBe(201);
    expect(json).toEqual({ crees: [], refuses: ["linkedin"] });
    expect(deps.creer).not.toHaveBeenCalled();
  });
  it("demande illisible, réseau inconnu, post d'une autre", async () => {
    for (const reseaux of [undefined, [], "facebook", ["email"], [3]]) expect((await req("POST", "/api/content/283/versions", { reseaux })).status).toBe(400);
    expect((await req("POST", "/api/content/999/versions", { reseaux: ["facebook"] })).status).toBe(404);
  });
  it("deux clics d'affilée ne créent qu'une version", async () => {
    const creer = deps.creer.getMockImplementation()!;
    deps.creer.mockImplementation(async (row) => { await new Promise((r) => setTimeout(r, 80)); return creer(row); });
    const r = await Promise.all([1, 2].map(() => req("POST", "/api/content/283/versions", { reseaux: ["facebook"] })));
    expect(deps.creer).toHaveBeenCalledTimes(1);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
  });
});

describe("GET /api/content/reseaux-du-projet", () => {
  it("les réseaux de la marque, pour un post qui n'existe pas encore", async () => {
    deps.reseauxDeLaMarque.mockResolvedValue(["linkedin", "instagram", "gmb", "inconnu"]);
    expect((await req("GET", "/api/content/reseaux-du-projet?projectId=15")).json).toEqual({
      reseaux: [{ reseau: "linkedin", nom: "LinkedIn" }, { reseau: "instagram", nom: "Instagram" }, { reseau: "gmb", nom: "Google Business Profile" }],
    });
    expect(deps.reseauxDeLaMarque).toHaveBeenCalledWith("u1", 15);
  });
  it("sans projet ou sans marque : les réseaux courants", async () => {
    deps.reseauxDeLaMarque.mockResolvedValue(null);
    expect((await req("GET", "/api/content/reseaux-du-projet")).json.reseaux.map((r: any) => r.reseau)).toEqual(["linkedin", "instagram", "facebook", "tiktok"]);
    expect(deps.reseauxDeLaMarque).toHaveBeenCalledWith("u1", null);
  });
});
