// Le tri des tâches qui traînent (spec 2026-12-17) : qui est relu, ce qu'on garde de la réponse du
// modèle, quand on propose, et ce que fait la validation.
import { describe, it, expect, vi } from "vitest";
import { executerTri, lireReponseTri, normaliserTri, proposerTri, promptTri, tachesQuiTrainent, type DepsTri, type TacheTri } from "./tri";
import { lireTri } from "@shared/tri-taches";

const AUJ = "2026-12-17";
const MATIN = new Date("2026-12-17T06:00:00Z");
const t = (id: number, plus: Partial<TacheTri> & Record<string, unknown> = {}): TacheTri => ({
  id, userId: "u", title: `T${id}`, description: null, projectId: 7, goalId: null, source: "replan", type: "planning", taskType: null,
  ritualId: null, contentId: null, schedulingMode: "flexible", completed: false, archivedAt: null, scheduledDate: "2026-12-21",
  estimatedDuration: 30, priority: 3, createdAt: "2026-10-10T06:00:00Z", actionData: null, learnedAdjustmentCount: 0, ...plus,
} as TacheTri);

describe("tachesQuiTrainent", () => {
  const ids = (l: TacheTri[]) => tachesQuiTrainent(l, AUJ).map((x) => x.id);
  it("créées il y a plus de 14 jours, la plus ancienne d'abord", () => {
    expect(ids([t(1), t(2, { createdAt: "2026-12-10T06:00:00Z" }), t(3, { createdAt: "2026-10-09T06:00:00Z" })])).toEqual([3, 1]);
  });
  it("jamais ce qui suit une autre règle", () => {
    expect(ids([
      t(1, { completed: true }), t(2, { archivedAt: new Date() }), t(3, { ritualId: 2 }), t(4, { contentId: 2 }), t(5, { source: "appel_offres" }),
      t(6, { taskType: "prospection_validation" }), t(7, { source: "relance_prospect" }), t(8, { schedulingMode: "fixed" }), t(9, { source: "vie_perso" }),
      t(10, { source: "fil_cloture" }), t(11, { type: "milestone" }), t(12, { critique: true }),
      t(13, { taskType: "atelier_contenu", actionData: { semaine: "2026-12-14" } }),
    ])).toEqual([]);
  });
  it("une tâche gardée n'est pas relue avant 14 jours", () => {
    expect(ids([t(1, { actionData: { tri: { gardeeLe: "2026-12-10" } } }), t(2, { actionData: { tri: { gardeeLe: "2026-12-02" } } })])).toEqual([2]);
  });
});

describe("normaliserTri", () => {
  const objectifs = [{ id: 4, titre: "Signer 3 clients", projetId: 7 }, { id: 5, titre: "Autre marque", projetId: 8 }];
  const n = (taches: TacheTri[], reponse: Record<string, unknown>[]) => normaliserTri(taches, objectifs, reponse as any);

  it("une décision par tâche ; sans réponse, gardée ; un id inventé est ignoré", () => {
    const l = n([t(1), t(2)], [{ id: 1, decision: "ranger", raison: "Le salon est passé." }, { id: 99, decision: "ranger", raison: "x" }]);
    expect(l.map((x) => [x.id, x.decision])).toEqual([[1, "ranger"], [2, "garder"]]);
    expect(l[0]).toMatchObject({ titre: "T1", raison: "Le salon est passé." });
  });
  it("garder pour un objectif : seulement un objectif réel du même projet", () => {
    const l = n([t(1), t(2), t(3, { projectId: null }), t(4, { goalId: 9 })], [
      { id: 1, decision: "garder", objectif: 4 }, { id: 2, decision: "garder", objectif: 5 },
      { id: 3, decision: "garder", objectif: 5 }, { id: 4, decision: "garder", objectif: 4 },
    ]);
    expect(l.map((x) => x.objectif?.id ?? null)).toEqual([4, null, 5, null]); // la 4 sert déjà un objectif
  });
  it("regrouper : les absorbées sortent de la liste ; sans autre tâche valable, gardée", () => {
    const l = n([t(1), t(2), t(3), t(4, { projectId: 8 })], [
      { id: 1, decision: "regrouper", avec: [2, 4, 77, 1], titre: "Écrire la page d'offre", duree: 900 },
      { id: 2, decision: "ranger", raison: "doublon" }, { id: 3, decision: "regrouper", avec: [1] },
    ]);
    expect(l.map((x) => [x.id, x.decision])).toEqual([[1, "regrouper"], [3, "garder"], [4, "garder"]]);
    expect(l[0]).toMatchObject({ nouveauTitre: "Écrire la page d'offre", duree: 120, avec: [{ id: 2, titre: "T2" }] });
  });
  it("ranger sans raison : on ne range pas sans dire pourquoi, elle est gardée", () => {
    expect(n([t(1)], [{ id: 1, decision: "ranger", raison: " " }])[0].decision).toBe("garder");
  });
});

describe("lireReponseTri", () => {
  it("lit le JSON du modèle, même entouré de texte ; rien d'utilisable : null", () => {
    expect(lireReponseTri('```json\n{"taches":[{"id":1,"decision":"ranger","raison":"r"}]}\n```')).toHaveLength(1);
    expect(lireReponseTri('{"taches":[{"id":"x"},{"id":2,"decision":"brûler"}]}')).toBeNull();
    expect(lireReponseTri("désolée")).toBeNull();
  });
});

describe("promptTri", () => {
  it("donne l'âge, les reports, le projet, et les objectifs avec leur numéro", () => {
    const p = promptTri({ aujourdhui: AUJ, taches: [t(1, { learnedAdjustmentCount: 4 })], objectifs: [{ id: 4, titre: "Signer 3 clients", projetId: 7, echeance: "2027-01-31", etapes: ["Fixer l'offre"] }], projets: new Map([[7, "Agence"]]), faites: ["Envoyer la facture"] });
    expect(p).toContain("#1 T1");
    expect(p).toContain("68 jours");
    expect(p).toContain("reportée 4 fois");
    expect(p).toContain("[4] « Signer 3 clients »");
    expect(p).toContain("Fixer l'offre");
    expect(p).toContain("Envoyer la facture");
  });
});

function deps(taches: TacheTri[], plus: Partial<DepsTri> = {}) {
  const base = new Map(taches.map((x) => [x.id, { ...x }]));
  const journal: any[] = [];
  const d = {
    actif: () => true,
    taches: vi.fn(async () => [...base.values()]),
    objectifs: async () => [{ id: 4, titre: "Signer 3 clients", projetId: 7, echeance: null, etapes: [] }],
    projets: async () => new Map([[7, "Agence"]]),
    faites: async () => [],
    propositionsRecentes: vi.fn(async () => [] as { statut: string }[]),
    demander: vi.fn(async () => [{ id: 1, decision: "ranger", raison: "Passé." }] as any),
    proposer: vi.fn(async () => ({ id: 1 })),
    modifier: vi.fn(async (id: number, p: any) => { base.set(id, { ...base.get(id)!, ...p }); }),
    rattacher: vi.fn(async (_u: string, _p: number | null, goalId: number) => ({ goalId, milestoneId: 40 })),
    journaliser: vi.fn(async (l: any[]) => { journal.push(...l); }),
    retasser: vi.fn(async () => {}),
    ...plus,
  } satisfies DepsTri;
  return { d, base, journal };
}

describe("proposerTri", () => {
  it("trois tâches ou plus : un appel, une proposition", async () => {
    const { d } = deps([t(1), t(2), t(3)]);
    expect(await proposerTri("u", MATIN, d)).toEqual({ proposee: true });
    expect(d.demander).toHaveBeenCalledTimes(1);
    expect((d.proposer.mock.calls as any)[0][1].lignes.map((l: any) => [l.id, l.decision])).toEqual([[1, "ranger"], [2, "garder"], [3, "garder"]]);
  });
  it("moins de trois : le vendredi s'en charge, aucun appel", async () => {
    const { d } = deps([t(1), t(2)]);
    expect(await proposerTri("u", MATIN, d)).toEqual({ proposee: false });
    expect(d.demander).not.toHaveBeenCalled();
  });
  it("une proposition en attente ou refusée cette semaine : on ne redemande pas", async () => {
    for (const statut of ["en_attente", "annulee", "expiree"]) {
      const { d } = deps([t(1), t(2), t(3)], { propositionsRecentes: async () => [{ statut }] });
      expect(await proposerTri("u", MATIN, d)).toEqual({ proposee: false });
      expect(d.taches).not.toHaveBeenCalled();
    }
    const { d } = deps([t(1), t(2), t(3)], { propositionsRecentes: async () => [{ statut: "validee" }] });
    expect(await proposerTri("u", MATIN, d)).toEqual({ proposee: true });
  });
  it("tout est à garder, sans rien à changer : rien à lui demander, et pas de nouvel appel demain", async () => {
    const { d, base } = deps([t(1), t(2), t(3)], { demander: async () => [{ id: 1, decision: "garder" }] as any });
    expect(await proposerTri("u", MATIN, d)).toEqual({ proposee: false });
    expect(d.proposer).not.toHaveBeenCalled();
    expect(base.get(2)!.actionData).toMatchObject({ tri: { gardeeLe: AUJ } });
  });
  it("le modèle n'a pas répondu : rien n'est proposé, rien n'est marqué", async () => {
    const { d, base } = deps([t(1), t(2), t(3)], { demander: async () => null });
    expect(await proposerTri("u", MATIN, d)).toEqual({ proposee: false });
    expect(base.get(1)!.actionData).toBeNull();
  });
});

describe("executerTri", () => {
  const ligne = (id: number, plus: Record<string, unknown>) => ({ id, titre: `T${id}`, avec: [], nouveauTitre: null, description: null, duree: null, objectif: null, raison: "", ...plus }) as any;
  const lignes = [
    ligne(1, { decision: "ranger", raison: "Passé." }),
    ligne(2, { decision: "regrouper", avec: [{ id: 3, titre: "T3" }], nouveauTitre: "Écrire la page d'offre", duree: 60, raison: "Même travail.", objectif: { id: 4, titre: "Signer 3 clients" } }),
    ligne(4, { decision: "garder", objectif: { id: 4, titre: "Signer 3 clients" } }),
  ];
  const taches = () => [t(1), t(2), t(3), t(4, { actionData: { chef: "offre" } })];

  it("range (jamais supprimée), regroupe, relie ; le journal permet d'annuler", async () => {
    const { d, base, journal } = deps(taches());
    const bilan = await executerTri("u", lignes, undefined, MATIN, d);
    expect(bilan).toEqual({ rangees: 1, regroupees: 1, gardees: 1, laissees: 0 });
    expect(base.get(1)!.archivedAt).toBeInstanceOf(Date);
    expect(base.get(2)).toMatchObject({ title: "Écrire la page d'offre", estimatedDuration: 60, goalId: 4, milestoneId: 40, archivedAt: null });
    expect(base.get(3)!.archivedAt).toBeInstanceOf(Date);
    expect(base.get(4)).toMatchObject({ goalId: 4, milestoneId: 40, actionData: { chef: "offre", tri: { gardeeLe: AUJ }, cloture: { tranchee: "2026-12-14" } } });
    expect(journal.map((l) => [l.action, l.taskId])).toEqual([["abandonner", 1], ["fusionner", 2]]);
    expect(journal[1]).toMatchObject({ avant: { title: "T2", estimatedDuration: 30 }, apres: { title: "Écrire la page d'offre", absorbees: [3], scheduledDate: "2026-12-21" } });
    expect(d.retasser).toHaveBeenCalledWith("u", AUJ);
  });

  it("une ligne décochée : la tâche est gardée telle quelle", async () => {
    const { d, base, journal } = deps(taches());
    await executerTri("u", lignes, [2], MATIN, d);
    expect(base.get(1)).toMatchObject({ archivedAt: null, actionData: { tri: { gardeeLe: AUJ } } });
    expect(base.get(2)).toMatchObject({ title: "T2", goalId: null });
    expect(base.get(3)).toMatchObject({ archivedAt: null, actionData: { tri: { gardeeLe: AUJ } } });
    expect(journal).toEqual([]);
  });

  it("faite, rangée ou réécrite depuis : on n'y touche pas", async () => {
    const { d, base } = deps([t(1, { title: "Réécrite" }), t(2), t(3, { completed: true }), t(4, { archivedAt: new Date("2026-12-16") })]);
    const bilan = await executerTri("u", lignes, undefined, MATIN, d);
    expect(base.get(1)!.archivedAt).toBeNull();
    expect(base.get(2)!.title).toBe("T2"); // plus rien à regrouper avec elle
    expect(base.get(3)!.archivedAt).toBeNull();
    expect(bilan).toMatchObject({ rangees: 0, regroupees: 0, laissees: 2 });
  });
});

describe("lireTri (client)", () => {
  it("rend les lignes lisibles, ou null", () => {
    expect(lireTri({ lignes: [{ id: 1, decision: "ranger", titre: "T1", avec: [], raison: "r" }] })).toHaveLength(1);
    expect(lireTri({ lignes: [] })).toBeNull();
    expect(lireTri({ lignes: [{ id: 1 }] })).toBeNull();
    expect(lireTri(null)).toBeNull();
  });
});
