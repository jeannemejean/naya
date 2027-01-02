// Les mots de l'écran : une phrase vraie par personne, la même partout, et les anciens liens qui
// continuent d'arriver au bon endroit.
import { describe, expect, it } from "vitest";
import i18next from "i18next";
import fr from "@/locales/fr";
import en from "@/locales/en";
import type { MotifFil, PersonneARelire, PersonneFil } from "@shared/fil-prospection";
import {
  aFaire, contact, datesDeDepart, demandeDepuisRecherche, jourPasse, jourPrevu, ligne, phrase, prochainARelire, quiAttend, urlCampagne,
} from "./fil-affichage";

const i18n = i18next.createInstance();
await i18n.init({ lng: "fr", resources: { fr: { translation: fr }, en: { translation: en } }, fallbackLng: false, interpolation: { escapeValue: false } });
const t = i18n.getFixedT("fr"), tEn = i18n.getFixedT("en");
const MAINTENANT = new Date("2027-01-02T10:00:00Z");

const p = (motif: MotifFil, o: Partial<PersonneFil> = {}): PersonneFil => ({
  id: 1, nom: "Alba Ferry", poste: "Founder", entreprise: "Ferry", campagneId: 15, etape: "a_toi", motif, canal: null, le: null,
  email: null, emailCherche: true, linkedin: true, valide: false, raison: null, avis: null, ...o,
});
const dit = (x: PersonneFil) => ligne(t, "fr", x, MAINTENANT);
const fiche = (x: PersonneFil) => phrase(t, "fr", x, MAINTENANT);

describe("LinkedIn et l'adresse e-mail (demande de Jeanne)", () => {
  it("à relire : LinkedIn, puis l'adresse ou « introuvable »", () => {
    expect(dit(p("relire", { email: "alba@ferry.co" }))).toBe("LinkedIn · alba@ferry.co");
    expect(dit(p("relire"))).toBe("LinkedIn · adresse e-mail introuvable");
  });
  it("« introuvable » ne s'écrit que si Naya a cherché", () => {
    expect(contact(t, p("relire", { emailCherche: false }))).toBe("LinkedIn");
  });
  it("sans LinkedIn, l'adresse seule ; sans rien, on le dit", () => {
    expect(contact(t, p("relire", { linkedin: false, email: "a@b.co" }))).toBe("a@b.co");
    expect(contact(t, p("relire", { linkedin: false }))).toBe("Ni profil LinkedIn, ni adresse e-mail");
  });
  it("déjà validé au téléphone : c'est l'envoi qui reste", () => {
    expect(dit(p("relire", { valide: true, email: "a@b.co" }))).toBe("LinkedIn · a@b.co · déjà validé, reste à programmer");
  });
});

describe("une phrase par personne", () => {
  const TOUS: MotifFil[] = ["profil", "recherche_email", "redaction", "reponse", "linkedin", "relire", "trier", "programme", "envoye", "invitation", "pause", "conversation", "ecarte", "jamais_joint", "sans_reponse", "signe", "desinscrit"];
  it("chaque situation a ses mots, en français et en anglais, avec ou sans date", () => {
    for (const m of TOUS) for (const le of [null, "2027-01-04T08:00:00Z"]) for (const [f, l] of [[t, "fr"], [tEn, "en"]] as const) {
      const x = p(m, { le, canal: le ? "linkedin" : null });
      for (const s of [ligne(f, l, x, MAINTENANT), phrase(f, l, x, MAINTENANT)]) {
        expect(s, `${m} ${l}`).toBeTruthy();
        expect(s, `${m} ${l}`).not.toMatch(/prospectionFil|\{\{|undefined|null/);
      }
    }
  });
  it("programmé : le canal et le jour", () => {
    expect(dit(p("programme", { canal: "email", le: "2027-01-04T08:00:00Z" }))).toBe("E-mail prévu lundi 4 janvier");
    expect(dit(p("programme", { canal: "linkedin", le: "2027-01-04T08:00:00Z" }))).toBe("Invitation LinkedIn prévue lundi 4 janvier");
    // Déjà dans ses relations : un message part, il n'y a personne à inviter.
    expect(dit(p("programme", { canal: "linkedin", connecte: true, le: "2027-01-04T08:00:00Z" }))).toBe("Message LinkedIn prévu lundi 4 janvier");
    expect(fiche(p("programme", { canal: "email", le: "2027-01-04T08:00:00Z" }))).toBe("Son e-mail part lundi 4 janvier. Rien à faire d'ici là.");
  });
  it("heure déjà passée : le départ est imminent, pas « prévu » dans le passé", () => {
    expect(fiche(p("programme", { canal: "email", le: "2027-01-02T08:00:00Z" }))).toBe("Son e-mail part au prochain créneau. Rien à faire d'ici là.");
  });
  it("jamais joint n'est pas un refus : on ne dit jamais « pas de réponse »", () => {
    expect(fiche(p("jamais_joint"))).toBe("Aucun message ne lui est arrivé.");
    expect(fiche(p("jamais_joint"))).not.toMatch(/répon/);
  });
  it("sans réponse : la date du dernier message, l'année si c'est loin", () => {
    expect(dit(p("sans_reponse", { le: "2026-12-14T09:00:00Z" }))).toBe("Tout est parti, sans réponse. Dernier message le 14 décembre.");
    expect(jourPasse("fr", "2026-03-01T09:00:00Z", MAINTENANT)).toBe("1er mars 2026");
  });
  it("à trier : ce que Naya en pense, sinon une phrase simple", () => {
    expect(dit(p("trier", { raison: "Marque de mode à Londres." }))).toBe("Marque de mode à Londres.");
    expect(dit(p("trier"))).toBe("Naya n'a rien trouvé de précis à lui dire.");
  });
  it("écartée par une règle : la règle se dit en clair, jamais son code", () => {
    expect(dit(p("ecarte", { raison: "deja_en_relation" }))).toBe("Déjà dans tes relations LinkedIn.");
    expect(dit(p("ecarte", { raison: "un_code_neuf" }))).toBe("Aucun message ne part.");
  });
  it("le jour est celui de Paris, même tard le soir", () => {
    expect(jourPrevu("fr", "2027-01-03T23:30:00Z", MAINTENANT)).toBe("lundi 4 janvier");
    expect(jourPrevu("en", "2027-01-04T09:00:00Z", MAINTENANT)).toBe("Monday 4 January");
  });
});

describe("ce qui attend, campagne par campagne", () => {
  const c = { prepare: 232, a_toi: 20, en_route: 3, termine: 4, reponse: 1, linkedin: 0, relire: 14, trier: 5 };
  it("les mêmes mots que les étapes", () => {
    expect(aFaire(t, c)).toBe("1 réponse, 14 à relire, 5 à trier");
    expect(quiAttend(t, c)).toBe("3 en route · Naya en prépare 232");
  });
  it("rien à faire, personne en route", () => {
    const zero = { prepare: 0, a_toi: 0, en_route: 0, termine: 8, reponse: 0, linkedin: 0, relire: 0, trier: 0 };
    expect(aFaire(t, zero)).toBe("");
    expect(quiAttend(t, zero)).toBe("Personne en route");
  });
});

describe("les liens", () => {
  it("les anciens liens tombent à la bonne étape", () => {
    expect(demandeDepuisRecherche("?onglet=prospects&filtre=a_valider")).toMatchObject({ etape: "a_toi", vue: null });
    expect(demandeDepuisRecherche("?onglet=prospects&filtre=prets").etape).toBe("a_toi");
    expect(demandeDepuisRecherche("?filtre=en_preparation").etape).toBe("prepare");
    expect(demandeDepuisRecherche("?filtre=en_cours").etape).toBe("en_route");
    expect(demandeDepuisRecherche("?onglet=prospects&filtre=termines").etape).toBe("termine");
    expect(demandeDepuisRecherche("?filtre=nimporte").etape).toBe("a_toi");
    expect(demandeDepuisRecherche("?onglet=sequence")).toMatchObject({ vue: "reglages", section: "messages" });
    expect(demandeDepuisRecherche("?onglet=results")).toMatchObject({ vue: "reglages", section: "resultats" });
    expect(demandeDepuisRecherche("?onglet=preview")).toMatchObject({ etape: "a_toi", vue: null });
  });
  it("une personne demandée par la recherche, ou les marques d'un salon", () => {
    expect(demandeDepuisRecherche("?ids=12").ids).toEqual([12]);
    expect(demandeDepuisRecherche("?onglet=prospects&ids=4,,a,2").ids).toEqual([4, 2]);
    expect(demandeDepuisRecherche("").ids).toEqual([]);
  });
  it("les liens neufs se relisent tels qu'ils ont été écrits", () => {
    const u = (o: Parameters<typeof urlCampagne>[1]) => demandeDepuisRecherche(urlCampagne(15, o).split("?")[1] ?? "");
    expect(urlCampagne(15)).toBe("/outreach/campaigns/15");
    expect(u({ etape: "termine" }).etape).toBe("termine");
    expect(u({ vue: "relire", personne: 7 })).toMatchObject({ vue: "relire", personne: 7 });
    expect(u({ vue: "trier" }).vue).toBe("trier");
  });
});

describe("relire, l'une après l'autre", () => {
  const r = (id: number, o: Partial<PersonneARelire> = {}) => ({ id, reprise: false, ...o }) as PersonneARelire;
  it("chacune a sa date ; une suite arrêtée n'en prend pas", () => {
    const dates = datesDeDepart([r(1), r(2, { reprise: true }), r(3), r(4)], { parJour: 2, creneaux: ["lundi", "mardi"] });
    expect([1, 2, 3, 4].map((id) => dates.get(id))).toEqual(["lundi", null, "mardi", undefined]);
  });
  it("« Plus tard » passe à la suivante et revient au début après la dernière", () => {
    const liste = [r(1), r(2), r(3)];
    expect(prochainARelire(liste, 1)).toBe(2);
    expect(prochainARelire(liste, 3)).toBe(1);
    expect(prochainARelire([r(1)], 1)).toBe(1);
    expect(prochainARelire([], 1)).toBeNull();
  });
});
