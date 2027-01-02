// Routes de l'atelier : ce que les services ne voient pas (semaine invalide, post d'un autre
// compte, URL de visuel étrangère, post validé non modifiable).
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const h = vi.hoisted(() => ({
  storage: {
    getContentById: vi.fn(),
    getPostsEntre: vi.fn(async () => [] as any[]),
    getTachesAtelier: vi.fn(async () => [] as any[]),
    getPostsSansDate: vi.fn(async () => [] as any[]),
    getProjects: vi.fn(async () => [{ id: 4, name: "Atelier Lune" }]),
    getProject: vi.fn(async () => ({ name: "Projet" })),
  },
  db: { update: vi.fn(() => ({ set: () => ({ where: () => ({ returning: async () => [{ id: 9 }] }) }) })), execute: vi.fn(async () => ({})) },
  historique: { journaliser: vi.fn(async () => {}), journaliserChangement: vi.fn(async () => {}) },
}));
vi.mock("./services/gestion-posts/historique", () => h.historique);
vi.mock("./db", () => ({ db: h.db, pool: { query: vi.fn(), on: vi.fn() } }));
vi.mock("./storage", () => ({ storage: h.storage }));
vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
const note = vi.hoisted(() => ({ refuser: vi.fn(async () => ({ statut: "refuse", remplacement: null })) }));
const red = vi.hoisted(() => ({ lirePost: vi.fn(), garde: vi.fn(async () => null as unknown), ia: vi.fn(async () => "Le texte proposé.") }));
const val = vi.hoisted(() => ({ lirePost: vi.fn(), majPost: vi.fn(), metricool: { retirer: vi.fn(async () => ({ ok: true, publie: true })) } }));
vi.mock("./services/atelier/deps", () => ({
  depsRedaction: red, depsValidation: val, mediasDuPost: vi.fn(async () => []), compteDuPost: vi.fn(async () => null),
  depsNote: { lirePost: (id: number, userId: string) => h.storage.getContentById(id, userId), refuser: note.refuser },
}));
vi.mock("./services/livrables/deps", () => ({ livrablesDeps: {} }));
const v2 = vi.hoisted(() => ({
  tachesVideo: vi.fn(async () => [] as any[]),
  contexteV2: vi.fn(async () => ({ budgets: [], publiesParProjet: [], projets: [] })),
}));
vi.mock("./services/atelier/v2-deps", () => v2);
const mc = vi.hoisted(() => ({
  postsNaya: vi.fn(async () => [] as any[]),
  ligne: vi.fn(async () => null as any),
  reclamerChoix: vi.fn(async () => null as any),
  aucun: vi.fn(async () => true),
  essais: vi.fn(async () => [] as Array<{ jour: string; nombre: number; projectId?: number }>),
  apprendre: vi.fn(async () => undefined),
  corbeille: vi.fn(async () => true),
  poser: vi.fn(async () => {}),
  message: vi.fn(async () => {}),
}));
vi.mock("./services/metricool/suivi/deps", () => ({
  depsAtelierExterne: {
    postsNaya: mc.postsNaya, ligne: mc.ligne, reclamerChoix: mc.reclamerChoix, aucun: mc.aucun, essais: mc.essais, apprendre: mc.apprendre,
    remplacement: (userId: string) => ({ corbeille: mc.corbeille, poser: (id: number, patch: any) => mc.poser(userId, id, patch), message: mc.message }),
  },
}));
vi.mock("./services/livrables/service", () => ({ creerLivrable: vi.fn(async () => ({ mediaId: 3 })) }));

const { registerAtelierRoutes } = await import("./routes-atelier");

let server: http.Server;
let port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  const app = express();
  app.use(express.json());
  registerAtelierRoutes(app);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  const a = server.address();
  port = typeof a === "object" && a ? a.port : 0;
});
afterEach(async () => { server.closeAllConnections?.(); await new Promise<void>((r) => server.close(() => r())); });

const req = (method: string, path: string, body?: any) => fetch(`http://127.0.0.1:${port}${path}`, {
  method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
});

describe("routes de l'atelier", () => {
  it("« faite et publiée » : il faut dire oui ou non, sur un identifiant lisible", async () => {
    expect((await req("POST", "/api/atelier/posts/5/publiee", {})).status).toBe(400);
    expect((await req("POST", "/api/atelier/posts/5/publiee", { publiee: "oui" })).status).toBe(400);
    expect((await req("POST", "/api/atelier/posts/abc/publiee", { publiee: true })).status).toBe(404);
    expect(h.historique.journaliser).not.toHaveBeenCalled();
  });

  it("une semaine qui n'est pas un lundi, ou illisible : 400", async () => {
    expect((await req("GET", "/api/atelier/2026-10-20")).status).toBe(400);
    expect((await req("GET", "/api/atelier/semaine")).status).toBe(400);
    expect((await req("GET", "/api/atelier/2026-10-19")).status).toBe(200);
  });

  it("les posts sans date ont leur liste, au plus 50, avec le nom du projet", async () => {
    h.storage.getPostsSansDate.mockResolvedValueOnce(Array.from({ length: 51 }, (_, i) => ({ id: i + 1, title: i ? `Post ${i}` : "", consigne: "Raconter l'atelier", platform: "instagram", postFormat: null, projectId: i ? null : 4 })));
    const json: any = await (await req("GET", "/api/atelier/sans-date")).json();
    expect(json.posts).toHaveLength(50);
    expect(json.plus).toBe(true);
    expect(json.posts[0]).toEqual({ id: 1, titre: "Raconter l'atelier", platform: "instagram", postFormat: null, projectId: 4, projet: "Atelier Lune" });
  });

  it("la semaine ne montre que les posts de cette semaine", async () => {
    h.storage.getPostsEntre.mockResolvedValueOnce([
      { id: 1, title: "a", body: "x", platform: "linkedin", postFormat: "text", scheduledFor: new Date("2026-10-19T09:00:00Z"), contentStatus: "draft", campaignId: 3 },
      { id: 2, title: "b", body: "x", platform: "linkedin", postFormat: "text", scheduledFor: new Date("2026-10-26T09:00:00Z"), contentStatus: "draft", campaignId: 3 },
    ]);
    const json: any = await (await req("GET", "/api/atelier/2026-10-19")).json();
    expect(json.posts.map((p: any) => p.id)).toEqual([1]);
    expect(json.posts[0]).toMatchObject({ etat: "brouillon", genre: "texte", compteConnecte: false });
  });

  it("un post issu d'une tendance expose tendanceProjetId (le client le fait rédiger à l'ouverture)", async () => {
    h.storage.getPostsEntre.mockResolvedValueOnce([
      { id: 3, title: "t", body: "Format : …", platform: "instagram", postFormat: "carousel", scheduledFor: new Date("2026-10-21T08:00:00Z"), contentStatus: "idea", campaignId: null, tendanceProjetId: 12 },
    ]);
    const json: any = await (await req("GET", "/api/atelier/2026-10-19")).json();
    expect(json.posts[0]).toMatchObject({ id: 3, campaignId: null, tendanceProjetId: 12 });
  });

  it("un échec de publication se dit en clair (« vérifie avant de republier »), jamais en code interne", async () => {
    h.storage.getPostsEntre.mockResolvedValueOnce([
      { id: 5, userId: "user-1", projectId: null, title: "A", body: "B", platform: "linkedin", scheduledFor: new Date("2026-10-20T08:00:00Z"), contentStatus: "ready", autoPost: true, postStatus: "failed", lastError: "a_verifier|fetch failed" },
    ]);
    const { posts } = await (await req("GET", "/api/atelier/2026-10-19")).json() as any;
    expect(posts[0].erreurPublication).toContain("Vérifie sur le réseau avant de le republier");
    expect(posts[0].erreurPublication).not.toContain("a_verifier|");
  });

  it("publié à la main après un échec : l'atelier ne parle plus d'échec", async () => {
    h.storage.getPostsEntre.mockResolvedValueOnce([
      { id: 5, userId: "user-1", projectId: null, title: "A", body: "B", platform: "linkedin", scheduledFor: new Date("2026-10-20T08:00:00Z"), contentStatus: "published", publishedAt: new Date("2026-10-20T09:00:00Z"), autoPost: false, postStatus: "failed", lastError: "a_verifier|fetch failed" },
    ]);
    const { posts } = await (await req("GET", "/api/atelier/2026-10-19")).json() as any;
    expect(posts[0]).toMatchObject({ etat: "publie", erreurPublication: null });
  });

  it("le post d'un autre compte est introuvable partout", async () => {
    h.storage.getContentById.mockResolvedValue(undefined);
    expect((await req("PATCH", "/api/atelier/posts/9", { body: "x" })).status).toBe(404);
    expect((await req("POST", "/api/atelier/posts/9/visuels", { url: "x" })).status).toBe(404);
    expect((await req("DELETE", "/api/atelier/posts/9/visuels/3")).status).toBe(404);
    expect((await req("PATCH", "/api/atelier/posts/abc", { body: "x" })).status).toBe(404);
  });

  it("un post validé ne se modifie pas (on le dévalide d'abord)", async () => {
    h.storage.getContentById.mockResolvedValue({ id: 9, contentStatus: "ready", postStatus: "pending" });
    expect((await req("PATCH", "/api/atelier/posts/9", { body: "x" })).status).toBe(409);
    expect(h.db.update).not.toHaveBeenCalled();
  });

  it("un visuel qui n'est pas un envoi de ce compte est refusé", async () => {
    h.storage.getContentById.mockResolvedValue({ id: 9, contentStatus: "draft", postStatus: "pending" });
    const r = await req("POST", "/api/atelier/posts/9/visuels", { url: "https://ailleurs.example/a.png" });
    expect(r.status).toBe(400);
    expect(h.db.execute).not.toHaveBeenCalled();
  });

  it("écrire soi-même un post « à rédiger » en fait un brouillon et met la consigne de côté", async () => {
    let ecrit: any = null;
    h.db.update.mockReturnValueOnce({ set: (p: any) => { ecrit = p; return { where: () => ({ returning: async () => [{ id: 9 }] }) }; } } as any);
    h.storage.getContentById.mockResolvedValue({ id: 9, body: "L'idée", campaignId: 3, contentStatus: "idea", autoPost: false, consigne: null, postStatus: "pending" });
    expect((await req("PATCH", "/api/atelier/posts/9", { body: "Mon texte" })).status).toBe(200);
    expect(ecrit).toMatchObject({ body: "Mon texte", contentStatus: "draft", consigne: "L'idée" });
  });

  it("post en validation modifié : la relance part dans la MÊME écriture", async () => {
    let ecrit: any = null;
    h.db.update.mockReturnValueOnce({ set: (p: any) => { ecrit = p; return { where: () => ({ returning: async () => [{ id: 9 }] }) }; } } as any);
    h.storage.getContentById.mockResolvedValue({ id: 9, body: "Avant", contentStatus: "draft", autoPost: false, postStatus: "pending", validationStatut: "validee" });
    expect((await req("PATCH", "/api/atelier/posts/9", { body: "Après" })).status).toBe(200);
    expect(h.db.update).toHaveBeenCalledTimes(1);
    expect(ecrit.body).toBe("Après");
    const { PgDialect } = await import("drizzle-orm/pg-core");
    expect(new PgDialect().sqlToQuery(ecrit.validationStatut).sql).toContain("then 'a_valider'");
    expect(h.historique.journaliser).toHaveBeenCalledWith("user-1", 9, "validation_relancee", { avant: "validee" });
  });

  it("validé entre la lecture et l'écriture (rien d'écrit) : 409, ni historique ni relance", async () => {
    h.db.update.mockReturnValueOnce({ set: () => ({ where: () => ({ returning: async () => [] }) }) } as any);
    h.storage.getContentById.mockResolvedValue({ id: 9, body: "Avant", contentStatus: "draft", autoPost: false, postStatus: "pending", validationStatut: "validee" });
    expect((await req("PATCH", "/api/atelier/posts/9", { body: "Après" })).status).toBe(409);
    expect(h.historique.journaliserChangement).not.toHaveBeenCalled();
    expect(h.historique.journaliser).not.toHaveBeenCalled();
  });

  it("format inconnu : 400", async () => {
    h.storage.getContentById.mockResolvedValue({ id: 9, contentStatus: "draft", postStatus: "pending" });
    expect((await req("PATCH", "/api/atelier/posts/9", { postFormat: "hologramme" })).status).toBe(400);
  });

  it("un format que le réseau du post n'a pas : 400 format_reseau", async () => {
    h.storage.getContentById.mockResolvedValue({ id: 9, platform: "linkedin", contentStatus: "draft", postStatus: "pending" });
    const r = await req("PATCH", "/api/atelier/posts/9", { postFormat: "story" });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ message: "format_reseau" });
  });
});

describe("atelier v2 (interrupteur ATELIER_V2_USERS)", () => {
  const env = { ...process.env };
  afterEach(() => { process.env = { ...env }; });
  const activer = () => { process.env.FIL_CONDUCTEUR_USERS = "user-1"; process.env.ATELIER_V2_USERS = "user-1"; };
  const reel = { id: 7, title: "r", body: "x", platform: "instagram", postFormat: "reel", scheduledFor: new Date("2026-10-21T09:00:00Z"), contentStatus: "draft", campaignId: 3, sourceId: null, essaiId: null };

  it("hors interrupteur : ni v2 ni tâches vidéo lues", async () => {
    h.storage.getPostsEntre.mockResolvedValueOnce([reel]);
    const json: any = await (await req("GET", "/api/atelier/2026-10-19")).json();
    expect(json.v2).toBeUndefined();
    expect(v2.tachesVideo).not.toHaveBeenCalled();
    expect(json.posts[0]).toMatchObject({ tourner: null, monter: null, sourceId: null, essaiId: null });
  });

  it("dans la liste : les tâches Tourner/Monter du post, lues pour cette utilisatrice", async () => {
    activer();
    h.storage.getPostsEntre.mockResolvedValueOnce([reel]);
    v2.tachesVideo.mockResolvedValueOnce([{ id: 31, contentId: 7, title: "Tourner — r", completed: false }]);
    const json: any = await (await req("GET", "/api/atelier/2026-10-19")).json();
    expect(v2.tachesVideo).toHaveBeenCalledWith("user-1", [7]);
    expect(json.posts[0].tourner).toEqual({ id: 31, completed: false });
    expect(json.v2).toEqual({ budgets: [], publiesParProjet: [], projets: [] });
  });

  it("GET /api/atelier-v2/actif suit l'interrupteur", async () => {
    expect(await (await req("GET", "/api/atelier-v2/actif")).json()).toEqual({ actif: false });
    activer();
    expect(await (await req("GET", "/api/atelier-v2/actif")).json()).toEqual({ actif: true });
  });
});

describe("posts écrits hors de Naya (Metricool)", () => {
  const env = { ...process.env };
  afterEach(() => { process.env = { ...env }; });
  const externe = {
    id: 40, title: "Mon post", body: "Mon post sur l'IA", platform: "linkedin", postFormat: "text", scheduledFor: new Date("2026-10-21T09:00:00Z"),
    contentStatus: "ready", autoPost: false, campaignId: null, projectId: 15, origine: "metricool", metricoolRef: "mc1:linkedin", rapprochement: "aucun",
  };
  const naya = (o: any = {}) => ({
    id: 8, projectId: 15, platform: "linkedin", scheduledFor: "2026-10-20T09:00:00.000Z", postStatus: "pending", publishedAt: null,
    supprimeLe: null, origine: null, texte: "L'IA dans les agences. Suite.", compteType: null, ...o,
  });
  const ligne = (o: any = {}) => ({ id: 40, projectId: 15, origine: "metricool", metricoolRef: "mc1:linkedin", scheduledFor: "2026-10-21T09:00:00.000Z", texte: "Mon post sur l'IA", rapprochement: "a_confirmer", ...o });

  it("la semaine marque le post externe ; un post de Naya ne l'est pas", async () => {
    h.storage.getPostsEntre.mockResolvedValueOnce([externe, { ...externe, id: 41, origine: null, metricoolRef: null, rapprochement: null }]);
    const json: any = await (await req("GET", "/api/atelier/2026-10-19")).json();
    expect(json.posts.find((p: any) => p.id === 40)).toMatchObject({ externe: true });
    expect(json.posts.find((p: any) => p.id === 40).aConfirmer).toBeUndefined();
    expect(json.posts.find((p: any) => p.id === 41)).toMatchObject({ externe: false });
    expect(mc.postsNaya).not.toHaveBeenCalled();
  });

  it("la semaine donne les options du réseau de chaque post (null sans options)", async () => {
    h.storage.getPostsEntre.mockResolvedValueOnce([{ ...externe, id: 41, origine: null, metricoolRef: null, rapprochement: null, platform: "youtube", optionsReseau: { titre: "Mon tuto" } }]);
    const json: any = await (await req("GET", "/api/atelier/2026-10-19")).json();
    expect(json.posts[0].optionsReseau).toEqual({ titre: "Mon tuto" });
    h.storage.getPostsEntre.mockResolvedValueOnce([{ ...externe, id: 41, origine: null, metricoolRef: null, rapprochement: null }]);
    expect((await (await req("GET", "/api/atelier/2026-10-19")).json() as any).posts[0].optionsReseau).toBeNull();
  });

  it("un post « à confirmer » porte ses candidats recalculés (titre, jour de Paris)", async () => {
    h.storage.getPostsEntre.mockResolvedValueOnce([{ ...externe, rapprochement: "a_confirmer" }]);
    mc.postsNaya.mockResolvedValueOnce([naya(), naya({ id: 9, platform: "instagram" }), naya({ id: 10, supprimeLe: "2026-10-18T00:00:00.000Z" })]);
    const json: any = await (await req("GET", "/api/atelier/2026-10-19")).json();
    expect(mc.postsNaya).toHaveBeenCalledWith("user-1", 15, new Date("2026-10-19T09:00:00Z"), new Date("2026-10-23T09:00:00Z"));
    expect(json.posts[0].aConfirmer).toEqual([{ id: 8, titre: "L'IA dans les agences.", jour: "mardi" }]);
  });

  it("une déclinaison externe « à confirmer » (imbriquée sous sa source au board) porte aussi ses candidats", async () => {
    h.storage.getPostsEntre.mockResolvedValueOnce([
      externe,
      { ...externe, id: 41, platform: "instagram", metricoolRef: "mc2:instagram", sourceId: 40, rapprochement: "a_confirmer" },
    ]);
    mc.postsNaya.mockResolvedValueOnce([naya({ platform: "instagram" })]);
    const json: any = await (await req("GET", "/api/atelier/2026-10-19")).json();
    const declinaison = json.posts.find((p: any) => p.id === 41);
    expect(declinaison).toMatchObject({ externe: true, sourceId: 40 });
    expect(declinaison.aConfirmer).toEqual([{ id: 8, titre: "L'IA dans les agences.", jour: "mardi" }]);
  });

  it("supprimer un post externe depuis l'atelier : 409 post_externe, rien supprimé", async () => {
    h.storage.getContentById.mockResolvedValueOnce({ ...externe, postStatus: "pending" });
    const r = await req("DELETE", "/api/atelier/posts/40");
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ erreur: "post_externe" });
    expect(note.refuser).not.toHaveBeenCalled();
    // Un post de Naya, lui, se supprime toujours.
    h.storage.getContentById.mockResolvedValueOnce({ ...externe, id: 41, origine: null, postStatus: "pending", contentStatus: "draft" });
    expect((await req("DELETE", "/api/atelier/posts/41")).status).toBe(200);
    expect(note.refuser).toHaveBeenCalledTimes(1);
  });

  it("une ligne en cours de jugement (tour) ou de choix n'est jamais proposée au choix", async () => {
    h.storage.getPostsEntre.mockResolvedValueOnce([{ ...externe, rapprochement: "en_jugement" }, { ...externe, id: 42, rapprochement: "en_choix" }]);
    const json: any = await (await req("GET", "/api/atelier/2026-10-19")).json();
    expect(json.posts.every((p: any) => p.externe && p.aConfirmer === undefined)).toBe(true);
    expect(mc.postsNaya).not.toHaveBeenCalled();
  });

  it("essaisParJour : lu dans reels_essai_jour pour la semaine, interrupteur posé ; sinon vide et rien lu", async () => {
    expect((await (await req("GET", "/api/atelier/2026-10-19")).json()).essaisParJour).toEqual({});
    expect(mc.essais).not.toHaveBeenCalled();
    process.env.METRICOOL_SUIVI_USERS = "user-1";
    mc.essais.mockResolvedValueOnce([{ jour: "2026-10-20", nombre: 3 }, { jour: "2026-10-20", nombre: 1 }, { jour: "2026-10-22", nombre: 0 }]);
    const json: any = await (await req("GET", "/api/atelier/2026-10-19")).json();
    expect(mc.essais).toHaveBeenCalledWith("user-1", "2026-10-19", "2026-10-25");
    expect(json.essaisParJour).toEqual({ "2026-10-20": 4 });
  });

  it("essaisParProjet : chaque projet garde les siens, le filtre de l'Atelier ne montre pas ceux d'un autre", async () => {
    process.env.METRICOOL_SUIVI_USERS = "user-1";
    mc.essais.mockResolvedValueOnce([{ jour: "2026-10-20", nombre: 2, projectId: 7 }, { jour: "2026-10-20", nombre: 1, projectId: 8 }]);
    const json: any = await (await req("GET", "/api/atelier/2026-10-19")).json();
    expect(json.essaisParJour).toEqual({ "2026-10-20": 3 });
    expect(json.essaisParProjet).toEqual({ 7: { "2026-10-20": 2 }, 8: { "2026-10-20": 1 } });
  });

  it("une lecture Metricool en panne ne casse pas la semaine", async () => {
    process.env.METRICOOL_SUIVI_USERS = "user-1";
    h.storage.getPostsEntre.mockResolvedValueOnce([{ ...externe, rapprochement: "a_confirmer" }]);
    mc.postsNaya.mockRejectedValueOnce(new Error("db"));
    mc.essais.mockRejectedValueOnce(new Error("db"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await req("GET", "/api/atelier/2026-10-19");
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
    expect(r.status).toBe(200);
    const json: any = await r.json();
    expect(json.essaisParJour).toEqual({});
    // Candidats illisibles : pas de choix proposé (un « Aucun » seul tromperait).
    expect(json.posts[0]).toMatchObject({ externe: true });
    expect(json.posts[0].aConfirmer).toBeUndefined();
  });

  it("choix : le post d'une autre utilisatrice (ou un post de Naya) est introuvable (404)", async () => {
    mc.ligne.mockResolvedValueOnce(null);
    expect((await req("POST", "/api/atelier/externe/40/remplace", { contentId: 8 })).status).toBe(404);
    expect(mc.ligne).toHaveBeenCalledWith("user-1", 40);
    mc.ligne.mockResolvedValueOnce(ligne({ origine: null }));
    expect((await req("POST", "/api/atelier/externe/40/remplace", { contentId: 8 })).status).toBe(404);
    expect((await req("POST", "/api/atelier/externe/abc/remplace", { contentId: 8 })).status).toBe(404);
    expect(mc.corbeille).not.toHaveBeenCalled();
  });

  it("choix : contentId illisible → 400 sans réservation ; hors candidats (après réservation) → 400 et ligne remise à confirmer", async () => {
    mc.ligne.mockResolvedValue(ligne());
    expect((await req("POST", "/api/atelier/externe/40/remplace", { contentId: "8" })).status).toBe(400);
    expect((await req("POST", "/api/atelier/externe/40/remplace", {})).status).toBe(400);
    expect(mc.reclamerChoix).not.toHaveBeenCalled();
    mc.reclamerChoix.mockResolvedValueOnce(ligne({ rapprochement: "en_choix" }));
    mc.postsNaya.mockResolvedValueOnce([naya(), naya({ id: 9, platform: "instagram" })]);
    expect((await req("POST", "/api/atelier/externe/40/remplace", { contentId: 9 })).status).toBe(400);
    expect(mc.reclamerChoix).toHaveBeenCalledWith("user-1", 40);
    expect(mc.reclamerChoix.mock.invocationCallOrder[0]).toBeLessThan(mc.postsNaya.mock.invocationCallOrder[0]);
    expect(mc.poser.mock.calls).toEqual([["user-1", 40, { rapprochement: "a_confirmer" }]]);
    expect(mc.corbeille).not.toHaveBeenCalled();
  });

  it("deux choix simultanés : une seule réservation, un seul post Naya à la corbeille, l'autre 409", async () => {
    mc.ligne.mockResolvedValue(ligne());
    mc.reclamerChoix.mockResolvedValueOnce(ligne({ rapprochement: "en_choix" })).mockResolvedValueOnce(null);
    mc.postsNaya.mockResolvedValue([naya(), naya({ id: 9, scheduledFor: "2026-10-22T09:00:00.000Z" })]);
    const [a, b] = await Promise.all([
      req("POST", "/api/atelier/externe/40/remplace", { contentId: 8 }),
      req("POST", "/api/atelier/externe/40/remplace", { contentId: 9 }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const refus = a.status === 409 ? a : b;
    expect(await refus.json()).toEqual({ erreur: "deja_traite" });
    expect(mc.corbeille).toHaveBeenCalledTimes(1);
  });

  it("choix « Aucun » : « a_confirmer » → « aucun » atomiquement ; déjà traité → 409", async () => {
    mc.ligne.mockResolvedValue(ligne());
    const r = await req("POST", "/api/atelier/externe/40/remplace", { contentId: null });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ statut: "aucun" });
    expect(mc.aucun).toHaveBeenCalledWith("user-1", 40);
    expect(mc.corbeille).not.toHaveBeenCalled();
    mc.aucun.mockResolvedValueOnce(false);
    const r2 = await req("POST", "/api/atelier/externe/40/remplace", { contentId: null });
    expect(r2.status).toBe(409);
    expect(await r2.json()).toEqual({ erreur: "deja_traite" });
  });

  it("choix d'un candidat : réservé, corbeille du post Naya, remplacement noté (sans marque préalable), message, puis une règle", async () => {
    mc.ligne.mockResolvedValueOnce(ligne());
    mc.reclamerChoix.mockResolvedValueOnce(ligne({ rapprochement: "en_choix" }));
    mc.postsNaya.mockResolvedValueOnce([naya()]);
    const r = await req("POST", "/api/atelier/externe/40/remplace", { contentId: 8 });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ statut: "fait" });
    expect(mc.corbeille).toHaveBeenCalledWith(8, "user-1");
    expect(mc.poser.mock.calls).toEqual([["user-1", 40, { remplaceContentId: 8, rapprochement: "fait" }]]);
    expect(mc.message).toHaveBeenCalledWith("user-1", expect.stringContaining("par ton post de mercredi"), expect.any(String));
    await vi.waitFor(() => expect(mc.apprendre).toHaveBeenCalledWith("user-1", 15, { texte: "L'IA dans les agences. Suite." }, { texte: "Mon post sur l'IA", ref: "mc1:linkedin" }));
  });

  it("une règle qui échoue ne fait pas échouer le choix", async () => {
    mc.ligne.mockResolvedValueOnce(ligne());
    mc.reclamerChoix.mockResolvedValueOnce(ligne({ rapprochement: "en_choix" }));
    mc.postsNaya.mockResolvedValueOnce([naya()]);
    mc.apprendre.mockRejectedValueOnce(new Error("ia"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await req("POST", "/api/atelier/externe/40/remplace", { contentId: 8 })).status).toBe(200);
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    warn.mockRestore();
  });

  it("déjà traité (réservation refusée) : 409, rien ne bouge ; corbeille refusée : 409 et ligne remise à confirmer", async () => {
    mc.ligne.mockResolvedValueOnce(ligne({ rapprochement: "fait" }));
    mc.reclamerChoix.mockResolvedValueOnce(null);
    expect((await req("POST", "/api/atelier/externe/40/remplace", { contentId: 8 })).status).toBe(409);
    expect(mc.poser).not.toHaveBeenCalled();
    expect(mc.postsNaya).not.toHaveBeenCalled();
    mc.ligne.mockResolvedValueOnce(ligne());
    mc.reclamerChoix.mockResolvedValueOnce(ligne({ rapprochement: "en_choix" }));
    mc.postsNaya.mockResolvedValueOnce([naya()]);
    mc.corbeille.mockResolvedValueOnce(false);
    expect((await req("POST", "/api/atelier/externe/40/remplace", { contentId: 8 })).status).toBe(409);
    expect(mc.poser.mock.calls).toEqual([["user-1", 40, { rapprochement: "a_confirmer" }]]);
    expect(mc.message).not.toHaveBeenCalled();
    expect(mc.apprendre).not.toHaveBeenCalled();
  });
});

describe("POST /api/atelier/posts/:id/proposer : un texte pour la fenêtre du calendrier", () => {
  const post = { id: 9, projectId: 4, campaignId: 3, title: "T", body: "", platform: "linkedin", postFormat: "document", contentStatus: "idea", postStatus: "pending", publishedAt: null };
  it("rend le texte sans rien enregistrer", async () => {
    red.lirePost.mockResolvedValue(post);
    const r = await req("POST", "/api/atelier/posts/9/proposer", { texte: "", titre: "Trois façons" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ body: "Le texte proposé." });
    expect(red.lirePost).toHaveBeenCalledWith(9, "user-1");
    expect(h.db.update).not.toHaveBeenCalled();
  });
  it("chaque refus a son code", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const lire = async (p: any) => { red.lirePost.mockResolvedValue(p); const r = await req("POST", "/api/atelier/posts/9/proposer", {}); return [r.status, ((await r.json()) as any).message]; };
    expect(await lire(undefined)).toEqual([404, "not_found"]);
    expect(await lire({ ...post, contentStatus: "ready" })).toEqual([409, "post_valide"]);
    red.garde.mockResolvedValueOnce({ bloque: true });
    expect(await lire(post)).toEqual([402, "budget"]);
    red.ia.mockRejectedValueOnce(new Error("panne"));
    expect(await lire(post)).toEqual([502, "redaction_failed"]);
    expect((await req("POST", "/api/atelier/posts/abc/proposer", {})).status).toBe(404);
  });
});

describe("« Modifier » un post que Metricool vient de publier", () => {
  it("409 avec la raison, et rien n'entre dans l'historique", async () => {
    val.lirePost.mockResolvedValue({ id: 9, userId: "user-1", contentStatus: "ready", postStatus: "pending", body: "Le texte", metricoolRef: "901:linkedin", publishedAt: null });
    const r = await fetch(`http://127.0.0.1:${port}/api/atelier/posts/9/valider`, { method: "DELETE" });
    expect([r.status, await r.json()]).toEqual([409, { message: "publiee_par_metricool" }]);
    expect(val.majPost).not.toHaveBeenCalled();
    expect(h.historique.journaliser).not.toHaveBeenCalled();
  });
});
