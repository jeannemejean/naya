import { describe, expect, it } from "vitest";
import type { ReelEdito } from "@shared/schema";
import { reel } from "./faux-reel";
import { propositions, vueReels } from "./vue";

const a = (h: string, jour = "2027-01-05") => new Date(`${jour}T${h}:00+01:00`);
const heure = (d?: Date | string | null) => d && new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
const top = { jour: "2027-01-05", morceaux: [1, 2, 3, 4].map((n) => ({ rang: n, audioId: `a${n}`, titre: `T${n}`, artiste: `A${n}`, explicite: false })) };
const s = (id: number, o: any = {}) => ({ id, rang: id, etat: "a_relire", jour: "2027-01-05", marque: `M${id}`, campagne: `C${id}`, sources: [], ...o }) as any;
const r = (id: number, o: Partial<ReelEdito> = {}) => reel({ id: 100 + id, sujetId: id, etat: "a_regarder", mediaId: id, versionTexte: 1, versionVideo: 1, videoLe: a("07:40"), ...o });
const vue = (o: any = {}) => vueReels({
  jour: "2027-01-05", maintenant: a("08:10"), jours: [1, 2, 3, 4, 5], sujets: [s(1), s(2), s(3)], reels: [r(1), r(2), r(3)], avant: [], videos: new Map([[1, "https://m/1.mp4"]]), occupees: [], top, recentes: new Set<string>(), direct: false, ...o,
});

describe("propositions", () => {
  it("chacun son heure et sa musique, sans reprendre ce qui est déjà choisi", () => {
    const p = propositions([r(1), r(2, { prevuLe: a("17:00"), envoiMetricool: { musique: { audioId: "a1", titre: "T1", artiste: "A1" } } }), r(3)], { maintenant: a("08:10"), occupees: [], top, recentes: new Set(["a2"]) });
    expect([101, 102, 103].map((id) => heure(p.get(id)?.depart))).toEqual(["19:00", undefined, "21:00"]);
    expect([101, 102, 103].map((id) => p.get(id)?.musique?.audioId)).toEqual(["a3", undefined, "a4"]);
  });
  it("une heure choisie et passée en reprend une nouvelle, comme un départ raté ; à venir, elle reste", () => {
    const rate = { etat: "valide" as const, postStatus: "failed", envoiMetricool: { brouillon: false } };
    const v = vue({ maintenant: a("17:12"), sujets: [s(1), s(2, { etat: "valide" }), s(3, { etat: "valide" })], reels: [r(1, { prevuLe: a("17:00") }), r(2, { ...rate, prevuLe: a("17:00") }), r(3, { ...rate, prevuLe: a("20:00") })] });
    expect([1, 2, 3].map((n) => [heure(v.par.get(n)!.depart!.le), v.par.get(n)!.depart!.choisi])).toEqual([["19:00", false], ["21:00", false], ["20:00", true]]);
    expect(v.par.get(2)!.affichage).toBe("rate");
  });
  it("« sans musique » est un choix ; sans top, aucune proposition", () => {
    expect(propositions([r(1, { envoiMetricool: { musique: null } })], { maintenant: a("08:10"), occupees: [], top, recentes: new Set() }).get(101)!.musique).toBeUndefined();
    expect(propositions([r(1)], { maintenant: a("08:10"), occupees: [], top: { jour: null, morceaux: [] }, recentes: new Set() }).get(101)!.musique).toBeUndefined();
  });
});

describe("la vue des Reels", () => {
  it("chaque sujet avec son Reel, sa vidéo et sa proposition", () => {
    const v = vue();
    expect(v.par.get(1)).toMatchObject({ affichage: "a_regarder", video: { url: "https://m/1.mp4" }, musique: { titre: "T1", artiste: "A1" }, depart: { choisi: false } });
    expect([1, 2, 3].map((n) => heure(v.par.get(n)!.depart!.le))).toEqual(["17:00", "19:00", "21:00"]);
  });
  it("les jours d'avant d'abord, sans ceux d'aujourd'hui, ni les finis, ni les écartés ; ils prennent les premières heures", () => {
    const hier = { jour: "2027-01-04" };
    const avant = [{ s: s(9, hier), r: r(9, hier) }, { s: s(8, { ...hier, etat: "ecarte" }), r: r(8, hier) }, { s: s(7, hier), r: r(7, { ...hier, etat: "publie" }) }, { s: s(1), r: r(1) }, { s: s(6, { jour: "2026-12-28" }), r: r(6, { jour: "2026-12-28", videoLe: a("07:40", "2026-12-28") }) }];
    const v = vue({ avant });
    expect(v.reels.avant.map((x) => x.id)).toEqual([9]);
    expect(heure(v.reels.avant[0].reel!.depart!.le)).toBe("17:00");
    expect(heure(v.par.get(1)!.depart!.le)).toBe("19:00");
  });
  it("un autre jour que le sien : ni jours d'avant, ni encart", () => {
    const v = vue({ jour: "2027-01-04", avant: [{ s: s(9), r: r(9) }], reels: [r(1, { etat: "a_monter", mediaId: null, videoLe: null })] });
    expect(v.reels).toMatchObject({ avant: [], pasCommence: false });
  });
  it("les sujets qui ont cédé leur place, avec leur raison", () => {
    expect(vue({ sujets: [s(1, { etat: "sans_sources", marque: "Dior", campagne: "Garde-robe Dior" })], reels: [] }).reels.cedes[0].nom).toBe("Garde-robe Dior");
    expect(vue({ sujets: [s(1, { etat: "sans_sources" }), s(2)], reels: [r(1, { etat: "arrete", raison: "Une seule photo." }), r(2)] }).reels.cedes).toEqual([{ id: 1, nom: "M1, C1", raison: "Une seule photo." }]);
  });
  it.each([
    ["8 h 00, aucun pris", "08:00", {}, true], ["7 h 59", "07:59", {}, false], ["un texte encore en cours", "08:00", { etat: "a_ecrire" }, true],
    ["l'un est réservé", "08:00", { etat: "en_montage", reserveJusqua: a("08:20") }, false], ["l'un l'a été puis s'est arrêté", "09:00", { etat: "en_montage", reserveJusqua: a("08:20") }, false],
    ["l'un est déjà rendu", "08:00", { etat: "a_regarder", videoLe: a("07:50") }, false],
  ])("encart « pas commencé » : %s → %s", (_n, h, o, attendu) => {
    const pret = { etat: "a_monter" as const, mediaId: null, videoLe: null };
    expect(vue({ maintenant: a(h), reels: [r(1, { ...pret, ...(o as any) }), r(2, pret)] }).reels.pasCommence).toBe(attendu);
  });
  it("le prochain passage de Claude ; une demande laisse d'abord à Naya le temps de la lire", () => {
    const passages = (h: string) => { const { prochainPassage, passageDemande } = vue({ maintenant: a(h) }).reels; return [heure(prochainPassage), heure(passageDemande)]; };
    expect(passages("08:10")).toEqual(["09:15", "09:15"]);
    expect(passages("09:12")).toEqual(["09:15", "11:15"]);
  });
});
