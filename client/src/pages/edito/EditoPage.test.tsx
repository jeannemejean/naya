import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import type { EditionVue, SujetVue } from "@shared/edition";
import fr from "@/locales/fr";
import { Edition } from "./EditoPage";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr } }, fallbackLng: false, interpolation: { escapeValue: false } });
const sujet = (o: Partial<SujetVue> = {}): SujetVue => ({
  id: 1, rang: 1, etat: "a_relire", marque: "COS", campagne: "Cai Xukun", mecanisme: "Montrer la coupe de dos", these: "Une seule pose suffit.", hypothese: "À confirmer le 28.", decision: "Choisir un angle.",
  stade: "accessible", dates: "Dévoilée le 21 décembre", sources: [{ titre: "COS unveils", url: "https://m.fr/1", magazine: "Vogue", date: "2026-12-21T10:00:00Z" }, { titre: "Sans date", url: "https://m.fr/2", magazine: "The Drum", date: null }], raisonEcart: null, jour: "2026-12-23", reel: null, ...o,
});
const vue = (o: Partial<EditionVue> = {}): EditionVue => ({ jour: "2026-12-23", reglee: true, statut: "prete", raison: null, sujets: [sujet()], remplacants: [], ecartes: [], magazines: [], lus: 212, precedents: [], reels: null, ...o });
const html = (e: EditionVue, passee = false) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}><I18nextProvider i18n={i18n}><Router ssrPath="/edito"><Edition edition={e} passee={passee} onChange={() => {}} /></Router></I18nextProvider></QueryClientProvider>,
).replace(/&#x27;/g, "'");

describe("L'édito", () => {
  it("un sujet : l'idée, le stade, la thèse, ses sources datées, et de quoi l'écarter", () => {
    const h = html(vue());
    for (const t of ["212 articles récents", "Montrer la coupe de dos", "COS, Cai Xukun · Déjà visible", "Dévoilée le 21 décembre", "Une seule pose suffit.", "2 sources", "Vogue, 21 décembre", "The Drum, sans date", "Écarter le sujet COS, Cai Xukun"]) expect(h).toContain(t);
    expect(h).not.toMatch(/edito\.\w/);
  });
  it("ne promet pas un envoi que cette partie ne fait pas", () => {
    const h = html(vue());
    expect(h).toContain("Les visuels et les articles viendront ensuite");
    expect(h).not.toContain("Valider");
  });
  it("écarté : une ligne, « Annuler », et la raison si elle existe", () => {
    expect(html(vue({ sujets: [], ecartes: [sujet({ etat: "ecarte" })] }))).toMatch(/Écarté : COS, Cai Xukun[\s\S]*Annuler[\s\S]*Pourquoi \? \(facultatif\)[\s\S]*Tu as écarté tous les sujets/);
    const h = html(vue({ sujets: [], ecartes: [sujet({ etat: "ecarte", raisonEcart: "Trop vu" })] }));
    expect(h).toContain("Trop vu");
    expect(h).not.toContain("Pourquoi ? (facultatif)");
  });
  it.each([
    [{ reglee: false, statut: "absente" }, false, "L'édito n'est pas encore réglé"],
    [{ statut: "absente" }, false, "L'édition arrive"], [{ statut: "absente" }, true, "Pas d'édition ce jour-là"],
    [{ statut: "en_preparation" }, false, "Naya lit la presse"], [{ statut: "arretee", raison: "La presse n'a pas pu être lue." }, false, "La presse n'a pas pu être lue."],
    [{ statut: "prete", raison: "Que des bilans." }, false, "Que des bilans."],
  ] as const)("état %j : %s → %s", (o, passee, attendu) => {
    const h = html(vue({ sujets: [], ...(o as Partial<EditionVue>) }), passee);
    expect(h).toContain(attendu);
    expect(h).not.toContain("Montrer la coupe");
  });
  it("moins de trois sujets : la raison s'affiche sous les sujets ; la réserve se replie", () => {
    const h = html(vue({ raison: "Une seule piste solide.", remplacants: [sujet({ id: 4, mecanisme: "Idée en réserve" })] }));
    expect(h).toMatch(/Montrer la coupe[\s\S]*Une seule piste solide\.[\s\S]*1 sujet en réserve[\s\S]*Idée en réserve/);
  });
  it("les magazines : combien sont lus, lesquels n'ont pas répondu", () => {
    const m = (nom: string, o = {}) => ({ nom, url: `https://${nom}.fr/`, type: "flux" as const, langue: "fr", actif: true, muet: false, ...o });
    const h = html(vue({ magazines: [m("Vogue"), m("WWD", { muet: true }), m("Dazed", { actif: false })] }));
    expect(h).toContain("2 titres lus chaque matin, 1 n'a pas répondu");
    expect(h).toContain("Lire WWD chaque matin");
    expect(h.match(/N'a pas répondu à la dernière lecture/g)).toHaveLength(1);
  });
});
