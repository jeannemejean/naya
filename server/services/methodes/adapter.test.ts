import { describe, it, expect } from "vitest";
import { adapterAuPointDeDepart } from "./adapter";
import { BIBLIOTHEQUE } from "./bibliotheque";

const m = BIBLIOTHEQUE.find((x) => x.id === "premier-client-agence-creative")!;

it("sans réseau, le levier réseau existant est écarté avec sa raison", () => {
  const a = adapterAuPointDeDepart(m, { reseau: false });
  expect(a.leviers.some((l) => l.id === "reseau-existant")).toBe(false);
  expect(a.ecartes).toContainEqual({ id: "reseau-existant", raison: expect.stringMatching(/réseau/) });
  expect(a).toMatchObject({ methodeId: m.id, version: m.version });
});

it("condition inconnue (absente du point de départ) : levier gardé", () =>
  expect(adapterAuPointDeDepart(m, {}).leviers.some((l) => l.id === "reseau-existant")).toBe(true));

it("les ajouts de l'utilisateur sont intégrés", () => {
  const reels = { id: "reels", nom: "Réels", cadence: { min: 1, max: 1, par: "semaine", unite: "réel" }, dependDe: [], declenche: [], critique: true, sources: [], nonSource: true } as const;
  expect(adapterAuPointDeDepart(m, {}, [reels as any]).leviers.map((l) => l.id)).toContain("reels");
});

it("un ajout de même id remplace le levier de la méthode", () => {
  const prise = { ...m.leviers.find((l) => l.id === "prise-de-parole")!, nom: "Réels et Substack" };
  const a = adapterAuPointDeDepart(m, {}, [prise]);
  expect(a.leviers.filter((l) => l.id === "prise-de-parole")).toEqual([expect.objectContaining({ nom: "Réels et Substack" })]);
});

it("un écarté dont d'autres dépendent : le lien est retiré et un avertissement est émis", () => {
  const mm = structuredClone(m); mm.leviers.find((l) => l.id === "presse")!.dependDe.push("reseau-existant");
  const a = adapterAuPointDeDepart(mm, { reseau: false });
  expect(a.leviers.find((l) => l.id === "presse")?.dependDe).not.toContain("reseau-existant");
  expect(a.avertissements.join(" ")).toMatch(/presse/);
});

it("ne modifie jamais la méthode de la bibliothèque", () => {
  const avant = JSON.stringify(m); adapterAuPointDeDepart(m, { reseau: false }); expect(JSON.stringify(m)).toBe(avant);
});

describe("ajouts incohérents : écartés, jamais intégrés", () => {
  const ajout = (x: any) => ({ id: "x", nom: "X", cadence: null, dependDe: [], declenche: [], critique: false, sources: [], nonSource: true, ...x });
  it("dépendance vers un id inconnu", () => {
    const a = adapterAuPointDeDepart(m, {}, [ajout({ dependDe: ["fantome"] })]);
    expect(a.leviers.some((l) => l.id === "x")).toBe(false);
    expect(a.ecartes.map((e) => e.id)).toContain("x");
  });
  it("boucle créée par un ajout", () => {
    const presse = { ...m.leviers.find((l) => l.id === "presse")!, dependDe: ["x"] };
    const a = adapterAuPointDeDepart(m, {}, [presse, ajout({ dependDe: ["presse"] })]);
    expect(a.ecartes.map((e) => e.id)).toEqual(expect.arrayContaining(["x"]));
    expect(a.leviers.find((l) => l.id === "presse")?.dependDe ?? []).not.toContain("x");
  });
  it("id d'une étape réutilisé", () => {
    const a = adapterAuPointDeDepart(m, {}, [ajout({ id: "liste-cibles" })]);
    expect(a.leviers.some((l) => l.id === "liste-cibles")).toBe(false);
    expect(a.ecartes.map((e) => e.id)).toContain("liste-cibles");
  });
  it("valeur sans source non marquée", () => {
    const a = adapterAuPointDeDepart(m, {}, [ajout({ nonSource: undefined })]);
    expect(a.ecartes.map((e) => e.id)).toContain("x");
  });
});
