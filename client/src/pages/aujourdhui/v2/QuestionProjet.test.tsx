import { describe, expect, it } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import fr from "@/locales/fr";
import en from "@/locales/en";
import type { QuestionNaya } from "@shared/equipe";
import { QuestionProjet } from "./QuestionProjet";
import { ObjectifChange, motifObjectif, pretAChanger } from "./ObjectifChange";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr }, en: { translation: en } }, fallbackLng: false, interpolation: { escapeValue: false } });
const rendre = (el: ReactElement) => renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(QueryClientProvider, { client: new QueryClient() }, el)));
const question = (x: Partial<QuestionNaya> = {}): QuestionNaya => ({
  cle: "objectif_echeance", projetId: 16, objectifId: 8, question: "« Publier régulièrement » : pour quelle date ?", sert: "Sert à poser les étapes", saisie: "date",
  objectif: { titre: "Publier régulièrement.", echeance: null }, ...x,
});

describe("la question du jour", () => {
  it("sur un objectif : elle peut dire qu'il a changé", () => {
    expect(rendre(createElement(QuestionProjet, { question: question(), onFini: () => {} }))).toContain("L&#x27;objectif a changé");
  });
  it("sur autre chose, ou servie par une page d'avant la mise à jour : pas de bouton", () => {
    for (const q of [question({ cle: "offre", objectifId: null, objectif: undefined }), question({ objectif: undefined })]) {
      expect(rendre(createElement(QuestionProjet, { question: q, onFini: () => {} }))).not.toContain("objectif a changé");
    }
  });
});

describe("« L'objectif a changé »", () => {
  const html = rendre(createElement(ObjectifChange, { question: question(), onFini: () => {}, onRevenir: () => {} }));
  it("part du texte actuel, demande une date à venir, et chaque champ a son libellé", () => {
    expect(html).toMatch(/<textarea[^>]*>Publier régulièrement\.<\/textarea>/);
    expect(html).toMatch(/<input[^>]*type="date"[^>]*min="\d{4}-\d{2}-\d{2}"|<input[^>]*min="\d{4}-\d{2}-\d{2}"[^>]*type="date"/);
    for (const x of ["Ton objectif, maintenant", "Pour quelle date ?"]) expect(html).toContain(x);
    for (const [, id] of html.matchAll(/<label for="([^"]+)"/g)) expect(html).toContain(`id="${id}"`);
  });
  it("dit ce que devient l'ancien, et ce qui arrive sans date", () => {
    expect(html).toContain("garde l&#x27;ancien en mémoire");
    expect(html).toContain("te la redemandera");
  });
  it("prêt dès que le texte ou la date change ; jamais avec un texte vide", () => {
    const o = { titre: "Publier régulièrement.", echeance: null };
    expect(pretAChanger(o, "Publier régulièrement. ", "")).toBe(false);
    expect(pretAChanger(o, "Signer deux conférences", "")).toBe(true);
    expect(pretAChanger(o, "Publier régulièrement.", "2027-06-30")).toBe(true);
    expect(pretAChanger(o, "  ", "2027-06-30")).toBe(false);
    expect(pretAChanger({ ...o, echeance: "2027-06-30" }, "Publier régulièrement.", "2027-06-30")).toBe(false);
  });
  it("un refus dit quoi faire, dans les deux langues, et n'affiche jamais un code", () => {
    for (const [message, mot] of [["400: {\"message\":\"date_passee\"}", "passee"], ["409: {\"message\":\"strategie_en_cours\"}", "strategie"], ["409: {\"message\":\"objectif_termine\"}", "termine"], ["500: x", "erreur"]] as const) {
      const cle = motifObjectif(new Error(message));
      expect(cle).toBe(`equipe.objectif.${mot}`);
      for (const lng of ["fr", "en"]) expect(i18n.exists(cle, { lng })).toBe(true);
    }
  });
});
