// La fiche dit dans quelle langue on écrit au prospect, pourquoi, et laisse la changer (23 déc. 2026).
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import fr from "@/locales/fr";
import en from "@/locales/en";
import { VueLangue } from "./LangueProspect";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr } }, fallbackLng: false, interpolation: { escapeValue: false } });
const html = (langue: any, enCours = false) => renderToStaticMarkup(
  <I18nextProvider i18n={i18n}><VueLangue langue={langue} enCours={enCours} onChoisir={() => {}} onReecrire={() => {}} /></I18nextProvider>,
);

describe("langue des messages sur la fiche", () => {
  it("dit la langue retenue et ce qui la fait retenir", () => {
    const h = html({ langue: "en", source: "pays", pays: "GB", autres: [] });
    expect(h).toContain("son pays (GB)");
    expect(h).toMatch(/aria-pressed="true"[^>]*>Anglais/);
    expect(h).toMatch(/aria-pressed="false"[^>]*>Français/);
    expect(h).not.toContain("Les réécrire");
  });
  it("signale les messages à venir dans l'autre langue et propose de les réécrire", () => {
    const h = html({ langue: "en", source: "choix", autres: [11, 12] });
    expect(h).toContain("2 messages à venir sont encore en français.");
    expect(h).toContain("Les réécrire en anglais");
  });
  it("langue inconnue : aucune n'est choisie", () => {
    const h = html({ langue: null, source: null, autres: [] });
    expect(h).not.toContain('aria-pressed="true"');
    expect(h).toContain("à choisir");
  });
  it("pendant l'enregistrement, les boutons sont bloqués", () => {
    expect(html({ langue: "fr", source: "campagne", autres: [] }, true).match(/disabled=""/g)).toHaveLength(2);
  });
  it("les textes existent dans les deux langues de l'interface", () => {
    const cles = (o: any, p = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [p + k] : cles(v, `${p}${k}.`)));
    expect(cles(en.outreach.suivi.langue).sort()).toEqual(cles(fr.outreach.suivi.langue).sort());
  });
});
