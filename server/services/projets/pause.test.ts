import { describe, expect, it, vi } from "vitest";
import { apercuPause, changerStatut, mettreEnPause, reprendreProjet, type DepsPause } from "./pause";

const LUNDI = new Date("2027-01-04T09:00:00Z");
/** Un projet en mémoire : 9 tâches, 3 campagnes, 3 posts programmés. */
function base(o: { statut?: string; refuse?: number[] } = {}) {
  const projet: any = { id: 7, projectStatus: o.statut ?? "active", pause: null };
  const t = (id: number, source: string, plus = {}) => ({ id, source, projectId: 7, completed: false, archivedAt: null as Date | null, scheduledDate: "2027-01-05", actionData: null, ...plus });
  const taches: any[] = [
    t(1, "plan_rebours"), t(2, "auto", { scheduledDate: "2027-01-12" }), t(3, "replan"), t(4, "ritual"), t(5, "campaign", { scheduledDate: "2027-02-10" }), t(6, "generated", { scheduledDate: null }),
    t(7, "manual"), t(8, "replan", { actionData: { origine: "manual" } }), t(9, "auto", { completed: true }), t(10, "reponse_prospect"), t(11, "companion"),
  ];
  const campagnes: any[] = [{ id: 40, name: "Créateurs", status: "active" }, { id: 41, name: "Agences", status: "active" }, { id: 42, name: "Ancienne", status: "paused" }];
  const refuse = new Set(o.refuse ?? []);
  const deps: DepsPause = {
    projet: async (_u, id) => (id === 7 ? { ...projet } : undefined),
    tachesOuvertes: async () => taches.filter((x) => !x.completed && !x.archivedAt).map((x) => ({ ...x })),
    archivees: async (_u, ids) => taches.filter((x) => ids.includes(x.id) && x.archivedAt && !x.completed).map((x) => ({ ...x })),
    ecrireTache: async (id, p) => { Object.assign(taches.find((x) => x.id === id), p); },
    campagnes: async () => campagnes.map((c) => ({ ...c })),
    changerCampagne: async (_u, id, status) => { if (refuse.has(id)) throw new Error("refus"); campagnes.find((c) => c.id === id).status = status; },
    postsProgrammes: async () => 3,
    ecrire: async (_u, _id, p) => { Object.assign(projet, p); },
    confierAuWeekend: async () => false,
    joursTravailles: async () => (j) => { const d = new Date(`${j}T12:00:00Z`).getUTCDay(); return d !== 0 && d !== 6; },
    replacer: vi.fn(async () => {}),
  };
  return { deps, projet, taches, campagnes, refuse, tache: (id: number) => taches.find((x) => x.id === id) };
}

describe("mettreEnPause", () => {
  it("range les 6 tâches de Naya, arrête les 2 campagnes actives, retient exactement ces ids", async () => {
    const b = base();
    expect(await apercuPause("u", 7, b.deps)).toEqual({ ok: true, taches: 6, campagnes: [{ id: 40, nom: "Créateurs" }, { id: 41, nom: "Agences" }], posts: 3 });
    expect(await mettreEnPause("u", 7, LUNDI, b.deps)).toEqual({ ok: true, taches: 6, campagnes: 2, echecs: [] });
    expect(b.projet).toMatchObject({ projectStatus: "paused", pause: { depuis: "2027-01-04", taches: [1, 2, 3, 4, 5, 6], campagnes: [40, 41] } });
    expect([7, 8, 10, 11].every((id) => b.tache(id).archivedAt === null)).toBe(true);
    expect(b.campagnes.map((c) => c.status)).toEqual(["paused", "paused", "paused"]);
  });
  it("une campagne refuse : dite, les autres arrêtées ; un nouvel essai la reprend sans perdre la première liste", async () => {
    const b = base({ refuse: [40] });
    expect(await mettreEnPause("u", 7, LUNDI, b.deps)).toMatchObject({ ok: true, taches: 6, campagnes: 1, echecs: ["Créateurs"] });
    expect(b.projet.pause.campagnes).toEqual([41]);
    b.refuse.clear();
    expect(await mettreEnPause("u", 7, new Date("2027-01-06T09:00:00Z"), b.deps)).toMatchObject({ ok: true, taches: 0, campagnes: 1, echecs: [] });
    expect(b.projet.pause).toEqual({ depuis: "2027-01-04", taches: [1, 2, 3, 4, 5, 6], campagnes: [41, 40] });
  });
  it("projet inconnu : refus", async () => {
    expect(await mettreEnPause("u", 99, LUNDI, base().deps)).toMatchObject({ ok: false, status: 404 });
  });
});

describe("reprendreProjet", () => {
  const APRES = new Date("2027-01-25T09:00:00Z"); // trois semaines
  it("les tâches reviennent ; celles dont le jour est passé avancent de la durée de la pause ; aucune campagne", async () => {
    const b = base();
    await mettreEnPause("u", 7, LUNDI, b.deps);
    expect(await reprendreProjet("u", 7, { campagnes: false }, APRES, b.deps)).toEqual({ ok: true, taches: 6, campagnes: 0, echecs: [] });
    expect(b.projet).toMatchObject({ projectStatus: "active", pause: null });
    expect([1, 2, 5, 6].map((id) => [b.tache(id).archivedAt, b.tache(id).scheduledDate])).toEqual([[null, "2027-01-26"], [null, "2027-02-02"], [null, "2027-02-10"], [null, null]]);
    expect(b.tache(1)).toMatchObject({ scheduledTime: null, scheduledEndTime: null });
    expect(b.campagnes.map((c) => c.status)).toEqual(["paused", "paused", "paused"]);
    expect(b.deps.replacer).toHaveBeenCalledWith("u", "2027-01-25");
  });
  it("campagnes cochées : les deux arrêtées repartent, jamais la troisième", async () => {
    const b = base();
    await mettreEnPause("u", 7, LUNDI, b.deps);
    expect(await reprendreProjet("u", 7, { campagnes: true }, APRES, b.deps)).toMatchObject({ campagnes: 2, echecs: [] });
    expect(b.campagnes.map((c) => c.status)).toEqual(["active", "active", "paused"]);
  });
  it("un jour de week-end passe au lundi ; une tâche cochée ou sortie entre-temps n'est pas touchée", async () => {
    const b = base();
    await mettreEnPause("u", 7, LUNDI, b.deps);
    b.tache(3).completed = true; b.tache(3).archivedAt = null;
    await reprendreProjet("u", 7, { campagnes: false }, new Date("2027-01-08T09:00:00Z"), b.deps); // 4 jours : 5 janvier → samedi 9
    expect(b.tache(1).scheduledDate).toBe("2027-01-11");
    expect(b.tache(3).scheduledDate).toBe("2027-01-05");
  });
});

describe("changerStatut (ancien écran, Claude)", () => {
  it("vers « paused » : la vraie pause ; vers « active » : la vraie reprise, sans campagne", async () => {
    const b = base();
    expect(await changerStatut("u", 7, "paused", LUNDI, b.deps)).toMatchObject({ ok: true });
    expect(b.projet.pause.taches).toHaveLength(6);
    await changerStatut("u", 7, "active", LUNDI, b.deps);
    expect(b.projet).toMatchObject({ projectStatus: "active", pause: null });
    expect(b.tache(1).archivedAt).toBeNull();
    expect(b.campagnes[0].status).toBe("paused");
  });
  it("un projet déjà actif : rien d'autre que l'écriture", async () => {
    const b = base();
    await changerStatut("u", 7, "incubating", LUNDI, b.deps);
    expect(b.projet.projectStatus).toBe("incubating");
    expect(b.deps.replacer).not.toHaveBeenCalled();
  });
});
