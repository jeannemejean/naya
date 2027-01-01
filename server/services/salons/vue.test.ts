import { describe, expect, it } from "vitest";
import { quiReste, assemblerVue, resumer, type DonneesVue } from "./vue";

const base = (x: Partial<DonneesVue> = {}): DonneesVue => ({
  fiche: { id: 1, nom: "Who's Next", genre: "salon", lieu: "Paris", debut: "2027-01-16", fin: "2027-01-18", jours: ["2027-01-16"], statut: "suivi", campagnes: [{ id: 11, extrait: "le samedi 16" }], suite: { lignes: [] }, changement: null, signal: null, notes: "", photos: [] },
  aujourdhui: "2027-01-10", campagnes: new Map([[11, "Salons de janvier"]]), enTrain: false, medias: new Map([[3, "https://x/3.jpg"]]), rencontres: [], posts: [],
  prospects: [
    { id: 7, campagneId: 11, nom: "Léa Martin", entreprise: "Maison Léa", valide: true, messages: ["Je serai à Who's Next le samedi 16 janvier"] },
    { id: 8, campagneId: 11, nom: "Tom", entreprise: null, valide: true, messages: ["Je serai à Who's Next le samedi 16 janvier"] },
    { id: 9, campagneId: 11, nom: "Ana", entreprise: "Autre", valide: true, messages: ["Une idée pour ta marque"] },
  ],
  envoyes: [{ leadId: 7, texte: "Je serai à Who’s Next samedi", le: new Date("2027-01-06T09:00:00Z") }], ...x,
});

describe("la page d'un salon", () => {
  it("après un « finalement, j'y vais » : les messages retenus attendent à nouveau sa validation", () => {
    const b = base(), prospects = b.prospects.map((p) => ({ ...p, valide: false }));
    const { aValider, enAttente, retenus } = assemblerVue({ ...b, prospects }).prospection;
    expect(aValider).toHaveLength(enAttente);
    expect(retenus).toEqual([]);
    // Encore faux : c'est une correction qu'on lui demande, pas une validation.
    const change = assemblerVue({ ...b, prospects, fiche: { ...b.fiche, jours: ["2027-01-17"], changement: { genre: "jour", le: "2027-01-08T10:00:00.000Z", anciens: ["2027-01-16"] } } }).prospection;
    expect([change.retenus.length, change.aValider]).toEqual([enAttente, []]);
  });
  it("annulé : ce qu'elle avait prévu elle-même reste, et se dit", () => {
    const poste = (cle: string, contentId: number | null, repris: boolean) => ({ cle, genre: "post", role: "apres", contentId, repris }) as any;
    const lignes = [poste("a", 335, true), poste("b", 1002, false), poste("c", null, true), { cle: "messages", genre: "messages", jour: "2027-01-18", titre: "Écrire", tacheId: 1347, repris: true } as any];
    expect(quiReste({ lignes })).toEqual({ posts: [335], tacheId: 1347 });
    expect(quiReste({ lignes: [{ ...lignes[3], repris: false }] })).toEqual({ posts: [], tacheId: null });
    expect(quiReste(null)).toEqual({ posts: [], tacheId: null });
  });
  it("dit qui sait déjà, et qui recevra encore le message", () => {
    const v = assemblerVue(base());
    expect(v.moment).toBe("avant");
    expect(v.prospection).toEqual({ prevenues: [{ leadId: 7, campagneId: 11, nom: "Maison Léa", le: "2027-01-06", avant: false }], enAttente: 1, retenus: [], aValider: [] });
    expect(v.campagnes).toEqual([{ id: 11, nom: "Salons de janvier", extrait: "le samedi 16" }]);
  });
  it("jour changé : les messages pas partis qui disent l'ancien jour sont retenus, corrigés ils ne le sont plus", () => {
    const f = { ...base().fiche, jours: ["2027-01-17"], changement: { genre: "jour" as const, le: "2027-01-08T08:00:00.000Z", anciens: ["2027-01-16"] } };
    expect(assemblerVue(base({ fiche: f })).prospection).toMatchObject({ enAttente: 1, retenus: [{ leadId: 8, campagneId: 11 }], prevenues: [{ leadId: 7, avant: true }] });
    const p = base().prospects.map((x) => ({ ...x, messages: ["Je serai à Who's Next dimanche 17"] }));
    expect(assemblerVue(base({ fiche: f, prospects: p })).prospection.retenus).toEqual([]);
  });
  it("sur place : les marques prévenues sont listées, celles déjà cochées gardent leurs notes, sans doublon", () => {
    const v = assemblerVue(base({ aujourdhui: "2027-01-16", rencontres: [{ id: 1, leadId: 7, nom: "Maison Léa", vue: true, notes: "Lin", photos: [3, 4], canal: null, message: null, envoyeLe: null }, { id: 2, leadId: null, nom: "Croisée", vue: true, notes: "", photos: [], canal: null, message: null, envoyeLe: null }] }));
    expect(v.moment).toBe("jour");
    expect(v.rencontres.map((r) => [r.nom, r.vue, r.prevenue, r.id])).toEqual([["Croisée", true, false, 2], ["Maison Léa", true, true, 1]]);
    expect(v.rencontres[1]).toMatchObject({ personne: "Léa Martin", photos: [{ id: 3, url: "https://x/3.jpg" }] });
  });
  it("proposition vieillie : l'annonce passée glisse à demain avant qu'elle la voie", () => {
    const annonce: any = { cle: "annonce-15", genre: "post", role: "annonce", jour: "2027-01-08", contentId: null, remplace: null };
    const v = assemblerVue(base({ fiche: { ...base().fiche, statut: "propose", suite: { lignes: [annonce] } } }));
    expect(v.suite!.lignes[0].jour).toBe("2027-01-11");
  });
  it("proposé : les posts communs avec le salon de la veille se montrent une fois, et un post déplacé dit son vrai jour", () => {
    const l = (x: object): any => ({ genre: "post", role: "annonce", projetId: 15, projet: "A", reseau: "linkedin", format: "text", jour: "2027-01-12", heure: "08:30", titre: "T", idee: "", langue: null, contentId: null, repris: false, remplace: null, ...x });
    const fiche = { ...base().fiche, statut: "propose" as const, suite: { lignes: [l({ cle: "annonce-15" }), l({ cle: "post-335", role: "apres", jour: "2027-01-20", contentId: 335, repris: true }), l({ cle: "post-333", role: "apres", jour: "2027-01-21", contentId: 333, repris: true })] } };
    const voisinage = { fiches: [{ ...base().fiche, id: 7, nom: "Maison&Objet", jours: ["2027-01-15"] }], posts: [{ id: 440, salonId: 7, projetId: 15, projet: "A", role: "annonce" as const, anglais: false, titre: "Je serai à Maison&Objet", reseau: "linkedin", format: "text", jour: "2027-01-14", heure: "08:30", etat: "a_rediger" as const }] };
    const v = assemblerVue(base({ aujourdhui: "2027-01-02", fiche, voisinage, actuels: new Map([[335, { jour: "2027-02-24", heure: "08:30" }]]) }));
    expect(v.suite!.lignes.map((x: any) => [x.contentId, x.jour, x.avec?.salon])).toEqual([[440, "2027-01-14", "Maison&Objet"], [333, "2027-01-21", undefined], [335, "2027-02-24", undefined]]);
  });
  it("validé : le post commun avec le salon de la veille est sur sa page, et n'est pas compté deux fois à écrire", () => {
    const p = (x: object): any => ({ id: 440, salonId: 7, projetId: 15, projet: "A", role: "annonce", anglais: false, titre: "Je serai à Maison&Objet", reseau: "linkedin", format: "text", jour: "2027-01-14", heure: "08:30", etat: "a_rediger", ...x });
    const fiches = [base().fiche, { ...base().fiche, id: 7, nom: "Maison&Objet", jours: ["2027-01-15"] }];
    const vu = (posts: any[], x: object = {}) => assemblerVue(base({ voisinage: { fiches, posts }, ...x }));
    expect(vu([p({})]).posts).toEqual([{ id: 440, role: "annonce", titre: "Je serai à Maison&Objet", reseau: "linkedin", projet: "A", jour: "2027-01-14", heure: "08:30", etat: "a_rediger", avec: "Maison&Objet" }]);
    expect(vu([p({}), p({ id: 500, salonId: 1 })]).posts).toEqual([]); // il a sa propre annonce
    const notes = { aujourdhui: "2027-01-19", fiche: { ...base().fiche, notes: "Lin" } };
    expect(vu([p({ id: 442, role: "apres", jour: "2027-01-22" })], notes)).toMatchObject({ aEcrire: 0, posts: [{ id: 442 }] });
  });
  it("après : ce que Naya peut écrire ; un post en attente de notes n'est pas compté", () => {
    const r = { id: 1, leadId: 7, nom: "Maison Léa", vue: true, notes: "Lin", photos: [], canal: null, message: null, envoyeLe: null };
    const posts = [{ id: 52, role: "apres" as const, titre: "T", reseau: "linkedin", projet: "A", jour: "2027-01-20", heure: "08:30", etat: "a_rediger" as const }];
    expect(assemblerVue(base({ aujourdhui: "2027-01-19", rencontres: [r], posts })).aEcrire).toBe(2);
    expect(assemblerVue(base({ aujourdhui: "2027-01-19", rencontres: [{ ...r, notes: "" }], posts })).aEcrire).toBe(0);
  });
  it("une marque qui ne veut plus de message n'est pas comptée comme un texte à écrire", () => {
    const r = { id: 1, leadId: 7, nom: "Maison Léa", vue: true, notes: "Lin", photos: [], canal: null, message: null, envoyeLe: null };
    const v = assemblerVue(base({ aujourdhui: "2027-01-19", rencontres: [r], desinscrits: new Set([7]) }));
    expect([v.aEcrire, v.rencontres[0].desinscrit]).toEqual([0, true]);
  });
  it("jour changé : seule la marque qui a lu l'ancien jour, et rien depuis, est à prévenir", () => {
    const f = { ...base().fiche, changement: { genre: "jour" as const, le: "2027-01-08T08:00:00.000Z", anciens: ["2027-01-17"] } };
    // Le jour a fait un aller-retour : elle a lu le 16, c'est encore le 16.
    expect(assemblerVue(base({ fiche: f })).prospection.prevenues[0].avant).toBe(false);
    const g = { ...f, jours: ["2027-01-17"], changement: { ...f.changement, anciens: ["2027-01-16"] } };
    expect(assemblerVue(base({ fiche: g })).prospection.prevenues[0].avant).toBe(true);
    const depuis = { leadId: 7, texte: "Je serai finalement à Who's Next dimanche 17", le: new Date("2027-01-09T09:00:00Z") };
    expect(assemblerVue(base({ fiche: g, envoyes: [...base().envoyes, depuis] })).prospection.prevenues[0].avant).toBe(false);
  });
  it("résumé pour le Planning : les fiches écartées ou annulées n'y sont pas", () => {
    const f = base().fiche;
    expect(resumer([f, { ...f, id: 2, statut: "ecarte" }, { ...f, id: 3, statut: "annule" }], "2027-01-10")).toEqual([{ id: 1, nom: "Who's Next", genre: "salon", jours: ["2027-01-16"], statut: "suivi", moment: "avant", campagnes: [11] }]);
  });
});
