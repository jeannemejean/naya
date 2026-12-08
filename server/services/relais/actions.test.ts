import { describe, it, expect, vi } from "vitest";
vi.mock("../../db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));
const { vueRelais, repondre, sansAvis, valider } = await import("./actions");
import { matriceGenerique } from "@shared/meilleures-heures";

const ligne = (o: any = {}) => ({
  id: 1, userId: "u1", projectId: 16, sourceCle: "mc:11", linkedinUrn: "urn:li:ugcPost:1", instagramUrl: "https://www.instagram.com/p/a/",
  sourceTexte: "Le concept de saison.", sourceMedia: "https://cdn/a.jpg", publieLe: new Date("2026-12-07T09:00:00Z"),
  semaine: "2026-12-07", score: 7, question: "Le moodboard, tu l'as vu tuer quel projet ?", reponse: null, texteLinkedin: null,
  textesStories: null, statut: "propose", raison: "Prend position.", tacheId: 50, contentId: null, tacheStoriesId: null, ...o,
});
function deps(o: any = {}) {
  let r = ligne(o.ligne);
  return {
    get r() { return r; },
    lire: vi.fn(async (userId: string) => (userId === r.userId ? r : undefined)),
    ecrire: vi.fn(async () => JSON.stringify({ linkedin: "Franchement, j'ai vu trois marques se planter.", stories: ["Trois marques.", "Pas un moodboard."] })),
    maj: vi.fn(async (_id: number, patch: any) => { r = { ...r, ...patch }; }),
    cocherTache: vi.fn(async () => {}),
    creerPost: vi.fn(async () => ({ id: 900 })),
    creerTache: vi.fn(async () => ({ ok: true as const, tache: { id: 901 } })),
    prefs: vi.fn(async () => ({ workDays: "mon,tue,wed,thu,fri", workDayStart: "09:00", workDayEnd: "18:00" })),
    matrice: vi.fn(async () => matriceGenerique("linkedin")),
    sourcePubliee: vi.fn(async () => true),
    ...o.surcharges,
  };
}
const MAINTENANT = new Date("2026-12-09T08:00:00Z");

describe("actions du relais", () => {
  it("relais d'une autre utilisatrice → introuvable", async () => {
    expect(await vueRelais("u2", 1, deps() as any)).toBeNull();
    expect(await repondre("u2", 1, "x", deps() as any)).toEqual({ erreur: "introuvable" });
  });
  it("répondre écrit le relais et les stories, statut ecrit", async () => {
    const d = deps();
    const r: any = await repondre("u1", 1, "Franchement j'ai vu trois marques se planter là-dessus.", d as any);
    expect(r.statut).toBe("ecrit");
    expect(d.r).toMatchObject({ texteLinkedin: expect.stringContaining("trois marques"), textesStories: ["Trois marques.", "Pas un moodboard."] });
  });
  it("sans-avis puis répondre → clos", async () => {
    const d = deps();
    await sansAvis("u1", 1, d as any);
    expect(d.cocherTache).toHaveBeenCalledWith("u1", 50);
    expect(await repondre("u1", 1, "x", d as any)).toEqual({ erreur: "clos" });
  });
  it("valider crée un post linkedin avec reshareParent et autoPost, à la meilleure heure", async () => {
    const d = deps({ ligne: { statut: "ecrit", texteLinkedin: "Mon avis", textesStories: ["a", "b"] } });
    const r: any = await valider("u1", 1, "Mon avis relu", MAINTENANT, d as any);
    const post = (d.creerPost as any).mock.calls[0][0];
    expect(post).toMatchObject({ userId: "u1", projectId: 16, platform: "linkedin", postFormat: "text", body: "Mon avis relu", reshareParent: "urn:li:ugcPost:1", autoPost: true, postStatus: "pending" });
    expect(post.scheduledFor.getTime()).toBeGreaterThan(MAINTENANT.getTime());
    expect(r.publieLe).toBe(post.scheduledFor.toISOString());
    expect(d.r.statut).toBe("valide");
    expect(d.cocherTache).toHaveBeenCalledWith("u1", 50);
  });
  it("valider crée aussi la tâche des stories, à finir sur téléphone, avec les textes", async () => {
    const d = deps({ ligne: { statut: "ecrit", texteLinkedin: "Mon avis", textesStories: ["Trois marques.", "Pas un moodboard."] } });
    await valider("u1", 1, "Mon avis", MAINTENANT, d as any);
    const t = (d.creerTache as any).mock.calls[0][1];
    expect(t.title).toContain("Stories");
    expect(t.actionData.telephone.legende).toContain("Trois marques.");
    expect(t.description).toContain("https://www.instagram.com/p/a/");
  });
  it("valider sans URN LinkedIn : seulement la tâche stories", async () => {
    const d = deps({ ligne: { statut: "ecrit", linkedinUrn: null, textesStories: ["a"] } });
    await valider("u1", 1, "Mon avis", MAINTENANT, d as any);
    expect(d.creerPost).not.toHaveBeenCalled();
    expect(d.creerTache).toHaveBeenCalled();
  });
  it("valider : source supprimée → source_absente, rien de créé", async () => {
    const d = deps({ ligne: { statut: "ecrit" }, surcharges: { sourcePubliee: vi.fn(async () => false) } });
    expect(await valider("u1", 1, "Mon avis", MAINTENANT, d as any)).toEqual({ erreur: "source_absente" });
    expect(d.creerPost).not.toHaveBeenCalled();
    expect(d.creerTache).not.toHaveBeenCalled();
  });
  it("valider un texte vide → texte", async () => {
    const d = deps({ ligne: { statut: "ecrit" } });
    expect(await valider("u1", 1, "  ", MAINTENANT, d as any)).toEqual({ erreur: "texte" });
  });
});
