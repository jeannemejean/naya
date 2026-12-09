import { describe, expect, it } from "vitest";
import type { StatPostMc } from "../metricool/client";
import { aArchiver, apparier, choisirReel, scoreReel, type ReelCandidat } from "./choisir";

const MAINTENANT = new Date("2026-12-10T08:00:00Z");
const ilYa = (j: number) => new Date(MAINTENANT.getTime() - j * 86400000).toISOString();
const reel = (id: number, x: Partial<ReelCandidat> = {}): ReelCandidat => ({
  id, publieLe: ilYa(5), script: "Mon script", platformPostId: null, legende: `Légende ${id}`, dejaDecline: false, ...x,
});
const stat = (x: Partial<StatPostMc>): StatPostMc => ({
  reseau: "instagram", publieLe: ilYa(5), texte: "", url: null, portee: null, vues: 1000, interactions: null, enregistrements: 10, partages: 10, ...x,
});

describe("choix du Reel de la semaine", () => {
  it("trop récent (2 jours) ou trop vieux (15 jours) : pas candidat", () => {
    expect(choisirReel([reel(1, { publieLe: ilYa(2) }), reel(2, { publieLe: ilYa(15) })], [], MAINTENANT)).toBeNull();
    expect(choisirReel([reel(3, { publieLe: ilYa(3) })], [], MAINTENANT)?.id).toBe(3);
    expect(choisirReel([reel(4, { publieLe: ilYa(14) })], [], MAINTENANT)?.id).toBe(4);
  });
  it("sans script : pas candidat", () => {
    expect(choisirReel([reel(1, { script: null }), reel(2, { script: "   " })], [], MAINTENANT)).toBeNull();
  });
  it("un Reel déjà décliné en article n'est plus candidat", () => {
    expect(choisirReel([reel(1, { dejaDecline: true })], [], MAINTENANT)).toBeNull();
  });
  it("le mieux noté l'emporte (enregistrements + partages par vue)", () => {
    const reels = [reel(1, { platformPostId: "AAA" }), reel(2, { platformPostId: "BBB" })];
    const stats = [
      stat({ url: "https://www.instagram.com/reel/AAA/", vues: 10000, enregistrements: 50, partages: 50 }),
      stat({ url: "https://www.instagram.com/reel/BBB/", vues: 1000, enregistrements: 40, partages: 20 }),
    ];
    expect(choisirReel(reels, stats, MAINTENANT)?.id).toBe(2);
  });
  it("sans chiffres : le plus récent, après les Reels mesurés", () => {
    const reels = [reel(1, { publieLe: ilYa(4) }), reel(2, { publieLe: ilYa(10), platformPostId: "M" }), reel(3, { publieLe: ilYa(6) })];
    expect(choisirReel(reels, [stat({ url: "https://instagram.com/reel/M/" })], MAINTENANT)?.id).toBe(2);
    expect(choisirReel([reel(1, { publieLe: ilYa(4) }), reel(3, { publieLe: ilYa(6) })], [], MAINTENANT)?.id).toBe(1);
  });
  it("appariement par identifiant puis par jour et légende", () => {
    const parId = stat({ url: "https://www.instagram.com/reel/XYZ/" });
    expect(apparier(reel(1, { platformPostId: "XYZ" }), [parId])).toBe(parId);
    const parJour = stat({ publieLe: ilYa(5), texte: "Légende 7 et la suite du texte qui continue" });
    expect(apparier(reel(7, { legende: "Légende 7 et la suite du texte" }), [parJour])).toBe(parJour);
    expect(apparier(reel(8, { legende: "Autre chose" }), [parJour])).toBeNull();
  });
  it("score : rien sans vues", () => {
    expect(scoreReel(stat({ vues: 0 }))).toBeNull();
    expect(scoreReel(stat({ enregistrements: null, partages: null }))).toBeNull();
    expect(scoreReel(stat({ vues: 100, enregistrements: 3, partages: 2 }))).toBeCloseTo(0.05);
  });
  it("un brouillon de plus de 14 jours est à archiver", () => {
    expect(aArchiver(ilYa(15), MAINTENANT)).toBe(true);
    expect(aArchiver(ilYa(13), MAINTENANT)).toBe(false);
  });
});

describe("apparier (légende courte)", () => {
  it("une légende trop courte ne se rapproche pas d'un autre Reel du même jour", () => {
    const r: ReelCandidat = { id: 1, publieLe: "2026-12-03T09:00:00Z", script: "s", platformPostId: null, legende: "🔥", dejaDecline: false };
    const s = { reseau: "instagram", publieLe: "2026-12-03T10:00:00Z", texte: "🔥 autre reel du jour", url: null, portee: 1, vues: 10, interactions: 1, enregistrements: 1, partages: 1 };
    expect(apparier(r, [s])).toBeNull();
  });
});
