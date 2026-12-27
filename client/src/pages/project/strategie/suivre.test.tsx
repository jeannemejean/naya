// La page de suivi : les deux chiffres, l'état et son geste, les étapes cochables, ce qui attend.
import { describe, expect, it } from "vitest";
import type { VueStrategie } from "@shared/strategie/vue";
import { cacheNeuf, premiereLectureRatee, rendre } from "@/test/rendu";
import { cleStrategie } from "@/lib/strategies";
import OngletStrategie from "./OngletStrategie";
import { cocherDansLaVue } from "./cocher";
import { CLE_PROPOSITIONS_FIL } from "@/pages/aujourdhui/PropositionEtapes";
import { cleCampagne } from "./Campagne";

const VUE: VueStrategie = {
  aujourdhui: "2027-01-22", statut: "en_cours", etat: { code: "a_surveiller", besoin: true, geste: "replacer" }, phrase: { cle: "a_surveiller", valeurs: { n: 4 } },
  strategie: {
    id: 5, goalId: 9, but: "Signer 3 nouveaux clients", facon: { titre: "Écrire à 15 marques par semaine", complement: "avec une offre facile à accepter", source: "naya", noeuds: null }, unite: "", mesure: "clients", cible: 3, depart: 0,
    echeance: "2027-03-08", echeanceInitiale: "2027-03-08", heuresSemaine: 6, poseeLe: "2026-12-14",
    arret: { date: "2027-01-31", initial: "2027-01-31", mesure: "rendez_vous", seuil: 3, valeur: 2 }, changements: [{ le: "2027-01-05", genre: "retiree", avant: "Écrire un article", apres: null }], annulable: null, dateProposee: null,
  },
  miseEnPlace: { faites: 16, total: 34, prevues: 20, laissees: 0, retard: 4, bloquees: 0, aCote: 6, semaines: [{ lundi: "2027-01-11", faites: 10, prevues: 12 }, { lundi: "2027-01-18", faites: 16, prevues: 20 }], aVenir: [{ lundi: "2027-01-25", prevues: 34 }] },
  resultat: { valeur: 0, le: "2027-01-22", indisponible: null, part: 0 },
  avant: [{ cle: "messages", valeur: 45, attendu: 75 }, { cle: "reponses", valeur: 6, attendu: null }, { cle: "rendez_vous", valeur: 2, attendu: null }],
  etapes: [
    { id: 1, numero: 1, titre: "Préparer la liste et l'offre", du: "2026-12-14", au: "2026-12-27", statut: "faite", faites: 1, total: 1, taches: [{ id: 11, titre: "Lister 30 marques", quand: { jour: "2026-12-17" }, faite: true, cle: "liste|etape" }] },
    { id: 2, numero: 2, titre: "Écrire aux marques", du: "2026-12-28", au: "2027-01-31", statut: "en_cours", faites: 0, total: 2, taches: [
      { id: 21, titre: "Relancer la semaine 3", quand: { jour: "2027-01-14" }, faite: false, cle: "relances|2027-01-14", retard: true },
      { id: 22, titre: "Choisir les 15 dernières marques", quand: { jour: "2027-01-27", heure: "10:00" }, faite: false, cle: "choix|etape" }] },
    { id: 3, numero: 3, titre: "Obtenir des rendez-vous", du: "2027-02-01", au: "2027-02-28", statut: "a_venir", faites: 0, total: 1, taches: [{ id: null, titre: "Préparer le premier rendez-vous", quand: { semaine: "2027-02-01" }, faite: false, cle: "rdv|etape" }] },
  ],
  aReplacer: 4, attente: [{ id: 30, titre: "Refaire le site", actif: false, depuis: null, etapes: 0 }], autresPlans: [], aCompleter: null, campagneAttendue: false, pause: null, passees: [], brouillon: null, mesures: [], joursSansNouvelles: 1, dernierMouvement: "2027-01-21",
};
const propre = (h: string) => h.replace(/&#x27;/g, "'").replace(/[  ]/g, " ");
const page = (o: Partial<VueStrategie> = {}) => {
  const cache = cacheNeuf();
  cache.setQueryData(cleStrategie(1), { ...VUE, ...o });
  return propre(rendre(<OngletStrategie projet={{ id: 1, name: "Agence JMD" } as any} />, cache));
};

describe("un projet en pause", () => {
  const pause = { depuis: "2027-01-10", campagnes: 0 };
  it("la page le dit et propose de le reprendre, sans état ni geste du planning", () => {
    const h = page({ pause, campagneAttendue: true });
    expect(h).toContain("Ce projet est en pause depuis le 10 janvier");
    expect(h).toContain("Reprendre le projet");
    for (const x of ["À surveiller", "Replacer les 4 tâches", "geste=conclure", "Préparer la campagne"]) expect(h).not.toContain(x);
    expect(h).toContain("16 tâches sur 34");
  });
  it("on coche encore, mais rien ne se déplace, ne se retire ni n'avance", () => {
    const h = page({ pause });
    expect(h).toContain("Marquer comme faite : Relancer la semaine 3");
    for (const x of ["Passer à la suite", "Modifier : ", "Retirer du plan", "ont une heure dans ton planning"]) { expect(h).not.toContain(x); expect(page()).toContain(x); }
  });
  it("sans stratégie : on reprend d'abord, on ne pose pas", () => {
    const h = page({ pause: { depuis: null, campagnes: 0 }, statut: "aucune", strategie: null, miseEnPlace: null, resultat: null, etapes: [] });
    expect(h).toContain("Ce projet est en pause.");
    expect(h).not.toContain("titre-poser");
  });
  it("après une conclusion : le bilan reste lisible, sans proposer une nouvelle pause", () => {
    const h = page({ pause, statut: "aucune", strategie: null, miseEnPlace: null, resultat: null, etapes: [], passees: [{ id: 3, but: "Signer 2 marques", du: "2026-11-12", au: "2027-01-09", verdict: "echouee", bilan: null, lecon: null, facon: null, annulable: false }] });
    expect(h).toContain("Signer 2 marques");
    expect(h).not.toContain("Faire une pause");
    expect(h).not.toContain("Et maintenant ?");
  });
});

describe("suivre : la campagne d'une façon par messages", () => {
  const avec = (o: { attendue?: boolean; propositions?: unknown[]; depuis?: number }) => {
    const cache = cacheNeuf();
    cache.setQueryData(cleStrategie(1), { ...VUE, campagneAttendue: o.attendue ?? true });
    cache.setQueryData(CLE_PROPOSITIONS_FIL, { actif: true, propositions: o.propositions ?? [] });
    if (o.depuis) cache.setQueryData(cleCampagne(1), o.depuis);
    return propre(rendre(<OngletStrategie projet={{ id: 1, name: "Agence JMD" } as any} />, cache));
  };
  it("rien n'est prêt : la page le dit et propose de la préparer", () => {
    const h = avec({});
    expect(h).toContain("Cette façon de faire passe par des messages");
    expect(h).toContain("Préparer la campagne");
    expect(h).toContain("rien ne part sans ton accord");
  });
  it("juste après la pose : Naya la prépare, sans bouton", () => {
    const h = avec({ depuis: Date.now() - 10_000 });
    expect(h).toContain("Naya prépare ta campagne");
    expect(h).not.toContain("Préparer la campagne");
  });
  it("l'attente ne dure pas toujours : le bouton revient", () => {
    expect(avec({ depuis: Date.now() - 10 * 60_000 })).toContain("Préparer la campagne");
  });
  it("une campagne attend sa validation, ou le plan n'en a pas besoin : pas d'encart", () => {
    expect(avec({ propositions: [{ id: 4, outil: "proposer_couche", objectif: { id: 9, titre: "x", projetId: 1 }, changements: [], arguments: {}, couche: { proposeeLe: "2027-01-02", campagnes: [] } }] })).not.toContain("passe par des messages");
    expect(avec({ attendue: false })).not.toContain("passe par des messages");
  });
});

describe("suivre", () => {
  it("dit le but, la façon, les deux chiffres, l'état et son geste", () => {
    const h = page();
    for (const x of ["Signer 3 nouveaux clients avant le 8 mars", "Écrire à 15 marques par semaine", "Stratégie posée le 14 décembre, 6 h par semaine", "À surveiller", "4 tâches ont pris du retard.", "Replacer les 4 tâches",
      "16 tâches sur 34", "20 étaient prévues à ce jour", "Et 6 autres tâches faites pour ce but", "0 client sur 3", "45 sur 75", "Ton point d'arrêt : dimanche 31 janvier", "Tu voulais au moins 3 rendez-vous. Il en manque 1."]) expect(h).toContain(x);
    expect(h).not.toMatch(/strategies\.\w|NaN|undefined/);
  });
  it("la courbe a sa table, lue par un lecteur d'écran", () => {
    const h = page();
    expect(h).toContain('role="img"');
    expect(h).toMatch(/<table class="sr-only"/);
    expect(h).toContain("Semaine du 18 janvier");
  });
  it("les tâches de l'étape en cours se cochent ; celles pas encore créées, non", () => {
    const h = page();
    expect(h).toContain('aria-label="Marquer comme faite : Choisir les 15 dernières marques"');
    expect(h).toContain("prévue le jeudi 14 janvier");
    expect(h).toContain("mercredi, 10 h");
    expect(h).toContain("Passer à la suite");
    expect(h).not.toContain("Marquer comme faite : Préparer le premier rendez-vous");
  });
  it("ce qui attend et ce qui a changé", () => {
    const h = page();
    for (const x of ["Ce qui attend pendant ce temps (1)", "Refaire le site", "Ce qui a changé depuis le départ (1)", "« Écrire un article » retirée du plan"]) expect(h).toContain(x);
  });
  it("un autre plan continue : la page le dit et propose de le mettre en attente", () => {
    const h = page({ autresPlans: [{ id: 31, titre: "Gagner 500 abonnés" }], attente: [{ id: 31, titre: "Gagner 500 abonnés", actif: true, depuis: null, etapes: 3 }] });
    expect(h).toContain("« Gagner 500 abonnés » place encore des tâches");
    expect(h).toContain("Mettre en attente");
  });
  it("plan repris sans chiffre : une question directe, pas de barre vide", () => {
    const h = page({ etat: { code: "a_completer", besoin: true, geste: "completer" }, phrase: { cle: "a_completer", valeurs: {} }, strategie: { ...VUE.strategie!, mesure: null, cible: null, depart: null, arret: null, facon: null, heuresSemaine: null }, resultat: null, avant: [],
      aCompleter: { signesVus: 2 }, mesures: [{ mesure: "clients", unite: "", valeur: 2, parSemaine: null, conseillee: true }, { mesure: "main", unite: "", valeur: null, parSemaine: null, conseillee: false }] });
    expect(h).toContain("Que veux-tu atteindre ?");
    expect(h).toContain("Naya voit 2 clients signés");
    expect(h).not.toContain("0 client sur");
  });
  it("chiffre donné à la main : le champ est là", () => {
    const h = page({ etat: { code: "chiffre_attendu", besoin: true, geste: "donner_chiffre" }, phrase: { cle: "chiffre_attendu", valeurs: {} }, strategie: { ...VUE.strategie!, mesure: "main", unite: "inscrits", cible: 40, depart: 5, arret: null }, resultat: { valeur: null, le: null, indisponible: null, part: 0 }, avant: [] });
    expect(h).toContain("Ton chiffre aujourd'hui (inscrits)");
  });
  it("lecture ratée : une phrase et « Réessayer »", () => {
    const cache = cacheNeuf();
    premiereLectureRatee(cache, cleStrategie(1));
    cache.setDefaultOptions({ queries: { ...cache.getDefaultOptions().queries, retryOnMount: false } });
    expect(propre(rendre(<OngletStrategie projet={{ id: 1, name: "x" } as any} />, cache))).toContain("Réessayer");
  });
});

describe("cocherDansLaVue", () => {
  it("coche : la tâche, son étape et le total avancent, le retard recule", () => {
    const v = cocherDansLaVue(VUE, 21);
    expect(v.etapes[1]).toMatchObject({ faites: 1, taches: [{ id: 21, faite: true, quand: { jour: "2027-01-22" } }, { faite: false }] });
    expect(v.miseEnPlace).toMatchObject({ faites: 17, retard: 3 });
    expect(v.miseEnPlace!.semaines.at(-1)).toMatchObject({ faites: 17 });
  });
  it("décoche : revient en arrière ; une tâche inconnue ne change rien", () => {
    expect(cocherDansLaVue(cocherDansLaVue(VUE, 22), 22).miseEnPlace).toMatchObject({ faites: 16 });
    expect(cocherDansLaVue(VUE, 999)).toBe(VUE);
  });
});
