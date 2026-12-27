import { describe, expect, it } from "vitest";
import i18next from "i18next";
import type { Brouillon } from "@shared/strategie/types";
import type { MesureProposee } from "@shared/strategie/vue";
import fr from "@/locales/fr";
import en from "@/locales/en";
import { arretEnArrivant, changerMesure, choixDe, corpsEnPartant, corpsPatch, fusionner, manqueA, phraseResume, phraseRythme, premieresReponses } from "./poser-logique";

const i18n = i18next.createInstance();
await i18n.init({ lng: "fr", resources: { fr: { translation: fr }, en: { translation: en } }, fallbackLng: false, interpolation: { escapeValue: false } });
const T = { fr: i18n.getFixedT("fr") as any, en: i18n.getFixedT("en") as any };
const AUJ = "2027-01-22";
const MESURES: MesureProposee[] = [
  { mesure: "clients", unite: "", valeur: 5, parSemaine: null, conseillee: true }, { mesure: "abonnes:12", unite: "Instagram", valeur: 1240, parSemaine: 12, conseillee: false }, { mesure: "main", unite: "", valeur: null, parSemaine: null, conseillee: false },
];
const b = (o: Partial<Brouillon> = {}): Brouillon => ({
  etape: 1, goalId: 9, but: "Signer des marques", mesure: "clients", unite: "", depart: null, cible: 3, echeance: "2027-05-10",
  facons: [{ titre: "Écrire à des marques", complement: "avec une offre facile à accepter", source: "methode", noeuds: null }], choix: 0, idee: "", heures: 5, plan: null, retirees: [], arret: { date: "2027-03-17", mesure: "clients", seuil: 1 }, attente: [], ...o,
});
const plat = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");

describe("phraseResume", () => {
  const lire = (l: "fr" | "en", o: Partial<Brouillon>) => plat(phraseResume(T[l], l, AUJ, b(o)));
  it("grandit avec les trois étapes, en français", () => {
    expect(lire("fr", { etape: 1 })).toBe("Atteindre 3 clients avant le 10 mai.");
    expect(lire("fr", { etape: 2 })).toBe("Atteindre 3 clients avant le 10 mai. Comment : écrire à des marques, avec une offre facile à accepter. 5 h par semaine.");
    expect(lire("fr", { etape: 3 })).toBe("Atteindre 3 clients avant le 10 mai. Comment : écrire à des marques, avec une offre facile à accepter. 5 h par semaine. Point d'arrêt le 17 mars : au moins 1 client.");
  });
  it("et en anglais", () => {
    expect(lire("en", { etape: 1 })).toBe("Reach 3 clients by 10 May.");
    expect(lire("en", { etape: 3, choix: "toi", idee: "SEO every week" })).toBe("Reach 3 clients by 10 May. How: SEO every week. 5 h a week. Checkpoint on 17 March: at least 1 client.");
  });
  it("tant qu'il manque le nombre ou la date, elle ne ment pas", () => {
    expect(lire("fr", { cible: null })).toBe("Dis combien, et pour quand : la phrase s'écrit ici.");
    expect(lire("fr", { echeance: null })).toBe("Atteindre 3 clients.");
    expect(lire("fr", { etape: 3, arret: null, choix: null, heures: null })).toBe("Atteindre 3 clients avant le 10 mai.");
    expect(lire("fr", { etape: 3, arret: { date: "2027-03-17", mesure: "clients", seuil: 0 }, choix: null, heures: null })).toBe("Atteindre 3 clients avant le 10 mai.");
  });
});

describe("manqueA", () => {
  const m = (o: Partial<Brouillon>) => manqueA(b(o), { aujourdhui: AUJ, mesures: MESURES });
  it("étape 1 : but, mesure, unité, nombre, date", () => {
    expect(m({})).toBeNull();
    expect(m({ but: "  " })).toBe("but_vide");
    expect(m({ cible: 0 })).toBe("cible_manque");
    expect(m({ echeance: "2027-01-20" })).toBe("date_passee");
    expect(m({ mesure: "main", unite: " " })).toBe("unite_manque");
    expect(m({ mesure: "abonnes:12", unite: "Instagram", cible: 1200 })).toBe("cible_atteinte");
    expect(m({ mesure: "main", unite: "ventes", depart: 4, cible: 4 })).toBe("cible_atteinte");
  });
  it("étape 2 : une façon ; étape 3 : un point d'arrêt possible, ou aucun", () => {
    expect(m({ etape: 2, choix: null })).toBe("facon_manque");
    expect(m({ etape: 2, choix: "toi", idee: " " })).toBe("facon_manque");
    expect(m({ etape: 2, choix: "toi", idee: "Tourner" })).toBeNull();
    expect(m({ etape: 3, arret: { date: "2027-06-01", mesure: "clients", seuil: 1 } })).toBe("arret_date");
    expect(m({ etape: 3, arret: null })).toBeNull();
    expect(m({ etape: 3, arret: { date: "2027-03-17", mesure: "clients", seuil: 0 } })).toBeNull();
  });
});

describe("arretEnArrivant", () => {
  const a = (o: Partial<Brouillon>) => arretEnArrivant(b({ etape: 3, ...o }), { aujourdhui: AUJ, mesures: MESURES });
  it("proposé la première fois, recalculé quand il ne tient plus, laissé tel quel sinon", () => {
    expect(a({ arret: null })).toMatchObject({ mesure: "clients", seuil: 1 });
    expect(a({ arret: { date: "2027-08-01", mesure: "clients", seuil: 1 } })!.date < "2027-05-10").toBe(true);
    expect(a({ arret: { date: "2027-03-17", mesure: "clients", seuil: 1 } })).toBeNull();
  });
  it("un nombre effacé exprès ne revient pas, même si la date change", () => {
    expect(a({ arret: { date: "2027-03-17", mesure: "clients", seuil: 0 } })).toBeNull();
    expect(a({ arret: { date: "2027-08-01", mesure: "clients", seuil: 0 } })).toMatchObject({ seuil: 0 });
  });
});

it("le but réécrit : la façon choisie pour l'ancien ne compte plus, sauf la sienne", () => {
  const facons = [{ titre: "Écrire", complement: "", source: "naya" as const, noeuds: null }], ctx = { aujourdhui: AUJ, mesures: MESURES };
  expect(manqueA(b({ etape: 2, facons, choix: 0, faconsPour: "Autre|clients|" }), ctx)).toBe("facon_manque");
  expect(manqueA(b({ etape: 2, facons, choix: "toi", idee: "Tourner", faconsPour: "Autre|clients|" }), ctx)).toBeNull();
});

describe("les réponses", () => {
  it("changer de mesure vide le nombre et le point d'arrêt ; écrire son unité, non", () => {
    expect(changerMesure(b(), { mesure: "abonnes:12", unite: "Instagram" })).toMatchObject({ mesure: "abonnes:12", unite: "Instagram", cible: null, depart: null, arret: null });
    expect(changerMesure(b({ mesure: "abonnes:12", unite: "Instagram" }), choixDe(MESURES[2], { mesure: "abonnes:12", unite: "Instagram" }))).toMatchObject({ mesure: "main", unite: "" });
    expect(choixDe(MESURES[2], { mesure: "main", unite: "ventes" })).toEqual({ mesure: "main", unite: "ventes" });
    expect(changerMesure(b({ mesure: "main", unite: "ven" }), { mesure: "main", unite: "vent" })).toEqual({ unite: "vent" });
  });
  it("à l'ouverture, la mesure conseillée est déjà choisie", () => {
    expect(premieresReponses(b({ mesure: null, cible: null }), MESURES)).toMatchObject({ mesure: "clients", unite: "" });
    expect(premieresReponses(b({ mesure: "main", unite: "ventes" }), MESURES)).toMatchObject({ mesure: "main", unite: "ventes" });
  });
  it("n'envoie que ce qui a changé, jamais ce que le serveur prépare", () => {
    expect(corpsPatch(b(), b())).toEqual({});
    // Ouvrir la page puis partir : la mesure choisie d'avance n'est pas une réponse de la personne.
    const vide = b({ mesure: null, cible: null }), ouvert = premieresReponses(vide, MESURES);
    expect(corpsEnPartant(vide, ouvert, false)).toEqual({});
    expect(corpsEnPartant(vide, { ...ouvert, but: "Signer" }, true)).toMatchObject({ mesure: "clients", but: "Signer" });
    expect(corpsPatch(b(), b({ cible: 4, attente: [], facons: [], faconsPour: "x", plan: {} }))).toEqual({ cible: 4 });
    expect(corpsPatch(b(), b({ arret: null, retirees: ["a"] }))).toEqual({ arret: null, retirees: ["a"] });
  });
  it("une réponse donnée pendant l'attente n'est pas écrasée par celle du serveur", () => {
    const base = b({ choix: null, heures: null }), local = b({ choix: "toi", idee: "Tourner", heures: null });
    const recu = b({ choix: 0, heures: 8, facons: [{ titre: "Aller voir", complement: "", source: "naya", noeuds: null }] });
    expect(fusionner(local, base, recu)).toMatchObject({ choix: "toi", idee: "Tourner", heures: 8, facons: [{ titre: "Aller voir" }] });
  });
});

describe("phraseRythme", () => {
  const r = (l: "fr" | "en", o: Partial<Brouillon>) => { const x = phraseRythme(T[l], l, b(o), { aujourdhui: AUJ, mesures: MESURES }); return x && plat(x); };
  it("par semaine, avec le rythme actuel quand il est connu", () => {
    expect(r("fr", { mesure: "abonnes:12", unite: "Instagram", cible: 2000 })).toBe("Il en faut environ 50 par semaine. En ce moment, environ 12.");
    expect(r("en", { mesure: "abonnes:12", unite: "Instagram", cible: 2000 })).toBe("That's about 50 a week. Right now, about 12.");
  });
  it("moins d'un par semaine se dit en semaines", () => { expect(r("fr", {})).toBe("Il en faut environ 1 toutes les 5 semaines."); });
  it("rien à dire sans nombre, sans date, ou quand le chiffre du jour est inconnu", () => {
    expect(r("fr", { cible: null })).toBeNull(); expect(r("fr", { echeance: "2027-01-20" })).toBeNull(); expect(r("fr", { cible: 0 })).toBeNull();
    expect(phraseRythme(T.fr, "fr", b({ mesure: "abonnes:12", cible: 2000 }), { aujourdhui: AUJ, mesures: [{ ...MESURES[1], valeur: null }] })).toBeNull();
  });
});
