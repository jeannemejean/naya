// Validation client (lot 8) : une modification d'un post en validation le remet « à valider »
// DANS LA MÊME ÉCRITURE (jamais une fenêtre où le worker publierait le post modifié comme
// validé). PATCH /api/content/:id, programmation et enregistrement d'une note de tâche.
// Base, stockage et authentification simulés : aucune vraie base.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({
  storage: {
    getContentById: vi.fn(),
    // Comme la base : rend la ligne écrite (les expressions SQL n'y figurent pas telles quelles).
    updateContent: vi.fn(async (id: number, u: any) => ({ id, ...Object.fromEntries(Object.entries(u).filter(([, v]: any) => !(v && typeof v === "object" && "queryChunks" in v))) })),
    createWorkspaceEntry: vi.fn(async (e: any) => ({ id: 1, ...e })),
    getTask: vi.fn(),
    getContentBySourceTask: vi.fn(),
    createContent: vi.fn(async (c: any) => ({ id: 77, ...c })),
    getMediaItemById: vi.fn(async () => undefined),
    mettreALaCorbeille: vi.fn(async () => true),
    getTasksForContents: vi.fn(async () => []),
    getPostsEntre: vi.fn(async () => []),
    getTachesAtelier: vi.fn(async () => []),
  },
  historique: { journaliser: vi.fn(async () => {}), journaliserChangement: vi.fn(async () => {}) },
  dbUpdate: vi.fn(),
  /** Ce qui s'écrit directement en base (l'atelier), sans passer par `storage`. */
  ecrits: [] as any[],
  metricool: {
    publieAvantChangement: vi.fn(async () => false), suivreChangement: vi.fn(async () => {}),
    passerelleMetricool: { retirerPostPublie: vi.fn(async (): Promise<any> => ({ etat: "retire" })) },
  },
}));

vi.mock("./db", () => {
  const chaine = (): any => {
    const suite: any = { then: (ok: any, ko: any) => Promise.resolve([]).then(ok, ko) };
    for (const m of ["from", "where", "orderBy", "limit", "leftJoin", "innerJoin", "groupBy", "set", "values", "returning", "onConflictDoUpdate", "onConflictDoNothing", "for"]) suite[m] = () => suite;
    suite.set = (v: any) => { h.ecrits.push(v); return suite; };
    return suite;
  };
  h.dbUpdate.mockImplementation(() => chaine());
  const db: any = { select: () => chaine(), update: h.dbUpdate, insert: () => chaine(), delete: () => chaine(), execute: async () => ({ rows: [] }) };
  db.transaction = async (cb: any) => cb(db);
  return { db, pool: { query: vi.fn(), on: vi.fn() } };
});
vi.mock("./storage", () => ({ storage: h.storage }));
vi.mock("./services/gestion-posts/historique", () => h.historique);
vi.mock("./auth", () => ({
  setupAuth: vi.fn(async () => {}),
  isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); },
  hashPassword: vi.fn(), verifyPassword: vi.fn(), generateUserId: vi.fn(), generateJWT: vi.fn(),
}));
vi.mock("./services/metricool/envoi/deps", async (orig) => ({ ...(await orig<object>()), ...h.metricool }));
vi.mock("./services/content-deduction", () => ({ deduireChampsContenu: vi.fn(async () => ({})) }));
vi.mock("./services/memory/retrieve", () => ({ retrieveMemories: vi.fn(async () => ({ savoir: [] })) }));
vi.mock("./services/memory/extract", () => ({ extractToMemory: vi.fn(async () => undefined) }));
vi.mock("./services/connexions/comptes", async (orig) => ({
  ...(await orig<any>()),
  compteDePublication: vi.fn(async () => ({ compte: { id: 5, platform: "instagram", accountName: "a", isActive: true, expiresAt: null } })),
}));

const { registerRoutes } = await import("./routes");
const sqlDe = (v: any) => new PgDialect().sqlToQuery(v).sql;

let server: http.Server;
let port = 0;
beforeEach(async () => {
  vi.clearAllMocks();
  h.ecrits.length = 0;
  if (!server) {
    const app = express();
    app.use(express.json());
    server = await registerRoutes(app);
    await new Promise<void>((r) => server.listen(0, r));
    const a = server.address();
    port = typeof a === "object" && a ? a.port : 0;
  }
});
afterAll(async () => { await new Promise<void>((r) => server?.close(() => r())); });

const req = (method: string, path: string, body?: any) => fetch(`http://127.0.0.1:${port}${path}`, {
  method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
});
const enValidation = (o: Record<string, unknown> = {}) => ({
  id: 9, userId: "user-1", title: "T", body: "Avant", platform: "instagram", projectId: null, scheduledFor: null,
  postStatus: "pending", autoPost: false, validationStatut: "validee", ...o,
});

describe("relance atomique de la validation client", () => {
  it("PATCH /api/content/:id : statut remis « à valider » dans la même mise à jour", async () => {
    h.storage.getContentById.mockResolvedValue(enValidation());
    expect((await req("PATCH", "/api/content/9", { body: "Après" })).status).toBe(200);
    expect(h.storage.updateContent).toHaveBeenCalledTimes(1);
    const maj = h.storage.updateContent.mock.calls[0][1] as any;
    expect(maj.body).toBe("Après");
    expect(sqlDe(maj.validationStatut)).toContain("then 'a_valider'");
    expect(h.dbUpdate).not.toHaveBeenCalled();
    expect(h.historique.journaliser).toHaveBeenCalledWith("user-1", 9, "validation_relancee", { avant: "validee" });
  });

  it("PATCH /api/content/:id : rien de ce qui part ne change → statut intact", async () => {
    h.storage.getContentById.mockResolvedValue(enValidation());
    await req("PATCH", "/api/content/9", { pillar: "x" });
    expect(h.storage.updateContent.mock.calls[0][1]).not.toHaveProperty("validationStatut");
  });

  it("programmation avec un texte modifié : relance dans l'écriture du texte", async () => {
    h.storage.getContentById.mockResolvedValue(enValidation());
    await req("POST", "/api/content/9/programmation", { body: "Après" });
    const maj = h.storage.updateContent.mock.calls[0][1] as any;
    expect(maj.body).toBe("Après");
    expect(sqlDe(maj.validationStatut)).toContain("then 'a_valider'");
    expect(h.dbUpdate).not.toHaveBeenCalled();
  });

  it("note de tâche qui réécrit le post : relance dans la même mise à jour", async () => {
    h.storage.getTask.mockResolvedValue({ id: 4, userId: "user-1", type: "content", title: "Post", projectId: null });
    h.storage.getContentBySourceTask.mockResolvedValue(enValidation());
    await req("POST", "/api/tasks/4/workspace", { title: "Post", content: "Nouveau texte" });
    expect(h.storage.updateContent).toHaveBeenCalledTimes(1);
    const maj = h.storage.updateContent.mock.calls[0][1] as any;
    expect(sqlDe(maj.validationStatut)).toContain("then 'a_valider'");
    expect(h.dbUpdate).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/content/:id : déplacer un post en échec", () => {
  const demain = () => new Date(Date.now() + 86_400_000).toISOString();
  const enEchec = (lastError: string) => enValidation({ validationStatut: null, autoPost: true, postStatus: "failed", lastError, scheduledFor: new Date("2026-12-01T09:00:00Z") });
  it("rien n'était parti : il est reprogrammé pour de vrai (« Reprogrammé au … »)", async () => {
    h.storage.getContentById.mockResolvedValue(enEchec("publication_manquee"));
    await req("PATCH", "/api/content/9", { scheduledFor: demain() });
    expect(h.storage.updateContent.mock.calls[0][1]).toMatchObject({ postStatus: "pending", lastError: null });
  });
  it("il a pu partir : il reste en échec, à vérifier", async () => {
    h.storage.getContentById.mockResolvedValue(enEchec("a_verifier|fetch failed"));
    await req("PATCH", "/api/content/9", { scheduledFor: demain() });
    expect(h.storage.updateContent.mock.calls[0][1]).not.toHaveProperty("postStatus");
  });
  it("seul le texte change : il reste en échec", async () => {
    h.storage.getContentById.mockResolvedValue(enEchec("media_manquant"));
    await req("PATCH", "/api/content/9", { body: "x" });
    expect(h.storage.updateContent.mock.calls[0][1]).not.toHaveProperty("postStatus");
  });
});

describe("PATCH /api/content/:id : un post confié à Metricool", () => {
  const confie = (o: Record<string, unknown> = {}) => enValidation({
    validationStatut: null, contentStatus: "ready", metricoolRef: "901:linkedin", platform: "linkedin", projectId: 4,
    scheduledFor: new Date("2026-12-22T16:00:00Z"), ...o,
  });
  it("Metricool l'a publié : 409 avec la raison, rien n'est écrit ni envoyé", async () => {
    h.storage.getContentById.mockResolvedValue(confie());
    h.metricool.publieAvantChangement.mockResolvedValueOnce(true);
    const r = await req("PATCH", "/api/content/9", { scheduledFor: "2026-12-23T08:00:00.000Z" });
    expect([r.status, await r.json()]).toEqual([409, { message: "publiee_par_metricool" }]);
    expect(h.metricool.publieAvantChangement).toHaveBeenCalledWith("user-1", expect.objectContaining({ id: 9 }), expect.objectContaining({ scheduledFor: new Date("2026-12-23T08:00:00.000Z") }));
    expect(h.storage.updateContent).not.toHaveBeenCalled();
    expect(h.historique.journaliserChangement).not.toHaveBeenCalled();
    expect(h.metricool.suivreChangement).not.toHaveBeenCalled();
  });
  it("pas encore sorti : le changement s'écrit, puis part à Metricool", async () => {
    h.storage.getContentById.mockResolvedValue(confie());
    expect((await req("PATCH", "/api/content/9", { body: "Après" })).status).toBe(200);
    expect(h.storage.updateContent).toHaveBeenCalledTimes(1);
    expect(h.metricool.suivreChangement).toHaveBeenCalledWith("user-1", 9);
  });
  it("jamais envoyé à Metricool : il n'est pas interrogé", async () => {
    h.storage.getContentById.mockResolvedValue(confie({ metricoolRef: null }));
    await req("PATCH", "/api/content/9", { body: "Après" });
    expect(h.metricool.publieAvantChangement).not.toHaveBeenCalled();
  });
});

// La flèche « Déplacer vers « Publié » » du calendrier : elle l'a publié elle-même.
describe("PATCH /api/content/:id : un post déplacé vers « Publié »", () => {
  const programme = (o: Record<string, unknown> = {}) => enValidation({
    validationStatut: null, contentStatus: "ready", metricoolRef: "901:linkedin", platform: "linkedin", projectId: 4,
    scheduledFor: new Date("2026-12-22T16:00:00Z"), ...o,
  });
  const fleche = () => req("PATCH", "/api/content/9", { contentStatus: "published", status: "published", publishedAt: "2026-12-22T10:00:00.000Z" });
  const retirer = h.metricool.passerelleMetricool.retirerPostPublie;
  const rienEcrit = () => { expect(h.ecrits).toEqual([]); expect(h.storage.updateContent).not.toHaveBeenCalled(); };
  const notePublie = { publishedAt: expect.any(Date), status: "published", contentStatus: "published", autoPost: false };

  it("programmé dans Metricool : retiré là-bas d'abord, puis noté publié (il ne sortira pas une seconde fois)", async () => {
    h.storage.getContentById.mockResolvedValue(programme());
    let ecritsAvant = -1;
    retirer.mockImplementationOnce(async () => { ecritsAvant = h.ecrits.length; return { etat: "retire" }; });
    expect((await fleche()).status).toBe(200);
    expect(retirer).toHaveBeenCalledWith("user-1", expect.objectContaining({ id: 9, metricoolRef: "901:linkedin" }));
    expect(ecritsAvant).toBe(0);
    expect(h.ecrits).toEqual([expect.objectContaining(notePublie)]);
    expect(h.historique.journaliser).toHaveBeenCalledWith("user-1", 9, "publie", { aLaMain: true });
  });

  it("Metricool ne veut pas le retirer : 409 avec la phrase à montrer, rien n'est noté publié", async () => {
    h.storage.getContentById.mockResolvedValue(programme());
    retirer.mockResolvedValueOnce({ etat: "echec", message: "Metricool n'a pas voulu le retirer." });
    const r = await fleche();
    expect([r.status, await r.json()]).toEqual([409, { message: "retrait_impossible", detail: "Metricool n'a pas voulu le retirer." }]);
    rienEcrit();
    expect(h.historique.journaliser).not.toHaveBeenCalled();
  });

  it("Metricool l'avait déjà publié : sa vraie heure n'est pas écrasée par celle du clic", async () => {
    h.storage.getContentById.mockResolvedValue(programme());
    retirer.mockResolvedValueOnce({ etat: "publiee_par_metricool", le: new Date("2026-12-22T08:00:00Z") });
    expect((await fleche()).status).toBe(200);
    rienEcrit();
    expect(h.historique.journaliser).toHaveBeenCalledWith("user-1", 9, "publie", { parMetricool: true });
  });

  it("en train de partir vers Metricool : refusé, sinon il serait noté publié et programmé à la fois", async () => {
    h.storage.getContentById.mockResolvedValue(programme({ postStatus: "uploading", metricoolRef: null }));
    const r = await fleche();
    expect([r.status, await r.json()]).toEqual([409, { message: "en_cours" }]);
    rienEcrit();
  });

  it("jamais confié à Metricool : noté publié, et Naya ne l'enverra plus", async () => {
    h.storage.getContentById.mockResolvedValue(programme({ metricoolRef: null, autoPost: true }));
    expect((await fleche()).status).toBe(200);
    expect(retirer).not.toHaveBeenCalled();
    expect(h.ecrits).toEqual([expect.objectContaining(notePublie)]);
  });
});

// La fenêtre du post envoie tous ses champs d'un coup, avec le statut choisi.
describe("le statut « Publié » de la fenêtre du post", () => {
  const LE = new Date("2026-12-22T16:00:00Z");
  const post = (o: Record<string, unknown> = {}) => enValidation({
    validationStatut: null, contentStatus: "ready", platform: "linkedin", projectId: 4, campaignId: null, consigne: null, goal: "engagement",
    metricoolRef: null, publishedAt: null, status: "draft", scheduledFor: LE, ...o,
  });
  const enregistrer = (o: Record<string, unknown> = {}) => req("PATCH", "/api/content/9", {
    title: "T", body: "Avant", platform: "linkedin", goal: "engagement", contentStatus: "published", scheduledFor: LE.toISOString(), ...o,
  });
  const retirer = h.metricool.passerelleMetricool.retirerPostPublie;
  const notePublie = { publishedAt: expect.any(Date), status: "published", contentStatus: "published", autoPost: false };

  it("choisi : le post est vraiment noté publié, et non plus lu comme un brouillon par l'atelier", async () => {
    h.storage.getContentById.mockResolvedValue(post());
    expect((await enregistrer()).status).toBe(200);
    expect(h.ecrits).toEqual([expect.objectContaining(notePublie)]);
    expect(h.historique.journaliser).toHaveBeenCalledWith("user-1", 9, "publie", { aLaMain: true });
  });

  it("programmé dans Metricool : il en sort, et le texte changé dans la même fenêtre est gardé", async () => {
    h.storage.getContentById.mockResolvedValue(post({ metricoolRef: "901:linkedin" }));
    expect((await enregistrer({ body: "Ce que j'ai vraiment publié" })).status).toBe(200);
    expect(retirer).toHaveBeenCalledTimes(1);
    expect(h.ecrits).toEqual([expect.objectContaining(notePublie)]);
    expect(h.storage.updateContent).toHaveBeenCalledTimes(1);
    expect(h.storage.updateContent.mock.calls[0][1]).toMatchObject({ body: "Ce que j'ai vraiment publié" });
  });

  it("Metricool ne veut pas le retirer : rien n'est écrit, pas même le texte (la fenêtre reste ouverte)", async () => {
    h.storage.getContentById.mockResolvedValue(post({ metricoolRef: "901:linkedin" }));
    retirer.mockResolvedValueOnce({ etat: "echec", message: "Metricool n'a pas voulu le retirer." });
    const r = await enregistrer({ body: "Autre" });
    expect([r.status, await r.json()]).toEqual([409, { message: "retrait_impossible", detail: "Metricool n'a pas voulu le retirer." }]);
    expect(h.ecrits).toEqual([]);
    expect(h.storage.updateContent).not.toHaveBeenCalled();
  });

  it("Metricool l'avait déjà publié, à une autre heure : la date de la fenêtre n'écrase pas la vraie", async () => {
    h.storage.getContentById.mockResolvedValue(post({ metricoolRef: "901:linkedin" }));
    retirer.mockResolvedValueOnce({ etat: "publiee_par_metricool", le: new Date("2026-12-22T08:00:00Z") });
    expect((await enregistrer({ goal: "ventes" })).status).toBe(200);
    expect(h.storage.updateContent.mock.calls[0][1]).toMatchObject({ goal: "ventes" });
    expect(h.storage.updateContent.mock.calls[0][1]).not.toHaveProperty("scheduledFor");
  });

  it("pas encore rédigé : il se range quand même dans la colonne « Publié » du calendrier", async () => {
    h.storage.getContentById.mockResolvedValue(post({ campaignId: 3, contentStatus: "idea", body: "L'idée" }));
    expect((await enregistrer({ body: "L'idée" })).status).toBe(200);
    expect(h.ecrits[0]).toMatchObject({ publishedAt: expect.any(Date), status: "published" });
    expect(h.storage.updateContent.mock.calls[0][1]).toMatchObject({ contentStatus: "published" });
  });

  it("déjà publié : le modifier ne change pas sa date de publication", async () => {
    h.storage.getContentById.mockResolvedValue(post({ contentStatus: "published", status: "published", publishedAt: LE }));
    expect((await enregistrer({ body: "Une coquille corrigée" })).status).toBe(200);
    expect(h.ecrits).toEqual([]);
    expect(h.storage.updateContent.mock.calls[0][1]).not.toHaveProperty("publishedAt");
  });

  it("quitté pour « Brouillon » : il n'est plus publié, sinon l'atelier ne le laisserait plus partir", async () => {
    h.storage.getContentById.mockResolvedValue(post({ contentStatus: "published", status: "published", publishedAt: LE }));
    expect((await enregistrer({ contentStatus: "draft" })).status).toBe(200);
    expect(h.ecrits[0]).toMatchObject({ publishedAt: null, status: "draft" });
    expect(h.storage.updateContent.mock.calls[0][1]).toMatchObject({ contentStatus: "draft" });
    expect(h.historique.journaliser).not.toHaveBeenCalledWith("user-1", 9, "publie", expect.anything());
  });

  it("quitté pour « Brouillon » avec une nouvelle date, d'un seul coup : accepté, il n'est pas encore sorti", async () => {
    h.storage.getContentById.mockResolvedValue(post({ contentStatus: "published", status: "published", publishedAt: LE }));
    expect((await enregistrer({ contentStatus: "draft", scheduledFor: "2026-12-28T09:00:00.000Z" })).status).toBe(200);
    expect(h.storage.updateContent.mock.calls[0][1]).toMatchObject({ contentStatus: "draft", scheduledFor: new Date("2026-12-28T09:00:00Z") });
  });

  it("publié, et seule sa date change : toujours refusé", async () => {
    h.storage.getContentById.mockResolvedValue(post({ contentStatus: "published", status: "published", publishedAt: LE }));
    const r = await enregistrer({ scheduledFor: "2026-12-28T09:00:00.000Z" });
    expect([r.status, (await r.json()).message]).toEqual([409, "post_deja_publie_ou_en_cours"]);
  });

  it("publié pour de vrai par le réseau : changer son statut ne le dépublie pas", async () => {
    h.storage.getContentById.mockResolvedValue(post({ contentStatus: "published", status: "published", publishedAt: LE, postStatus: "posted" }));
    expect((await enregistrer({ contentStatus: "draft" })).status).toBe(200);
    expect(h.ecrits).toEqual([]);
  });

  it("un post créé directement « Publié » est daté, et noté publié", async () => {
    expect((await req("POST", "/api/content", { title: "T", body: "B", platform: "linkedin", contentType: "post", pillar: "", goal: "engagement", contentStatus: "published" })).status).toBe(200);
    expect(h.storage.createContent.mock.calls[0][0]).toMatchObject({ contentStatus: "published", status: "published", publishedAt: expect.any(Date), autoPost: false });
  });

  it("un post créé avec un autre statut ne l'est pas", async () => {
    expect((await req("POST", "/api/content", { title: "T", body: "B", platform: "linkedin", contentType: "post", pillar: "", goal: "engagement", contentStatus: "draft" })).status).toBe(200);
    expect(h.storage.createContent.mock.calls[0][0].publishedAt ?? null).toBeNull();
  });
});

describe("post écrit hors de Naya (metricool)", () => {
  it("PATCH /api/content/:id d'un post externe : 409 post_externe, rien d'écrit", async () => {
    h.storage.getContentById.mockResolvedValueOnce(enValidation({ origine: "metricool" }));
    const r = await req("PATCH", "/api/content/9", { body: "Autre", autoPost: true });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ erreur: "post_externe" });
    expect(h.storage.updateContent).not.toHaveBeenCalled();
  });

  it("DELETE /api/content/:id d'un post externe : 409 post_externe, pas de corbeille", async () => {
    h.storage.getContentById.mockResolvedValueOnce(enValidation({ origine: "metricool" }));
    const r = await req("DELETE", "/api/content/9");
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ erreur: "post_externe" });
    expect(h.storage.mettreALaCorbeille).not.toHaveBeenCalled();
    expect(h.historique.journaliser).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/content/:id : un vrai texte à la place de la consigne", () => {
  const aEcrire = (o: Record<string, unknown> = {}) => enValidation({ validationStatut: null, campaignId: 3, contentStatus: "idea", body: "", consigne: null, ...o });
  it("le post devient un brouillon, sa consigne de côté : Naya ne le réécrira pas toute seule", async () => {
    h.storage.getContentById.mockResolvedValue(aEcrire({ body: "L'idée du plan" }));
    await req("PATCH", "/api/content/9", { body: "Mon texte", contentStatus: "idea" });
    expect(h.storage.updateContent.mock.calls[0][1]).toMatchObject({ body: "Mon texte", contentStatus: "draft", consigne: "L'idée du plan" });
  });
  it("sans consigne ni texte d'avant : le titre la remplace (jamais vide)", async () => {
    h.storage.getContentById.mockResolvedValue(aEcrire());
    await req("PATCH", "/api/content/9", { body: "Mon texte", contentStatus: "idea" });
    expect(h.storage.updateContent.mock.calls[0][1]).toMatchObject({ contentStatus: "draft", consigne: "T" });
  });
  it("mis « Prêt » dans le même geste : l'état demandé est gardé", async () => {
    h.storage.getContentById.mockResolvedValue(aEcrire());
    await req("PATCH", "/api/content/9", { body: "Mon texte", contentStatus: "ready" });
    expect(h.storage.updateContent.mock.calls[0][1]).toMatchObject({ contentStatus: "ready", consigne: "T" });
  });
  it("texte inchangé, vide, ou post déjà écrit : rien de plus", async () => {
    for (const [post, body] of [[aEcrire({ body: "L'idée" }), "L'idée"], [aEcrire({ body: "L'idée" }), " "], [aEcrire({ body: "Écrit", consigne: "x", contentStatus: "draft" }), "Autre"]] as const) {
      h.storage.updateContent.mockClear();
      h.storage.getContentById.mockResolvedValue(post);
      await req("PATCH", "/api/content/9", { body });
      expect(h.storage.updateContent.mock.calls[0][1]).not.toHaveProperty("consigne");
      expect(h.storage.updateContent.mock.calls[0][1]).not.toHaveProperty("contentStatus");
    }
  });
});
