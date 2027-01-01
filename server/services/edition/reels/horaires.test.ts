import { describe, expect, it } from "vitest";
import { aRelire, heureLibre, premiereHeure, prochainPassage } from "./horaires";

const paris = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(d);
const a = (s: string) => new Date(s);

describe("l'heure de départ", () => {
  it.each([
    ["2027-01-05T07:00:00Z", [], "2027-01-05 17:00"],
    ["2027-01-05T15:29:00Z", [], "2027-01-05 17:00"], // 16 h 29 : trente minutes, tout juste
    ["2027-01-05T15:31:00Z", [], "2027-01-05 19:00"],
    ["2027-01-05T19:45:00Z", [], "2027-01-06 12:00"], // 20 h 45 : demain, dès midi
    ["2027-01-05T07:00:00Z", ["2027-01-05T16:00:00Z"], "2027-01-05 19:00"],
    ["2027-01-05T07:00:00Z", ["2027-01-05T16:00:00Z", "2027-01-05T17:20:00Z"], "2027-01-05 21:00"], // un post à 18 h 20
    ["2027-01-05T07:00:00Z", ["2027-01-05T15:15:00Z"], "2027-01-05 17:00"], // 16 h 15 : 45 minutes suffisent
    ["2027-03-27T20:00:00Z", [], "2027-03-28 12:00"], // la nuit du changement d'heure
  ])("à %s avec %j : %s", (maintenant, pris, attendu) => expect(paris(premiereHeure(a(maintenant), pris.map(a)))).toBe(attendu));
  it("trois Reels validés d'affilée prennent trois heures", () => {
    const pris: Date[] = [];
    for (let i = 0; i < 4; i++) pris.push(premiereHeure(a("2027-01-05T07:00:00Z"), pris));
    expect(pris.map(paris)).toEqual(["2027-01-05 17:00", "2027-01-05 19:00", "2027-01-05 21:00", "2027-01-06 12:00"]);
  });
  it("une heure choisie à moins de 45 minutes d'un autre post est prise", () => {
    expect(heureLibre(a("2027-01-05T16:00:00Z"), [a("2027-01-05T16:44:00Z")])).toBe(false);
    expect(heureLibre(a("2027-01-05T16:00:00Z"), [a("2027-01-05T16:45:00Z")])).toBe(true);
  });
});

describe("le prochain passage de Claude", () => {
  it.each([
    ["2027-01-05T05:40:00Z", "2027-01-05 07:15"], ["2027-01-05T07:00:00Z", "2027-01-05 09:15"], ["2027-01-05T09:00:00Z", "2027-01-05 11:15"],
    ["2027-01-05T14:00:00Z", "2027-01-06 07:15"], ["2027-01-08T14:00:00Z", "2027-01-11 07:15"], // vendredi après-midi : lundi
  ])("%s → %s", (m, attendu) => expect(paris(prochainPassage(a(m), [1, 2, 3, 4, 5]))).toBe(attendu));
  it("sans aucun jour réglé, rend tout de même un passage", () => expect(prochainPassage(a("2027-01-05T14:00:00Z"), [])).toBeInstanceOf(Date));
});

describe("relire Metricool après l'heure", () => {
  const prevu = a("2027-01-05T16:00:00Z");
  const min = (n: number) => new Date(prevu.getTime() + n * 60_000);
  it.each([[9, null, false], [10, null, true], [12, 10, false], [59, 10, false], [60, 10, true], [90, 61, false], [6 * 60, 61, true], [49 * 60, 48 * 60, false]])(
    "%i min après, relu à %s min : %s", (m, relu, attendu) => expect(aRelire(prevu, relu === null ? null : min(relu), min(m))).toBe(attendu));
});
