// Garde-fous des gestes de Claude, élément par élément (spec 2026-12-21-claude-modifie-tout-etape-1).
// Storage et fonctions de l'écran mockés : aucun test ne touche une base.
import { afterEach, describe, it, expect, vi, beforeEach } from "vitest";

const s = vi.hoisted(() => ({
  getContentById: vi.fn(), getContentByIdMemeSupprime: vi.fn(), getCampaign: vi.fn(), createCampaign: vi.fn(),
  getMilestone: vi.fn(), createMilestone: vi.fn(), getProject: vi.fn(), getTask: vi.fn(),
  mettreALaCorbeille: vi.fn(), getCaptureEntry: vi.fn(), updateCaptureEntry: vi.fn(),
  getProjectGoal: vi.fn(), updateProjectGoal: vi.fn(),
}));
const strategie = vi.hoisted(() => ({ enCours: vi.fn() }));
vi.mock("../strategie/depot", () => strategie);
const tache = vi.hoisted(() => ({
  creerTache: vi.fn(), controlerTache: vi.fn(), modifierTache: vi.fn(), archiverTache: vi.fn(), refusJourNonTravaille: vi.fn(),
}));
const atelier = vi.hoisted(() => ({ devaliderPost: vi.fn(), enregistrerPost: vi.fn(), historique: vi.fn() }));
vi.mock("../../storage", () => ({ storage: s }));
vi.mock("../taches/ecrire-tache", () => tache);
vi.mock("../projets/ecrire-projet", () => ({ creerProjet: vi.fn(), modifierProjet: vi.fn() }));
vi.mock("../milestone-engine", () => ({ checkAndUnlockMilestones: vi.fn() }));
vi.mock("../atelier/enregistrer", () => ({ enregistrerPost: atelier.enregistrerPost }));
vi.mock("../atelier/deps", () => ({ depsValidation: { marqueur: "deps de l'écran" } }));
vi.mock("../gestion-posts/historique", () => ({ journaliser: atelier.historique }));
vi.mock("../agent/depot", () => ({ depot: { ajouterAction: vi.fn() } }));
vi.mock("../agent/journal", () => ({ elementsDeListe: vi.fn(), remettreLignes: vi.fn() }));
vi.mock("../atelier/validation", async (orig) => ({ ...(await orig<any>()), devaliderPost: atelier.devaliderPost }));

const { depsGestes } = await import("./deps");
const A = depsGestes.adaptateurs;
const MAINTENANT = new Date("2026-12-21T10:00:00Z");

const programme = {
  id: 8, userId: "u1", title: "Noël", body: "Ancien", postFormat: "text", platform: "linkedin",
  scheduledFor: new Date("2026-12-23T08:00:00Z"), autoPost: true, contentStatus: "ready", postStatus: "pending",
  consigne: "x", supprimeLe: null, publishedAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  atelier.enregistrerPost.mockResolvedValue(true);
});

describe("objectif porté par une stratégie en cours", () => {
  beforeEach(() => {
    for (const v of ["FIL_CONDUCTEUR_USERS", "PLAN_REBOURS_USERS", "STRATEGIES_USERS"]) vi.stubEnv(v, "u1");
    s.getProject.mockResolvedValue({ id: 10, name: "Agence" });
    s.getProjectGoal.mockImplementation(async (id: number) => ({ id, projectId: 10, title: "Signer 3 clients", targetValue: "3", dueDate: null, status: "active" }));
    strategie.enCours.mockResolvedValue({ goalId: 1 });
  });
  afterEach(() => vi.unstubAllEnvs());
  const controler = (id: number, v: any) => A.objectif.controlerModification!("u1", id, v, MAINTENANT);

  it("cible, échéance ou statut : refusés, avec l'endroit où le faire", async () => {
    for (const v of [{ cible: "5" }, { echeance: "2027-06-30" }, { statut: "completed" }]) {
      const r = await controler(1, v);
      expect(r).toMatch(/stratégie en cours/);
      expect(r).toMatch(/onglet Stratégie/);
      expect(r).toContain("Agence");
    }
  });
  it("titre et description passent, et les autres objectifs aussi", async () => {
    expect(await controler(1, { titre: "Nouveau", description: "x" })).toBeNull();
    expect(await controler(2, { statut: "paused" })).toBeNull();
  });
  it("hors interrupteur : comme avant", async () => {
    vi.stubEnv("STRATEGIES_USERS", "");
    expect(await controler(1, { statut: "completed" })).toBeNull();
  });
});

describe("contenu", () => {
  it("validé et programmé : dévalidé par la fonction de l'atelier AVANT l'écriture, puis « à relire »", async () => {
    let lu = 0;
    s.getContentById.mockImplementation(async () => (lu++ === 0 ? programme
      : lu === 2 ? { ...programme, autoPost: false, contentStatus: "draft" }
      : { ...programme, body: "Nouveau", autoPost: false, contentStatus: "draft" }));
    atelier.devaliderPost.mockResolvedValue({ statut: "brouillon" });
    const f = await A.contenu.modifier!("u1", 8, { texte: "Nouveau" }, MAINTENANT);
    expect(atelier.devaliderPost).toHaveBeenCalledWith({ marqueur: "deps de l'écran" }, "u1", 8);
    expect(atelier.devaliderPost.mock.invocationCallOrder[0]).toBeLessThan(atelier.enregistrerPost.mock.invocationCallOrder[0]);
    expect(atelier.enregistrerPost.mock.calls[0][2]).toEqual({ body: "Nouveau" });
    expect(f.phrase).toMatch(/revient « à relire »/);
    expect(f.lignes[0]).toMatchObject({ table: "content", id: 8, avant: { body: "Ancien", autoPost: true, contentStatus: "ready" }, apres: { body: "Nouveau", autoPost: false } });
  });

  it("brouillon : pas de dévalidation", async () => {
    s.getContentById.mockResolvedValue({ ...programme, autoPost: false, contentStatus: "draft" });
    await A.contenu.modifier!("u1", 8, { texte: "Nouveau" }, MAINTENANT);
    expect(atelier.devaliderPost).not.toHaveBeenCalled();
    expect(atelier.enregistrerPost).toHaveBeenCalled();
  });

  it("publié : refusé avant toute écriture", async () => {
    s.getContentByIdMemeSupprime.mockResolvedValue({ ...programme, postStatus: "published", publishedAt: new Date() });
    expect(await A.contenu.controlerModification!("u1", 8, { texte: "x" }, MAINTENANT)).toMatch(/lecture seule/);
  });

  it("en cours de publication ou venu de Metricool : refusé", async () => {
    s.getContentByIdMemeSupprime.mockResolvedValue({ ...programme, postStatus: "posting" });
    expect(await A.contenu.controlerModification!("u1", 8, { texte: "x" }, MAINTENANT)).toMatch(/en cours de publication/);
    s.getContentByIdMemeSupprime.mockResolvedValue({ ...programme, origine: "metricool" });
    expect(await A.contenu.controlerModification!("u1", 8, { texte: "x" }, MAINTENANT)).toMatch(/Metricool/);
  });

  it("texte trop long pour le format ou le réseau : refusé (jamais tronqué en silence)", async () => {
    s.getContentByIdMemeSupprime.mockResolvedValue(programme);
    expect(await A.contenu.controlerModification!("u1", 8, { texte: "a".repeat(3001) }, MAINTENANT)).toBe("le texte dépasse 3000 caractères sur LinkedIn.");
    expect(await A.contenu.controlerModification!("u1", 8, { texte: "a".repeat(3000) }, MAINTENANT)).toBeNull();
    s.getContentByIdMemeSupprime.mockResolvedValue({ ...programme, platform: "bluesky" });
    expect(await A.contenu.controlerModification!("u1", 8, { texte: "a".repeat(301) }, MAINTENANT)).toBe("le texte dépasse 300 caractères sur Bluesky.");
  });

  it("un format que le réseau du post n'a pas : refusé, avec ceux qu'il a (spec Metricool § 8)", async () => {
    s.getContentByIdMemeSupprime.mockResolvedValue(programme);
    expect(await A.contenu.controlerModification!("u1", 8, { format: "story" }, MAINTENANT))
      .toBe("pas de story sur LinkedIn. Formats possibles : text, feed_image, carousel, document, feed_video, poll.");
    expect(await A.contenu.controlerModification!("u1", 8, { format: "document" }, MAINTENANT)).toBeNull();
    // Un ancien format déjà sur la carte (un Reel TikTok) : son texte se modifie toujours.
    s.getContentByIdMemeSupprime.mockResolvedValue({ ...programme, platform: "tiktok", postFormat: "reel" });
    expect(await A.contenu.controlerModification!("u1", 8, { texte: "Nouveau" }, MAINTENANT)).toBeNull();
  });

  it("ranger un post programmé : corbeille de l'atelier, il ne partira pas", async () => {
    s.getContentById.mockResolvedValue(programme);
    s.mettreALaCorbeille.mockResolvedValue(true);
    s.getContentByIdMemeSupprime.mockResolvedValue({ ...programme, supprimeLe: new Date("2026-12-21T10:00:00Z") });
    const f = await A.contenu.ranger!("u1", 8, MAINTENANT);
    expect(s.mettreALaCorbeille).toHaveBeenCalledWith(8, "u1");
    expect(f.phrase).toMatch(/ne partira pas/);
  });
});

describe("tâche", () => {
  it("sous un jalon verrouillé : refusée avec un message clair, rien d'écrit", async () => {
    s.getMilestone.mockResolvedValue({ id: 5, userId: "u1", projectId: 2, title: "Lancement", status: "locked" });
    tache.controlerTache.mockResolvedValue({ ok: false, status: 409, message: "milestone_locked" });
    const r = await A.tache.controlerCreation!("u1", { titre: "x", jalon: 5 }, MAINTENANT);
    expect(r).toMatch(/jalon « Lancement » est verrouillé/);
    expect(tache.creerTache).not.toHaveBeenCalled();
  });

  it("créée par creerTache, la fonction de l'écran (placement habituel)", async () => {
    s.getMilestone.mockResolvedValue({ id: 5, userId: "u1", projectId: 2, title: "Lancement", status: "active" });
    tache.creerTache.mockResolvedValue({ ok: true, tache: { id: 40, title: "Brief", scheduledDate: "2026-12-22", scheduledTime: "09:00", completed: false } });
    await A.tache.creer!("u1", { titre: "Brief", jalon: 5, jour: "2026-12-22" }, MAINTENANT);
    expect(tache.creerTache).toHaveBeenCalledWith("u1", expect.objectContaining({ title: "Brief", milestoneId: 5, projectId: 2, scheduledDate: "2026-12-22" }));
    expect(tache.creerTache.mock.calls[0][1]).not.toHaveProperty("scheduledTime");
  });
});

describe("jalon et campagne", () => {
  it("un jalon créé naît verrouillé, comme à l'écran", async () => {
    s.createMilestone.mockImplementation(async (d: any) => ({ id: 9, ...d }));
    await A.jalon.creer!("u1", { projet: 2, titre: "Lancement" }, MAINTENANT);
    expect(s.createMilestone.mock.calls[0][0]).toMatchObject({ status: "locked", userId: "u1", projectId: 2 });
  });

  it("une campagne créée reste en brouillon : rien n'est généré", async () => {
    s.createCampaign.mockImplementation(async (d: any) => ({ id: 3, ...d }));
    await A.campagne.creer!("u1", { nom: "Noël", objectif: "Ventes" }, MAINTENANT);
    expect(s.createCampaign.mock.calls[0][0]).toMatchObject({ status: "draft", userId: "u1", name: "Noël", objective: "Ventes" });
  });
});

describe("phrase rendue à Claude", () => {
  it("une valeur qui ne change pas est dite inchangée", async () => {
    s.getCampaign.mockResolvedValue({ id: 3, userId: "u1", name: "Noël", objective: "Ventes" });
    const upd = vi.fn(async () => ({ id: 3, userId: "u1", name: "Noël", objective: "Ventes" }));
    (s as any).updateCampaign = upd;
    const f = await A.campagne.modifier!("u1", 3, { nom: "Noël" }, MAINTENANT);
    expect(f.phrase).toContain("nom inchangé");
  });
});

describe("note", () => {
  it("rangée : sort de la boîte de réception, l'état d'avant est journalisé", async () => {
    s.getCaptureEntry.mockResolvedValue({ id: 5, userId: "u1", content: "Idée", routingStatus: "inbox" });
    const f = await A.note.ranger!("u1", 5, MAINTENANT);
    expect(s.updateCaptureEntry).toHaveBeenCalledWith(5, "u1", { routingStatus: "dismissed" });
    expect(f.lignes).toEqual([{ table: "quick_capture_entries", id: 5, avant: { routingStatus: "inbox" }, apres: { routingStatus: "dismissed" } }]);
  });
});
