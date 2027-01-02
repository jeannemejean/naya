import i18next from "i18next";
import { describe, expect, it } from "vitest";
import fr from "@/locales/fr";
import en from "@/locales/en";
import { cleRefusModification } from "./refus-modification";

const i18n = i18next.createInstance();
await i18n.init({ resources: { fr: { translation: fr }, en: { translation: en } }, fallbackLng: false, interpolation: { escapeValue: false } });
const texte = (langue: string, message: string) => i18n.getFixedT(langue)(cleRefusModification(message));

describe("modifier un post dans le calendrier : le refus dit sa raison", () => {
  it("Metricool l'a publié : c'est dit, dans les deux langues", () => {
    expect(texte("fr", "publiee_par_metricool")).toContain("Metricool a publié ce post, ou le publie en ce moment");
    expect(texte("en", "publiee_par_metricool")).toContain("Metricool has published this post, or is publishing it right now");
  });
  it("publié ou en train de partir par Naya : sa date ne change plus", () => {
    expect(texte("fr", "post_deja_publie_ou_en_cours")).toContain("sa date ne change plus");
  });
  it("toute autre erreur : le texte général", () => {
    expect(cleRefusModification("update_failed")).toBe("contentCalendar.failedToUpdate");
  });
});
