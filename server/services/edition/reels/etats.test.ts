import { describe, expect, it } from "vitest";
import type { ReelEdito } from "@shared/schema";
import { affichage, ecritDuReel, enCours, perime, rangReel, vueReel } from "./etats";
import { reel } from "./faux-reel";
import { legendeFinale } from "./texte";

const MAINTENANT = new Date("2027-01-05T09:00:00Z");
const TEXTE = { titre: "PAS ENVIE.", sousTitre: "ASICS", pages: ["Une.", "Deux."], fin: { formule: "DEMAIN.", lignes: ["ASICS", "JMD"] } };
const dans = (min: number) => new Date(MAINTENANT.getTime() + min * 60_000);
const demande = (o = {}) => ({ le: "2027-01-05T08:00:00Z", texte: "Plus court.", genre: null, faite: false, ...o });

describe("ce que dit la carte", () => {
  it.each([
    ["texte_en_cours", {}],
    ["texte_pret", { etat: "a_monter", texte: TEXTE }],
    ["montage", { etat: "en_montage", reserveJusqua: dans(20) }],
    ["texte_pret", { etat: "en_montage", reserveJusqua: dans(-1) }], // Claude s'est arrêté : de nouveau à prendre
    ["a_regarder", { etat: "a_regarder", mediaId: 4 }],
    ["reprise_texte", { etat: "a_reprendre", demandes: [demande()] }],
    ["refaire", { etat: "a_monter", mediaId: 4 }],
    ["refaire", { etat: "a_monter", demandes: [demande({ genre: "video" })] }],
    ["envoi", { etat: "valide", postStatus: "uploading", prevuLe: dans(60) }],
    ["rate", { etat: "valide", postStatus: "failed", prevuLe: dans(60) }],
    ["programme", { etat: "valide", prevuLe: dans(60), envoiMetricool: { brouillon: false } }],
    ["en_brouillon", { etat: "valide", prevuLe: dans(60), envoiMetricool: { brouillon: true } }],
    ["en_brouillon", { etat: "valide", prevuLe: dans(-60), envoiMetricool: { brouillon: true } }], // un brouillon ne part pas seul
    ["parti", { etat: "valide", prevuLe: dans(-5), envoiMetricool: { brouillon: false } }],
    ["publie", { etat: "publie", publieLe: dans(-5) }],
    ["arrete", { etat: "arrete", raison: "Pas assez de photos." }],
  ] as const)("%s : %j", (attendu, o) => expect(affichage(reel(o as Partial<ReelEdito>), MAINTENANT)).toBe(attendu));
  it("à regarder d'abord, puis ce qui avance, puis ce qui part", () => {
    const l = (["programme", "montage", "a_regarder", "arrete", "rate"] as const).slice().sort((x, y) => rangReel(x) - rangReel(y));
    expect(l).toEqual(["a_regarder", "rate", "montage", "programme", "arrete"]);
  });
});

describe("combien de temps il attend", () => {
  // Vidéo du vendredi 8 : lundi et mardi compris.
  it.each([["2027-01-08", false], ["2027-01-10", false], ["2027-01-11", false], ["2027-01-12", false], ["2027-01-13", true]])("arrivé vendredi, le %s : %s", (jour, attendu) =>
    expect(perime(reel({ etat: "a_regarder", videoLe: new Date("2027-01-08T07:00:00Z") }), jour)).toBe(attendu));
  it("sans vidéo, c'est le jour de l'édition qui compte ; un changement demandé le garde", () => {
    expect(perime(reel({ jour: "2027-01-05", etat: "a_monter" }), "2027-01-08")).toBe(true);
    expect(perime(reel({ jour: "2027-01-05", etat: "a_monter", videoLe: new Date("2027-01-05T07:00:00Z"), demandes: [demande({ genre: "video" })] }), "2027-01-20")).toBe(false);
    expect(perime(reel({ jour: "2027-01-05", etat: "valide", prevuLe: new Date("2027-01-20T12:00:00Z") }), "2027-01-15")).toBe(false);
  });
  it("encore à l'écran les jours suivants : à regarder, en cours ou pas encore parti ; jamais publié ni arrêté", () => {
    const l = (["a_monter", "a_regarder", "a_reprendre", "valide", "publie", "arrete"] as const).filter((etat) => enCours(reel({ etat }), "2027-01-06"));
    expect(l).toEqual(["a_monter", "a_regarder", "a_reprendre", "valide"]);
  });
  it("un brouillon jamais publié quitte la liste deux jours après son heure", () => {
    const v = reel({ etat: "valide", prevuLe: new Date("2027-01-05T16:00:00Z") });
    expect(enCours(v, "2027-01-07")).toBe(true);
    expect(enCours(v, "2027-01-08")).toBe(false);
  });
});

describe("la vue", () => {
  const comptes = [{ nom: "ASICS", compte: "asics_japan", vu: true }, { nom: "Nike", compte: "nike", vu: false }];
  it("identifie les comptes retrouvés, signale les autres, propose une heure", () => {
    const v = vueReel(reel({ etat: "a_regarder", comptes, mediaId: 4, dureeS: 31 }), { maintenant: MAINTENANT, video: "https://m/v.mp4", propose: dans(480) });
    expect(v).toMatchObject({ identifications: ["asics_japan"], aVerifier: ["nike"], video: { url: "https://m/v.mp4", dureeS: 31 }, depart: { le: dans(480).toISOString(), choisi: false }, demande: null });
    expect("musique" in v).toBe(false);
  });
  it("ce qu'elle a choisi l'emporte", () => {
    const v = vueReel(reel({ etat: "a_regarder", comptes, prevuLe: dans(600), envoiMetricool: { musique: null, identifications: ["nike"] } }), { maintenant: MAINTENANT, video: null, propose: dans(480) });
    expect(v).toMatchObject({ identifications: ["nike"], musique: null, depart: { le: dans(600).toISOString(), choisi: true }, video: null });
  });
  it("la raison d'un envoi raté est celle de Metricool ; la demande en cours se lit", () => {
    expect(vueReel(reel({ etat: "valide", postStatus: "failed", lastError: "Metricool n'a pas répondu." }), { maintenant: MAINTENANT, video: null, propose: null }).raison).toBe("Metricool n'a pas répondu.");
    // Toujours programmé, mais Metricool n'a pas voulu le retirer : la carte continue de le dire.
    expect(vueReel(reel({ etat: "valide", lastError: "Retire-le à la main.", envoiMetricool: { brouillon: false } }), { maintenant: MAINTENANT, video: null, propose: null }).raison).toBe("Retire-le à la main.");
    expect(vueReel(reel({ etat: "a_reprendre", demandes: [demande({ texte: "Faite.", faite: true }), demande()] }), { maintenant: MAINTENANT, video: null, propose: null }).demande).toBe("Plus court.");
  });
  it("la légende publiée se relit comme elle a été écrite", () => {
    const e = { texte: TEXTE, legende: "Pas envie.\n\nASICS a choisi une escrimeuse. ASICS insiste.", motsCles: ["#ASICS", "#ReadingRoom", "#AgenceJMD"], comptes: [comptes[0]] };
    expect(ecritDuReel(reel({ texte: TEXTE, legende: legendeFinale(e), comptes: [comptes[0]] }))).toEqual(e);
  });
});
