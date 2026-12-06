import { describe, it, expect, vi } from "vitest";
import { passerUrgences, rappelOuUrgences, type DepsUrgences, type PostUrgence } from "./urgences";

// Lundi 7 déc. 2026, 07:00 à Paris.
const maintenant = new Date("2026-12-07T06:00:00Z");
const post = (o: Partial<PostUrgence> = {}): PostUrgence => ({
  id: 12, title: "Décrypter la campagne de Noël de Jacquemus", scheduledFor: new Date("2026-12-07T17:00:00Z"),
  publishedAt: null, postStatus: "pending", contentStatus: "draft", autoPost: false, supprimeLe: null,
  projectId: 16, campaignId: 8, consigne: "x", ...o,
});
function fabrique(posts: PostUrgence[], ouvertes: { contentId: number; source: string | null }[] = [], actif = true) {
  const crees: any[] = [];
  const d: DepsUrgences & { crees: any[] } = {
    crees,
    actif: () => actif,
    postsEntre: vi.fn(async () => posts),
    tachesOuvertesDesPosts: vi.fn(async () => ouvertes),
    creerTache: vi.fn(async (_u, t) => { crees.push(t); return true; }),
  };
  return d;
}

describe("passerUrgences", () => {
  it("un brouillon d'aujourd'hui : une tâche urgente « Valider le post »", async () => {
    const d = fabrique([post()]);
    expect(await passerUrgences("u", maintenant, d)).toEqual({ aValider: 1, echecs: 0 });
    expect(d.crees[0]).toMatchObject({
      title: "Valider le post « Décrypter la campagne de Noël de Jacquemus »", scheduledDate: "2026-12-07",
      estimatedDuration: 5, urgent: true, source: "accueil_urgence", contentId: 12, projectId: 16, campaignId: 8,
      actionData: { lien: "/atelier?semaine=2026-12-07&post=12" },
    });
  });
  it("deuxième passage : rien, la tâche existe déjà", async () => {
    const d = fabrique([post()], [{ contentId: 12, source: "accueil_urgence" }]);
    expect(await passerUrgences("u", maintenant, d)).toEqual({ aValider: 0, echecs: 0 });
  });
  it("validé ou publié : rien", async () => {
    expect((await passerUrgences("u", maintenant, fabrique([post({ contentStatus: "ready" })]))).aValider).toBe(0);
    expect((await passerUrgences("u", maintenant, fabrique([post({ publishedAt: new Date(), postStatus: "posted" })]))).aValider).toBe(0);
  });
  it("demain avant midi : oui ; demain après-midi : non", async () => {
    expect((await passerUrgences("u", maintenant, fabrique([post({ scheduledFor: new Date("2026-12-08T08:00:00Z") })]))).aValider).toBe(1);
    expect((await passerUrgences("u", maintenant, fabrique([post({ scheduledFor: new Date("2026-12-08T14:00:00Z") })]))).aValider).toBe(0);
  });
  it("publication échouée récente : « Republier ou corriger » ; trop ancienne : rien", async () => {
    const d = fabrique([post({ id: 30, title: "Le reel de Noël", scheduledFor: new Date("2026-12-05T17:00:00Z"), postStatus: "failed", contentStatus: "ready", autoPost: true })]);
    expect(await passerUrgences("u", maintenant, d)).toEqual({ aValider: 0, echecs: 1 });
    expect(d.crees[0]).toMatchObject({ title: "Republier ou corriger « Le reel de Noël »", urgent: true, contentId: 30, actionData: { lien: "/atelier?semaine=2026-11-30&post=30" } });
    const vieux = fabrique([post({ scheduledFor: new Date("2026-11-25T17:00:00Z"), postStatus: "failed" })]);
    expect((await passerUrgences("u", maintenant, vieux)).echecs).toBe(0);
  });
  it("un post à la corbeille : rien", async () => {
    expect((await passerUrgences("u", maintenant, fabrique([post({ supprimeLe: new Date() })]))).aValider).toBe(0);
  });
  it("titre long : coupé à 60 caractères", async () => {
    const d = fabrique([post({ title: "x".repeat(80) })]);
    await passerUrgences("u", maintenant, d);
    expect(d.crees[0].title).toBe(`Valider le post « ${"x".repeat(60)} »`);
  });
  it("hors interrupteur : rien, sans lecture", async () => {
    const d = fabrique([post()], [], false);
    expect(await passerUrgences("u", maintenant, d)).toEqual({ aValider: 0, echecs: 0 });
    expect(d.postsEntre).not.toHaveBeenCalled();
  });
});

describe("bilan honnête", () => {
  it("une création refusée (jour non travaillé) n'est pas comptée", async () => {
    const d = fabrique([post()]);
    d.creerTache = vi.fn(async () => false);
    expect(await passerUrgences("u", maintenant, d)).toEqual({ aValider: 0, echecs: 0 });
  });
});

describe("rappelOuUrgences", () => {
  it("sous interrupteur : les urgences remplacent le rappel de la veille", async () => {
    const rappel = vi.fn(async () => 0), urgences = vi.fn(async () => ({ aValider: 0, echecs: 0 }));
    await rappelOuUrgences("u", maintenant, { actif: () => true, rappel, urgences });
    expect(rappel).not.toHaveBeenCalled();
    expect(urgences).toHaveBeenCalled();
  });
  it("hors interrupteur : le rappel, comme avant", async () => {
    const rappel = vi.fn(async () => 0), urgences = vi.fn(async () => ({ aValider: 0, echecs: 0 }));
    await rappelOuUrgences("u", maintenant, { actif: () => false, rappel, urgences });
    expect(rappel).toHaveBeenCalled();
    expect(urgences).not.toHaveBeenCalled();
  });
});
