import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FicheSalon } from "./geste";
import { empreinteTexte, texteDeCampagne } from "./lecture";
import { passageSalons, type DepsPassage } from "./passage";

const LU = { nom: "Who's Next", genre: "salon" as const, lieu: "Paris", debut: "2027-01-16", fin: "2027-01-18", jours: ["2027-01-16"], extrait: "Je serai à Who's Next le samedi 16 janvier" };
const campagne = (id: number, brief: string, x: object = {}) => ({ id, name: `C${id}`, projectId: 15, salonsLus: null as string | null, offer: null, campaignBrief: brief, messageAngle: null, messageInstructions: null, ...x });
const fiche = (x: Partial<FicheSalon> = {}): FicheSalon => ({ id: 1, nom: "Who's Next", genre: "salon", debut: "2027-01-16", fin: "2027-01-18", jours: ["2027-01-16"], statut: "propose", campagnes: [{ id: 11, extrait: LU.extrait }], suite: null, changement: null, signal: null, ...x });

let fiches: FicheSalon[], d: DepsPassage, lues: [number, string][], prepares: number[], apres: number[], gestes: string[];
beforeEach(() => {
  fiches = []; lues = []; prepares = []; apres = []; gestes = [];
  d = {
    aujourdhui: () => "2026-12-28", garde: async () => null,
    campagnes: async () => [campagne(11, `${LU.extrait}.`)],
    lire: vi.fn(async () => ({ salons: [LU] })),
    marquerLue: async (_u, id, e) => { lues.push([id, e]); },
    fiches: async () => structuredClone(fiches),
    creer: async (_u, salon, campagnes) => { fiches.push(fiche({ ...salon, campagnes })); },
    majFiche: async (_u, id, p) => { fiches = fiches.map((f) => (f.id === id ? { ...f, ...p } : f)); },
    preparer: async (_u, f) => { prepares.push(f.id); }, apres: async (_u, f) => { apres.push(f.id); },
    changerJours: async (_u, id, jours) => { gestes.push(`jours ${jours}`); fiches = fiches.map((f) => (f.id === id ? { ...f, jours, suite: null } : f)); },
    annuler: async (_u, id) => { gestes.push(`annuler ${id}`); },
  };
});

describe("le passage du matin", () => {
  it("un salon annoncé : sa fiche est créée et sa suite préparée le même matin", async () => {
    await passageSalons(d, "u");
    expect(fiches).toHaveLength(1);
    expect(prepares).toEqual([1]);
    expect(lues).toEqual([[11, empreinteTexte(texteDeCampagne(campagne(11, `${LU.extrait}.`)))]]);
  });
  it("un texte déjà lu ne se relit pas ; un texte sans chiffre non plus", async () => {
    const texte = campagne(11, `${LU.extrait}.`);
    d.campagnes = async () => [{ ...texte, salonsLus: empreinteTexte(texteDeCampagne(texte)) }, campagne(12, "Une refonte de site", { name: "Sites" })];
    await passageSalons(d, "u");
    expect(d.lire).not.toHaveBeenCalled();
    expect(lues.map(([id]) => id)).toEqual([12]);
  });
  it("lecture en échec : la campagne n'est pas marquée lue, les autres passent", async () => {
    d.campagnes = async () => [campagne(9, "Salon le 3"), campagne(11, `${LU.extrait}.`)];
    d.lire = vi.fn(async (_u, _p, _c, prompt) => { if (prompt.includes("C9")) throw new Error("ia"); return { salons: [LU] }; });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await passageSalons(d, "u");
    expect(lues.map(([id]) => id)).toEqual([11]);
    expect(fiches).toHaveLength(1);
  });
  it("la campagne dit un autre jour : proposée, la suite se refait ; suivie, elle est seulement prévenue", async () => {
    d.lire = async () => ({ salons: [{ ...LU, jours: ["2027-01-17"] }] });
    fiches = [fiche({ suite: { lignes: [] } })];
    await passageSalons(d, "u");
    // Par le même geste qu'à l'écran : l'ancien jour reste connu, les messages prêts sont relus.
    expect(gestes).toEqual(["jours 2027-01-17"]);
    expect(fiches[0]).toMatchObject({ jours: ["2027-01-17"], suite: null });
    expect(prepares).toEqual([1]);
    fiches = [fiche({ statut: "suivi", suite: { lignes: [] } })]; prepares = [];
    await passageSalons(d, "u");
    expect(fiches[0]).toMatchObject({ jours: ["2027-01-16"], signal: { jours: ["2027-01-17"], campagneId: 11 } });
    expect(prepares).toEqual([]);
  });
  it("après le salon, elle écrit messages et posts pendant deux semaines ; jamais pour un salon annulé", async () => {
    d.campagnes = async () => [];
    fiches = [fiche({ statut: "suivi" }), fiche({ id: 2, statut: "annule" })];
    for (const [jour, attendu] of [["2027-01-16", []], ["2027-01-17", [1]], ["2027-02-20", []]] as const) {
      apres = []; d.aujourdhui = () => jour;
      await passageSalons(d, "u");
      expect([jour, apres]).toEqual([jour, attendu]);
    }
  });
  it("une campagne corrigée pendant le salon : un jour déjà passé ne bloque pas la lecture", async () => {
    d.aujourdhui = () => "2027-01-17";
    d.lire = async () => ({ salons: [{ ...LU, jours: ["2027-01-16", "2027-01-18"] }] });
    fiches = [fiche({ jours: ["2027-01-17"], debut: "2027-01-16" })];
    await passageSalons(d, "u");
    expect(gestes).toEqual(["jours 2027-01-18"]);
    d.lire = async () => ({ salons: [{ ...LU, jours: ["2027-01-16"] }] }); gestes = []; lues = [];
    await passageSalons(d, "u");
    expect([gestes, lues.length]).toEqual([[], 1]);
  });
  it("une annulation restée en route se finit le lendemain", async () => {
    d.campagnes = async () => [];
    const annulation = { genre: "annulation" as const, le: "x", anciens: ["2027-01-16"] };
    fiches = [fiche({ statut: "annule", changement: { ...annulation, enCours: true } }), fiche({ id: 2, statut: "annule", changement: annulation })];
    await passageSalons(d, "u");
    expect(gestes).toEqual(["annuler 1"]);
  });
  it("un salon passé jamais validé n'est plus préparé ; sans jour, on attend qu'elle le dise", async () => {
    d.campagnes = async () => [];
    fiches = [fiche({ jours: ["2026-12-01"], debut: "2026-12-01", fin: "2026-12-02" }), fiche({ id: 2, jours: [] })];
    await passageSalons(d, "u");
    expect(prepares).toEqual([]);
  });
  it("budget du jour atteint : rien n'est lu ni préparé", async () => {
    d.garde = async () => ({ refus: true });
    await passageSalons(d, "u");
    expect(d.lire).not.toHaveBeenCalled();
    expect(lues).toEqual([]);
  });
});
