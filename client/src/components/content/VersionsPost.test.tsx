// Le bloc « Ce post sort sur 2 réseaux », en haut d'un post (calendrier et atelier).
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import fr from "@/locales/fr";
import VersionsPost from "./VersionsPost";
import { cleVersions } from "@/lib/versions-post";
import type { VersionsVue } from "@shared/versions-post";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr } }, fallbackLng: false, interpolation: { escapeValue: false } });

const LI = { id: 283, reseau: "linkedin" as const, nom: "LinkedIn", titre: "T", format: "document", date: "2026-12-31T07:30:00.000Z", etat: "programme" as const };
const IG = { id: 284, reseau: "instagram" as const, nom: "Instagram", titre: "T", format: "carousel", date: "2026-12-31T18:00:00.000Z", etat: "vide" as const, recevoir: "oui" as const, donner: "non" as const };
const rendre = (vue: Partial<VersionsVue> | { post: null }, props: Record<string, unknown> = {}) => {
  const client = new QueryClient();
  client.setQueryData(cleVersions(283), { post: LI, versions: [IG], possibles: [], ...vue });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(QueryClientProvider, { client },
    createElement(VersionsPost, { postId: 283, onOuvrir: () => {}, onChange: () => {}, ...props } as any))));
};

describe("VersionsPost", () => {
  it("dit les deux réseaux, leur date et leur état, et propose de reprendre", () => {
    const html = rendre({});
    expect(html).toContain("Ce post sort sur 2 réseaux");
    expect(html).toContain("Jeudi 31 décembre, 8 h 30");
    expect(html).toContain("Programmé");
    expect(html).toContain("Jeudi 31 décembre, 19 h");
    expect(html).toContain("Encore vide");
    expect(html).toContain("Reprendre ce post");
    expect(html).not.toContain("Valider les");
  });
  it("le post ouvert est vide et l'autre écrite : on la reprend ici", () => {
    const html = rendre({ post: { ...LI, etat: "vide" }, versions: [{ ...IG, etat: "a_relire", recevoir: "non", donner: "oui" }] });
    expect(html).toContain("Reprendre le post Instagram");
    expect(html).not.toContain("Reprendre ce post");
  });
  it("un texte tapé mais pas enregistré se reprend aussi", () => {
    const vue = { post: { ...LI, etat: "vide" as const }, versions: [{ ...IG, recevoir: "non" as const }] };
    expect(rendre(vue)).not.toContain("Reprendre ce post");
    expect(rendre(vue, { texteModifie: "Mon texte" })).toContain("Reprendre ce post");
  });
  it("deux versions à relire : on valide les deux d'un coup", () => {
    const html = rendre({ post: { ...LI, etat: "a_relire" }, versions: [{ ...IG, etat: "a_relire", recevoir: "remplacer" }] });
    expect(html).toContain("Valider les 2 posts");
    expect(html).toContain("Relire");
    expect(html).toContain("Reprendre à nouveau");
  });
  it("un seul réseau : une ligne, et « Ajouter un réseau »", () => {
    const html = rendre({ versions: [], possibles: [{ reseau: "instagram", nom: "Instagram" }] });
    expect(html).toContain("Ce post sort sur LinkedIn");
    expect(html).toContain("Ajouter un réseau");
    expect(html).not.toContain("<li");
  });
  it("rien à montrer : un e-mail, ou un seul réseau possible", () => {
    expect(rendre({ post: null, versions: [], possibles: [] } as any)).toBe("");
    expect(rendre({ versions: [], possibles: [] })).toBe("");
  });
  it("une version sans date le dit", () => {
    expect(rendre({ versions: [{ ...IG, date: null }] })).toContain("Pas encore de date");
  });
});
