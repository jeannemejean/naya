import { describe, expect, it } from "vitest";
import type { ReelEdito } from "@shared/schema";
import { corriger, demander } from "./gestes";
import { reel } from "./faux-reel";

const MAINTENANT = new Date("2027-01-05T09:00:00Z");
const TEXTE = { titre: "PAS ENVIE.", sousTitre: "ASICS", pages: ["Une.", "Deux."], fin: { formule: "DEMAIN.", lignes: ["ASICS", "JMD"] } };
const r = (o: Partial<ReelEdito> = {}) => reel({ etat: "a_regarder", mediaId: 4, versionTexte: 2, versionVideo: 2, texte: TEXTE, legende: "Pas envie.\n\n@asics court.\n\n#ASICS", comptes: [{ nom: "ASICS", compte: "asics", vu: true }], ...o });
const patch = (l: ReturnType<typeof corriger>) => { if ("erreur" in l) throw new Error(l.erreur); return l.patch; };

describe("corriger", () => {
  it("une page corrigée : nouvelle version à monter, l'ancienne vidéo reste, la réservation tombe", () => {
    const p = patch(corriger(r({ etat: "en_montage", reserveJusqua: new Date() }), { texte: { ...TEXTE, pages: ["Une seule page, c'est court.", "Deux."] } }, MAINTENANT));
    expect(p).toMatchObject({ etat: "a_monter", versionTexte: 3, reserveJusqua: null });
    expect(p.texte!.pages[0]).toBe("Une seule page, c’est court.");
    expect("mediaId" in p).toBe(false);
  });
  it("le titre et la fin passent en capitales, les pages vides s'en vont", () => {
    expect(patch(corriger(r(), { texte: { ...TEXTE, titre: "Été", pages: ["Une.", "  ", "Deux."], fin: { formule: "à demain.", lignes: ["dior", ""] } } }, MAINTENANT)).texte)
      .toEqual({ titre: "ÉTÉ", sousTitre: "ASICS", pages: ["Une.", "Deux."], fin: { formule: "À DEMAIN.", lignes: ["DIOR"] } });
  });
  it("rien n'a changé : rien à remonter", () => expect(patch(corriger(r(), { texte: { ...TEXTE } }, MAINTENANT))).toEqual({}));
  it("la légende se corrige sans montage, et un compte retiré n'est plus identifié", () => {
    const p = patch(corriger(r(), { legende: "  Pas envie.\n\nElle court.  " }, MAINTENANT));
    expect(p).toEqual({ legende: "Pas envie.\n\nElle court.", comptes: [] });
  });
  it.each([
    ["sans page", { texte: { ...TEXTE, pages: [" "] } }], ["neuf pages", { texte: { ...TEXTE, pages: Array(9).fill("x") } }], ["page de 400 signes", { texte: { ...TEXTE, pages: ["x".repeat(400)] } }],
    ["sans titre", { texte: { ...TEXTE, titre: "" } }], ["texte d'une autre forme", { texte: { titre: "x" } }], ["légende vide", { legende: " " }], ["légende de 2 300 signes", { legende: "x".repeat(2300) }], ["rien", {}],
    ["départ illisible", { depart: "demain" }], ["départ passé", { depart: "2027-01-05T08:00:00Z" }], ["départ trop loin", { depart: "2027-06-05T08:00:00Z" }], ["musique abîmée", { musique: { titre: "x" } }],
  ])("%s : 400", (_n, corps) => expect(corriger(r(), corps, MAINTENANT)).toMatchObject({ statut: 400 }));
  it("le départ, la musique et les comptes se choisissent, et gardent le reste de l'envoi", () => {
    const musique = { audioId: "12", titre: "A", artiste: "B" };
    const p = patch(corriger(r({ envoiMetricool: { identifications: ["asics"] } }), { depart: "2027-01-06T11:00:00Z", musique, identifications: ["@Nike"] }, MAINTENANT));
    expect(p.prevuLe).toEqual(new Date("2027-01-06T11:00:00Z"));
    expect(p.envoiMetricool).toMatchObject({ musique, identifications: ["nike"] });
    expect(patch(corriger(r({ envoiMetricool: { musique } }), { musique: null }, MAINTENANT)).envoiMetricool).toEqual({ musique: null });
    expect(patch(corriger(r({ prevuLe: MAINTENANT }), { depart: null }, MAINTENANT)).prevuLe).toBeNull();
  });
  it("validé : la légende et le départ se corrigent, le texte non", () => {
    const v = r({ etat: "valide", prevuLe: new Date("2027-01-05T16:00:00Z"), envoiMetricool: { brouillon: false } });
    expect("patch" in corriger(v, { legende: "Autre." }, MAINTENANT)).toBe(true);
    expect(corriger(v, { texte: { ...TEXTE, titre: "AUTRE" } }, MAINTENANT)).toMatchObject({ statut: 409, erreur: "valide" });
    expect(corriger(v, { depart: null }, MAINTENANT)).toMatchObject({ statut: 400 });
    expect(corriger({ ...v, postStatus: "uploading" }, { legende: "Autre." }, MAINTENANT)).toMatchObject({ statut: 409, erreur: "en_cours" });
    // L'heure est passée : il est parti, ou il part.
    expect(corriger({ ...v, prevuLe: new Date("2027-01-05T08:59:00Z") }, { legende: "Autre." }, MAINTENANT)).toMatchObject({ statut: 409, erreur: "parti" });
    expect(corriger({ ...v, prevuLe: new Date("2027-01-05T09:04:00Z") }, { legende: "Autre." }, MAINTENANT)).toMatchObject({ statut: 409, erreur: "imminent" });
  });
  it("un brouillon dont l'heure est passée n'est pas parti : il lui faut d'abord une nouvelle heure", () => {
    const b = r({ etat: "valide", prevuLe: new Date("2027-01-05T08:00:00Z"), envoiMetricool: { brouillon: true } });
    expect(corriger(b, { legende: "Autre." }, MAINTENANT)).toMatchObject({ statut: 409, erreur: "brouillon_passe" });
    expect(patch(corriger(b, { depart: "2027-01-05T18:00:00Z" }, MAINTENANT)).prevuLe).toEqual(new Date("2027-01-05T18:00:00Z"));
  });
  it.each(["a_ecrire", "a_reprendre", "publie", "arrete"] as const)("%s : rien ne s'y corrige", (etat) => expect(corriger(r({ etat }), { legende: "Autre." }, MAINTENANT)).toMatchObject({ statut: 409 }));
});

describe("demander un changement", () => {
  it("s'ajoute aux demandes et passe d'abord par Naya", () => {
    const d = demander(r({ etat: "en_montage", reserveJusqua: new Date(), raison: "x", essais: 2 }), "  Une autre photo page 2. ", MAINTENANT);
    expect(d).toEqual({ patch: { etat: "a_reprendre", reserveJusqua: null, raison: null, essais: 0, demandes: [{ le: MAINTENANT.toISOString(), texte: "Une autre photo page 2.", genre: null, faite: false }] } });
  });
  it.each([["vide", "  "], ["trop longue", "x".repeat(1001)], ["absente", undefined]])("%s : 400", (_n, t) => expect(demander(r(), t, MAINTENANT)).toMatchObject({ statut: 400 }));
  it.each(["a_ecrire", "valide", "publie", "arrete"] as const)("%s : 409", (etat) => expect(demander(r({ etat }), "Autre photo.", MAINTENANT)).toMatchObject({ statut: 409, erreur: etat === "valide" ? "valide" : expect.any(String) }));
});
