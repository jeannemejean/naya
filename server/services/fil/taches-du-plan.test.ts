import { describe, expect, it } from "vitest";
import { marquesDeFusion, marquesDePartie, regrouperTachesDuPlan, type LigneTache } from "./taches-du-plan";

let id = 0;
const t = (o: Partial<LigneTache>): LigneTache => ({ id: ++id, title: "T", completed: false, completedAt: null, actionData: null, archivedAt: null, scheduledDate: "2027-01-12", ...o });
const ad = (cle: string, plus = {}) => ({ planId: 9, noeud: cle.split("|")[0], cle, ...plus });
const hier = new Date("2027-01-11T10:00:00Z");
/** Une tâche du plan découpée en `sur` parties, dont certaines cochées. */
const decoupee = (cle: string, sur: number, cochees: number[], archivees: number[] = []) => {
  const parent = t({ archivedAt: hier, actionData: ad(cle) });
  return [parent, ...Array.from({ length: sur }, (_, i) => t({
    title: `Partie ${i + 1}`, actionData: marquesDePartie(parent, i, sur)!, completed: cochees.includes(i + 1), completedAt: cochees.includes(i + 1) ? new Date(`2027-01-1${i + 1}T10:00:00Z`) : null,
    archivedAt: archivees.includes(i + 1) ? hier : null,
  }))];
};

describe("regrouperTachesDuPlan", () => {
  it("une tâche simple garde son état, avec le jour où elle a été cochée", () => {
    const m = regrouperTachesDuPlan([t({ id: 4, completed: true, completedAt: new Date("2027-01-12T10:00:00Z"), title: "Liste", actionData: ad("liste|etape", { jourChoisi: "2027-01-12" }) }), t({ actionData: { planId: 8, cle: "liste|etape" } })], 9);
    expect([...m]).toEqual([["liste|etape", { id: 4, completed: true, completedAt: "2027-01-12", titre: "Liste", noeud: "liste", archivee: false, jour: "2027-01-12", jourChoisi: "2027-01-12" }]]);
  });
  it("découpée en 3 : faite seulement quand les 3 parties le sont", () => {
    expect(regrouperTachesDuPlan(decoupee("liste|etape", 3, [1, 2]), 9).get("liste|etape")).toMatchObject({ completed: false, archivee: false, noeud: "liste" });
    expect(regrouperTachesDuPlan(decoupee("liste|etape", 3, [1, 2, 3]), 9).get("liste|etape")).toMatchObject({ completed: true, completedAt: "2027-01-13" });
  });
  it("une partie abandonnée ne vaut pas une partie faite", () => {
    expect(regrouperTachesDuPlan(decoupee("liste|etape", 3, [1, 2], [3]), 9).get("liste|etape")).toMatchObject({ completed: false });
  });
  it("une partie redécoupée se compte par ses propres parties", () => {
    const l = decoupee("liste|etape", 2, [1]);
    const p2 = l[2];
    p2.archivedAt = hier;
    const petites = [0, 1].map((r) => t({ actionData: marquesDePartie(p2, r, 2)!, completed: true, completedAt: hier }));
    expect(regrouperTachesDuPlan([...l, petites[0]], 9).get("liste|etape")?.completed).toBe(false);
    expect(regrouperTachesDuPlan([...l, ...petites], 9).get("liste|etape")?.completed).toBe(true);
  });
  it("fusionnée : faite quand celle qui l'absorbe l'est, même hors du plan", () => {
    const absorbee = t({ archivedAt: hier, actionData: ad("liste|etape") });
    const autre = t({ archivedAt: hier, actionData: null });
    const marques = marquesDeFusion(t({ actionData: { x: 1 } }), [absorbee, autre])!;
    expect(marques).toEqual({ x: 1, clesAbsorbees: [{ planId: 9, cle: "liste|etape" }] });
    const grande = (completed: boolean) => t({ actionData: marques, completed, completedAt: completed ? hier : null });
    expect(regrouperTachesDuPlan([absorbee, grande(false)], 9).get("liste|etape")).toMatchObject({ completed: false, archivee: false });
    expect(regrouperTachesDuPlan([absorbee, grande(true)], 9).get("liste|etape")).toMatchObject({ completed: true, completedAt: "2027-01-11" });
  });
  it("celle qui absorbe, découpée ensuite : faite quand ses parties le sont", () => {
    const absorbee = t({ archivedAt: hier, actionData: ad("liste|etape") });
    const grande = t({ archivedAt: hier, actionData: marquesDeFusion(t({}), [absorbee]) });
    const parties = (n: number) => [0, 1].map((r) => t({ actionData: marquesDePartie(grande, r, 2)!, completed: r < n, completedAt: r < n ? hier : null }));
    expect(regrouperTachesDuPlan([absorbee, grande, ...parties(1)], 9).get("liste|etape")?.completed).toBe(false);
    expect(regrouperTachesDuPlan([absorbee, grande, ...parties(2)], 9).get("liste|etape")?.completed).toBe(true);
  });
  it("découpage annulé : la tâche revenue fait foi, pas ses anciennes parties", () => {
    const l = decoupee("liste|etape", 2, [1, 2]);
    l[0].archivedAt = null;
    expect(regrouperTachesDuPlan(l, 9).get("liste|etape")).toMatchObject({ id: l[0].id, completed: false });
  });
  it("rangée par la reprise, sans suite : placée, pas faite, rangée", () => {
    expect(regrouperTachesDuPlan([t({ archivedAt: hier, actionData: ad("relances|2027-01-05") })], 9).get("relances|2027-01-05")).toMatchObject({ completed: false, archivee: true });
  });
  it("retirée par l'annulation d'une avance : elle pourra revenir", () => {
    expect(regrouperTachesDuPlan([t({ archivedAt: hier, actionData: ad("devis|etape", { annulee: true }) })], 9).size).toBe(0);
  });
  it("une tâche hors plan ne reçoit aucune marque", () => {
    expect(marquesDePartie(t({ actionData: { autre: 1 } }), 0, 3)).toBeUndefined();
    expect(marquesDeFusion(t({ actionData: { autre: 1 } }), [t({})])).toBeUndefined();
  });
  it("dit qui la porte : la dernière partie ouverte, ou celle qui l'a absorbée", () => {
    const l = decoupee("liste|etape", 3, [1]);
    expect(regrouperTachesDuPlan(l, 9).get("liste|etape")).toMatchObject({ id: l[0].id, porteur: l[3].id, parties: [l[2].id, l[3].id] });
    const absorbee = t({ archivedAt: hier, actionData: ad("vitrine|etape") });
    const grande = t({ actionData: marquesDeFusion(t({}), [absorbee]) });
    expect(regrouperTachesDuPlan([absorbee, grande], 9).get("vitrine|etape")).toMatchObject({ porteur: grande.id, parties: [] });
  });
});

describe("la tâche à cocher aujourd'hui", () => {
  it("une tâche simple dit son heure", () => {
    expect(regrouperTachesDuPlan([t({ actionData: ad("liste|etape"), scheduledTime: "10:00" })], 9).get("liste|etape")).toMatchObject({ heure: "10:00" });
  });
  it("découpée : la première partie encore ouverte, avec son titre et son jour", () => {
    const l = decoupee("liste|etape", 3, [1]);
    Object.assign(l[2], { scheduledDate: "2027-01-15", scheduledTime: "14:00" });
    expect(regrouperTachesDuPlan(l, 9).get("liste|etape")?.suite).toEqual({ id: l[2].id, titre: "Partie 2", jour: "2027-01-15", heure: "14:00" });
  });
  it("fusionnée : celle qui l'absorbe", () => {
    const absorbee = t({ archivedAt: hier, actionData: ad("liste|etape") });
    const grande = t({ title: "Grande", actionData: marquesDeFusion(t({}), [absorbee]) });
    expect(regrouperTachesDuPlan([absorbee, grande], 9).get("liste|etape")?.suite).toEqual({ id: grande.id, titre: "Grande", jour: "2027-01-12", heure: null });
  });
});
