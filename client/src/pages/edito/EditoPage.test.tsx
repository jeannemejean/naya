import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import type { EditionVue, ReelsVue, ReelVue, SujetVue } from "@shared/edition";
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

describe("L'édito avec les Reels", () => {
  const texte = { titre: "PAS ENVIE.", sousTitre: "ASICS", pages: ["Elle n'a pas envie.", "Elle court."], fin: { formule: "DEMAIN.", lignes: ["ASICS", "JMD"] } };
  const dans = (h: number) => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(h, 0, 0, 0); return d.toISOString(); };
  const reel = (o: Partial<ReelVue> = {}): ReelVue => ({
    id: 5, affichage: "a_regarder", raison: null, texte, legende: "Pas envie.\n\n@asics_japan court.", video: { url: "https://m.fr/v.mp4", dureeS: 31 }, images: [{ url: "https://asics.com/p.jpg", page: "couverture" }],
    identifications: ["asics_japan"], aVerifier: [], musique: { titre: "Nicole Kidman", artiste: "ADÉLA", audioId: "1" }, depart: { le: dans(19), choisi: false }, publieLe: null, demande: null, ...o,
  });
  const avec = (r: ReelVue[], o: Partial<ReelsVue> = {}, e: Partial<EditionVue> = {}) => vue({
    sujets: r.map((x, i) => sujet({ id: i + 1, rang: i + 1, reel: x, etat: x.affichage === "programme" || x.affichage === "en_brouillon" ? "valide" : "a_relire" })), reels: { avant: [], cedes: [], pasCommence: false, prochainPassage: dans(9), passageDemande: dans(11), direct: true, ...o }, ...e,
  });
  const principaux = (h: string) => (h.match(/<button[^>]*bg-primary[^>]*>/g) ?? []).length;

  it("à regarder : la vidéo, la légende, départ, musique, comptes, et un seul bouton principal", () => {
    const h = html(avec([reel()]));
    for (const t of ["1 Reel à regarder.", "Pas envie.", "https://m.fr/v.mp4#t=0.5", "@asics_japan court.", "Demain à 19 h", "Nicole Kidman, ADÉLA", "@asics_japan", ">Valider<", "Demander un changement", "Écarter le sujet COS, Cai Xukun", "Il part seul demain à 19 h, en Reel d'essai", "Le texte du Reel", "Pourquoi ce sujet", "Une seule pose suffit.", "Image, page couverture", "asics.com"]) expect(h.replace(/\u00a0/g, " ")).toContain(t);
    expect(principaux(h)).toBe(1);
    expect(h).not.toMatch(/edito\.\w|viendront ensuite/);
  });
  it("en mode brouillon, ne promet pas un départ seul", () => {
    const h = html(avec([reel()], { direct: false }));
    expect(h).toContain("Il arrive en brouillon dans Metricool");
    expect(h).not.toContain("Il part seul");
  });
  it("un compte cité de mémoire est à vérifier", () => expect(html(avec([reel({ aVerifier: ["cos"] })]))).toContain("À vérifier sur Instagram : @cos"));
  it("avant et après : une carte courte, sans Valider", () => {
    for (const affichage of ["texte_en_cours", "texte_pret", "montage", "reprise_texte", "refaire", "envoi", "parti", "publie"] as const) {
      const h = html(avec([reel({ affichage, publieLe: dans(17), demande: affichage === "refaire" ? "Une autre photo." : null })]));
      expect(h, affichage).not.toContain(">Valider<");
      expect(h, affichage).not.toContain("Annuler le départ");
      if (affichage === "refaire") expect(h).toContain("Ta demande : Une autre photo.");
    }
    const h = html(avec([reel({ affichage: "programme" })]));
    expect(h).toMatch(/Part demain à 19 h[\s\S]*Annuler le départ[\s\S]*Légende, départ et musique/);
    expect(h).not.toContain("Écarter le sujet");
  });
  it("raté : la raison, et de quoi réessayer", () => {
    const h = html(avec([reel({ affichage: "rate", raison: "Vidéo trop lourde." })]));
    for (const t of ["Il n'est pas parti. Vidéo trop lourde.", "Réessayer", "Revenir en arrière"]) expect(h).toContain(t);
    expect(principaux(h)).toBe(1);
  });
  it("Claude n'a pas commencé ; un sujet a cédé sa place", () => {
    const h = html(avec([reel({ affichage: "texte_pret", video: null })], { pasCommence: true, cedes: [{ id: 9, nom: "Dior, J'adore", raison: "Une seule photo." }] }));
    expect(h).toContain("Claude n'a pas encore commencé les vidéos");
    expect(h).toContain("Il repasse demain à 9 h");
    expect(h).toContain("Dior, J'adore a laissé sa place. Une seule photo.");
  });
  it("le week-end : pas d'édition, mais les Reels des jours d'avant, avec leur jour", () => {
    const h = html(avec([], { avant: [sujet({ id: 9, jour: "2026-12-22", reel: reel() })] }, { statut: "absente" }));
    expect(h).toMatch(/Mardi 22 décembre · COS, Cai Xukun[\s\S]*>Valider<[\s\S]*L'édition arrive/);
  });
  it("écarté : replié comme avant", () => expect(html(avec([], {}, { ecartes: [sujet({ etat: "ecarte", reel: reel() })] }))).toMatch(/Écarté : COS/));
});
