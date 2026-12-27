import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changeLeCap, horsPause, objectifPorte, objectifsPortes, projetsEnPause } from "./garde";

const allumer = () => { for (const v of ["FIL_CONDUCTEUR_USERS", "PLAN_REBOURS_USERS", "STRATEGIES_USERS"]) vi.stubEnv(v, "u"); };
beforeEach(allumer);
afterEach(() => vi.unstubAllEnvs());
const enCours = (goalId: number | null) => vi.fn(async () => (goalId === null ? null : { goalId }));

describe("objectifPorte", () => {
  it("vrai seulement pour l'objectif de la stratégie en cours", async () => {
    expect(await objectifPorte("u", { id: 1, projectId: 10 }, enCours(1))).toBe(true);
    expect(await objectifPorte("u", { id: 2, projectId: 10 }, enCours(1))).toBe(false);
    expect(await objectifPorte("u", { id: 1, projectId: 10 }, enCours(null))).toBe(false);
  });
  it("hors interrupteur : faux, sans aucune lecture", async () => {
    vi.stubEnv("STRATEGIES_USERS", "");
    const lire = enCours(1);
    expect(await objectifPorte("u", { id: 1, projectId: 10 }, lire)).toBe(false);
    expect(lire).not.toHaveBeenCalled();
  });
});

describe("objectifsPortes", () => {
  const lignes = [{ statut: "en_cours", goalId: 1 }, { statut: "conclue", goalId: 2 }, { statut: "brouillon", goalId: 3 }, { statut: "en_cours", goalId: null }];
  it("ceux des stratégies en cours, et eux seuls ; hors interrupteur, aucun", async () => {
    expect([...await objectifsPortes("u", async () => lignes)]).toEqual([1]);
    vi.stubEnv("STRATEGIES_USERS", "");
    expect((await objectifsPortes("u", async () => lignes)).size).toBe(0);
  });
});

describe("projet en pause", () => {
  it("les projets en pause du compte ; hors interrupteur, aucun et aucune lecture", async () => {
    const lire = vi.fn(async () => [{ id: 1 }, { id: 4 }]);
    expect([...await projetsEnPause("u", lire)]).toEqual([1, 4]);
    vi.stubEnv("STRATEGIES_USERS", ""); expect((await projetsEnPause("u", lire)).size).toBe(0); expect(lire).toHaveBeenCalledTimes(1);
  });
  it("un geste resté ouvert ailleurs attend la reprise : refusé, rien n'est fait", async () => {
    const faire = vi.fn(async () => ({ ok: true as const, n: 1 }));
    expect(await horsPause("u", 7, faire, async () => true)).toMatchObject({ ok: false, status: 409, code: "en_pause" }); expect(faire).not.toHaveBeenCalled();
    expect(await horsPause("u", 7, faire, async () => false)).toEqual({ ok: true, n: 1 });
  });
});

describe("changeLeCap", () => {
  const avant = { title: "A", targetValue: "3", dueDate: new Date("2027-03-31T10:00:00Z"), status: "active" };
  it("cible, date ou statut différents", () => {
    expect(changeLeCap(avant, { targetValue: "5" })).toBe(true);
    expect(changeLeCap(avant, { dueDate: "2027-04-30" })).toBe(true);
    expect(changeLeCap(avant, { dueDate: null })).toBe(true);
    expect(changeLeCap(avant, { status: "paused" })).toBe(true);
  });
  it("titre et description libres ; un formulaire qui renvoie les mêmes valeurs passe", () => {
    expect(changeLeCap(avant, { title: "B", description: "x" })).toBe(false);
    expect(changeLeCap(avant, { title: "B", targetValue: " 3 ", dueDate: "2027-03-31", status: "active" })).toBe(false);
    expect(changeLeCap(avant, { targetValue: undefined, dueDate: undefined })).toBe(false);
    expect(changeLeCap({ targetValue: null, dueDate: null, status: null }, { targetValue: "", dueDate: null, status: "active" })).toBe(false);
  });
  it("une date illisible compte comme un changement", () => {
    expect(changeLeCap(avant, { dueDate: "bientôt" })).toBe(true);
  });
});
