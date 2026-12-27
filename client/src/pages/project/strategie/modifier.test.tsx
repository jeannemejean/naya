import { describe, expect, it } from "vitest";
import { cacheNeuf, rendre } from "@/test/rendu";
import type { ApercuModification, StrategieVue, VueStrategie } from "@shared/strategie/vue";
import { cleStrategie } from "@/lib/strategies";
import i18next from "i18next";
import fr from "@/locales/fr";
import { FormulaireModifier } from "./DialogueModifier";
import { corpsModification, effetEnPhrases, prolonger } from "./modifier-logique";
import OngletStrategie from "./OngletStrategie";

const i18n = i18next.createInstance();
await i18n.init({ lng: "fr", resources: { fr: { translation: fr } }, interpolation: { escapeValue: false } });
const ST: StrategieVue = {
  id: 5, goalId: 9, but: "Signer 3 clients", facon: null, unite: "", mesure: "clients", cible: 3, depart: 0, echeance: "2027-03-08", echeanceInitiale: "2027-03-08", heuresSemaine: 6, poseeLe: "2026-12-14",
  arret: { date: "2027-01-31", initial: "2027-01-31", mesure: "rendez_vous", seuil: 3, valeur: 2 }, changements: [], annulable: null, dateProposee: null,
};
const VUE = {
  aujourdhui: "2027-01-22", statut: "en_cours", etat: { code: "en_bonne_voie", besoin: false, geste: "ouvrir" }, phrase: { cle: "en_bonne_voie", valeurs: {} }, strategie: ST,
  miseEnPlace: { faites: 1, total: 4, prevues: 1, laissees: 0, retard: 0, bloquees: 0, aCote: 0, semaines: [], aVenir: [] }, resultat: { valeur: 0, le: null, indisponible: null, part: 0 },
  avant: [], etapes: [], aReplacer: 0, attente: [], autresPlans: [], aCompleter: null, campagneAttendue: false, pause: null, passees: [], brouillon: null, mesures: [], joursSansNouvelles: 1, dernierMouvement: null,
} as VueStrategie;
const propre = (h: string) => h.replace(/&#x27;/g, "'").replace(/[\u00a0\u202f]/g, " ");
const page = (o: Partial<VueStrategie> = {}) => { const c = cacheNeuf(); c.setQueryData(cleStrategie(1), { ...VUE, ...o }); return propre(rendre(<OngletStrategie projet={{ id: 1, name: "A" } as any} />, c)); };
const APERCU: ApercuModification = { decalees: 11, ajoutees: 3, retirees: 0, arret: { avant: "2027-01-31", apres: "2027-02-14" }, tropCourte: null, minutes: null, depasse: false };
const phrases = (a: Partial<ApercuModification>, heures: number | null = 6) => effetEnPhrases(i18n.t, "fr", "2027-01-22", { ...APERCU, ...a }, heures).map(propre);

describe("ce que la modification envoie et dit", () => {
  it("n'envoie que ce qui a changé ; rien de changé : rien à demander", () => {
    expect(corpsModification(ST, { echeance: "2027-03-08", heures: 6 })).toBeNull();
    expect(corpsModification(ST, { echeance: "2027-03-31", heures: 6 })).toEqual({ echeance: "2027-03-31" });
    expect(corpsModification(ST, { echeance: "", heures: 8 })).toEqual({ heures: 8 });
    expect(corpsModification(ST, { echeance: "2027-03-08", heures: null })).toBeNull();
  });
  it("l'effet, en phrases, avec les vrais nombres", () => {
    expect(phrases({})).toEqual(["11 tâches décalées, 3 ajoutées, aucune retirée.", "Ton point d'arrêt passe du 31 janvier au 14 février."]);
    expect(phrases({ decalees: 1, ajoutees: 0, retirees: 2, arret: null })).toEqual(["1 tâche décalée, aucune ajoutée, 2 retirées."]);
    expect(phrases({ decalees: 0, ajoutees: 0, arret: null })).toEqual(["Tes tâches gardent leur jour."]);
    expect(phrases({ arret: null, minutes: 270 })[1]).toBe("Environ 4 h 30 par semaine.");
    expect(phrases({ arret: null, minutes: 480, depasse: true })[1]).toBe("Environ 8 h par semaine, plus que les 6 h choisies. Tu peux retirer des tâches, ou donner plus de temps.");
  });
  it("continuer deux semaines : à partir d'aujourd'hui si le jour est passé, jamais après la fin", () => {
    expect(prolonger(ST, "2027-01-22")).toEqual({ date: "2027-02-14", seuil: 3 });
    expect(prolonger(ST, "2027-02-05")).toEqual({ date: "2027-02-19", seuil: 3 });
    expect(prolonger(ST, "2027-03-01")).toBeNull();
    expect(prolonger({ ...ST, arret: null }, "2027-01-22")).toBeNull();
  });
});

describe("la fenêtre", () => {
  const h = (proposee?: string) => propre(rendre(<FormulaireModifier vue={VUE} proposee={proposee} onFermer={() => {}} />));
  it("la date et le temps d'aujourd'hui sont déjà là, chaque champ a son nom", () => {
    const x = h();
    expect(x).toMatch(/<label[^>]*for="modifier-date"[^>]*>Date de fin<\/label>/); expect(x).toContain('value="2027-03-08"');
    expect(x).toContain("Combien de temps par semaine ?"); expect(x).toContain("Pourquoi ce changement ?"); expect(x).toContain("Change la date ou le temps : l'effet s'affiche ici.");
    expect(x).toMatch(/<button type="submit"[^>]*disabled/);
    expect(x).not.toMatch(/strategies\.\w|NaN|undefined/);
  });
  it("décaler la suite : la date proposée est déjà écrite, l'ancienne reste lisible", () => {
    const x = h("2027-03-22");
    expect(x).toContain('value="2027-03-22"'); expect(x).toContain("Aujourd'hui, la fin est le 8 mars.");
  });
});

describe("suivre : les boutons", () => {
  it("modifier est toujours là ; décaler la suite quand c'est l'étape qui a pris du retard", () => {
    expect(page()).toMatch(/<button[^>]*>Modifier<\/button>/);
    expect(page()).not.toContain("Décaler la suite");
    expect(page({ etat: { code: "a_surveiller", besoin: true, geste: "decaler" }, phrase: { cle: "a_surveiller_bloquee", valeurs: { n: 3 } }, strategie: { ...ST, dateProposee: "2027-03-22" } })).toContain("Décaler la suite");
  });
  it("point d'arrêt atteint : continuer deux semaines", () => {
    const arret = { etat: { code: "arret_atteint", besoin: true, geste: "conclure" }, phrase: { cle: "arret_atteint", valeurs: { valeur: 1, seuil: 3, jour: "2027-01-20", mesure: "rendez_vous", unite: "" } }, strategie: { ...ST, arret: { ...ST.arret!, date: "2027-01-20" } } } as Partial<VueStrategie>;
    expect(page(arret)).toContain("Continuer deux semaines");
    expect(page({ ...arret, aujourdhui: "2027-03-01" })).not.toContain("Continuer deux semaines");
  });
  it("un temps choisi pour la première fois se lit bien dans ce qui a changé", () => {
    expect(page({ strategie: { ...ST, changements: [{ le: "2027-01-20", genre: "heures", avant: null, apres: "5" }] } })).toContain("temps par semaine choisi, 5 h");
  });
});
