import { describe, expect, it } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import fr from "@/locales/fr";
import type { ChangementClaude } from "@shared/agent";
import { ChangementsClaude, LienChangements } from "./ChangementsClaude";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr } }, fallbackLng: false, interpolation: { escapeValue: false } });

const changement = (actionId: number): ChangementClaude => ({
  actionId, resume: `Claude a modifié le contenu ${actionId}`, le: "2026-12-22T08:55:00.000Z", annulableJusqua: "2099-01-01T00:00:00.000Z", annulee: false, par: "claude",
} as ChangementClaude);
const rendre = (liste: ChangementClaude[], el: ReactElement) => {
  const client = new QueryClient();
  client.setQueryData(["/api/agent/actions/connecteur"], liste);
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(QueryClientProvider, { client }, el)));
};

describe("« Ce qui a changé » sur l'accueil", () => {
  it("replié : une seule ligne, avec le nombre, sans aucun changement écrit", () => {
    const html = rendre([changement(1), changement(2)], createElement(LienChangements, { ouvert: false, onBasculer: () => {} }));
    expect(html).toContain("Ce qui a changé (2) · voir");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("Claude a modifié");
  });
  it("ouvert : la ligne propose de masquer, la liste garde « Annuler »", () => {
    expect(rendre([changement(1)], createElement(LienChangements, { ouvert: true, onBasculer: () => {} }))).toContain("· masquer");
    const html = rendre([changement(1)], createElement(ChangementsClaude));
    expect(html).toContain("Claude a modifié le contenu 1");
    expect(html).toContain("Annuler");
  });
  it("rien n'a changé : ni ligne, ni liste", () => {
    expect(rendre([], createElement(LienChangements, { ouvert: false, onBasculer: () => {} }))).toBe("");
    expect(rendre([], createElement(ChangementsClaude))).toBe("");
  });
});
