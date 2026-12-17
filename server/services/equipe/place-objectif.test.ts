import { describe, it, expect } from "vitest";
import { choisirObjectif, objectifTravaillable, placeARemplir, quiCedeSaPlace } from "./place-objectif";

// 17 décembre 2026 : 64 tâches ouvertes sur la semaine, 5 reliées à un objectif.

describe("placeARemplir", () => {
  it("oui quand rien ce jour-là ne sert un objectif", () => {
    expect(placeARemplir({ tachesDuJour: [{ goalId: null }, {}], generees: [{ goalId: null }] })).toBe(true);
  });
  it("non dès qu'une tâche du jour en sert un, faite ou pas", () => {
    expect(placeARemplir({ tachesDuJour: [{ goalId: 4 }], generees: [] })).toBe(false);
  });
  it("non si la place du jour a déjà été proposée, même rangée ou déplacée depuis", () => {
    expect(placeARemplir({ tachesDuJour: [], generees: [{ goalId: 4 }] })).toBe(false);
  });
});

describe("objectifTravaillable", () => {
  const carte = (statuts: string[]) => ({
    objectifs: [{ id: 1, etapes: statuts.map((statut, i) => ({ id: i, statut, projetId: 7, objectifId: 1 })) }],
  }) as any;
  it("une étape en cours, ou aucune étape : oui", () => {
    expect(objectifTravaillable(1, carte(["completed", "active", "locked"]))).toBe(true);
    expect(objectifTravaillable(1, carte([]))).toBe(true);
    expect(objectifTravaillable(9, carte([]))).toBe(true);
  });
  it("il ne reste que des étapes verrouillées : jamais", () => {
    expect(objectifTravaillable(1, carte(["completed", "locked"]))).toBe(false);
    expect(objectifTravaillable(1, carte(["locked"]))).toBe(false);
  });
  it("toutes franchies : plus rien à faire", () => {
    expect(objectifTravaillable(1, carte(["completed", "skipped"]))).toBe(false);
  });
  it("sans carte lisible, on s'abstient", () => {
    expect(objectifTravaillable(1, null)).toBe(false);
  });
});

describe("choisirObjectif", () => {
  const o = (id: number, dueDate: string | null = null) => ({ id, dueDate });
  it("le moins servi autour de ce jour d'abord", () => {
    expect(choisirObjectif([o(1, "2026-12-20"), o(2)], [{ goalId: 1 }, { goalId: 1 }])?.id).toBe(2);
  });
  it("à égalité, l'échéance la plus proche, sans date en dernier", () => {
    expect(choisirObjectif([o(1), o(2, "2027-02-01"), o(3, "2027-01-10")], [])?.id).toBe(3);
  });
  it("aucun objectif : rien", () => {
    expect(choisirObjectif([], [])).toBeNull();
  });
});

describe("quiCedeSaPlace", () => {
  const jour = "2026-12-22";
  const base = { scheduledDate: jour, source: "replan", priority: 3, estimatedDuration: 60, actionData: null };
  const t = (id: number, plus: Record<string, unknown> = {}) => ({ id, title: `T${id}`, scheduledTime: "09:00", ...base, ...plus }) as any;
  const choisir = (taches: any[], suffit: (retirees: any[]) => boolean, liees: number[] = []) =>
    quiCedeSaPlace({ taches, aujourdhui: "2026-12-17", liees: new Set(liees), suffit })?.map((x) => x.id) ?? null;

  it("la moins importante, seule si elle suffit", () => {
    expect(choisir([t(1, { priority: 1 }), t(2, { priority: 4 }), t(3, { priority: 2 })], () => true)).toEqual([2]);
  });
  it("une autre, seule, plutôt que deux", () => {
    expect(choisir([t(1, { priority: 2, estimatedDuration: 90 }), t(2, { priority: 4, estimatedDuration: 15 })],
      (r) => r.some((x) => x.estimatedDuration >= 60))).toEqual([1]);
  });
  it("deux s'il le faut, jamais trois", () => {
    const trois = [t(1), t(2), t(3)];
    expect(choisir(trois, (r) => r.length >= 2)?.length).toBe(2);
    expect(choisir(trois, (r) => r.length >= 3)).toBeNull();
  });
  it("jamais ce qui ne se déplace pas", () => {
    const intouchables = [
      t(1, { ritualId: 5 }), t(2, { contentId: 5 }), t(3, { schedulingMode: "fixed" }), t(4, { critique: true }),
      t(5, { dueDate: "2026-12-23T12:00:00Z" }), t(6, { source: "manual" }), t(7, { source: "appel_offres" }),
      t(8, { taskType: "prospection_validation" }), t(9, { actionData: { heureChoisie: jour } }),
      t(10, { actionData: { jourChoisi: jour } }), t(11, { actionData: { cedeLaPlace: "2026-12-19" } }),
      t(12, { goalId: 3 }), t(13, { completed: true }), t(14, { source: "relance_prospect" }), t(15),
    ];
    expect(choisir(intouchables, () => true, [15])).toBeNull();
  });
});
