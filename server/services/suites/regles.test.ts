import { describe, expect, it } from "vitest";
import { choisirSuite, etaler, joursTravaillesApres, sensDeReponse, type ProspectFini } from "./regles";

const SEMAINE = new Set(["mon", "tue", "wed", "thu", "fri"]);
const O = { aujourdhui: "2026-12-16", joursTravail: SEMAINE }; // un mercredi

const p = (x: Partial<ProspectFini> = {}): ProspectFini => ({
  email: "claire@maison.test", linkedinUrl: "https://linkedin.com/in/claire", instagramUrl: null,
  stage: "messages_ready", sequence: "completed", archive: false, test: false, desinscrit: false, aRepondu: false,
  canauxUtilises: ["linkedin"], dernierEnvoi: "2026-12-01", suites: [], ...x,
});

describe("jours travaillés", () => {
  it("les trois jours travaillés qui suivent un mercredi sautent le week-end", () => {
    expect(joursTravaillesApres("2026-12-16", 3, SEMAINE)).toEqual(["2026-12-17", "2026-12-18", "2026-12-21"]);
  });
  it("sautent aussi un jour férié", () => {
    expect(joursTravaillesApres("2026-12-24", 1, SEMAINE)).toEqual(["2026-12-28"]);
  });
  it("aucun jour travaillé : rien, jamais une boucle sans fin", () => {
    expect(joursTravaillesApres("2026-12-16", 3, new Set())).toEqual([]);
    expect(etaler(3, "2026-12-16", new Set())).toEqual([]);
  });
  it("sept tâches : cinq le premier jour, deux le suivant", () => {
    const d = etaler(7, "2026-12-17", SEMAINE);
    expect(d.filter((x) => x === "2026-12-17")).toHaveLength(5);
    expect(d.slice(5)).toEqual(["2026-12-18", "2026-12-18"]);
  });
  it("l'étalement part du premier jour travaillé", () => {
    expect(etaler(1, "2026-12-19", SEMAINE)).toEqual(["2026-12-21"]);
  });
});

describe("choisirSuite", () => {
  it("une coordonnée jamais utilisée : autre canal, dès le prochain jour travaillé", () => {
    expect(choisirSuite(p(), O)).toEqual({ type: "autre_canal", canal: "email", date: "2026-12-17" });
  });
  it("le dernier message vient de partir : sept jours pour répondre avant de dire « sans réponse »", () => {
    expect(choisirSuite(p({ dernierEnvoi: "2026-12-16" }), O)).toBeNull();
    expect(choisirSuite(p({ dernierEnvoi: "2026-12-10" }), O)).toBeNull();
    expect(choisirSuite(p({ dernierEnvoi: "2026-12-09" }), O)).toMatchObject({ type: "autre_canal" });
    expect(choisirSuite(p({ dernierEnvoi: null }), O)).toMatchObject({ type: "autre_canal" }); // vieille séquence sans date
  });
  it("adresse rejetée ou profil injoignable : rien à attendre, la suite vient tout de suite", () => {
    expect(choisirSuite(p({ sequence: "bounced", canauxUtilises: ["email"], dernierEnvoi: "2026-12-16" }), O)).toMatchObject({ canal: "linkedin" });
    expect(choisirSuite(p({ sequence: "failed", dernierEnvoi: "2026-12-16" }), O)).toMatchObject({ canal: "email" });
  });
  it("l'e-mail avant LinkedIn, LinkedIn avant Instagram", () => {
    expect(choisirSuite(p({ canauxUtilises: ["email"], instagramUrl: "https://instagram.com/c" }), O)).toMatchObject({ canal: "linkedin" });
    expect(choisirSuite(p({ canauxUtilises: ["email", "linkedin"], instagramUrl: "https://instagram.com/c" }), O)).toMatchObject({ canal: "instagram" });
  });
  it("tout est utilisé : laisser reposer trois mois, un jour travaillé, sur le dernier canal qui marche", () => {
    expect(choisirSuite(p({ canauxUtilises: ["email", "linkedin"] }), O)).toEqual({ type: "reposer", canal: "linkedin", date: "2027-03-16" });
    // le 20 mars 2027 est un samedi
    expect(choisirSuite(p({ canauxUtilises: ["email", "linkedin"] }), { ...O, aujourdhui: "2026-12-20" })).toMatchObject({ date: "2027-03-22" });
  });
  it("trois mois après le 30 novembre : le dernier jour de février, jamais le 2 mars", () => {
    expect(choisirSuite(p({ canauxUtilises: ["email", "linkedin"], dernierEnvoi: "2026-11-10" }), { ...O, aujourdhui: "2026-11-30" })).toMatchObject({ date: "2027-03-01" }); // 28 fév. = dimanche
  });
  it("adresse rejetée et aucun autre canal : clore", () => {
    expect(choisirSuite(p({ sequence: "bounced", linkedinUrl: null, canauxUtilises: ["email"] }), O)).toEqual({ type: "clore", raison: "injoignable" });
  });
  it("adresse rejetée, LinkedIn jamais utilisé : autre canal", () => {
    expect(choisirSuite(p({ sequence: "bounced", canauxUtilises: ["email"] }), O)).toMatchObject({ type: "autre_canal", canal: "linkedin" });
  });
  it("profil LinkedIn injoignable, e-mail déjà utilisé : reposer par e-mail, jamais par LinkedIn", () => {
    expect(choisirSuite(p({ sequence: "failed", canauxUtilises: ["email", "linkedin"] }), O)).toMatchObject({ type: "reposer", canal: "email" });
  });
  it("une coordonnée vide ou faite d'espaces n'en est pas une", () => {
    expect(choisirSuite(p({ email: "  " }), O)).toMatchObject({ type: "reposer", canal: "linkedin" });
  });
  it("une suite ouverte : rien à décider", () => {
    expect(choisirSuite(p({ suites: [{ type: "autre_canal", canal: "email", ouverte: true, faiteLe: null }] }), O)).toBeNull();
  });
  it("une suite faite il y a trois jours : on laisse le temps de répondre", () => {
    expect(choisirSuite(p({ suites: [{ type: "autre_canal", canal: "email", ouverte: false, faiteLe: "2026-12-13" }] }), O)).toBeNull();
  });
  it("une suite faite il y a huit jours, toujours sans réponse : la suivante", () => {
    expect(choisirSuite(p({ suites: [{ type: "autre_canal", canal: "email", ouverte: false, faiteLe: "2026-12-08" }] }), O)).toMatchObject({ type: "reposer", canal: "email" });
  });
  it("le repos déjà passé, sans réponse : clore", () => {
    expect(choisirSuite(p({ canauxUtilises: ["email", "linkedin"], suites: [{ type: "reposer", canal: "email", ouverte: false, faiteLe: "2026-12-01" }] }), O)).toEqual({ type: "clore", raison: "sans_reponse" });
  });
  it("un repos annulé avant sa date n'a pas eu lieu : le prospect rouvert se repose, il n'est pas reclos", () => {
    expect(choisirSuite(p({ canauxUtilises: ["email", "linkedin"], suites: [{ type: "reposer", canal: "linkedin", ouverte: false, faiteLe: null }] }), O)).toEqual({ type: "reposer", canal: "linkedin", date: "2027-03-16" });
  });
  it.each<[string, Partial<ProspectFini>]>([
    ["désinscrit", { desinscrit: true }], ["archivé", { archive: true }], ["test", { test: true }], ["a répondu", { aRepondu: true }],
    ["sans suite", { stage: "no_follow" }], ["en discussion", { stage: "in_discussion" }], ["proposition envoyée", { stage: "proposal_sent" }], ["signé", { stage: "signed" }],
    ["séquence désinscrite", { sequence: "unsubscribed" }], ["séquence en cours", { sequence: "active" }], ["séquence arrêtée par une réponse", { sequence: "stopped_replied" }], ["sans séquence", { sequence: null }],
  ])("%s : aucune suite", (_n, x) => {
    expect(choisirSuite(p(x), O)).toBeNull();
  });
  it("aucun jour travaillé : aucune tâche proposée", () => {
    expect(choisirSuite(p(), { ...O, joursTravail: new Set() })).toBeNull();
  });
});

describe("sensDeReponse", () => {
  it("suit la tonalité lue à la réception", () => {
    expect(sensDeReponse("positive", false)).toBe("oui");
    expect(sensDeReponse("positive", true)).toBe("oui");
    expect(sensDeReponse("neutre", true)).toBe("pas_maintenant");
    expect(sensDeReponse("negative", false)).toBe("non");
    expect(sensDeReponse("neutre", false)).toBe("incertain");
    expect(sensDeReponse(null, false)).toBe("incertain");
  });
  it("« pas maintenant, revenez en mars » n'est pas un refus, même lu comme négatif", () => {
    expect(sensDeReponse("negative", true)).toBe("pas_maintenant");
  });
});
