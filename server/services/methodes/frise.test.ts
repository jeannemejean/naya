import { describe, it, expect } from "vitest";
import { BIBLIOTHEQUE } from "./bibliotheque";
import { adapterAuPointDeDepart } from "./adapter";
import { appliquerReglages, construireFrise, echeanceProposee } from "./frise";

const m = BIBLIOTHEQUE.find((x) => x.id === "premier-client-agence-creative")!;
const a = adapterAuPointDeDepart(m, { reseau: false });
const AUJ = "2026-12-07"; // un lundi
const plus = (j: string, n: number) => new Date(Date.parse(j + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);

describe("construireFrise", () => {
  const f = construireFrise(a, plus(AUJ, 26 * 7), AUJ);

  it("phase 1 critique, fondations critiques", () => {
    expect(f.phases[0].critique).toBe(true);
    expect(f.phases[0].etapes.map((e) => e.critique)).toEqual([true, true, true]);
  });

  it("dates continues, première phase commence aujourd'hui, dernière finit à l'échéance", () => {
    expect(f.phases[0].debut).toBe(AUJ);
    for (let i = 0; i + 1 < f.phases.length; i++) expect(f.phases[i + 1].debut).toBe(plus(f.phases[i].fin, 1));
    expect(f.phases.at(-1)!.fin).toBe(f.echeance);
  });

  it("un numéro de phase sauté : le geste régulier commence à la phase suivante, il ne disparaît pas", () => {
    const trouee = { ...a, etapes: [{ ...a.etapes[0], id: "lieux", phase: 1, dependDe: [] }, { ...a.etapes[0], id: "bilan", phase: 3, dependDe: ["lieux"] }], leviers: [{ ...a.leviers[0], id: "tournage", dependDe: ["lieux"], declenche: [] }] };
    const p = construireFrise(trouee, plus(AUJ, 70), AUJ).phases;
    expect(p.map((x) => x.numero)).toEqual([1, 3]); expect(p[0].leviers).toEqual([]); expect(p[1].leviers[0]).toMatchObject({ id: "tournage", phaseDebut: 3 });
  });
  it("assez de temps (26 sem.) : ni serrée ni trop courte, réparti au prorata des durées max", () => {
    expect(f).toMatchObject({ serree: false, tropCourte: false });
    expect(f.phases.map((p) => p.semaines)).toEqual([4, 12, 8, 2]);
  });

  it("échéance serrée (6 sem.) : serrée, chaque phase reçoit au moins son minimum", () => {
    const s = construireFrise(a, plus(AUJ, 6 * 7), AUJ);
    expect(s).toMatchObject({ serree: true, tropCourte: false });
    expect(s.phases.map((p) => p.semaines)).toEqual([1, 4, 1, 0]);
    expect(s.phases.at(-1)!.fin).toBe(s.echeance);
  });

  it("échéance passée : trop courte, durées minimales, échéance minimale proposée, aucune durée négative", () => {
    const t = construireFrise(a, "2026-11-01", AUJ);
    expect(t.tropCourte).toBe(true);
    expect(t.phases.every((p) => p.semaines >= 0 && p.fin >= p.debut)).toBe(true);
    expect(t.echeanceMinimale).toBe(plus(AUJ, 6 * 7));
    expect(t.echeanceMinimale > AUJ).toBe(true);
  });

  it("un levier qui dépend de vitrine-preuves (phase 1) commence en phase 2", () => {
    const presse = f.phases[1].leviers.find((l) => l.id === "presse");
    expect(presse?.phaseDebut).toBe(2);
    expect(f.phases[0].leviers.some((l) => l.id === "presse")).toBe(false);
  });

  it("un levier dont 3 nœuds dépendent devient critique ; une étape non (une chaîne d'étapes est normale)", () => {
    const tournage = { id: "tournage", nom: "Tournage", cadence: { min: 1, max: 1, par: "semaine" as const, unite: "tournage" }, dependDe: [], declenche: [], critique: false, sources: [], nonSource: true };
    const dep = (id: string) => ({ ...tournage, id, nom: id, dependDe: ["tournage"] });
    const b = adapterAuPointDeDepart(m, {}, [tournage, dep("montage"), dep("reels"), dep("substack")]);
    const g = construireFrise(b, plus(AUJ, 26 * 7), AUJ);
    expect(g.phases[0].leviers.find((l) => l.id === "tournage")?.critique).toBe(true);
    expect(g.phases[1].etapes.find((e) => e.id === "rythme-prospection")?.critique).toBe(false);
    expect(g.phases[1].etapes.find((e) => e.id === "rythme-prospection")?.dependants).toBeGreaterThanOrEqual(3);
  });

  it("écartés et avertissements de l'adaptation sont reportés", () => {
    expect(f.ecartes.map((e) => e.id)).toContain("reseau-existant");
  });
});

describe("echeanceProposee", () => {
  it("aujourd'hui + 7 × somme des durées max des phases (2 + 6 + 4 + 1 = 13 semaines)", () =>
    expect(echeanceProposee(a, AUJ)).toBe(plus(AUJ, 13 * 7)));
});

describe("appliquerReglages", () => {
  it("levier éteint retiré avec avertissement, liens retirés ; cadenceMin appliquée ; id inconnu ignoré", () => {
    const r = appliquerReglages(a, [
      { id: "engagement-marques", actif: false },
      { id: "propositions-ciblees", actif: true, cadenceMin: 3 },
      { id: "fantome", actif: false },
    ]);
    expect(r.leviers.some((l) => l.id === "engagement-marques")).toBe(false);
    expect(r.leviers.find((l) => l.id === "propositions-ciblees")).toMatchObject({ dependDe: ["vitrine-preuves"], cadence: { min: 3, max: 3 } });
    expect(r.avertissements.join(" ")).toMatch(/engagement-marques/);
    expect(a.leviers.some((l) => l.id === "engagement-marques")).toBe(true); // pas de mutation
  });
});
