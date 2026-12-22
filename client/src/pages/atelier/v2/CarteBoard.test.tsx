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

describe("CarteBoard : « Faite et publiée » sur une story", () => {
  const rendreCarte = (p: PostBoard, colonne: "a_ecrire" | "pret" | "publie", avecCase = true) =>
    renderToStaticMarkup(createElement(I18nextProvider, { i18n },
      createElement(CarteBoard, { carte: { post: p, declinaisons: [], pastille: null }, colonne, actif: false, onOuvrir: () => {}, onCocherVideo: () => {},
        ...(avecCase ? { onMarquerPubliee: () => {} } : {}) })));
  const story = (o: Partial<PostBoard> = {}) => post({ id: 50, platform: "instagram", postFormat: "story", etat: "valide", ...o });

  it("une story pas encore sortie : la case, décochée", () => {
    const html = rendreCarte(story(), "pret");
    expect(html).toContain("Faite et publiée");
    expect(html).toContain('aria-checked="false"');
  });

  it("une story encore en brouillon se coche aussi (faite directement sur le téléphone)", () => {
    expect(rendreCarte(story({ etat: "brouillon" }), "a_ecrire")).toContain("Faite et publiée");
  });

  it("une story publiée : la case cochée, pour revenir en arrière", () => {
    const html = rendreCarte(story({ etat: "publie" }), "publie");
    expect(html).toContain("Faite et publiée");
    expect(html).toContain('aria-checked="true"');
  });

  it("Metricool n'a pas pu la retirer : la case reste décochée et la carte dit pourquoi", () => {
    const html = rendreCarte(story({ refusPubliee: "Retire-la dans Metricool, puis recoche « Faite et publiée »." }), "pret");
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain("Retire-la dans Metricool, puis recoche « Faite et publiée ».");
    expect(html).toContain('role="alert"');
  });

  it.each(["reel", "trial_reel", "feed_image", "carousel", "text"])("un autre format (%s) : « Déjà publié »", (postFormat) => {
    const html = rendreCarte(story({ postFormat }), "pret");
    expect(html).toContain("Déjà publié");
    expect(html).not.toContain("Faite et publiée");
  });

  it("publié par le réseau : rien à cocher ; publié à la main : la case cochée, pour revenir en arrière", () => {
    expect(rendreCarte(story({ postFormat: "reel", etat: "publie", publieParReseau: true }), "publie")).not.toContain('role="checkbox"');
    expect(rendreCarte(story({ postFormat: "reel", etat: "publie" }), "publie")).toContain('aria-checked="true"');
  });

  it("jamais sur un post écrit hors de Naya, ou sans l'action", () => {
    expect(rendreCarte(story({ postFormat: "reel", externe: true }), "pret")).not.toContain("Déjà publié");
    expect(rendreCarte(story({ externe: true }), "pret")).not.toContain("Faite et publiée");
    expect(rendreCarte(story(), "pret", false)).not.toContain("Faite et publiée");
  });
});
