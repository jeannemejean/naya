import { describe, it, expect, vi } from "vitest";
import { passerUrgences, rappelOuUrgences, type DepsUrgences, type PostUrgence, type TacheUrgence } from "./urgences";

// Lundi 7 déc. 2026, 07:00 à Paris.
const maintenant = new Date("2026-12-07T06:00:00Z");
const post = (o: Partial<PostUrgence> = {}): PostUrgence => ({
  id: 12, title: "Décrypter la campagne de Noël de Jacquemus", scheduledFor: new Date("2026-12-07T17:00:00Z"),
  publishedAt: null, postStatus: "pending", contentStatus: "draft", autoPost: false, supprimeLe: null,
  projectId: 16, campaignId: 8, consigne: "x", ...o,
});
function fabrique(posts: PostUrgence[], urgences: TacheUrgence[] = [], actif = true) {
  const crees: any[] = [];
  const archivees: number[] = [];
  const d: DepsUrgences & { crees: any[]; archivees: number[] } = {
    crees, archivees,
    actif: () => actif,
    postsEntre: vi.fn(async () => posts),
    postsParIds: vi.fn(async (_u, ids: number[]) => posts.filter((p) => ids.includes(p.id))),
    tachesUrgences: vi.fn(async () => urgences),
    jourTravaille: async (_u, jour) => ({ "2026-12-12": "2026-12-14", "2026-12-13": "2026-12-14" } as Record<string, string>)[jour] ?? jour,
    creerTache: vi.fn(async (_u, t) => { crees.push(t); return true; }),
    archiverTache: vi.fn(async (_u, id: number) => { archivees.push(id); }),
  };
  return d;
}
const urgence = (o: Partial<TacheUrgence> = {}): TacheUrgence => ({ id: 500, contentId: 12, genre: "valider", ouverte: true, creeLe: "2026-12-07", ...o });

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
    const d = fabrique([post()], [urgence()]);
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
  it("13 déc. 2026 : un dimanche, l'urgence attend le lundi au lieu d'être refusée et perdue", async () => {
    const dimanche = new Date("2026-12-13T06:00:00Z");
    const d = fabrique([post({ id: 30, scheduledFor: new Date("2026-12-12T17:00:00Z"), postStatus: "failed", contentStatus: "ready", autoPost: true })]);
    expect(await passerUrgences("u", dimanche, d)).toEqual({ aValider: 0, echecs: 1 });
    expect(d.crees[0]).toMatchObject({ urgent: true, scheduledDate: "2026-12-14" });
  });
  it("le vendredi : les posts du week-end et du lundi matin, à valider le jour même", async () => {
    const vendredi = new Date("2026-12-11T06:00:00Z");
    const d = fabrique([
      post({ id: 1, scheduledFor: new Date("2026-12-12T17:00:00Z") }),
      post({ id: 2, scheduledFor: new Date("2026-12-14T08:00:00Z") }),
      post({ id: 3, scheduledFor: new Date("2026-12-14T17:00:00Z") }),
    ]);
    expect((await passerUrgences("u", vendredi, d)).aValider).toBe(2);
    expect(d.crees.map((t: any) => [t.contentId, t.scheduledDate])).toEqual([[1, "2026-12-11"], [2, "2026-12-11"]]);
    expect((d.postsEntre as any).mock.calls[0][2].toISOString()).toBe("2026-12-14T23:59:59.000Z");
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

describe("revue finale : une urgence ne revient pas, ne reste pas, ne se double pas", () => {
  it("cochée aujourd'hui : pas recréée ; cochée hier : recréée", async () => {
    expect((await passerUrgences("u", maintenant, fabrique([post()], [urgence({ ouverte: false })]))).aValider).toBe(0);
    expect((await passerUrgences("u", maintenant, fabrique([post()], [urgence({ ouverte: false, creeLe: "2026-12-06" })]))).aValider).toBe(1);
  });
  it("publication échouée déjà traitée une fois : jamais recréée", async () => {
    const echoue = post({ id: 30, scheduledFor: new Date("2026-12-05T17:00:00Z"), postStatus: "failed", contentStatus: "ready", autoPost: true });
    const d = fabrique([echoue], [urgence({ id: 501, contentId: 30, genre: "republier", ouverte: false, creeLe: "2026-12-05" })]);
    expect((await passerUrgences("u", maintenant, d)).echecs).toBe(0);
  });
  it("le post a été validé, publié, supprimé : la tâche urgente ouverte est archivée", async () => {
    const valide = fabrique([post({ contentStatus: "ready" })], [urgence()]);
    await passerUrgences("u", maintenant, valide);
    expect(valide.archivees).toEqual([500]);
    const supprime = fabrique([post({ supprimeLe: new Date() })], [urgence()]);
    await passerUrgences("u", maintenant, supprime);
    expect(supprime.archivees).toEqual([500]);
    const disparu = fabrique([], [urgence()]);
    await passerUrgences("u", maintenant, disparu);
    expect(disparu.archivees).toEqual([500]);
  });
  it("republié (plus en échec) : la tâche « Republier » est archivée ; toujours en échec : elle reste", async () => {
    const ok = fabrique([post({ id: 30, postStatus: "pending", contentStatus: "ready", autoPost: true })], [urgence({ id: 501, contentId: 30, genre: "republier" })]);
    await passerUrgences("u", maintenant, ok);
    expect(ok.archivees).toEqual([501]);
    const ko = fabrique([post({ id: 30, postStatus: "failed", contentStatus: "ready", autoPost: true, scheduledFor: new Date("2026-12-05T17:00:00Z") })], [urgence({ id: 501, contentId: 30, genre: "republier" })]);
    await passerUrgences("u", maintenant, ko);
    expect(ko.archivees).toEqual([]);
  });
  it("deux passages en même temps : une seule tâche", async () => {
    const d = fabrique([post()]);
    let cree = false;
    d.tachesUrgences = vi.fn(async () => (cree ? [urgence()] : []));
    d.creerTache = vi.fn(async (_u, t) => { await new Promise((r) => setTimeout(r, 20)); d.crees.push(t); cree = true; return true; });
    await Promise.all([passerUrgences("u3", maintenant, d), passerUrgences("u3", maintenant, d)]);
    expect(d.crees).toHaveLength(1);
  });
  it("après 20 h : aucune création, mais les urgences périmées sont fermées", async () => {
    const soir = new Date("2026-12-07T19:30:00Z"); // 20:30 à Paris
    const d = fabrique([post(), post({ id: 13, contentStatus: "ready" })], [urgence({ id: 502, contentId: 13 })]);
    expect(await passerUrgences("u", soir, d)).toEqual({ aValider: 0, echecs: 0 });
    expect(d.archivees).toEqual([502]);
  });
  it("chaque tâche porte son genre", async () => {
    const d = fabrique([post()]);
    await passerUrgences("u", maintenant, d);
    expect(d.crees[0].actionData).toMatchObject({ genre: "valider" });
  });
});
