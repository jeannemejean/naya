import { describe, expect, it } from "vitest";
import type { LignePost, LigneSuite } from "@shared/salons";
import type { FicheSalon } from "./geste";
import { partager, salonsAussi, seSuivent, type PostRelie } from "./voisins";

// Le cas du 1er janv. 2027 : Maison&Objet (vendredi 15) validé, Who's Next (samedi 16) proposé avec les mêmes posts.
const fiche = (x: Partial<FicheSalon>): FicheSalon => ({ id: 2, nom: "Who's Next", genre: "salon", debut: "2027-01-16", fin: "2027-01-18", jours: ["2027-01-16"], statut: "propose", campagnes: [], suite: null, changement: null, signal: null, ...x });
const mo = fiche({ id: 1, nom: "Maison&Objet", debut: "2027-01-14", jours: ["2027-01-15"], statut: "suivi" }), wn = fiche({});
const relie = (x: Partial<PostRelie> & { id: number }): PostRelie => ({ salonId: 1, projetId: 16, projet: "Jeanne", role: "annonce", anglais: false, titre: `post ${x.id}`, reseau: "linkedin", format: "text", jour: "2027-01-13", heure: "08:30", etat: "a_rediger", ...x });
const ligne = (x: Partial<LignePost> & { cle: string }): LignePost => ({ genre: "post", role: "annonce", projetId: 16, projet: "Jeanne", reseau: "linkedin", format: "text", jour: "2027-01-12", heure: "08:30", titre: "Je serai à Who's Next", idee: "Dire le jour", langue: null, contentId: null, repris: false, remplace: null, ...x });
const poses = [relie({ id: 439 }), relie({ id: 440, projetId: 15, jour: "2027-01-14" }), relie({ id: 442, projetId: 15, role: "apres", anglais: true, jour: "2027-01-22" }), relie({ id: 289, projetId: 15, role: "apres", jour: "2027-01-21" })];
const SUITE: LigneSuite[] = [
  ligne({ cle: "annonce-15", projetId: 15, remplace: { id: 287, titre: "Devis", vers: "2027-02-25" } }), ligne({ cle: "annonce-16" }),
  { cle: "jour-2027-01-16", genre: "jour", jour: "2027-01-16", visite: null },
  { cle: "messages", genre: "messages", jour: "2027-01-18", tacheId: 1347, repris: true, titre: "Envoyer l'idée" },
  ligne({ cle: "post-333", role: "apres", jour: "2027-01-19", contentId: 333, repris: true }),
  ligne({ cle: "post-289", role: "apres", projetId: 15, jour: "2027-01-21", contentId: 289, repris: true }),
  ligne({ cle: "apres-15-en", role: "apres", projetId: 15, jour: "2027-01-22", langue: "en" }),
];
const partage = (posts: PostRelie[], suite = SUITE) => partager({ lignes: suite }, wn, { fiches: [mo, wn], posts }).lignes;
const avec = (l: LigneSuite[]) => l.flatMap((x) => (x.genre === "post" && x.avec ? [x.contentId] : []));

describe("deux salons qui se suivent", () => {
  it("se suivent à trois jours près, dans les deux sens ; jamais un salon avec lui-même", () => {
    expect([seSuivent(mo, wn), seSuivent(wn, mo), seSuivent(mo, mo)]).toEqual([true, true, false]);
    expect(seSuivent(mo, fiche({ jours: ["2027-01-18"] }))).toBe(true);
    expect(seSuivent(mo, fiche({ jours: ["2027-01-19"] }))).toBe(false);
  });
  it("le cas Who's Next : ce que Maison&Objet dit déjà n'est pas proposé une deuxième fois", () => {
    const l = partage(poses);
    expect(avec(l)).toEqual([440, 439, 289, 442]);
    expect(l.flatMap((x) => (x.genre === "post" && !x.contentId ? [x.cle] : []))).toEqual([]);
    expect(l.find((x) => x.genre === "post" && x.contentId === 439)).toMatchObject({ titre: "post 439", jour: "2027-01-13", repris: true, remplace: null, avec: { salon: "Maison&Objet", aEcrire: true } });
    // Ce qui lui est propre reste à valider.
    expect(l.filter((x) => !(x.genre === "post" && x.avec)).map((x) => x.cle)).toEqual(["jour-2027-01-16", "messages", "post-333"]);
    expect(new Set(l.map((x) => x.cle)).size).toBe(l.length);
  });
  it("l'annonce du voisin est déjà écrite, sur un autre compte ou trop tard : celle-ci reste proposée", () => {
    const seule = [ligne({ cle: "annonce-16" })];
    for (const p of [relie({ id: 439, etat: "valide" }), relie({ id: 439, etat: "brouillon" }), relie({ id: 439, projetId: 15 }), relie({ id: 439, jour: "2027-01-16" }), relie({ id: 439, anglais: true })]) expect(partage([p], seule)).toEqual(seule);
  });
  it("le voisin n'est pas validé, ou il est loin : rien ne change", () => {
    for (const v of [{ ...mo, statut: "propose" as const }, { ...mo, statut: "annule" as const }, { ...mo, jours: ["2027-01-05"] }]) expect(partager({ lignes: SUITE }, wn, { fiches: [v, wn], posts: poses }).lignes).toEqual(SUITE);
  });
  it("un post déjà créé par une validation interrompue reste le sien", () => {
    const sien = [ligne({ cle: "annonce-16", contentId: 900 })];
    expect(partage(poses, sien)).toEqual(sien);
  });
});

describe("de quels autres salons ce post parle aussi", () => {
  const suivis = [mo, { ...wn, statut: "suivi" as const }];
  const noms = (p: PostRelie, posts: PostRelie[], fiches: FicheSalon[] = suivis) => salonsAussi(p, fiches, posts).map((f) => f.nom);
  it("l'annonce de Maison&Objet dit aussi Who's Next, une fois validé", () => {
    expect(noms(poses[0], poses)).toEqual(["Who's Next"]);
    expect(noms(poses[0], poses, [mo, wn])).toEqual([]);
  });
  it("Who's Next a son propre post du même genre sur ce compte : chacun le sien", () => {
    expect(noms(poses[0], [...poses, relie({ id: 500, salonId: 2 })])).toEqual([]);
    expect(noms(poses[0], [...poses, relie({ id: 500, salonId: 2, projetId: 15 })])).toEqual(["Who's Next"]);
  });
  it("une annonce ne parle pas d'un salon déjà commencé, ni un retour d'un salon à venir", () => {
    expect(noms({ ...poses[0], jour: "2027-01-16" }, poses)).toEqual([]);
    expect(noms(relie({ id: 7, role: "apres", jour: "2027-01-16" }), [])).toEqual([]);
    expect(noms(relie({ id: 7, role: "jour", jour: "2027-01-15" }), [])).toEqual([]);
  });
});
