import { describe, expect, it } from "vitest";
import type { EditionVue, ReelVue, SujetVue } from "@shared/edition";
import { PROSPECTS_MAX, reunir, type PostLu, type ProspectLu } from "./reunir";

const maintenant = new Date("2027-01-05T08:10:00+01:00");
const reel = (id: number, affichage: ReelVue["affichage"], depart: string | null, x: Partial<ReelVue> = {}): ReelVue => ({
  id, affichage, raison: null, texte: null, legende: "", video: { url: `https://m/${id}.mp4`, dureeS: 20 }, images: [], identifications: [], aVerifier: [],
  depart: depart ? { le: depart, choisi: false } : null, publieLe: null, demande: null, ...x,
});
const sujet = (id: number, r: ReelVue | null, x: Partial<SujetVue> = {}) => ({ id, rang: id, etat: "a_relire", marque: "ASICS", campagne: "Move Together", jour: "2027-01-05", reel: r, ...x }) as SujetVue;
const edition = (sujets: SujetVue[], avant: SujetVue[] = []) =>
  ({ jour: "2027-01-05", sujets, reels: { avant, cedes: [], pasCommence: false, prochainPassage: "2027-01-05T08:15:00.000Z", passageDemande: "2027-01-05T08:45:00.000Z", direct: false } }) as unknown as EditionVue;
const post = (id: number, scheduledFor: string, x: Partial<PostLu> = {}): PostLu => ({
  id, title: `Post ${id}`, body: "Texte", platform: "linkedin", postFormat: "document", projet: "Agence JMD", scheduledFor, etat: "brouillon", manques: [], externe: false,
  medias: [], couvertureUrl: null, erreurPublication: null, aLaMain: false, metricool: null, ...x,
});
const prospect = (id: number, x: Partial<ProspectLu> = {}): ProspectLu => ({
  id, name: `P${id}`, company: "Maison", role: "Gérante", campagne: "Lyon", campagneActive: true, stage: "messages_ready", validatedAt: null, archivedAt: null, tags: null, sequence: null, ...x,
});
const vide = { maintenant, edition: null, posts: [], prospects: [], pannes: [] };
const cles = (l: { genre: string; id: number }[]) => l.map((e) => `${e.genre}:${e.id}`);

describe("ce qui attend un oui", () => {
  it("le plus urgent d'abord, tous genres mêlés ; un prospect sans date vient après", () => {
    const v = reunir({ ...vide,
      edition: edition([sujet(1, reel(11, "a_regarder", "2027-01-05T18:00:00.000Z")), sujet(2, reel(12, "a_regarder", "2027-01-05T16:00:00.000Z"))]),
      posts: [post(5, "2027-01-05T17:00:00.000Z"), post(6, "2027-01-08T11:00:00.000Z")], prospects: [prospect(9)] });
    expect(cles(v.aVoir)).toEqual(["reel:12", "post:5", "reel:11", "post:6", "prospect:9"]);
    expect(v.aVoir[0]).toMatchObject({ genre: "reel", sujetId: 2, sujet: "ASICS, Move Together", depart: "2027-01-05T16:00:00.000Z" });
  });
  it("un Reel d'hier encore à regarder compte, un départ raté aussi ; un Reel sans vidéo attend", () => {
    const v = reunir({ ...vide, edition: edition([sujet(1, reel(11, "rate", "2027-01-05T16:00:00.000Z", { raison: "Metricool a refusé." })), sujet(2, reel(12, "texte_pret", null))],
      [sujet(3, reel(13, "a_regarder", "2027-01-05T19:00:00.000Z"))]) });
    expect(cles(v.aVoir)).toEqual(["reel:11", "reel:13"]);
  });
  it("un sujet écarté ne montre plus son Reel", () => {
    expect(reunir({ ...vide, edition: edition([sujet(1, reel(11, "a_regarder", null), { etat: "ecarte" })]) }).aVoir).toEqual([]);
  });
  it("un post n'attend que s'il est écrit, complet, à venir et né dans Naya", () => {
    const v = reunir({ ...vide, posts: [
      post(1, "2027-01-06T08:00:00.000Z"), post(2, "2027-01-06T08:00:00.000Z", { manques: ["visuel"] }), post(3, "2027-01-06T08:00:00.000Z", { etat: "a_rediger" }),
      post(4, "2027-01-06T08:00:00.000Z", { externe: true }), post(5, "2027-01-04T08:00:00.000Z"), post(6, "2027-01-06T08:00:00.000Z", { etat: "publie" })] });
    expect(cles(v.aVoir)).toEqual(["post:1"]);
  });
  it("dit par où sortira un post : seul, en brouillon dans Metricool, ou à la main", () => {
    const le = "2027-01-06T08:00:00.000Z", mc = (enBrouillon: boolean) => ({ etat: null, enBrouillon }) as any;
    const sortie = (x: Partial<PostLu>) => (reunir({ ...vide, posts: [post(1, le, x)] }).aVoir[0] as any).sortie;
    expect(sortie({})).toBe("seul");
    expect(sortie({ aLaMain: true })).toBe("a_la_main");
    expect(sortie({ metricool: mc(false) })).toBe("seul");
    expect(sortie({ metricool: mc(true) })).toBe("brouillon");
  });
  it("une story du jour se valide jusqu'à minuit, même son heure passée ; pas celle d'hier", () => {
    const v = reunir({ ...vide, posts: [post(1, "2027-01-05T06:00:00.000Z", { postFormat: "story" }), post(2, "2027-01-04T22:00:00.000Z", { postFormat: "story" }), post(3, "2027-01-05T06:00:00.000Z")] });
    expect(cles(v.aVoir)).toEqual(["post:1"]);
  });
  it("les prospects : mêmes règles que la tâche « Valider les messages »", () => {
    const v = reunir({ ...vide, prospects: [
      prospect(1), prospect(2, { campagneActive: false }), prospect(3, { stage: "identified" }), prospect(4, { tags: ["engagement"] }), prospect(5, { tags: ["naya_test"] }),
      prospect(6, { archivedAt: maintenant }), prospect(7, { sequence: "excluded_audience" })] });
    expect(cles(v.aVoir)).toEqual(["prospect:1"]);
    expect(v.aVoir[0]).toMatchObject({ nom: "P1", entreprise: "Maison", poste: "Gérante", campagne: "Lyon", depart: null });
  });
  it("dix prospects à la fois, les autres sont comptés", () => {
    const v = reunir({ ...vide, prospects: Array.from({ length: 43 }, (_, i) => prospect(i + 1)) });
    expect(v.aVoir).toHaveLength(PROSPECTS_MAX);
    expect(v.prospectsEnPlus).toBe(33);
  });
});

describe("ce qui part et ce qui est refait", () => {
  it("tout ce qu'elle a accepté et qui n'est pas parti, dans l'ordre des départs", () => {
    const v = reunir({ ...vide,
      edition: edition([sujet(1, reel(11, "programme", "2027-01-05T18:00:00.000Z"), { etat: "valide" }), sujet(2, reel(12, "en_brouillon", "2027-01-05T16:00:00.000Z"), { etat: "valide" }),
        sujet(3, reel(13, "parti", "2027-01-05T06:00:00.000Z"), { etat: "valide" }), sujet(4, reel(14, "publie", null), { etat: "valide" })]),
      posts: [post(5, "2027-01-05T17:00:00.000Z", { etat: "valide" }), post(6, "2027-01-05T06:00:00.000Z", { etat: "valide" })],
      prospects: [prospect(8, { validatedAt: new Date("2027-01-05T07:00:00Z") }), prospect(9, { validatedAt: new Date("2027-01-02T07:00:00Z") }), prospect(10, { validatedAt: new Date("2027-01-05T07:00:00Z"), sequence: "active" })] });
    expect(cles(v.partent)).toEqual(["reel:12", "post:5", "reel:11", "prospect:8"]);
    expect(v.aVoir).toEqual([]);
  });
  it("un post accepté mais refusé par Metricool, ou jamais envoyé, n'est pas annoncé comme partant", () => {
    const le = "2027-01-06T08:00:00.000Z", mc = (etat: string) => ({ etat, enBrouillon: false }) as any;
    const v = reunir({ ...vide, posts: [post(1, le, { etat: "valide", metricool: mc("echec") }), post(2, le, { etat: "valide", metricool: mc("a_envoyer") }), post(3, le, { etat: "valide", metricool: mc("programme") }), post(4, le, { etat: "valide", erreurPublication: "Jeton expiré" })] });
    expect(cles(v.partent)).toEqual(["post:3"]);
  });
  it("un post accepté qui n'est pas parti se dit, avec sa raison, même si son heure vient de passer", () => {
    const mc = (etat: string, message: string | null = null) => ({ etat, message, enBrouillon: false }) as any;
    const v = reunir({ ...vide, posts: [
      post(1, "2027-01-06T08:00:00.000Z", { etat: "valide", metricool: mc("echec", "Instagram refuse cette image.") }), post(2, "2027-01-05T06:00:00.000Z", { etat: "valide", erreurPublication: "Jeton expiré" }),
      post(3, "2027-01-06T08:00:00.000Z", { etat: "valide", metricool: mc("programme") }), post(4, "2027-01-06T08:00:00.000Z", { externe: true, etat: "valide", erreurPublication: "x" })] });
    expect(v.bloques.map(({ id, raison }) => [id, raison])).toEqual([[2, "Jeton expiré"], [1, "Instagram refuse cette image."]]);
  });
  it("un post qui attend l'accord d'un client n'est pas annoncé comme partant seul", () => {
    const v = reunir({ ...vide, posts: [post(1, "2027-01-06T08:00:00.000Z", { etat: "valide", metricool: { etat: "attente_client", enBrouillon: false } as any })] });
    expect(v.partent[0]).toMatchObject({ id: 1, sortie: "client" });
  });
  it("les vidéos qu'elle a demandé de refaire, pas celles du matin encore en montage", () => {
    const v = reunir({ ...vide, edition: edition([sujet(1, reel(11, "refaire", null, { demande: "La photo" })), sujet(2, reel(12, "montage", null)), sujet(3, reel(13, "montage", null, { demande: "Plus lent" })), sujet(4, reel(14, "reprise_texte", null, { demande: "Le titre" }))]) });
    expect(cles(v.refaits)).toEqual(["reel:11", "reel:13", "reel:14"]);
    expect(v).toMatchObject({ passageDemande: "2027-01-05T08:45:00.000Z", reelsDirects: false });
  });
  it("sans les Reels : ni passage de Claude, ni erreur ; une panne est dite", () => {
    expect(reunir({ ...vide, edition: { ...edition([]), reels: null }, pannes: ["posts"] })).toEqual({
      aVoir: [], prospectsEnPlus: 0, partent: [], bloques: [], refaits: [], passageDemande: null, reelsDirects: false, pannes: ["posts"] });
  });
});
