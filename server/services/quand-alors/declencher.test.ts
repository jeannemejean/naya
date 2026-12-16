import { describe, expect, it, vi } from "vitest";
import { declencherRegles, departs, reglesPossibles, regleTouchee, type DepsQuandAlors, type RegleSuivie } from "./declencher";

const regle = (x: Partial<RegleSuivie> = {}): RegleSuivie => ({
  id: 1, projectId: 7, condition: "Quand le premier client signe, préparer son accueil", resume: "Premier client signé",
  motsCles: ["client signé", "contrat signé"], taches: [{ title: "Préparer le dossier d'accueil" }, { title: "Caler le premier rendez-vous" }], mode: "immediate", ...x,
});
const fini = (texte: string, projectId: number | null = 7) => ({ texte, projectId, tacheId: 40 });
const deps = (x: Partial<DepsQuandAlors> = {}) => ({
  regles: vi.fn(async () => [regle()]), confirmer: vi.fn(async (_u: string, c: any[]) => new Set<number>(c.map((y) => y.regle.id))),
  reserver: vi.fn(async () => true), rendre: vi.fn(async () => {}), filtrer: vi.fn(async (_u: string, t: any[]) => t),
  creer: vi.fn(async () => ({ jour: "2026-12-17" })), prevenir: vi.fn(async () => {}), ...x,
});

describe("le tri par mots", () => {
  it("reconnaît une autre forme du mot, refuse un mot isolé", () => {
    expect(regleTouchee(["client signé"], "Signer le client Dupont")).toBe(true);
    expect(regleTouchee(["client signé"], "Appeler un client")).toBe(false);
    expect(regleTouchee([], "Signer le client")).toBe(false);
    expect(regleTouchee(["contrat"], "Écrire le contenu de mardi")).toBe(false);
    expect(regleTouchee(["Léa"], "Léa a dit oui")).toBe(true);
  });
  it("une idée qui a créé la règle ne la déclenche pas ; un autre projet non plus", () => {
    const r = regle();
    expect(reglesPossibles([r], [{ texte: r.condition, projectId: 7, tacheId: null }])).toEqual([]);
    expect(reglesPossibles([r], [fini("Signer le client Dupont", 8)])).toEqual([]);
    expect(reglesPossibles([r], [fini("Signer le client Dupont")])).toHaveLength(1);
  });
});

it("departs : tout de suite, ou une tâche par jour", () => {
  expect(departs("immediate", 2, "2026-12-17")).toEqual(["2026-12-17", "2026-12-17"]);
  expect(departs("spread_week", 2, "2026-12-31")).toEqual(["2026-12-31", "2027-01-01"]);
});

describe("declencherRegles", () => {
  it("une condition remplie crée ses tâches et le dit", async () => {
    const d = deps();
    expect(await declencherRegles("u", [fini("Signer le client Dupont")], "2026-12-17", d)).toEqual({ regles: 1, taches: 2 });
    expect(d.prevenir).toHaveBeenCalledWith("u", expect.objectContaining({ id: 1 }), expect.anything(), ["Préparer le dossier d'accueil", "Caler le premier rendez-vous"]);
  });
  it("aucun mot commun : pas d'appel à l'IA", async () => {
    const d = deps();
    await declencherRegles("u", [fini("Ranger le bureau")], "2026-12-17", d);
    expect(d.confirmer).not.toHaveBeenCalled();
  });
  it("l'IA dit non, ou la règle vient d'être prise ailleurs : rien", async () => {
    const non = deps({ confirmer: vi.fn(async () => new Set<number>()) });
    const prise = deps({ reserver: vi.fn(async () => false) });
    for (const d of [non, prise]) {
      expect(await declencherRegles("u", [fini("Signer le client Dupont")], "2026-12-17", d)).toEqual({ regles: 0, taches: 0 });
      expect(d.creer).not.toHaveBeenCalled();
    }
  });
  it("une panne avant la première tâche rend la règle ; après, ce qui est posé reste", async () => {
    const silence = vi.spyOn(console, "error").mockImplementation(() => {});
    const avant = deps({ creer: vi.fn(async () => { throw new Error("panne"); }) });
    await expect(declencherRegles("u", [fini("Signer le client Dupont")], "2026-12-17", avant)).rejects.toThrow("panne");
    expect(avant.rendre).toHaveBeenCalledWith("u", 1);
    let n = 0;
    const apres = deps({ creer: vi.fn(async () => { if (n++ > 0) throw new Error("panne"); return { jour: "2026-12-17" }; }) });
    expect(await declencherRegles("u", [fini("Signer le client Dupont")], "2026-12-17", apres)).toEqual({ regles: 1, taches: 1 });
    expect(apres.rendre).not.toHaveBeenCalled();
    silence.mockRestore();
  });
});
