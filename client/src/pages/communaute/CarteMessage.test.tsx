import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import fr from "@/locales/fr";
import { LienFiche } from "./CarteMessage";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr } }, fallbackLng: false, interpolation: { escapeValue: false } });
const html = (x: React.ReactElement) => renderToStaticMarkup(<I18nextProvider i18n={i18n}><Router ssrPath="/">{x}</Router></I18nextProvider>);

describe("Communauté : déjà prospect", () => {
  it("un vrai lien vers la fiche, assez grand pour le doigt", () => {
    const h = html(<LienFiche leadId={88} />);
    expect(h).toContain('href="/outreach?lead=88"');
    expect(h).toContain("Voir sa fiche");
    expect(h).toContain("min-h-[44px]");
  });
});
