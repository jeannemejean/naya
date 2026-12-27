import { describe, expect, it } from "vitest";
import i18next from "i18next";
import { cacheNeuf, premiereLectureRatee, rendre } from "@/test/rendu";
import type { Conclusion, StrategiePassee, StrategieVue, VueStrategie } from "@shared/strategie/vue";
import { cleStrategie } from "@/lib/strategies";
import fr from "@/locales/fr";
import { cleConclusion, phraseFaite, phraseLecon } from "./conclure-logique";
import OngletStrategie from "./OngletStrategie";

const i18n = i18next.createInstance();
await i18n.init({ lng: "fr", resources: { fr: { translation: fr } }, interpolation: { escapeValue: false } });
const propre = (h: string) => h.replace(/&#x27;/g, "'").replace(/[\u00a0\u202f]/g, " ");
const ST: StrategieVue = {
  id: 5, goalId: 9, but: "Signer 3 clients", facon: null, unite: "", mesure: "clients", cible: 3, depart: 0, echeance: "2027-04-16", echeanceInitiale: "2027-04-16", heuresSemaine: 6, poseeLe: "2027-01-22",
  arret: null, changements: [], annulable: null, dateProposee: null,
};
const VUE = {
  aujourdhui: "2027-04-16", statut: "en_cours", etat: { code: "a_conclure", besoin: true, geste: "conclure" }, phrase: { cle: "a_conclure_etapes", valeurs: {} }, strategie: ST,
  miseEnPlace: { faites: 30, total: 34, prevues: 32, laissees: 0, retard: 0, bloquees: 0, aCote: 0, semaines: [], aVenir: [] }, resultat: { valeur: 2, le: null, indisponible: null, part: 0.66 },
  avant: [], etapes: [], aReplacer: 0, attente: [{ id: 30, titre: "Refaire le site", actif: false, depuis: null, etapes: 0 }], autresPlans: [], aCompleter: null, campagneAttendue: false, pause: null, passees: [], brouillon: null, mesures: [], joursSansNouvelles: 1, dernierMouvement: null,
} as VueStrategie;
const C: Conclusion = {
  bilan: { faites: 30, prevues: 32, total: 34, valeur: 2, cible: 3, unite: "", mesure: "clients", depart: 0 }, verdict: "partie", avant: [{ cle: "messages", valeur: 80, attendu: 75 }, { cle: "reponses", valeur: 9, attendu: null }], semaines: 12,
  tachesRestantes: 4, tachesGardees: 1, campagnes: [{ id: 6, nom: "Hôtels" }],
};
const lecon = (o: Partial<Omit<Conclusion, "bilan">> & { bilan?: Partial<Conclusion["bilan"]> } = {}) => propre(phraseLecon(i18n.t, "fr", { ...C, ...o, bilan: { ...C.bilan, ...o.bilan } }));

describe("phraseLecon : des chiffres, rien d'inventé", () => {
  it("messages et clients", () => { expect(lecon()).toBe("80 messages envoyés pour 2 clients, en 12 semaines."); });
  it("chiffre en panne : la leçon se fait sans lui", () => { expect(lecon({ bilan: { valeur: null, indisponible: "jamais" } })).toBe("80 messages envoyés, en 12 semaines."); });
  it("aucun client : le dire, sans tourner autour", () => { expect(lecon({ bilan: { valeur: 0 } })).toBe("80 messages envoyés pour 0 client, en 12 semaines."); });
  it("abonnés : ce qui a été gagné depuis le départ", () => {
    const b = { mesure: "abonnes:12" as const, unite: "Instagram", depart: 1240, cible: 1500 }, avant = [{ cle: "posts" as const, valeur: 24, attendu: null }];
    expect(lecon({ avant, bilan: { ...b, valeur: 1400 } })).toBe("24 posts publiés pour 160 abonnés Instagram de plus, en 12 semaines.");
    expect(lecon({ avant, bilan: { ...b, valeur: 1230 } })).toBe("24 posts publiés, sans abonné de plus, en 12 semaines.");
  });
  it("sans message ni post : les tâches faites ; une seule semaine ; rien à dire : rien", () => {
    expect(lecon({ avant: [], semaines: 1 })).toBe("30 tâches faites pour 2 clients, en 1 semaine.");
    expect(lecon({ avant: [], bilan: { faites: 0, valeur: null } })).toBe("");
  });
});

const page = (chemin: string, vue: Partial<VueStrategie> = {}, c: Partial<Conclusion> | "panne" | null = {}) => {
  const cache = cacheNeuf(); cache.setQueryData(cleStrategie(1), { ...VUE, ...vue });
  if (c === "panne") { cache.setDefaultOptions({ queries: { ...cache.getDefaultOptions().queries, retryOnMount: false } }); premiereLectureRatee(cache, cleConclusion(5)); } else if (c) cache.setQueryData(cleConclusion(5), { ...C, ...c });
  return propre(rendre(<OngletStrategie projet={{ id: 1, name: "Agence JMD" } as any} />, cache, chemin));
};
const CONCLURE = "/projects/1?geste=conclure";

describe("la page Conclure", () => {
  it("les deux chiffres, le verdict proposé déjà choisi, la phrase commencée", () => {
    const h = page(CONCLURE);
    for (const x of ["Signer 3 clients", "30 tâches sur 34", "32 étaient prévues à ce jour", "Tu l'as vraiment appliquée.", "2 clients sur 3", "Naya propose « réussie en partie ». C'est toi qui tranches.", "Les 4 tâches encore dans ton planning", "Les retirer", "Les garder dans le projet", "Celle que tu as écrite reste dans le projet.", "« Hôtels » envoie encore des messages.", "Conclure la stratégie", "Revenir à la stratégie"]) expect(h, x).toContain(x);
    expect(h).toMatch(/<input[^>]*name="verdict"[^>]*value="partie"[^>]*checked=""|<input[^>]*name="verdict"[^>]*checked=""[^>]*value="partie"/);
    expect(h).toContain("80 messages envoyés pour 2 clients, en 12 semaines.</textarea>");
    expect(h).not.toMatch(/strategies\.\w|NaN|undefined/);
  });
  it("chiffre en panne : pas de zéro, pas de verdict choisi, et la raison", () => {
    const h = page(CONCLURE, {}, { verdict: null, bilan: { ...C.bilan, valeur: null, indisponible: "2027-04-02" } });
    expect(h).toContain("Chiffre indisponible depuis le 2 avril"); expect(h).toContain("il lui manque le chiffre du résultat"); expect(h).not.toMatch(/name="verdict"[^>]*checked/); expect(h).not.toContain("0 client");
  });
  it("rien ne reste, aucune campagne : les questions inutiles disparaissent", () => {
    const h = page(CONCLURE, {}, { tachesRestantes: 0, tachesGardees: 0, campagnes: [] });
    expect(h).not.toContain("encore dans ton planning"); expect(h).not.toContain("des messages.</span>"); expect(h).not.toContain("Les mettre en pause");
  });
  it("lecture ratée : une phrase et « Réessayer », et on peut revenir", () => {
    const h = page(CONCLURE, {}, "panne"); expect(h).toContain("Réessayer"); expect(h).toContain("Revenir à la stratégie"); expect(h).not.toContain("Conclure la stratégie");
  });
  it("la stratégie propose d'y aller, à tout moment", () => {
    expect(page("/projects/1")).toMatch(/<a[^>]*href="\/projects\/1\?geste=conclure"[^>]*>Voir le bilan<\/a>/);
    expect(page("/projects/1", { etat: { code: "en_bonne_voie", besoin: false, geste: "ouvrir" }, phrase: { cle: "en_bonne_voie", valeurs: {} } })).toMatch(/<a[^>]*href="\/projects\/1\?geste=conclure"[^>]*>Conclure<\/a>/);
  });
});

const PASSEE: StrategiePassee = { id: 5, but: "Signer 3 clients", du: "2027-01-22", au: "2027-04-16", verdict: "partie", bilan: C.bilan, lecon: "Il faut 40 marques contactées pour un client.", facon: null, annulable: true };
const suite = (o: Partial<StrategiePassee> = {}, vue: Partial<VueStrategie> = {}, chemin = "/projects/1") =>
  page(chemin, { statut: "aucune", strategie: null, miseEnPlace: null, resultat: null, etat: { code: "a_poser", besoin: true, geste: "poser" }, phrase: { cle: "a_poser", valeurs: {} }, passees: [{ ...PASSEE, ...o }], ...vue }, null);
const bouton = (h: string, texte: string) => h.match(new RegExp(`<button[^>]*class="([^"]*)"[^>]*>${texte}</button>`))?.[1] ?? "absent";

describe("ce que l'écran dit après", () => {
  it("les deux nombres, au singulier comme au pluriel, et la campagne qui a refusé", () => {
    const dire = (r: Parameters<typeof phraseFaite>[1]) => propre(phraseFaite(i18n.t, r));
    expect(dire({ retirees: 4, campagnes: 0, echecs: [] })).toBe("Stratégie conclue. Les 4 tâches restantes sont retirées.");
    expect(dire({ retirees: 1, campagnes: 1, echecs: [] })).toBe("Stratégie conclue. La tâche restante est retirée. La campagne de prospection est en pause.");
    expect(dire({ retirees: 0, campagnes: 0, echecs: [] })).toBe("Stratégie conclue.");
    expect(dire({ retirees: 0, campagnes: 1, echecs: ["Hôtels"] })).toContain("« Hôtels » n'a pas pu s'arrêter : elle envoie encore.");
  });
});

describe("et maintenant ?", () => {
  it("ce qui vient d'être appris, trois suites, ce qui attend, et la stratégie passée", () => {
    const h = suite();
    for (const x of ["Et maintenant ?", "Naya repart de ce que tu viens d'apprendre", "Il faut 40 marques contactées pour un client.", "Refaire le site", "du 22 janvier au 16 avril", "Réussie en partie : 2 clients sur 3, 30 tâches sur 34.", "Annuler la conclusion"]) expect(h, x).toContain(x);
    expect(bouton(h, "Continuer sur la même lancée")).toContain("bg-primary "); expect(bouton(h, "Essayer autre chose")).not.toContain("bg-primary "); expect(bouton(h, "Faire une pause")).not.toBe("absent");
    expect(h).not.toMatch(/strategies\.\w|NaN|undefined/);
  });
  it("après un échec, « Essayer autre chose » devient le bouton principal", () => {
    const h = suite({ verdict: "echouee" }); expect(bouton(h, "Essayer autre chose")).toContain("bg-primary "); expect(bouton(h, "Continuer sur la même lancée")).not.toContain("bg-primary ");
  });
  it("au-delà de 24 heures la conclusion ne s'annule plus ; sans leçon, la phrase reste juste", () => {
    const h = suite({ annulable: false, lecon: null }); expect(h).not.toContain("Annuler la conclusion"); expect(h).not.toContain("ce que tu viens d'apprendre"); expect(h).toContain("Aucune stratégie en cours sur ce projet.");
  });
  it("« Poser une stratégie » depuis le tableau, ou des réponses déjà données : on va droit à la pose", () => {
    expect(suite({}, {}, "/projects/1?geste=poser")).not.toContain("Et maintenant ?");
    expect(suite({}, { statut: "brouillon", brouillon: { id: 8, etape: 2, mesure: "clients", facons: [], retirees: [], attente: [] } as any })).not.toContain("Et maintenant ?");
    expect(suite({}, { statut: "brouillon", brouillon: { id: 8, etape: 1, mesure: null, facons: [], retirees: [], attente: [] } as any })).toContain("Et maintenant ?");
  });
  it("chiffre qui manquait au bilan : la ligne ne montre pas de zéro", () => {
    const h = suite({ bilan: { ...C.bilan, valeur: null, indisponible: "jamais" } }); expect(h).toContain("chiffre indisponible, 30 tâches sur 34"); expect(h).not.toContain("0 client");
  });
});
