import { describe, expect, it } from "vitest";
import { classer } from "../../reprise/tri";
import { reel } from "./faux-reel";
import { planTaches, SOURCE_ALERTE, SOURCE_MATIN, type TacheEdito } from "./taches";

const a = (h: string, jour = "2027-01-05") => new Date(`${jour}T${h}:00+01:00`);
const t = (o: Partial<TacheEdito> = {}): TacheEdito => ({ id: 1, source: SOURCE_MATIN, completed: false, archivee: false, jour: "2027-01-05", reelId: null, rangee: false, ...o });
const ouvert = (etat: any, o: any = {}, s: any = {}) => ({ r: reel({ id: 7, sujetId: 70, etat, videoLe: etat === "a_regarder" ? a("07:40") : null, ...o }), s: { jour: "2027-01-05", rang: 1, etat: "a_relire", ...s } });
const plan = (o: any = {}) => planTaches({ maintenant: a("08:10"), travaille: true, ouverts: [ouvert("a_regarder")], taches: [], ...o });
const RIEN = { creer: [], ranger: [], ressortir: [] };

describe("« Regarder les Reels du matin »", () => {
  it("dès la première vidéo : une tâche de dix minutes, vers L'édito", () => {
    expect(plan().creer).toEqual([expect.objectContaining({ source: SOURCE_MATIN, title: "Regarder les Reels du matin", estimatedDuration: 10, scheduledDate: "2027-01-05", actionData: { lien: "/edito", jour: "2027-01-05" } })]);
    expect(plan({ ouverts: [ouvert("a_monter")] })).toEqual(RIEN);
  });
  it("une seule par jour ; si Jeanne l'a cochée ou rangée, aucune autre ce jour-là", () => {
    for (const x of [{}, { completed: true }, { archivee: true }]) expect(plan({ taches: [t(x)] })).toEqual(RIEN);
  });
  it("tout est validé ou écarté : rangée ; une nouvelle vidéo la ressort", () => {
    expect(plan({ ouverts: [ouvert("valide", { prevuLe: a("17:00") }, { etat: "valide" }), ouvert("a_regarder", {}, { etat: "ecarte" })], taches: [t()] })).toEqual({ ...RIEN, ranger: [1] });
    expect(plan({ taches: [t({ archivee: true, rangee: true })] })).toEqual({ ...RIEN, ressortir: [1] });
  });
  it("le lendemain, celle de la veille se range et une nouvelle arrive si des Reels attendent", () => {
    const p = plan({ maintenant: a("08:10", "2027-01-06"), taches: [t()] });
    expect(p.ranger).toEqual([1]);
    expect(p.creer[0].scheduledDate).toBe("2027-01-06");
  });
  it("jamais avant 7 h 30, ni un jour sans travail", () => {
    expect(plan({ maintenant: a("00:02", "2027-01-06") })).toEqual(RIEN);
    expect(plan({ travaille: false })).toEqual(RIEN);
  });
});

describe("les alertes", () => {
  it("à 9 h 30, aucune vidéo commencée : une alerte, rangée à la première réservation", () => {
    const attend = [ouvert("a_monter")];
    expect(plan({ maintenant: a("09:29"), ouverts: attend })).toEqual(RIEN);
    expect(plan({ maintenant: a("09:30"), ouverts: attend }).creer).toEqual([expect.objectContaining({ source: SOURCE_ALERTE, actionData: { lien: "/edito", jour: "2027-01-05" } })]);
    expect(plan({ maintenant: a("09:30"), ouverts: attend, taches: [t({ source: SOURCE_ALERTE })] })).toEqual(RIEN);
    expect(plan({ maintenant: a("09:30"), ouverts: [ouvert("en_montage", { reserveJusqua: a("10:20") })], taches: [t({ source: SOURCE_ALERTE })] })).toEqual({ ...RIEN, ranger: [1] });
  });
  it("les Reels de la veille, eux, n'en font pas une", () => expect(plan({ maintenant: a("09:30"), ouverts: [ouvert("a_monter", { jour: "2027-01-04" })] }).creer).toEqual([]));
  it("un Reel raté réparé, annulé ou trop ancien : son alerte se range ; encore raté, elle reste", () => {
    const taches = [t({ source: SOURCE_ALERTE, reelId: 7 })];
    const rate = (o: any = {}) => [ouvert("valide", { postStatus: "failed", prevuLe: a("17:00"), ...o }, { etat: "valide" })];
    expect(plan({ ouverts: rate(), taches })).toEqual(RIEN);
    expect(plan({ ouverts: rate({ postStatus: "pending" }), taches }).ranger).toEqual([1]);
    expect(plan({ ouverts: [], taches }).ranger).toEqual([1]);
    expect(plan({ maintenant: a("08:10", "2027-01-08"), ouverts: rate(), taches }).ranger).toEqual([1]);
  });
  it("« Retire ce post à la main » reste tant que Metricool ne l'a pas retiré", () => {
    const taches = [t({ source: SOURCE_ALERTE, reelId: 7 })];
    expect(plan({ ouverts: [ouvert("valide", { postStatus: "pending", lastError: "Retire ce post de Metricool à la main.", prevuLe: a("17:00") }, { etat: "valide" })], taches })).toEqual(RIEN);
  });
  it("la reprise de minuit ne les touche pas", () => {
    for (const source of [SOURCE_MATIN, SOURCE_ALERTE]) expect(classer({ id: 1, source })).toEqual({ genre: "ignorer" });
  });
});
