import { describe, it, expect, vi } from "vitest";
import { calculerCarte, cartesAccueil, compteDuFavori, releveFavori, type Resolu, type SourcesCartes } from "./cartes";

const vide: Resolu = { reseau: null, releve: null, meilleur: null, abonnes: null, taches: null, reprises: null, budget: null, prospects: null, tauxReponse: null, relances: null, rdv: null };

describe("calculerCarte", () => {
  it("tâches de la semaine", () => {
    expect(calculerCarte("taches_semaine", { ...vide, taches: { faites: 14, prevues: 19, faitesAvant: 11, prevuesAvant: 18 } }))
      .toEqual({ cle: "taches_semaine", famille: "fonctionnement", libelle: "Tâches faites cette semaine", valeur: "14 / 19", evolution: "74 % · semaine dernière 61 %", teinte: "sauge", part: 14 / 19 });
    expect(calculerCarte("taches_semaine", { ...vide, taches: { faites: 3, prevues: 4, faitesAvant: null, prevuesAvant: null } })?.evolution).toBeNull();
    expect(calculerCarte("taches_semaine", { ...vide, taches: { faites: 0, prevues: 0, faitesAvant: null, prevuesAvant: null } })).toBeNull();
  });
  it("la part faite, pour l'anneau : 0 à 1, sur cette carte seulement", () => {
    const part = (faites: number, prevues: number) => calculerCarte("taches_semaine", { ...vide, taches: { faites, prevues, faitesAvant: null, prevuesAvant: null } })?.part;
    expect(part(3, 5)).toBe(0.6);
    expect(part(7, 5)).toBe(1);
    expect(part(0, 0)).toBeUndefined();
    expect(calculerCarte("prospects_interesses", { ...vide, prospects: { interesses: 4 } } as any)).not.toHaveProperty("part");
  });
  it("abonnés gagnés : jamais sans point de comparaison", () => {
    expect(calculerCarte("abonnes_gagnes", { ...vide, reseau: "instagram", abonnes: { actuel: 2431, ilYa7j: 2393 } }))
      .toEqual({ cle: "abonnes_gagnes", famille: "reseaux", libelle: "Abonnés gagnés · Instagram", valeur: "+38", evolution: "2 431 abonnés", teinte: "rose" });
    expect(calculerCarte("abonnes_gagnes", { ...vide, reseau: "instagram", abonnes: { actuel: 2431, ilYa7j: null } })).toBeNull();
    expect(calculerCarte("abonnes_gagnes", { ...vide, reseau: "instagram", abonnes: { actuel: 2400, ilYa7j: 2410 } })?.valeur).toBe("−10");
  });
  it("interactions par post et portée", () => {
    const r = { ...vide, reseau: "instagram", releve: { publies28j: 6, prevus7j: 2, interactionsMoyennes: 84.6, porteeMoyenne: 1234.4 } };
    expect(calculerCarte("reseau_interactions", r)).toMatchObject({ libelle: "Interactions par post · Instagram", valeur: "85", evolution: "sur 28 jours", teinte: "rose" });
    expect(calculerCarte("reseau_portee", r)).toMatchObject({ libelle: "Portée moyenne · Instagram", valeur: "1 234" });
    expect(calculerCarte("reseau_publies", r)).toMatchObject({ valeur: "6", evolution: "2 prévus cette semaine" });
    expect(calculerCarte("reseau_interactions", { ...r, releve: { ...r.releve, interactionsMoyennes: null } })).toBeNull();
  });
  it("relevé absent : aucune carte réseau", () => {
    for (const c of ["reseau_interactions", "reseau_portee", "reseau_publies", "reseau_meilleur_post"] as const) expect(calculerCarte(c, vide)).toBeNull();
  });
  it("prospection et budget", () => {
    expect(calculerCarte("prospects_interesses", { ...vide, prospects: { interesses: 3 } })).toMatchObject({ valeur: "3", teinte: "sable", evolution: "ce mois-ci" });
    expect(calculerCarte("taux_reponse", { ...vide, tauxReponse: { reponses: 6, envoyes: 34 } })).toMatchObject({ valeur: "18 %", evolution: "sur 34 envois" });
    expect(calculerCarte("taux_reponse", { ...vide, tauxReponse: { reponses: 0, envoyes: 0 } })).toBeNull();
    expect(calculerCarte("budget_contenu", { ...vide, budget: { sources: 2, plafond: 3 } })).toMatchObject({ valeur: "2 / 3" });
    expect(calculerCarte("budget_contenu", vide)).toBeNull();
    expect(calculerCarte("rendez_vous", { ...vide, rdv: 2 })).toMatchObject({ valeur: "2", evolution: "sur 4 semaines" });
  });
});

function sources(o: Partial<SourcesCartes> = {}): SourcesCartes {
  return {
    favoris: async () => [{ projectId: 16, nom: "Jeanne", reseaux: ["instagram"] }],
    releve: async () => ({ publies28j: 6, prevus7j: 2, interactionsMoyennes: 80, porteeMoyenne: 900 }),
    meilleur: async () => null,
    abonnes: async () => null,
    tachesSemaine: async () => ({ faites: 4, prevues: 8, faitesAvant: null, prevuesAvant: null }),
    reprisesSemaine: async () => 2,
    budget: async () => null,
    prospects: async () => ({ interesses: 1 }),
    tauxReponse: async () => null,
    relancesEnAttente: async () => 0,
    rendezVous: async () => null,
    ...o,
  };
}

describe("cartesAccueil", () => {
  const maintenant = new Date("2026-12-07T09:00:00Z");
  it("sans choix : les défauts, abonnés remplacés par les interactions s'ils manquent", async () => {
    const r = await cartesAccueil(null, maintenant, sources());
    expect(r.cartes.map((c) => c.cle)).toEqual(["reseau_interactions", "taches_semaine", "prospects_interesses"]);
    expect(r.choix).toEqual({ cartes: ["reseau_interactions", "taches_semaine", "prospects_interesses"], favori: { projectId: 16, reseau: "instagram" } });
  });
  it("le catalogue ne liste que ce qui a une donnée", async () => {
    const r = await cartesAccueil(null, maintenant, sources());
    const cles = r.catalogue.map((c) => c.cle);
    expect(cles).toContain("reseau_portee");
    expect(cles).not.toContain("abonnes_gagnes");
    expect(cles).not.toContain("budget_contenu");
    expect(cles).not.toContain("taux_reponse");
  });
  it("sans Metricool : aucune carte réseau, la carte manquante est remplacée", async () => {
    const r = await cartesAccueil(null, maintenant, sources({ favoris: async () => [], releve: async () => null }));
    expect(r.cartes.map((c) => c.cle)).toEqual(["taches_semaine", "prospects_interesses", "reprises_semaine"]);
    expect(r.catalogue.some((c) => c.famille === "reseaux")).toBe(false);
  });
  it("une source qui lève : sa carte seule disparaît", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await cartesAccueil({ cartes: ["taches_semaine", "prospects_interesses", "reprises_semaine"], favori: null }, maintenant,
      sources({ tachesSemaine: async () => { throw new Error("db"); } }));
    err.mockRestore();
    expect(r.cartes.map((c) => c.cle)).toEqual(["prospects_interesses", "reprises_semaine", "reseau_interactions"]);
  });
  it("le favori choisi est lu ; le releve vient de son projet", async () => {
    const releve = vi.fn(async () => ({ publies28j: 1, prevus7j: 0, interactionsMoyennes: 10, porteeMoyenne: 100 }));
    await cartesAccueil({ cartes: ["reseau_interactions", "taches_semaine", "rendez_vous"], favori: { projectId: 15, reseau: "tiktok" } }, maintenant,
      sources({ releve, favoris: async () => [{ projectId: 16, nom: "Jeanne", reseaux: ["instagram"] }, { projectId: 15, nom: "Agence", reseaux: ["tiktok"] }] }));
    expect(releve).toHaveBeenCalledWith(15, "tiktok");
  });
  it("les abonnés sont lus pour le projet favori, pas pour n'importe quel compte", async () => {
    const abonnes = vi.fn(async () => null);
    await cartesAccueil({ cartes: ["abonnes_gagnes", "taches_semaine", "rendez_vous"], favori: { projectId: 16, reseau: "instagram" } }, maintenant, sources({ abonnes }));
    expect(abonnes).toHaveBeenCalledWith(16, "instagram");
  });
});

describe("compteDuFavori", () => {
  const comptes = [
    { id: 4, projectId: null }, { id: 5, projectId: 18 }, { id: 6, projectId: 15 },
  ];
  it("le compte rattaché au projet, sinon le seul compte sans projet, sinon aucun", () => {
    expect(compteDuFavori(comptes, 15)).toBe(6);
    expect(compteDuFavori(comptes, 16)).toBe(4);
    expect(compteDuFavori([...comptes, { id: 7, projectId: null }], 16)).toBeNull();
    expect(compteDuFavori([{ id: 5, projectId: 18 }], 16)).toBeNull();
  });
});

describe("releveFavori (revue finale I4)", () => {
  const ligne = { reseau: "instagram", publies28j: 0, prevus7j: 0, postsMesures: 5, porteeMoyenne: 900, interactionsMoyennes: 80 };
  it("posts illisibles : pas de compte de publications, les moyennes restent", () => {
    const r = releveFavori({ publiesParSemaine: null, parReseau: [ligne], limites: [] }, "instagram")!;
    expect(r.publies28j).toBeNull();
    expect(r.interactionsMoyennes).toBe(80);
    expect(calculerCarte("reseau_publies", { ...vide, reseau: "instagram", releve: r })).toBeNull();
  });
  it("posts lus : le compte est gardé", () => {
    expect(releveFavori({ publiesParSemaine: 1.5, parReseau: [{ ...ligne, publies28j: 6, prevus7j: 2 }], limites: [] }, "instagram")?.publies28j).toBe(6);
  });
  it("réseau absent : null", () => {
    expect(releveFavori({ publiesParSemaine: 1, parReseau: [ligne], limites: [] }, "tiktok")).toBeNull();
  });
});
