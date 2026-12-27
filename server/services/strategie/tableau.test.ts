import { describe, expect, it, vi } from "vitest";
import { tableauProjets, type DepsTableau } from "./tableau";

vi.mock("./mesures-deps", () => ({ sourcesMesures: {} }));
const maintenant = new Date("2027-01-22T09:00:00Z");
const vue = (o: Record<string, unknown> = {}) => ({
  aujourdhui: "2027-01-22", statut: "en_cours", etat: { code: "en_bonne_voie", besoin: false, geste: "ouvrir" }, phrase: { cle: "en_bonne_voie", valeurs: {} },
  strategie: { id: 5, but: "Signer 3 clients", echeance: "2027-03-08", cible: 3, unite: "", mesure: "clients" }, miseEnPlace: { faites: 16, total: 34, prevues: 20, retard: 4, bloquees: 0, aCote: 6, semaines: [], aVenir: [] },
  resultat: { valeur: 0, le: "2027-01-22", indisponible: null, part: 0 }, avant: [{ cle: "messages", valeur: 45, attendu: 75 }, { cle: "rendez_vous", valeur: 2, attendu: null }],
  attente: [], aReplacer: 3, joursSansNouvelles: 1, dernierMouvement: "2027-01-21", ...o,
});
const projet = (id: number, name: string, o = {}) => ({ id, name, client: false, principal: false, enPause: false, enPauseDepuis: null, campagnesArretees: 0, ...o });
const deps = (projets: any[], vues: Record<number, any>): DepsTableau => ({
  projets: async () => projets,
  vue: vi.fn(async (_u, id) => { const v = vues[id]; if (v instanceof Error) throw v; return v; }),
});

describe("tableauProjets", () => {
  it("une ligne par projet, avec les deux chiffres et le signe le plus proche du résultat", async () => {
    const t = await tableauProjets("u", maintenant, deps([projet(1, "Agence", { principal: true })], { 1: vue() }));
    expect(t.projets).toEqual([{
      id: 1, nom: "Agence", client: false, principal: true, indisponible: false, strategieId: 5, but: "Signer 3 clients", echeance: "2027-03-08",
      etat: { code: "en_bonne_voie", besoin: false, geste: "ouvrir" }, phrase: { cle: "en_bonne_voie", valeurs: {} },
      resultat: { valeur: 0, le: "2027-01-22", indisponible: null, part: 0, cible: 3, unite: "", mesure: "clients" }, avant: { cle: "rendez_vous", valeur: 2, attendu: null },
      miseEnPlace: { faites: 16, total: 34, prevues: 20 }, aReplacer: 3, dernierMouvement: "2027-01-21", joursSansNouvelles: 1,
    }]);
    expect(t).toMatchObject({ aujourdhui: "2027-01-22", besoins: 0, enPause: [] });
  });
  it("ceux qui ont besoin de la personne d'abord, puis le principal, puis par nom", async () => {
    const besoin = vue({ etat: { code: "a_surveiller", besoin: true, geste: "replacer" } });
    const t = await tableauProjets("u", maintenant, deps(
      [projet(1, "Principal", { principal: true }), projet(2, "Zèbre"), projet(3, "Écho"), projet(4, "Abricot")], { 1: vue(), 2: besoin, 3: vue(), 4: vue() }));
    expect(t.projets.map((p) => p.nom)).toEqual(["Zèbre", "Principal", "Abricot", "Écho"]);
    expect(t.besoins).toBe(1);
  });
  it("une lecture qui échoue se dit, les autres lignes sont intactes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t = await tableauProjets("u", maintenant, deps([projet(1, "A"), projet(2, "B")], { 1: new Error("panne"), 2: vue() }));
    expect(t.projets.find((p) => p.id === 1)).toMatchObject({ indisponible: true, etat: null, miseEnPlace: null, resultat: null });
    expect(t.projets.find((p) => p.id === 2)).toMatchObject({ indisponible: false, strategieId: 5 });
  });
  it("un projet en pause n'est pas lu : il est rangé en bas, avec son jour", async () => {
    const d = deps([projet(1, "A"), projet(2, "B", { enPause: true, enPauseDepuis: "2027-01-10", campagnesArretees: 2 })], { 1: vue() });
    const t = await tableauProjets("u", maintenant, d);
    expect(t.enPause).toEqual([{ id: 2, nom: "B", depuis: "2027-01-10", campagnes: 2 }]);
    expect(d.vue).toHaveBeenCalledTimes(1);
  });
  it("sans stratégie : le but de l'objectif en cours, aucun chiffre inventé", async () => {
    const v = vue({ statut: "aucune", strategie: null, miseEnPlace: null, resultat: null, avant: [], etat: { code: "a_poser", besoin: true, geste: "poser" }, attente: [{ id: 3, titre: "Faire connaître", actif: true, depuis: null, etapes: 0 }] });
    const t = await tableauProjets("u", maintenant, deps([projet(1, "A")], { 1: v }));
    expect(t.projets[0]).toMatchObject({ strategieId: null, but: "Faire connaître", resultat: null, miseEnPlace: null, avant: null });
    expect(JSON.stringify(t)).not.toMatch(/NaN/);
  });
  it("compte sans projet : un tableau vide", async () => {
    expect(await tableauProjets("u", maintenant, deps([], {}))).toEqual({ aujourdhui: "2027-01-22", besoins: 0, projets: [], enPause: [] });
  });
});
