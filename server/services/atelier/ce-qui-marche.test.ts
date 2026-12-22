import { describe, expect, it } from "vitest";
import { constats, etatCeQuiMarche, normaliserDebut, rapprocher, type Mesure, type PostNaya, type StatType } from "./ce-qui-marche";

const m = (format: string, engagement: number, o: Partial<Mesure> = {}): Mesure =>
  ({ reseau: "instagram", format, pilier: null, essaiId: null, engagement, publieLe: "2026-12-01", ...o });
const serie = (format: string, engagement: number, n: number, o: Partial<Mesure> = {}) => Array.from({ length: n }, () => m(format, engagement, o));

describe("constats", () => {
  it("3 reels à 6 %, 3 carrousels et 3 images à 2 % → ✓ reel, comparé aux carrousels ; aucun ✕", () => {
    const c = constats([...serie("reel", 0.06, 3), ...serie("carrousel", 0.02, 3), ...serie("image", 0.02, 3)], {}, "2026-12-20");
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ cle: "format:reel:suivre", sens: "suivre", groupe: { dimension: "format", valeur: "reel" }, n: 3, engagement: 0.06 });
    expect(c[0].moyenne).toBeCloseTo(0.0333, 3);
    expect(c[0].comparaison?.engagement).toBeCloseTo(0.02, 5);
  });
  it("un groupe de 2 posts très au-dessus ne donne rien (seuil 3)", () => {
    const c = constats([...serie("reel", 0.2, 2), ...serie("image", 0.02, 6)], {}, "2026-12-20");
    expect(c.find((x) => x.groupe.valeur === "reel")).toBeUndefined();
  });
  it("✕ quand le groupe fait la moitié de la moyenne ou moins", () => {
    const c = constats([...serie("image", 0.01, 3), ...serie("reel", 0.05, 3), ...serie("carrousel", 0.05, 3)], {}, "2026-12-20");
    expect(c.map((x) => x.cle)).toEqual(["format:image:eviter"]);
  });
  it("au plus 2 ✓ et 2 ✕, les plus grands écarts d'abord", () => {
    const mesures = [
      ...serie("reel", 0.1, 3, { pilier: "A" }), ...serie("carrousel", 0.08, 3, { pilier: "B" }), ...serie("texte", 0.07, 3, { pilier: "C" }),
      ...serie("image", 0.001, 3, { pilier: "D" }), ...serie("story", 0.002, 3, { pilier: "E" }), ...serie("video", 0.003, 3, { pilier: "F" }),
      ...serie("post", 0.03, 12, { pilier: "G" }),
    ];
    const c = constats(mesures, {}, "2026-12-20");
    expect(c.filter((x) => x.sens === "suivre")).toHaveLength(2);
    expect(c.filter((x) => x.sens === "eviter")).toHaveLength(2);
    expect(c[0].engagement).toBeCloseTo(0.1, 6);
  });
  it("constat masqué jusqu'au 2027-01-05 : absent le 2026-12-20, présent le 2027-01-06", () => {
    const mesures = [...serie("reel", 0.06, 3), ...serie("carrousel", 0.02, 3), ...serie("image", 0.02, 3)];
    expect(constats(mesures, { "format:reel:suivre": "2027-01-05" }, "2026-12-20")).toEqual([]);
    expect(constats(mesures, { "format:reel:suivre": "2027-01-05" }, "2027-01-06")).toHaveLength(1);
  });
});

describe("rapprocher", () => {
  const stat = (o: Partial<StatType>): StatType => ({
    reseau: "instagram", type: "post", publieLe: "2026-12-02T10:00:00.000Z", texte: "Décrypter la campagne Noël 🎄 de Jacquemus",
    url: null, portee: 1000, vues: null, interactions: 50, enregistrements: null, partages: null, ...o,
  });
  const naya: PostNaya = { id: 4, platform: "instagram", postFormat: "carousel", pillar: "Décryptage", essaiId: 2, scheduledFor: "2026-12-02T09:30:00.000Z", body: "decrypter la  campagne noel de JACQUEMUS — slide 1" };
  it("même jour, même réseau, même début de texte → format, pilier, essai du post Naya", () => {
    expect(rapprocher([stat({})], [naya])).toEqual([{ reseau: "instagram", format: "carrousel", pilier: "Décryptage", essaiId: 2, engagement: 0.05, publieLe: "2026-12-02" }]);
  });
  it("publié à la main et coché le lendemain : retrouvé par son jour prévu", () => {
    expect(rapprocher([stat({})], [{ ...naya, scheduledFor: "2026-12-03T20:00:00.000Z", prevuLe: "2026-12-02T09:30:00.000Z" }])[0]).toMatchObject({ format: "carrousel", essaiId: 2 });
  });
  it("autre jour → type Metricool seul", () => {
    expect(rapprocher([stat({ publieLe: "2026-12-05T10:00:00.000Z", type: "reel" })], [naya])[0]).toMatchObject({ format: "reel", pilier: null, essaiId: null });
  });
  it("portée absente ou nulle, interactions absentes → ignoré", () => {
    expect(rapprocher([stat({ portee: 0 }), stat({ portee: null }), stat({ interactions: null })], [])).toEqual([]);
  });
  it("normaliserDebut : minuscules, sans accents ni emoji ni espaces multiples, 40 caractères", () => {
    expect(normaliserDebut("Décrypter  la campagne Noël 🎄 de Jacquemus")).toBe("decrypter la campagne noel de jacquemus");
    expect(normaliserDebut("x".repeat(60))).toHaveLength(40);
  });
});

describe("etatCeQuiMarche", () => {
  it("illisible et non connecté le disent, sans constat", () => {
    expect(etatCeQuiMarche("illisible", [], {}, "2026-12-20")).toEqual({ statut: "illisible" });
    expect(etatCeQuiMarche("non_connecte", [], {}, "2026-12-20")).toEqual({ statut: "non_connecte" });
  });
  it("assez de mesures mais aucun écart net → « rien de net », pas « pas assez »", () => {
    const stats = Array.from({ length: 6 }, () => ({ reseau: "instagram", type: "post" as const, publieLe: "2026-12-02T10:00:00.000Z", texte: "x", url: null, portee: 100, vues: null, interactions: 3, enregistrements: null, partages: null }));
    expect(etatCeQuiMarche(stats, [], {}, "2026-12-20")).toEqual({ statut: "rien_de_net", mesures: 6 });
  });
  it("aucune stat → pas assez, 0 mesure", () => {
    expect(etatCeQuiMarche([], [], {}, "2026-12-20")).toEqual({ statut: "pas_assez", mesures: 0 });
  });
});
