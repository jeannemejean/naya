// Les phrases des écrans Projets et Stratégie, écrites pour de vrai dans les deux langues.
import { describe, expect, it } from "vitest";
import i18next from "i18next";
import { CODES_ETAT } from "@shared/strategie/etat";
import { CLES_PHRASE, type Phrase, type Tableau } from "@shared/strategie/vue";
import fr from "@/locales/fr";
import en from "@/locales/en";
import { avantLe, ceQueCaDonne, citer, dureeSemaine, texteFacon, libelleEtat, phraseEtat, phraseTete, quand, signeAvant, texteResultat, type Langue } from "./strategies-textes";

const i18n = i18next.createInstance();
await i18n.init({ lng: "fr", resources: { fr: { translation: fr }, en: { translation: en } }, fallbackLng: false, interpolation: { escapeValue: false } });
const T = { fr: i18n.getFixedT("fr") as any, en: i18n.getFixedT("en") as any };
const LANGUES: Langue[] = ["fr", "en"];
const tableau = (besoins: number, projets = 4): Tableau => ({ aujourdhui: "2027-01-22", besoins, projets: Array.from({ length: projets }, (_, i) => ({ id: i }) as any), enPause: [] });
const plat = (o: unknown): string[] => (typeof o === "string" ? [o] : o && typeof o === "object" ? Object.values(o).flatMap(plat) : []);

// Des valeurs plausibles pour chaque phrase : aucune ne doit laisser une accolade ou une clé à l'écran.
const VALEURS: Record<string, Phrase["valeurs"]> = {
  vacances: { jusquau: "2027-01-30" }, but_atteint: { valeur: 3, cible: 3 }, a_conclure_date: { echeance: "2027-01-20" },
  arret_atteint: { valeur: 0, seuil: 3, jour: "2027-01-21", mesure: "rendez_vous", unite: "" }, rattrapage: { n: 4, jusquau: "2027-01-28" }, a_surveiller: { n: 4 }, a_surveiller_partie: { n: 11, reste: 3 },
  a_surveiller_bloquee: { n: 2 }, a_surveiller_replacees: { n: 2, jusquau: "2027-01-28" }, sans_nouvelles: { n: 12, depuis: "2027-01-10" },
  prochaine: { titre: "Relancer les marques", jour: "2027-01-26", heure: "10:00" },
};

describe("une façon et un temps", () => {
  it("le complément se lit après « avec », sans le répéter ; la majuscule tombe dans une phrase, pas celle d'un sigle", () => {
    expect(texteFacon({ titre: "Écrire à des marques.", complement: "des messages courts" }, "fr")).toBe("Écrire à des marques, avec des messages courts");
    expect(texteFacon({ titre: "Écrire à des marques", complement: "avec une offre" }, "fr", true)).toBe("écrire à des marques, avec une offre");
    expect(texteFacon({ titre: "Write to brands", complement: "short, personal messages" }, "en")).toBe("Write to brands, with short, personal messages");
    expect(texteFacon({ titre: "Publier", complement: "sur LinkedIn" }, "fr")).toBe("Publier, sur LinkedIn");
    expect(texteFacon({ titre: "SEO chaque semaine", complement: "" }, "fr", true)).toBe("SEO chaque semaine");
  });
  it("des minutes par semaine, au quart d'heure", () => {
    expect([285, 390, 300, 40, 3].map((m) => dureeSemaine("fr", m))).toEqual(["4 h 45", "6 h 30", "5 h", "45 min", "15 min"]);
    expect(dureeSemaine("en", 390)).toBe("6 h 30 min");
  });
});

describe("phrase d'en-tête", () => {
  it("compte les projets qui attendent un geste, avec la date du jour", () => {
    expect(phraseTete(T.fr, "fr", tableau(2))).toBe("Vendredi 22 janvier : 2 projets ont besoin de toi.");
    expect(phraseTete(T.fr, "fr", tableau(1))).toBe("Vendredi 22 janvier : 1 projet a besoin de toi.");
    expect(phraseTete(T.fr, "fr", tableau(0))).toBe("Vendredi 22 janvier : tout avance.");
    expect(phraseTete(T.en, "en", tableau(2))).toBe("Friday 22 January: 2 projects need you.");
  });
  it("sans projet, elle n'annonce pas que tout avance", () => {
    expect(phraseTete(T.fr, "fr", tableau(0, 0))).toBe("Vendredi 22 janvier");
  });
});

describe("état et phrase de chaque projet", () => {
  it("chaque état a son nom, et chaque phrase se lit, dans les deux langues", () => {
    for (const l of LANGUES) {
      for (const code of CODES_ETAT) expect(libelleEtat(T[l], { code, besoin: false, geste: null, jours: 12 })).not.toMatch(/strategies\.|\{\{|undefined/);
      for (const cle of CLES_PHRASE) {
        const p = phraseEtat(T[l], l, "2027-01-22", { cle, valeurs: VALEURS[cle] ?? {} });
        expect(p, `${l} ${cle}`).not.toMatch(/strategies\.|\{\{|undefined|NaN|\d{4}-\d{2}/);
        expect(p, `${l} ${cle}`).toMatch(/[.?]$/);
      }
    }
  });
  it("dit le nombre juste, au singulier aussi", () => {
    const p = (cle: any, valeurs: any) => phraseEtat(T.fr, "fr", "2027-01-22", { cle, valeurs });
    expect(p("a_surveiller", { n: 4 })).toBe("4 tâches ont pris du retard.");
    expect(p("a_surveiller", { n: 1 })).toBe("1 tâche a pris du retard.");
    expect(p("sans_nouvelles", { n: 12, depuis: "2027-01-10" })).toBe("Rien n'a bougé depuis le 10 janvier.");
    expect(p("arret_atteint", VALEURS.arret_atteint)).toContain("au moins 3 rendez-vous");
    expect(libelleEtat(T.fr, { code: "sans_nouvelles", besoin: true, geste: "ouvrir", jours: 12 })).toBe("12 jours sans nouvelles");
  });
  it("la prochaine tâche se dit avec son jour, sans doubler le point", () => {
    const p = (jour: string, titre = "Trois essais avec des proches") => phraseEtat(T.fr, "fr", "2027-01-22", { cle: "prochaine", valeurs: { titre, jour } });
    expect(p("2027-01-26")).toBe("Mardi : Trois essais avec des proches.");
    expect(p("2027-01-22", "Écrire l'offre.")).toBe("Aujourd'hui : Écrire l'offre.");
    expect(p("2027-01-23")).toBe("Demain : Trois essais avec des proches.");
    expect(p("2027-02-08")).toBe("Lundi 8 février : Trois essais avec des proches.");
  });
  it("aucun mot interne à l'écran", () => {
    const interdits = {
      fr: /\b(jalons?|phases?|plans? à rebours|leviers?|moteurs?|pipelines?|KPIs?|provisoires?)\b/i,
      en: /\b(milestones?|phases?|backward plans?|levers?|engines?|pipelines?|KPIs?|provisional)\b/i,
    };
    expect(plat(fr.strategies).filter((x) => interdits.fr.test(x))).toEqual([]);
    expect(plat(en.strategies).filter((x) => interdits.en.test(x))).toEqual([]);
  });
});

describe("les chiffres", () => {
  const r = (o: object) => ({ valeur: 0, le: "2027-01-22", indisponible: null, part: 0, cible: 3, unite: "", mesure: "clients" as const, ...o }) as any;
  it("se lisent avec leur unité et leur cible", () => {
    expect(texteResultat(T.fr, "fr", r({}))).toBe("0 client sur 3");
    expect(texteResultat(T.fr, "fr", r({ valeur: 2 }))).toBe("2 clients sur 3");
    expect(texteResultat(T.fr, "fr", r({ valeur: 1240, cible: 2000, mesure: "abonnes:4", unite: "Instagram" })).replace(/\s/g, " ")).toBe("1 240 abonnés Instagram sur 2 000");
    expect(texteResultat(T.fr, "fr", r({ valeur: 6, cible: 20, mesure: "main", unite: "personnes" }))).toBe("6 personnes sur 20");
    expect(texteResultat(T.fr, "fr", r({ valeur: 6, cible: null }))).toBe("6 clients");
  });
  it("une source en panne le dit, jamais zéro", () => {
    expect(texteResultat(T.fr, "fr", r({ valeur: null, le: "2027-01-20", indisponible: "releve" }))).toBe("Chiffre indisponible depuis le 20 janvier");
    expect(texteResultat(T.fr, "fr", r({ valeur: null, le: null, indisponible: "agenda_non_relie" }))).toBe("Relie ton agenda pour suivre ce chiffre");
    expect(texteResultat(T.fr, "fr", r({ valeur: null, le: null, mesure: "main" }))).toBe("Pas encore de chiffre");
  });
  it("le signe le plus proche du résultat", () => {
    expect(signeAvant(T.fr, "fr", { cle: "rendez_vous", valeur: 2, attendu: null })).toBe("2 rendez-vous obtenus");
    expect(signeAvant(T.fr, "fr", { cle: "messages", valeur: 1, attendu: 15 })).toBe("1 message envoyé");
  });
  it("ce que ça donne : l'unité seule, pour une phrase", () => {
    expect(ceQueCaDonne(T.fr, "fr", "rendez_vous", "", 3)).toBe("3 rendez-vous");
    expect(ceQueCaDonne(T.fr, "fr", "main", "", 3)).toBe("3");
  });
});

describe("les jours", () => {
  it("un jour, un jour avec son heure, ou une semaine", () => {
    expect(quand(T.fr, "fr", "2027-01-22", { jour: "2027-01-25", heure: "10:00" })).toBe("lundi, 10 h");
    expect(quand(T.fr, "fr", "2027-01-22", { jour: "2027-01-25", heure: "14:30" })).toBe("lundi, 14 h 30");
    expect(quand(T.fr, "fr", "2027-01-22", { jour: "2027-02-08" })).toBe("lundi 8 février");
    expect(quand(T.fr, "fr", "2027-01-22", { semaine: "2027-02-08" })).toBe("semaine du 8 février");
    expect(quand(T.en, "en", "2027-01-22", { jour: "2027-01-25", heure: "14:30" })).toBe("Monday, 14:30");
    expect(quand(T.fr, "fr", "2027-01-22", {})).toBe("");
  });
  it("un nom se cite avec les guillemets de la langue", () => {
    expect(citer(T.fr, "Marques déco")).toBe("« Marques déco »");
    expect(citer(T.en, "Marques déco")).toBe("“Marques déco”");
  });
  it("l'année se dit seulement quand elle est loin : plus de six mois, dans une autre année", () => {
    expect(avantLe(T.fr, "fr", "2027-01-22", "2027-03-08")).toBe("Avant le 8 mars");
    expect(avantLe(T.fr, "fr", "2026-12-27", "2027-03-01")).toBe("Avant le 1er mars");
    expect(avantLe(T.fr, "fr", "2026-12-27", "2027-09-01")).toBe("Avant le 1er septembre 2027");
  });
});
