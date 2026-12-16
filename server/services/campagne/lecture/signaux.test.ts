import { describe, expect, it } from "vitest";
import {
  apparierParJourEtTexte, apparierStat, assezDeRecul, ligneReception, mesure, signauxDuPost, trierParValeur,
  type PostPublie,
} from "./signaux";
import type { StatPostMc } from "../../metricool/client";

const post = (o: Partial<PostPublie> = {}): PostPublie => ({
  id: 1, titre: "Le luxe silencieux", format: "Carousel", pilier: "regard", forme: null, plateforme: "instagram",
  campagneId: 6, publieLe: "2026-12-03T09:00:00Z", texte: "Le luxe silencieux n'est pas une tendance", platformPostId: null, ...o,
});
const stat = (o: Partial<StatPostMc> = {}): StatPostMc => ({
  reseau: "instagram", publieLe: "2026-12-03T10:00:00Z", texte: "Le luxe silencieux n'est pas une tendance, c'est", url: null,
  portee: 500, vues: 400, interactions: 30, enregistrements: 12, partages: 5, ...o,
});

describe("apparierStat", () => {
  it("rapproche par identifiant dans l'url", () => {
    const s = stat({ url: "https://instagram.com/p/ABC123/", texte: "autre chose" });
    expect(apparierStat(post({ platformPostId: "ABC123" }), [s])).toBe(s);
  });
  it("sinon par jour (Paris) et début de texte", () => {
    const s = stat();
    expect(apparierStat(post(), [stat({ publieLe: "2026-12-04T10:00:00Z" }), s])).toBe(s);
  });
  it("ne rapproche pas un post LinkedIn d'un chiffre Instagram", () => {
    expect(apparierStat(post({ plateforme: "linkedin" }), [stat()])).toBeNull();
  });
  it("un post TikTok se rapproche d'un chiffre TikTok", () => {
    const s = stat({ reseau: "tiktok" });
    expect(apparierStat(post({ plateforme: "tiktok" }), [s])).toBe(s);
    expect(apparierStat(post({ plateforme: "tiktok" }), [stat()])).toBeNull();
  });
  it("un texte vide ne se rapproche de rien", () => {
    expect(apparierStat(post({ texte: "  " }), [stat({ texte: "" })])).toBeNull();
  });
});

describe("apparierParJourEtTexte", () => {
  it("rapproche un post LinkedIn lu par l'engagement", () => {
    const e = { cle: "urn:1", texte: "Le luxe silencieux n'est pas une tendance du tout", publieLe: "2026-12-03T08:00:00Z" };
    expect(apparierParJourEtTexte(post({ plateforme: "linkedin" }), [e])).toBe(e);
    expect(apparierParJourEtTexte(post(), [{ ...e, publieLe: null }])).toBeNull();
  });
});

describe("signauxDuPost", () => {
  it("compte conversations, prospects, cible et taux", () => {
    const s = signauxDuPost({
      stat: stat(),
      messages: [
        { type: "commentaire", prospect: false, categorie: "simple" },
        { type: "commentaire", prospect: true, categorie: "a_toi" },
        { type: "message_prive", prospect: false, categorie: "a_toi" },
        { type: "commentaire", prospect: false, categorie: "spam" },
      ],
      personnes: [{ statut: "retenu" }, { statut: "en_attente" }, { statut: "hors_cible" }],
    });
    expect(s).toMatchObject({ commentaires: 2, conversations: 2, prospects: 1, cible: 2, reactionsLinkedin: 3, enregistrements: 12, partages: 5, vues: 400 });
    expect(s.taux).toBeCloseTo(17 / 400);
  });
  it("un prospect déjà connu qui réagit compte dans la cible", () => {
    expect(signauxDuPost({ stat: null, messages: [], personnes: [{ statut: "prospect", raison: "deja_prospect" }, { statut: "hors_cible" }] }).cible).toBe(1);
  });
  it("sans chiffre : taux null", () => {
    expect(signauxDuPost({ stat: null, messages: [], personnes: [] }).taux).toBeNull();
  });
});

describe("mesure / assezDeRecul", () => {
  it("un post est mesuré s'il a un chiffre, un message ou une réaction", () => {
    expect(mesure(signauxDuPost({ stat: null, messages: [], personnes: [] }))).toBe(false);
    expect(mesure(signauxDuPost({ stat: stat(), messages: [], personnes: [] }))).toBe(true);
    expect(mesure(signauxDuPost({ stat: null, messages: [], personnes: [{ statut: "vu" }] }))).toBe(true);
  });
  it("il faut au moins 2 posts mesurés", () => {
    expect(assezDeRecul(1)).toBe(false);
    expect(assezDeRecul(2)).toBe(true);
  });
});

describe("trierParValeur", () => {
  it("les conversations et la cible passent avant le taux, les vues seules ne comptent pas", () => {
    const vues = { post: post({ id: 1 }), s: signauxDuPost({ stat: stat({ vues: 90000, enregistrements: 0, partages: 0 }), messages: [], personnes: [] }) };
    const taux = { post: post({ id: 2 }), s: signauxDuPost({ stat: stat({ vues: 100, enregistrements: 10, partages: 0 }), messages: [], personnes: [] }) };
    const conv = { post: post({ id: 3 }), s: signauxDuPost({ stat: null, messages: [{ type: "message_prive", prospect: true, categorie: "a_toi" }], personnes: [] }) };
    expect(trierParValeur([vues, taux, conv]).map((x) => x.post.id)).toEqual([3, 2, 1]);
  });
});

describe("ligneReception", () => {
  it("une ligne lisible, conversations d'abord, jamais les vues seules", () => {
    const l = ligneReception(post(), signauxDuPost({
      stat: stat(), messages: [{ type: "message_prive", prospect: true, categorie: "a_toi" }], personnes: [{ statut: "retenu" }],
    }));
    expect(l).toContain("« Le luxe silencieux »");
    expect(l).toContain("instagram");
    expect(l).toContain("1 conversation");
    expect(l).toContain("1 prospect");
    expect(l).toContain("1 personne de la cible");
    expect(l).toContain("4,3 % enregistrés ou partagés");
    expect(l.indexOf("conversation")).toBeLessThan(l.indexOf("enregistrés"));
  });
  it("un post sans signal le dit", () => {
    expect(ligneReception(post(), signauxDuPost({ stat: null, messages: [], personnes: [] }))).toContain("aucun signal");
  });
});

describe("corrections de la relecture", () => {
  it("exclut les messages du compte lui-même (premier commentaire de Naya) et les messages masqués", async () => {
    const { sansPropres } = await import("./signaux");
    const msgs = [
      { type: "commentaire", prospect: false, categorie: "rien", auteurId: "moi1", auteurHandle: "agencejmd" },
      { type: "commentaire", prospect: false, categorie: "simple", auteurId: "x", auteurHandle: "@AgenceJMD" },
      { type: "commentaire", prospect: false, categorie: "simple", auteurId: "y", auteurHandle: "amie" },
    ];
    expect(sansPropres(msgs, { ids: new Set(["moi1"]), handles: new Set(["agencejmd"]) })).toHaveLength(1);
    const s = signauxDuPost({ stat: null, messages: [{ type: "commentaire", prospect: false, categorie: "simple", statut: "masque" }], personnes: [] });
    expect(s.commentaires).toBe(0);
    expect(mesure(s)).toBe(false);
  });

  it("compte comme cible les personnes expirées et les vraies cibles déjà prospectées ou analysées", () => {
    const s = signauxDuPost({ stat: null, messages: [], personnes: [
      { statut: "expire" }, { statut: "hors_cible", raison: "deja_prospect" }, { statut: "hors_cible", raison: "analyse_complete" },
      { statut: "hors_cible", raison: "moi" }, { statut: "retenu" },
    ] });
    expect(s.cible).toBe(4);
  });

  it("parle de nouvelles personnes LinkedIn, pas de réactions", () => {
    const l = ligneReception(post({ plateforme: "linkedin" }), signauxDuPost({ stat: null, messages: [], personnes: [{ statut: "vu" }, { statut: "vu" }] }));
    expect(l).toContain("2 nouvelles personnes sur LinkedIn");
  });

  it("un texte trop court ne se rapproche de rien", () => {
    expect(apparierStat(post({ texte: "🔥 Oui" }), [stat({ texte: "🔥 Oui et autre chose" })])).toBeNull();
  });

  it("une date illisible est ignorée sans tout arrêter", () => {
    const s = stat();
    expect(apparierStat(post(), [stat({ publieLe: "undefined" }), s])).toBe(s);
  });

  it("un post publié à la main se rapproche aussi par son jour prévu", () => {
    const s = stat({ publieLe: "2026-12-01T10:00:00Z" });
    expect(apparierStat(post({ publieLe: "2026-12-03T09:00:00Z", prevuLe: "2026-12-01T09:00:00Z" }), [s])).toBe(s);
  });
});

describe("mesure : vues seules", () => {
  it("un post qui n'a que des vues ne compte pas comme mesuré", () => {
    expect(mesure(signauxDuPost({ stat: stat({ enregistrements: null, partages: null }), messages: [], personnes: [] }))).toBe(false);
  });
});
