import { describe, it, expect } from "vitest";
import {
  DEFAULT_LANGUAGE,
  ecritDansUneAutreLangue,
  normalizeLanguage,
  resolveLanguage,
  languageDirective,
  langueDeCampagne,
  exceptionDeLangue,
} from "./language";

describe("normalizeLanguage", () => {
  it("accepte les deux langues supportées", () => {
    expect(normalizeLanguage("fr")).toBe("fr");
    expect(normalizeLanguage("en")).toBe("en");
  });

  it("rejette tout le reste", () => {
    expect(normalizeLanguage("de")).toBeNull();
    expect(normalizeLanguage("")).toBeNull();
    expect(normalizeLanguage(null)).toBeNull();
    expect(normalizeLanguage(undefined)).toBeNull();
    expect(normalizeLanguage(42)).toBeNull();
    expect(normalizeLanguage("FR")).toBeNull(); // pas de tolérance à la casse : la base écrit en minuscules
  });
});

describe("resolveLanguage", () => {
  it("le compte l'emporte sur le cache local", () => {
    expect(resolveLanguage({ account: "en", cached: "fr" })).toBe("en");
    expect(resolveLanguage({ account: "fr", cached: "en" })).toBe("fr");
  });

  it("retombe sur le cache quand le compte est absent", () => {
    expect(resolveLanguage({ cached: "en" })).toBe("en");
    expect(resolveLanguage({ account: null, cached: "en" })).toBe("en");
  });

  it("retombe sur le français quand rien n'est exploitable", () => {
    expect(resolveLanguage({})).toBe("fr");
    expect(resolveLanguage({ account: null, cached: null })).toBe("fr");
    expect(resolveLanguage({ account: "de", cached: "es" })).toBe("fr");
  });

  it("ignore une valeur de compte invalide et utilise le cache", () => {
    expect(resolveLanguage({ account: "de", cached: "en" })).toBe("en");
  });

  it("le défaut est le français", () => {
    expect(DEFAULT_LANGUAGE).toBe("fr");
  });
});

describe("languageDirective", () => {
  it("demande l'anglais, et ne mentionne jamais le français comme langue de sortie", () => {
    // LE bug. `naya-voice.ts` portait « Ne jamais répondre en anglais, quelle que soit la
    // langue du prompt système », ce qui ordonnait au modèle d'ignorer la préférence de
    // l'utilisateur. Un compte en anglais recevait du français, toujours.
    const d = languageDirective("en");

    expect(d).toMatch(/English/i);
    expect(d).not.toMatch(/\bFrench\b/i);
    expect(d).not.toMatch(/\bfrançais\b/i);
  });

  it("demande le français, et ne mentionne jamais l'anglais comme langue de sortie", () => {
    const d = languageDirective("fr");

    expect(d).toMatch(/français/i);
    expect(d).not.toMatch(/\banglais\b/i);
    expect(d).not.toMatch(/\bEnglish\b/i);
  });

  it("produit deux directives réellement différentes", () => {
    // Bug visé : une directive constante qui ignorerait son paramètre.
    expect(languageDirective("fr")).not.toBe(languageDirective("en"));
  });

  it("couvre les titres de tâches, qui sont le cas rapporté", () => {
    for (const lang of ["fr", "en"] as const) {
      expect(languageDirective(lang)).toMatch(/task titles|titres de tâches/i);
    }
  });

  it("n'est jamais vide", () => {
    for (const lang of ["fr", "en"] as const) {
      expect(languageDirective(lang).trim().length).toBeGreaterThan(20);
    }
  });
});


describe("ecritDansUneAutreLangue — garde de sortie (6 octobre 2026)", () => {
  // Les titres exacts reçus par un compte en français.
  it("repère les tâches anglaises reçues par un compte français", () => {
    expect(ecritDansUneAutreLangue("Send the 3 personalized DMs (based on outreach template) + document responses", "fr")).toBe(true);
    expect(ecritDansUneAutreLangue("Set a 5-minute daily ritual: respond to comments and share one Stories moment from your week", "fr")).toBe(true);
  });

  it("laisse passer le français, y compris avec des anglicismes", () => {
    expect(ecritDansUneAutreLangue("Photographier 3 détails de ton environnement créatif + annoter chacun avec une observation", "fr")).toBe(false);
    expect(ecritDansUneAutreLangue("Rédiger le carrousel LinkedIn sur ton offre", "fr")).toBe(false);
    expect(ecritDansUneAutreLangue("Envoyer les DMs d'outreach préparés", "fr")).toBe(false);
  });

  it("ne déclenche rien sur un nom propre ou un titre court", () => {
    expect(ecritDansUneAutreLangue("Ostéopathes Mr Darcy", "fr")).toBe(false);
    expect(ecritDansUneAutreLangue("", "fr")).toBe(false);
    expect(ecritDansUneAutreLangue("LinkedIn", "fr")).toBe(false);
  });

  it("marche dans l'autre sens pour un compte anglais", () => {
    expect(ecritDansUneAutreLangue("Envoyer les 3 messages à tes prospects de la semaine", "en")).toBe(true);
    expect(ecritDansUneAutreLangue("Send the 3 messages to your prospects", "en")).toBe(false);
  });
});

describe("ecritDansUneAutreLangue — titres courts (8-9 octobre 2026)", () => {
  // Titres réels reçus par un compte en français, passés sous le radar de l'ancien détecteur
  // (il fallait deux mots outils anglais ; ces titres n'en ont qu'un, ou aucun).
  const ANGLAIS_REELS = [
    "Draft DM outreach template targeting 3 indie mode/beauty founders on Instagram",
    "Send the 3 personalized DMs (based on outreach template) + document responses",
    "Draft 3-part carousel: 'What changed when we stopped making content…'",
    "Create Reel script: '3 signs your brand universe isn't working'",
    "Identify 3 mode/beauty/lifestyle founders or CMOs…",
    "Write LinkedIn post about the Q4 launch",
    "Review client brief",
    "Publish the case study",
    "Share one moment from your week with the community",
  ];

  it.each(ANGLAIS_REELS)("repère « %s » pour un compte français", (titre) => {
    expect(ecritDansUneAutreLangue(titre, "fr")).toBe(true);
  });

  const FRANCAIS = [
    "Rédiger une note 'Brain' : ce que la marque refuse",
    "Définir ta signature visuelle pour la rentrée",
    "Préparer le post LinkedIn de jeudi",
    "Relire le carrousel « What changed when we stopped making content »",
    "Relire le carrousel 'Why your brand isn't working'",
    "Tourner le reel coulisses de l'atelier",
    "Répondre aux DM de la semaine",
    "Brief Canva pour le shooting",
    "Point mensuel avec Mr Darcy",
    "Faire le review du site avec Paul",
    "Envoyer le devis à Encore Merci",
    "Valider les messages préparés",
    "Ostéopathes Mr Darcy",
    "Newsletter",
    "Post LinkedIn",
    "Brainstorm offre Q4",
    "Plan média Q4",
    "Design landing Encore Merci",
  ];

  it.each(FRANCAIS)("ne signale pas « %s » (français, anglicismes compris)", (titre) => {
    expect(ecritDansUneAutreLangue(titre, "fr")).toBe(false);
  });

  it("un compte anglais ne voit pas ses titres courts signalés", () => {
    expect(ecritDansUneAutreLangue("Draft DM outreach template targeting 3 founders", "en")).toBe(false);
    expect(ecritDansUneAutreLangue("Café meetup with Paul", "en")).toBe(false);
  });
});

// 21 déc. 2026 : la campagne « January trade shows (UK brands) », réglée en anglais, recevait
// ses messages en français : la langue de travail du compte l'emportait sur celle de la campagne.
describe("langue imposée par une campagne de prospection", () => {
  it("lit la langue réglée sur la campagne", () => {
    expect(langueDeCampagne({ langue: "en" })).toBe("en");
    expect(langueDeCampagne({ langue: "fr" })).toBe("fr");
  });

  it("une campagne sans langue n'impose rien", () => {
    expect(langueDeCampagne({ langue: null })).toBeNull();
    expect(langueDeCampagne({})).toBeNull();
    expect(langueDeCampagne(null)).toBeNull();
    expect(langueDeCampagne({ langue: "de" })).toBeNull();
  });

  it("l'exception anglaise est écrite en anglais et passe avant la langue de travail", () => {
    const e = exceptionDeLangue("en");
    expect(e).toMatch(/in English/);
    expect(e).toMatch(/overrides the working language/);
    expect(e).not.toMatch(/français/);
  });

  it("l'exception française est écrite en français", () => {
    const e = exceptionDeLangue("fr");
    expect(e).toMatch(/en français/);
    expect(e).toMatch(/l'emporte sur la langue de travail/);
  });
});
