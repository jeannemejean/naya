// La page Projets : ce qu'une ligne montre selon l'état du projet, et ce que le formulaire envoie.
import { describe, expect, it } from "vitest";
import i18next from "i18next";
import fr from "@/locales/fr";
import { cacheNeuf, premiereLectureRatee, rendre } from "@/test/rendu";
import { ProjectProvider } from "@/lib/project-context";
import type { LigneProjet as Ligne, Tableau } from "@shared/strategie/vue";
import { CLE_TABLEAU } from "@/lib/strategies";
import LigneProjet from "./LigneProjet";
import { TableauProjets } from "./index";
import { corpsProjet, erreursProjet, VIDE } from "./formulaire";
import { EchecPause, messageReprise } from "./Dialogues";
import { choisirProjets } from "@/components/navigation/ProjetsDuMenu";

const ligne = (o: Partial<Ligne> = {}): Ligne => ({
  id: 1, nom: "Agence JMD", client: false, principal: true, indisponible: false, strategieId: 5, but: "Signer 3 nouveaux clients", echeance: "2027-03-08",
  etat: { code: "a_surveiller", besoin: true, geste: "replacer" }, phrase: { cle: "a_surveiller", valeurs: { n: 4 } },
  resultat: { valeur: 0, le: "2027-01-22", indisponible: null, part: 0, cible: 3, unite: "", mesure: "clients" }, avant: { cle: "rendez_vous", valeur: 2, attendu: null },
  miseEnPlace: { faites: 16, total: 34, prevues: 20 }, aReplacer: 4, dernierMouvement: "2027-01-20", joursSansNouvelles: 2, ...o,
});
const tableau = (projets: Ligne[], enPause: Tableau["enPause"] = []): Tableau => ({ aujourdhui: "2027-01-22", besoins: projets.filter((p) => p.etat?.besoin).length, projets, enPause });
const i18n = i18next.createInstance();
await i18n.init({ lng: "fr", resources: { fr: { translation: fr } }, interpolation: { escapeValue: false } });
const t = i18n.getFixedT("fr") as any;
const propre = (h: string) => h.replace(/&#x27;/g, "'").replace(/[\u00a0\u202f]/g, " ");
const l = (o: Partial<Ligne> = {}) => propre(rendre(<LigneProjet ligne={ligne(o)} aujourdhui="2027-01-22" premiere onMenu={() => {}} />));
const page = (t: Tableau) => {
  const cache = cacheNeuf();
  cache.setQueryData(CLE_TABLEAU, t);
  return propre(rendre(<ProjectProvider><TableauProjets /></ProjectProvider>, cache));
};

describe("une ligne", () => {
  it("dit le but, les deux chiffres, l'état et le geste ; « Replacer » agit sans quitter la liste", () => {
    const h = l();
    for (const x of ["Agence JMD", "Signer 3 nouveaux clients", "Avant le 8 mars", "0 client sur 3", "2 rendez-vous obtenus", "16 tâches sur 34", "20 étaient prévues à ce jour", "À surveiller", "4 tâches ont pris du retard.", "Replacer les 4 tâches"]) expect(h).toContain(x);
    expect(h).toContain('href="/projects/1"');
    expect(h).toMatch(/<button[^>]*>Replacer les 4 tâches/);
    expect(h).not.toMatch(/strategies\.\w|NaN|undefined/);
  });
  it("tout va bien : aucun bouton, le nom suffit", () => {
    const h = l({ etat: { code: "en_bonne_voie", besoin: false, geste: "ouvrir" }, phrase: { cle: "prochaine", valeurs: { titre: "Trois essais", jour: "2027-01-26" } } });
    expect(h).toContain("Mardi : Trois essais.");
    expect(h).not.toContain("?geste=");
  });
  it("un objectif sans stratégie : une phrase et « Poser la stratégie », aucun chiffre vide", () => {
    const h = l({ strategieId: null, echeance: null, but: "Faire connaître mon regard", etat: { code: "a_poser", besoin: true, geste: "poser" }, phrase: { cle: "a_poser", valeurs: {} }, resultat: null, avant: null, miseEnPlace: null });
    expect(h).toContain("n'a pas encore de chiffre ni de date");
    expect(h).toContain("Poser la stratégie");
    expect(h).not.toContain("Mise en place");
  });
  it("un projet à l'arrêt, sans but : la pause d'abord, poser une stratégie ensuite", () => {
    const h = l({ strategieId: null, echeance: null, but: null, etat: { code: "a_poser", besoin: true, geste: "poser" }, phrase: { cle: "a_poser_sans_but", valeurs: {} }, resultat: null, avant: null, miseEnPlace: null, joursSansNouvelles: 12, dernierMouvement: "2027-01-10" });
    for (const x of ["Pas de stratégie en cours", "Rien n'a bougé depuis le 10 janvier.", "12 jours sans nouvelles", "Mettre en pause", "Poser une stratégie"]) expect(h).toContain(x);
    expect(h).not.toContain("Pas encore d'objectif");
  });
  it("à compléter : pas de résultat inventé", () => {
    const h = l({ etat: { code: "a_completer", besoin: true, geste: "completer" }, phrase: { cle: "a_completer", valeurs: {} }, resultat: null, avant: null });
    expect(h).toContain("Pas encore de chiffre");
    expect(h).toContain("Donner un chiffre");
  });
  it("illisible : elle le dit, et garde son lien", () => {
    const h = l({ indisponible: true, etat: null, phrase: null, resultat: null, miseEnPlace: null, avant: null, strategieId: null, but: null, echeance: null });
    expect(h).toContain("Naya n'a pas pu lire ce projet");
    expect(h).toContain('href="/projects/1"');
  });
});

describe("le tableau", () => {
  it("la phrase d'en-tête et les projets en pause, repliés", () => {
    const h = page(tableau([ligne()], [{ id: 9, nom: "Vieux projet", depuis: "2027-01-10", campagnes: 0 }]));
    for (const x of ["Vendredi 22 janvier : 1 projet a besoin de toi.", "1 projet en pause", "Vieux projet", "Depuis le 10 janvier", "Reprendre"]) expect(h).toContain(x);
    expect(h).toMatch(/<details(?![^>]*open)/);
  });
  it("le filtre clients n'apparaît qu'avec un projet client", () => {
    expect(page(tableau([ligne()]))).not.toContain("Les miens");
    expect(page(tableau([ligne(), ligne({ id: 2, nom: "Lumi", client: true })]))).toContain("Les miens");
  });
  it("aucun projet : le premier geste ; tous en pause : on le dit", () => {
    expect(page(tableau([]))).toContain("Aucun projet pour l'instant");
    const h = page(tableau([], [{ id: 9, nom: "Vieux", depuis: null, campagnes: 0 }]));
    expect(h).toContain("Tous tes projets sont en pause.");
    expect(h).not.toContain("Aucun projet pour l'instant");
  });
  it("première lecture ratée : une phrase et « Réessayer », jamais un écran vide", () => {
    const cache = cacheNeuf();
    cache.setDefaultOptions({ queries: { ...cache.getDefaultOptions().queries, retryOnMount: false } });
    premiereLectureRatee(cache, CLE_TABLEAU);
    const h = propre(rendre(<ProjectProvider><TableauProjets /></ProjectProvider>, cache));
    expect(h).toContain("Le tableau ne s'est pas chargé.");
    expect(h).toContain("Réessayer");
  });
});

describe("le formulaire d'un projet", () => {
  it("un nom suffit ; un client a besoin du sien", () => {
    expect(erreursProjet({ ...VIDE, name: "  " })).toEqual({ name: "nomManque" });
    expect(erreursProjet({ ...VIDE, name: "Lumi", projectKind: "client" })).toEqual({ clientName: "nomClientManque" });
    expect(erreursProjet({ ...VIDE, name: "Lumi" })).toEqual({});
  });
  it("n'envoie pas les champs du client pour un projet à soi, ni une heure vide", () => {
    const c = corpsProjet({ ...VIDE, name: " Lumi ", clientName: "Oubli", dailyTimeBudgetHours: "" });
    expect(c).toMatchObject({ name: "Lumi", projectKind: "personal", type: "Business" });
    expect(c).not.toHaveProperty("clientName");
    expect(c).not.toHaveProperty("dailyTimeBudgetHours");
    expect(corpsProjet({ ...VIDE, name: "Lumi", projectKind: "client", clientName: "Lumi SARL", dailyTimeBudgetHours: "3" })).toMatchObject({ clientName: "Lumi SARL", dailyTimeBudgetHours: 3, type: "Client Project" });
  });
});

describe("ce que dit une reprise", () => {
  const dire = (r: { taches: number; echecs: string[] }) => messageReprise(t, { ...r, campagnes: 0, nom: "Lumi" });
  it("les tâches revenues ; une campagne qui n'a pas pu repartir est nommée, jamais tue", () => {
    expect(dire({ taches: 0, echecs: [] })).toEqual({ title: "Lumi reprend." });
    expect(dire({ taches: 3, echecs: [] }).title).toBe("Lumi reprend. 3 tâches sont revenues dans ton planning.");
    expect(dire({ taches: 0, echecs: ["Hôtels"] })).toEqual({ title: "Lumi reprend. « Hôtels » n'a pas pu repartir : relance-la depuis sa page.", variant: "destructive" });
  });
});
describe("une campagne ne s'arrête pas", () => {
  it("la fenêtre le dit, nomme la campagne et propose de réessayer, pas de refaire une pause", () => {
    const h = propre(rendre(<EchecPause noms={["Hôtels"]} />));
    expect(h).toMatch(/role="alert"/);
    expect(h).toContain("Le projet est en pause, mais « Hôtels » n'a pas pu s'arrêter : elle envoie encore.");
  });
});

describe("les projets du menu", () => {
  const p = (id: number, o: Partial<Ligne> = {}) => ligne({ id, nom: `Projet ${id}`, principal: false, ...o });
  it("sept au plus, le principal d'abord, dans un ordre qui ne bouge pas avec l'état", () => {
    const tous = [p(9, { principal: true, etat: null }), ...[8, 3, 4, 5, 6, 7, 2, 1].map((n) => p(n))];
    const { montres, reste } = choisirProjets(tous, null);
    expect(montres.map((x) => x.id)).toEqual([9, 1, 2, 3, 4, 5, 6]);
    expect(reste).toBe(true);
  });
  it("le projet ouvert reste visible même s'il est au-delà", () => {
    const tous = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => p(n));
    expect(choisirProjets(tous, 8).montres.map((x) => x.id)).toEqual([1, 2, 3, 4, 5, 6, 8]);
    expect(choisirProjets(tous.slice(0, 3), 2)).toMatchObject({ reste: false });
  });
});
