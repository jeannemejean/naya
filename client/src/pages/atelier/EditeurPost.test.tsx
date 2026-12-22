import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import fr from "@/locales/fr";
import EditeurPost from "./EditeurPost";
import type { PostAtelier } from "./api";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr } }, fallbackLng: false, interpolation: { escapeValue: false } });

const post = (o: Partial<PostAtelier> = {}): PostAtelier => ({
  id: 379, title: "Le humanwashing", body: "", consigne: null, platform: "instagram", postFormat: "trial_reel", genre: "video",
  scheduledFor: "2099-12-22T17:30:00.000Z", projectId: 16, projet: "Jeanne MD", script: null, campaignId: null, tendanceProjetId: null, etat: "a_rediger",
  programme: false, erreurPublication: null, premierCommentaire: null, couvertureOffsetMs: null, couvertureUrl: null, texteAlternatif: null, collaborateurs: null,
  reelDansLeFil: null, nomAudio: null, linkedinDocument: null, optionsReseau: null, finirSurTelephone: false, medias: [], manques: [], compteConnecte: true, metricool: null, ...o,
});
const VIDEO = { id: 1, url: "https://media.naya.test/v.mp4", mimeType: "video/mp4", genre: "video" as const };
const rendre = (o: Partial<PostAtelier> = {}, enRedaction = false) => renderToStaticMarkup(createElement(I18nextProvider, { i18n },
  createElement(QueryClientProvider, { client: new QueryClient() },
    createElement(EditeurPost, { post: post(o), enRedaction, onChange: () => {}, onValide: () => {}, onRetire: () => {} }))));
const ordre = (html: string, ...ids: string[]) => ids.map((i) => html.indexOf(`data-testid="${i}"`));

describe("la carte de création", () => {
  it("se remplit de haut en bas : le format, la vidéo, la légende, les options, puis le bouton", () => {
    const p = ordre(rendre(), "etape-format", "etape-visuel", "etape-texte", "options-carte", "pied-carte");
    expect(p.every((x) => x > 0)).toBe(true);
    expect([...p].sort((a, b) => a - b)).toEqual(p);
  });
  it("un Reel d'essai : une vidéo seule, son script, pas de collaborateurs, et il dit qui le voit", () => {
    const html = rendre();
    expect(html).toMatch(/accept="video\/\*"/);
    expect(html).toContain("Montré d&#x27;abord à des gens qui ne te suivent pas.");
    expect(html).toContain('data-testid="ligne-script"');
    expect(html).not.toContain('data-testid="ligne-collaborateurs"');
  });
  it("Naya écrit la légende : elle le dit, et le bouton attend", () => {
    const html = rendre({ script: "Le human washing…" }, true);
    expect(html).toContain("Naya écrit ta légende d&#x27;après ton script…");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-testid="valider-carte"/);
  });
  it("ce qui manque est dit en bas ; « L'idée : » vide n'apparaît jamais", () => {
    const html = rendre();
    expect(html).toContain("Ajoute la vidéo : sans elle, ce post ne partira pas.");
    expect(html).not.toContain("L&#x27;idée :");
  });
  it("« Programmer » si le post part seul ; un Reel d'essai sans Metricool se publie à la main, et la carte le dit", () => {
    const pret = { body: "ma légende", etat: "brouillon" as const, medias: [VIDEO] };
    const reel = rendre({ ...pret, postFormat: "reel" });
    expect(reel).toContain("Programmer</button>");
    expect(reel).toContain("Prêt : Naya le publiera");
    const essai = rendre(pret);
    expect(essai).toContain("Valider</button>");
    expect(essai).toContain("Naya ne publie pas encore ce format seule");
  });
  it("par Metricool, un Reel d'essai se programme, avec sa musique", () => {
    const html = rendre({ body: "ma légende", etat: "brouillon", medias: [VIDEO], metricool: { etat: null, identifications: [] } as any });
    expect(html).toContain("Programmer</button>");
    expect(html).toContain("il partira par Metricool");
    // En mode brouillon, rien ne part seul : la carte le dit, bouton compris.
    const brouillon = rendre({ body: "ma légende", etat: "brouillon", medias: [VIDEO], metricool: { etat: null, identifications: [], enBrouillon: true } as any });
    expect(brouillon).toContain("Envoyer en brouillon</button>");
    expect(brouillon).toContain("il arrivera en brouillon dans Metricool");
    expect(brouillon).not.toContain("il partira par Metricool");
    expect(html).toContain('data-testid="ligne-musique"');
    expect(rendre({ medias: [VIDEO], metricool: { etat: null, identifications: [], musique: { audioId: "1", titre: "silly cat", artiste: "Carpe" }, volumes: { musique: 35, video: 100 } } as any }))
      .toContain("silly cat · 35 %");
  });
  it("l'image de couverture importée se voit : dans l'aperçu, et sur la ligne repliée", () => {
    const image = "https://media.naya.test/c.jpg";
    const html = rendre({ medias: [VIDEO], couvertureUrl: image });
    expect(html).toContain("Ton image</span>");
    expect(html).toMatch(new RegExp(`<img src="${image}"[^>]*data-testid="apercu-couverture"`));
    // Une story n'a pas de couverture, même si l'image est restée sur le post.
    expect(rendre({ postFormat: "story", medias: [VIDEO], couvertureUrl: image })).not.toContain(image);
  });
  it("les retouches n'apparaissent qu'avec un texte ; un article n'en a pas et se valide sans visuel", () => {
    expect(rendre()).not.toContain("Plus percutant");
    expect(rendre({ body: "ma légende", etat: "brouillon" })).toContain("Plus percutant");
    const article = rendre({ platform: "substack", postFormat: "article", genre: "long", body: "Mon article", etat: "brouillon" });
    expect(article).not.toContain("Plus percutant");
    expect(article).not.toMatch(/<button[^>]*disabled=""[^>]*data-testid="valider-carte"/);
  });
  it("« Déjà publié » : sur tous les formats, à chaque étape ; jamais si le réseau l'a publié", () => {
    for (const o of [{ postFormat: "reel" }, { etat: "brouillon" as const, body: "ma légende" }, { etat: "valide" as const }, { platform: "linkedin", postFormat: "text" }]) {
      const html = rendre(o);
      expect(html).toContain("Déjà publié");
      expect(html).toMatch(/aria-checked="false"[^>]*data-testid="post-publie-editeur"/);
    }
    expect(rendre({ etat: "publie" })).toMatch(/aria-checked="true"[^>]*data-testid="post-publie-editeur"/);
    expect(rendre({ etat: "publie", publieParReseau: true })).not.toContain("post-publie-editeur");
    expect(rendre({ postFormat: "story" })).toContain("Faite et publiée");
  });
  it("post validé : son format seulement, aucun champ d'envoi, « Modifier » dans le bandeau", () => {
    const html = rendre({ body: "ma légende", etat: "valide", medias: [VIDEO], programme: true });
    expect(html).not.toContain('data-testid="pied-carte"');
    expect(html).not.toContain('data-testid="format-story"');
    expect(html).toContain("Modifier");
  });
});
