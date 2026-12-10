import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import fr from "@/locales/fr";
import { boardDeLaSemaine, type PostBoard } from "@shared/atelier-board";
import { CarteBoard } from "./CarteBoard";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr } }, fallbackLng: false, interpolation: { escapeValue: false } });

const post = (o: Partial<PostBoard> & { id: number }): PostBoard => ({
  titre: "Mon post", platform: "linkedin", postFormat: "text", scheduledFor: "2026-12-15T09:00:00.000Z", projectId: 15,
  etat: "valide", manques: [], sourceId: null, essaiId: null, tourner: null, monter: null, regle: null, ...o,
});

const rendre = (posts: PostBoard[]) => {
  const carte = boardDeLaSemaine(posts, "tout").colonnes.pret[0];
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n },
    createElement(CarteBoard, { carte, colonne: "pret", actif: false, onOuvrir: () => {}, onCocherVideo: () => {}, onChoisirRemplacement: () => {} })));
};

describe("CarteBoard : posts écrits hors de Naya", () => {
  it("une déclinaison externe « à confirmer », imbriquée sous sa source, montre le choix et ses candidats", () => {
    const html = rendre([
      post({ id: 40, externe: true }),
      post({ id: 41, externe: true, platform: "instagram", sourceId: 40, aConfirmer: [{ id: 8, titre: "L'IA dans les agences.", jour: "mardi" }] }),
    ]);
    expect(html).toContain("Remplace un de mes posts ?");
    expect(html).toContain("« L&#x27;IA dans les agences. » (mardi)");
    expect(html).toContain("Aucun");
  });

  it("une déclinaison externe sans doute : pas de choix", () => {
    const html = rendre([post({ id: 40, externe: true }), post({ id: 41, externe: true, platform: "instagram", sourceId: 40 })]);
    expect(html).not.toContain("Remplace un de mes posts ?");
  });
});
