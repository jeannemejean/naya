import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import fr from "@/locales/fr";
import SuiteRevue from "./SuiteRevue";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr } }, fallbackLng: false, interpolation: { escapeValue: false } });
const html = (x: React.ReactElement) => renderToStaticMarkup(<I18nextProvider i18n={i18n}><Router ssrPath="/">{x}</Router></I18nextProvider>);

describe("après la revue", () => {
  it("un lien par campagne où l'envoi reste à lancer", () => {
    const h = html(<SuiteRevue bilan={{ retenus: 2, ecartes: 0, aRelire: 0, campagnes: [{ id: 6, nom: "Saisons" }, { id: 7, nom: "Autre" }] }} />);
    expect(h).toContain('href="/outreach/campaigns/6"');
    expect(h).toContain('href="/outreach/campaigns/7"');
    expect(h).toContain("Ouvrir la campagne « Saisons »");
    expect(h).toContain("Rien n'est parti".replace("'", "&#x27;"));
  });
  it("tout le monde écarté : aucun lien", () => {
    expect(html(<SuiteRevue bilan={{ retenus: 0, ecartes: 3, aRelire: 0, campagnes: [] }} />)).not.toContain("href");
  });
});
