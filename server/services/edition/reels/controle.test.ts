import { describe, it, expect } from "vitest";
import type { DossierReel, EcritReel } from "@shared/edition";
import { controler, phrases, unites } from "./controle";
import { EXEMPLES_DECEMBRE } from "./exemples";

const JOUR = "2026-12-24";
const SUJET = { marque: "Dior", campagne: "Garde-robe Dior pour le PSG" };
const fait = (n: number, f: string, extrait = "") => ({ n, fait: f, extrait, source: 1, image: extrait ? null : 1 });
const DOSSIER: DossierReel = {
  sources: [{ n: 1, url: "https://mag.fr/a", titre: "Dior dresses PSG", editeur: "Mag", nature: "presse" }], images: [{ n: 1, url: "https://mag.fr/a.jpg", source: 1 }], comptes: [],
  faits: [
    fait(1, "Theo Wenner photographie un joueur du Paris Saint-Germain en costume Montaigne.", "Theo Wenner captures the players in the « Montaigne » suit"),
    fait(2, "Une main inconnue remet le col du joueur."), fait(3, "Le héros avait couru 30 000 kilomètres.", "he had run 30,000 kilometres in Japan"),
    fait(4, "98 % des pièces sont nouvelles.", "98% new pieces"), fait(5, "La boutique ouvre le 14 janvier 2027.", "opens on January 14, 2027"), fait(6, "Partenariat lancé en 2021.", "since September 2021"),
  ],
};
const PAGES = [
  "Chez Dior, un joueur du Paris Saint-Germain noue sa cravate avec ses deux mains.", "Il en reste une troisième sur la photo.",
  "Elle arrive par la gauche, au bout d’une manche bleue, et lui remet le col en place.", "La liste des gens autorisés à faire ce geste est assez courte.",
  "Nous garderions la manche, et nous couperions plutôt le visage.",
];
const LEGENDE = "À trois mains.\n\n" + "Sur ce portrait de Theo Wenner, le joueur a déjà les deux mains prises par sa cravate. Une troisième main arrive par la gauche. ".repeat(3) + "\n\nNous protégerions le bord gauche.";
const ecrit = (o: { pages?: string[]; titre?: string; legende?: string; sousTitre?: string; lignes?: string[] } = {}): EcritReel => ({
  texte: { titre: o.titre ?? "À TROIS MAINS.", sousTitre: o.sousTitre ?? "", pages: o.pages ?? PAGES, fin: { formule: "GARDEZ LA MANCHE.", lignes: o.lignes ?? ["DIOR × PSG", "JMD"] } },
  legende: o.legende ?? LEGENDE, motsCles: ["#Dior"], comptes: [],
});
/** La page 2 remplacée par cette phrase. */
const avec = (phrase: string) => controler(ecrit({ pages: [PAGES[0], phrase, ...PAGES.slice(2)] }), DOSSIER, SUJET, JOUR);
const graves = (phrase: string) => avec(phrase).filter((d) => d.grave).map((d) => d.raison);

describe("phrases", () => {
  it("coupe aux points, pas dans les nombres ni les abréviations d'heure", () => {
    expect(phrases("Quoi ? Une main. À 16 h 57, rien.")).toEqual(["Quoi ?", "Une main.", "À 16 h 57, rien."]);
    expect(phrases("Nous lisons « Quoi ? » sur le mur. Fin…")).toEqual(["Nous lisons « Quoi ? » sur le mur.", "Fin…"]);
  });
});

describe("unites", () => {
  it("chaque phrase a sa place", () => {
    const u = unites(ecrit({ sousTitre: "Dior × PSG" }));
    expect(u.slice(0, 3)).toEqual([{ ou: "titre", phrase: "À TROIS MAINS." }, { ou: "sousTitre", phrase: "Dior × PSG" }, { ou: 0, phrase: PAGES[0] }]);
    expect(u.filter((x) => x.ou === "fin").map((x) => x.phrase)).toEqual(["GARDEZ LA MANCHE.", "DIOR × PSG"]);
  });
});

describe("controler : les faits", () => {
  it("un texte juste passe", () => expect(controler(ecrit(), DOSSIER, SUJET, JOUR)).toEqual([]));
  it("un nombre absent du dossier", () => expect(graves("Il en porte 12 sur la photo.")[0]).toContain("12"));
  it("un nombre écrit autrement dans la source est accepté", () => {
    expect(graves("Il a couru 30 000 kilomètres, et 98 % des pièces sont nouvelles.")).toEqual([]);
    expect(graves("Il a couru 30\u202f000 kilomètres.")).toEqual([]);
    expect(graves("Il a couru 3 000 kilomètres.")[0]).toContain("3000");
  });
  it("les nombres de la fin et de la légende comptent aussi", () => {
    expect(controler(ecrit({ lignes: ["EN VENTE LE 17 MARS", "JMD"] }), DOSSIER, SUJET, JOUR).some((d) => d.grave && d.ou === "fin")).toBe(true);
    expect(controler(ecrit({ legende: `${LEGENDE} Il en existe 41.` }), DOSSIER, SUJET, JOUR).some((d) => d.grave && d.ou === "legende")).toBe(true);
  });
  it("un nom propre absent du dossier, hors début de phrase", () => {
    expect(graves("La photo est signée Steven Meisel.").join()).toContain("Meisel");
    expect(graves("Theo Wenner photographie le costume Montaigne.")).toEqual([]);
    expect(graves("Personne ne sait à qui elle est.")).toEqual([]);
  });
  it("un pays écrit en français quand la source est en anglais", () => expect(graves("Le héros a couru au Japon.")).toEqual([]));
  it("une citation absente du dossier", () => {
    expect(graves("Le costume s’appelle « Montaigne ».")).toEqual([]);
    expect(graves("Le costume s’appelle « Avenue »").join()).toContain("Avenue");
  });
  it("une date à venir racontée au passé", () => {
    expect(graves("La boutique a ouvert le 14 janvier 2027.").join()).toContain("à venir");
    expect(graves("La boutique est ouverte depuis le 14 janvier.").join()).toContain("à venir");
    for (const p of ["La boutique ouvrira le 14 janvier 2027.", "Ouverture prévue le 14 janvier 2027.", "La boutique est annoncée pour le 14 janvier.", "Dior a prévu d’ouvrir le 14 janvier."]) expect(graves(p)).toEqual([]);
  });
  it("« je » et le site", () => {
    expect(graves("Je garderais la manche.").join()).toContain("je");
    expect(graves("J’ai regardé la manche.").join()).toContain("je");
    expect(graves("La suite est sur agencejmd.com.").length).toBe(1);
  });
  it("aucune page au « nous »", () => {
    const d = controler(ecrit({ pages: [...PAGES.slice(0, 4), "On garderait la manche, et on couperait plutôt le visage."] }), DOSSIER, SUJET, JOUR);
    expect(d).toEqual([expect.objectContaining({ grave: true, phrase: "", raison: expect.stringContaining("nous") })]);
  });
  it("un compte écrit à la main", () => expect(controler(ecrit({ legende: `${LEGENDE} Chez @inconnu.` }), DOSSIER, SUJET, JOUR).some((d) => d.grave && d.raison.includes("@inconnu"))).toBe(true));
});

describe("controler : la forme", () => {
  const legers = (phrase: string) => avec(phrase).filter((d) => !d.grave).length;
  it("les tournures refusées par Jeanne", () => {
    for (const p of ["Ce n’est pas une main. C’est un message.", "Derrière la manche, il y a une équipe.", "Cette campagne questionne le luxe.", "Une marque doit savoir couper.", "La photo incarne le club.", "Ce n’est pas une pose, c’est un aveu."]) expect(legers(p), p).toBeGreaterThan(0);
  });
  it("« interroger » quelqu'un pour de vrai passe", () => expect(legers("La fondatrice interroge elle-même les auteurs.")).toBe(0));
  it("une négation simple passe", () => expect(legers("Ce n’est pas la sienne.")).toBe(0));
  it("trop court ou trop long", () => {
    expect(controler(ecrit({ pages: PAGES.slice(1) }), DOSSIER, SUJET, JOUR).some((d) => d.raison.includes("pages"))).toBe(true);
    expect(controler(ecrit({ pages: [...PAGES, ...PAGES, ...PAGES] }), DOSSIER, SUJET, JOUR).some((d) => d.grave && d.raison.includes("mots"))).toBe(true);
    expect(controler(ecrit({ titre: "LA TROISIÈME MAIN QUI REMET LE COL" }), DOSSIER, SUJET, JOUR)[0].ou).toBe("titre");
    expect(controler(ecrit({ legende: "Trop courte." }), DOSSIER, SUJET, JOUR).map((d) => d.ou)).toEqual(["legende"]);
  });
  it("les dix Reels publiés n'ont aucun défaut de forme", () => {
    for (const e of EXEMPLES_DECEMBRE) {
      const { legende, motsCles, ...texte } = e;
      const sansComptes = legende.replace(/@/g, "");
      const d = controler({ texte, legende: sansComptes, motsCles, comptes: [] }, DOSSIER, SUJET, "2026-12-20").filter((x) => !x.grave || x.phrase === "");
      expect(d, e.titre).toEqual([]);
    }
  });
});
