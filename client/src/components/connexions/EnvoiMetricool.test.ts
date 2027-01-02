import i18next from "i18next";
import { describe, expect, it } from "vitest";
import fr from "@/locales/fr";
import en from "@/locales/en";
import { annonceRenvoi } from "./EnvoiMetricool";

const i18n = i18next.createInstance();
await i18n.init({ resources: { fr: { translation: fr }, en: { translation: en } }, fallbackLng: false, interpolation: { escapeValue: false } });
const dit = (langue: "fr" | "en", r: Parameters<typeof annonceRenvoi>[0]) => annonceRenvoi(r, i18n.getFixedT(langue) as any);

describe("ce que dit l'écran quand Metricool a déjà publié le post (« Modifier », « Valider »)", () => {
  it("la raison, dans les deux langues, jamais « l'opération n'a pas abouti »", () => {
    expect(i18n.getFixedT("fr")("atelier.erreurs.publiee_par_metricool")).toContain("Metricool a publié ce post, ou le publie en ce moment");
    expect(i18n.getFixedT("en")("atelier.erreurs.publiee_par_metricool")).toContain("Metricool has published this post, or is publishing it right now");
  });
});

describe("ce que dit l'écran après « Renvoyer »", () => {
  it("renvoyé : comme avant", () => {
    expect(dit("fr", { envoi: "programme" })).toEqual({ title: "Renvoyé à Metricool" });
  });

  it("déjà en ligne : rien n'est reparti, et ce n'est pas une erreur", () => {
    const r = { envoi: "deja_publie", le: "2026-12-28T16:00:00.000Z", ancienneVersion: false };
    const a = dit("fr", r);
    expect(a.title).toBe("Déjà en ligne : rien n'a été renvoyé");
    expect(a.description).toContain("Metricool a publié ce post, ou le publie en ce moment.");
    expect(a.description).not.toContain("correction");
    expect(a.variant).toBeUndefined();
    expect(dit("en", r).title).toBe("Already online: nothing was sent again");
  });

  it("l'ancien texte est en ligne : la correction n'y est pas, c'est dit", () => {
    const r = { envoi: "deja_publie", le: "2026-12-28T16:00:00.000Z", ancienneVersion: true };
    expect(dit("fr", r).description).toContain("Ta dernière correction n'y est pas");
    expect(dit("en", r).description).toContain("Your last correction isn't in it");
  });

  it("rien renvoyé : la raison, dans la langue de l'écran", () => {
    for (const raison of ["enCours", "nonRelie", "illisible", "refuse"]) {
      const r = { envoi: "echec", raison, message: "phrase du serveur" };
      for (const [langue, titre] of [["fr", "Rien n'a été renvoyé"], ["en", "Nothing was sent again"]] as const) {
        const a = dit(langue, r);
        expect(a).toMatchObject({ title: titre, variant: "destructive" });
        expect(a.description).not.toMatch(/phrase du serveur|atelier\./);
      }
      expect(dit("fr", r).description).not.toBe(dit("en", r).description);
    }
  });

  it("une raison que l'écran ne connaît pas, ou un refus de Metricool : la phrase du serveur", () => {
    expect(dit("en", { envoi: "echec", raison: "nouvelle", message: "phrase du serveur" }).description).toBe("phrase du serveur");
    expect(dit("fr", { envoi: "echec", message: "Metricool a répondu 400" }))
      .toEqual({ title: "Pas parti dans Metricool", description: "Metricool a répondu 400", variant: "destructive" });
  });
});
