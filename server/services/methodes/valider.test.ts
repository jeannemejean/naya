import { describe, it, expect } from "vitest";
import { validerMethode } from "./valider";

/** Méthode minimale valide : e1 ; e2 dépend de e1 ; l1 dépend de e2 et déclenche l2 ; l2 non sourcé. */
function base(): any {
  return {
    id: "test", version: 1, famille: "premier_client", titre: "Test",
    sources: [{ id: "s1", titre: "Source", url: "https://exemple.fr" }],
    etapes: [
      { id: "e1", titre: "Étape 1", phase: 1, dureeSemaines: { min: 1, max: 2 }, dependDe: [], critique: true, sources: ["s1"] },
      { id: "e2", titre: "Étape 2", phase: 2, dureeSemaines: { min: 1, max: 2 }, dependDe: ["e1"], critique: false, sources: ["s1"] },
    ],
    leviers: [
      { id: "l1", nom: "Levier 1", cadence: { min: 1, max: 2, par: "semaine", unite: "envoi" }, dependDe: ["e2"], declenche: [{ cible: "l2", delaisJours: [5] }], critique: false, sources: ["s1"] },
      { id: "l2", nom: "Levier 2", cadence: null, dependDe: [], declenche: [], critique: false, sources: [], nonSource: true },
    ],
    debloque: [{ texte: "Ça a débloqué", sources: ["s1"] }],
    echoue: [],
    delais: [{ texte: "Quelques semaines", sources: [], nonSource: true }],
  };
}

describe("validerMethode", () => {
  it("accepte une méthode cohérente", () => expect(validerMethode(base()).ok).toBe(true));

  it("refuse une source citée mais absente", () => {
    const m = base(); m.etapes[0].sources = ["inconnue"];
    expect(validerMethode(m)).toMatchObject({ ok: false, erreurs: [expect.stringMatching(/source inconnue.*e1/)] });
  });

  it("refuse une valeur sans source qui n'est pas marquée non sourcée", () => {
    const m = base(); m.leviers[1].nonSource = undefined;
    expect(validerMethode(m)).toMatchObject({ ok: false, erreurs: [expect.stringMatching(/non sourcé.*l2/)] });
  });

  it("refuse un constat sans source non marqué", () => {
    const m = base(); m.delais[0].nonSource = undefined;
    expect(validerMethode(m).ok).toBe(false);
  });

  it("refuse une dépendance ou un déclencheur vers un id inconnu", () => {
    const m = base(); m.leviers[0].declenche = [{ cible: "fantome" }];
    expect(validerMethode(m).ok).toBe(false);
    const m2 = base(); m2.etapes[1].dependDe = ["fantome"];
    expect(validerMethode(m2).ok).toBe(false);
  });

  it("refuse une boucle de dépendances", () => {
    const m = base(); m.etapes[0].dependDe = ["l1"]; // e1 → l1 → e2 → e1
    expect(validerMethode(m)).toMatchObject({ ok: false, erreurs: [expect.stringMatching(/boucle/)] });
  });

  it("refuse des ids en double", () => {
    const m = base(); m.leviers[1].id = "e1";
    expect(validerMethode(m).ok).toBe(false);
  });

  it("refuse une forme invalide (zod)", () => expect(validerMethode({ id: 1 }).ok).toBe(false));
});

describe("nature facultative (lot d)", async () => {
  const { schemaMethode } = await import("./types");
  const { BIBLIOTHEQUE } = await import("./bibliotheque");
  const m = BIBLIOTHEQUE[0];
  it("une nature inconnue est retirée, sans échec", () => {
    const r = schemaMethode.safeParse({ ...m, etapes: [{ ...m.etapes[0], nature: "inconnue" }, ...m.etapes.slice(1)] });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.etapes[0].nature).toBeUndefined();
  });
  it("sans nature : valide", () => {
    const r = schemaMethode.safeParse({ ...m, leviers: m.leviers.map(({ nature, ...l }) => l) });
    expect(r.success).toBe(true);
  });
});
