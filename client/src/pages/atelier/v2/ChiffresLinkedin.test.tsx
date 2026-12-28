import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { cacheNeuf, premiereLectureRatee, rendre } from "@/test/rendu";
import { chiffresDeLaCarte, cleChiffresLinkedin } from "@/lib/atelier-v2";
import type { ChiffresLinkedin, CompteLinkedin, PostLinkedin } from "@shared/chiffres-linkedin";
import type { PostBoard } from "@shared/atelier-board";
import { CarteBoard } from "./CarteBoard";
import { PostsLinkedin } from "./ChiffresLinkedin";

const ligne = (o: Partial<PostLinkedin> = {}): PostLinkedin => ({
  cle: "a", publieLe: "2026-12-09T08:00:00.000Z", titre: "On a enterré les influenceurs un peu vite.", url: null, contentId: 258,
  vues: 268, personnes: 202, reactions: 4, commentaires: 1, partages: 0, lecture: "au_dessus", ...o,
});
const compte = (o: Partial<CompteLinkedin> = {}): CompteLinkedin => ({ cle: "16:a", projectId: 16, nom: "Jeanne", statut: "ok", moyenne: 153, nonDonnes: [], posts: [ligne()], ...o });
const donnees = (comptes: CompteLinkedin[], parPost: ChiffresLinkedin["parPost"] = {}): ChiffresLinkedin => ({ depuis: "2026-07-01T10:00:00.000Z", comptes, parPost });
const texte = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/[\s\u00a0\u202f]+/g, " ").replace(/&#x27;/g, "'");
const liste = (d: ChiffresLinkedin) => { const c = cacheNeuf(); c.setQueryData(cleChiffresLinkedin("tout"), d); return texte(rendre(createElement(PostsLinkedin, { projet: "tout" }), c)); };

describe("PostsLinkedin", () => {
  it("un post : sa date, son début, ses vues, ses personnes, sa place face à la moyenne", () => {
    const t = liste(donnees([compte()]));
    for (const x of ["Tes posts LinkedIn", "Jeanne", "En moyenne 153 vues par post", "9 déc.", "On a enterré les influenceurs un peu vite.", "268 vues", "202 personnes", "nettement au-dessus de ta moyenne", "4 réactions", "1 commentaire", "0 partage"]) expect(t).toContain(x);
  });
  it("un chiffre absent se dit « non donné », jamais zéro", () => {
    const t = liste(donnees([compte({ posts: [ligne({ vues: null, reactions: null, commentaires: null, lecture: null })] })]));
    expect(t).toContain("vues : non données");
    expect(t).toContain("réactions : non données");
    expect(t).toContain("commentaires : non donnés");
    expect(t).not.toMatch(/\b0 (vue|réaction|commentaire)/);
  });
  it("ce qui n'est jamais reçu pour un compte est dit une fois, sans affirmer que c'est zéro ni que LinkedIn le refuse", () => {
    const t = liste(donnees([compte({ nonDonnes: ["personnes"], posts: [ligne({ personnes: null }), ligne({ cle: "b", personnes: null })] })]));
    expect(t).toContain("Aucun chiffre reçu pour ce compte : personnes. Zéro ou non transmis, Metricool ne le précise pas.");
    expect(t).not.toContain("personnes : non données");
  });
  it("un compte peu vu : aucune leçon à en tirer, dit une fois", () => {
    const t = liste(donnees([compte({ moyenne: 2, posts: [ligne({ vues: 4, lecture: "trop_peu_vu" })] })]));
    expect(t).toContain("En moyenne 2 vues par post");
    expect(t).toContain("trop peu pour en tirer une leçon");
    expect(t).not.toContain("au-dessus");
  });
  it("sans moyenne : trop tôt pour comparer", () => {
    expect(liste(donnees([compte({ moyenne: null, posts: [ligne({ lecture: null })] })]))).toContain("Trop tôt pour comparer");
  });
  it("trois posts visibles, les autres à déplier", () => {
    const t = liste(donnees([compte({ posts: [1, 2, 3, 4, 5].map((n) => ligne({ cle: `${n}`, titre: `Post numéro ${n}` })) })]));
    expect(t).toContain("Post numéro 3");
    expect(t).not.toContain("Post numéro 4");
    expect(t).toContain("Voir les 2 autres posts");
  });
  it("en panne, absent, ou sans post depuis 30 jours : une phrase claire", () => {
    expect(liste(donnees([compte({ statut: "illisible", moyenne: null, posts: [] })]))).toContain("Metricool ne répond pas pour l'instant");
    expect(liste(donnees([compte({ statut: "absent", moyenne: null, posts: [] })]))).toContain("Metricool ne donne pas les chiffres LinkedIn de ce compte");
    expect(liste(donnees([compte({ posts: [] })]))).toContain("Aucun post mesuré depuis 30 jours");
  });
  it("aucun compte LinkedIn : rien du tout", () => {
    expect(liste(donnees([])).trim()).toBe("");
  });
  it("lecture ratée : elle le dit dans son bloc, sans emporter la page", () => {
    const c = cacheNeuf();
    c.setDefaultOptions({ queries: { ...c.getDefaultOptions().queries, retryOnMount: false } });
    premiereLectureRatee(c, cleChiffresLinkedin("tout"));
    expect(texte(rendre(createElement(PostsLinkedin, { projet: "tout" }), c))).toContain("Impossible de lire les chiffres LinkedIn");
  });
});

const post = (o: Partial<PostBoard> = {}): PostBoard => ({
  id: 258, titre: "Mon post", platform: "linkedin", postFormat: "text", scheduledFor: "2026-12-09T08:00:00.000Z", projectId: 16,
  etat: "publie", manques: [], sourceId: null, essaiId: null, tourner: null, monter: null, regle: null, ...o,
});
const d = donnees([compte()], { 258: { vues: 268, personnes: 202, moyenne: 153 } });

describe("chiffresDeLaCarte", () => {
  it("les chiffres du post publié sur LinkedIn, et de lui seul", () => {
    expect(chiffresDeLaCarte(post(), d)).toEqual({ vues: 268, personnes: 202, moyenne: 153 });
    expect(chiffresDeLaCarte(post({ etat: "valide" }), d)).toBeNull();
    expect(chiffresDeLaCarte(post({ platform: "instagram" }), d)).toBeNull();
    expect(chiffresDeLaCarte(post(), undefined)).toBeNull();
  });
  it("publié mais pas mesuré (à la main) : « non donné »", () => {
    expect(chiffresDeLaCarte(post({ id: 382 }), d)).toEqual({ vues: null, personnes: null, moyenne: null });
  });
  it("trop ancien pour avoir été lu, ou compte en panne : rien, plutôt que « non donné »", () => {
    expect(chiffresDeLaCarte(post({ id: 9, scheduledFor: "2026-05-01T08:00:00.000Z" }), d)).toBeNull();
    expect(chiffresDeLaCarte(post({ id: 9 }), donnees([compte({ statut: "illisible" })]))).toBeNull();
    expect(chiffresDeLaCarte(post({ id: 9, projectId: 15 }), d)).toBeNull();
  });
});

describe("CarteBoard : les chiffres LinkedIn", () => {
  const carte = (p: PostBoard, declinaisons: PostBoard[] = [], chiffres = d) => texte(rendre(createElement(CarteBoard, {
    carte: { post: p, declinaisons, pastille: null }, colonne: p.etat === "publie" ? "publie" : "pret", actif: false, onOuvrir: () => {}, onCocherVideo: () => {}, linkedin: chiffres,
  })));
  it("sur la carte d'un post publié", () => {
    expect(carte(post())).toContain("268 vues, 202 personnes (ta moyenne : 153 vues)");
  });
  it("une page ne donne pas les personnes : la carte n'en parle pas ; pas de moyenne : trop tôt", () => {
    expect(carte(post(), [], donnees([compte()], { 258: { vues: 4, personnes: null, moyenne: 2 } }))).toContain("4 vues (ta moyenne : 2 vues)");
    expect(carte(post(), [], donnees([compte()], { 258: { vues: 4, personnes: null, moyenne: null } }))).toContain("4 vues (trop tôt pour comparer)");
  });
  it("publié à la main : « non données »", () => {
    expect(carte(post({ id: 382 }))).toContain("Vues LinkedIn : non données");
  });
  it("sur une déclinaison LinkedIn publiée, sous sa source", () => {
    expect(carte(post({ id: 1, platform: "instagram", etat: "valide" }), [post({ sourceId: 1 })])).toContain("268 vues, 202 personnes");
  });
  it("sur un post pas encore publié : rien", () => {
    expect(carte(post({ etat: "valide" }))).not.toContain("vues");
  });
});
