import { describe, it, expect, vi } from "vitest";
import type { DossierReel } from "@shared/edition";
import { schemaJson } from "../../ai/structure";
import { redigerReel, SCHEMA_RELECTURE, type DepsRedaction } from "./rediger";
import { lireEcrit, type SortieTexte } from "./texte";

const PAGES = [
  "Chez Dior, un joueur du Paris Saint-Germain noue sa cravate avec ses deux mains.", "Il en reste une troisième sur la photo. Elle est gantée.",
  "Elle arrive par la gauche, au bout d’une manche bleue, et lui remet le col en place.", "La liste des gens autorisés à faire ce geste est assez courte.",
  "Le costume porte un nom de rue.", "Nous garderions la manche, et nous couperions plutôt le visage.",
];
const LEGENDE = "À trois mains.\n\nSur ce portrait, le joueur a déjà les deux mains prises par sa cravate. Une troisième main arrive par la gauche, au bout d’une manche bleue, et lui remet le col en place.\n\nLa liste des gens autorisés à faire ce geste est assez courte. Personne ne dit à qui elle appartient. Le costume, lui, porte le nom d’une rue.\n\nNous protégerions le bord gauche de la photo avant le visage.";
const sortie = (o: Partial<SortieTexte> = {}): SortieTexte => ({
  detail: "", titre: "À trois mains.", sous_titre: "", pages: PAGES, fin_formule: "Gardez la manche.", fin_lignes: ["Dior"], legende: LEGENDE, comptes: [], mots_cles: ["Dior"], ...o,
});
const DOSSIER: DossierReel = { sources: [], images: [], comptes: [], faits: [{ n: 1, fait: "Un joueur du Paris Saint-Germain porte le costume Montaigne de Dior.", extrait: "", source: 1, image: 1 }] };
const ENTREE = { sujet: { marque: "Dior", campagne: "PSG", mecanisme: "", these: "", dates: "", stade: null, sources: [] }, dossier: DOSSIER, images: [], jour: "2026-12-24", exemples: [], demandes: [] };
/** Les phrases jugées douteuses, appel après appel. */
const deps = (textes: SortieTexte[], doutes: string[][] = [[]]) => {
  let n = 0, m = 0;
  return {
    ecrire: vi.fn(async (_: string) => textes[Math.min(n++, textes.length - 1)]),
    relire: vi.fn(async (prompt: string) => {
      const cherches = doutes[Math.min(m++, doutes.length - 1)];
      const lignes = prompt.split("\n").filter((l) => /^P\d+ \|/.test(l));
      return { phrases: lignes.map((l, i) => ({ n: i + 1, verdict: cherches.some((c) => l.includes(c)) ? "douteuse" as const : "tenue" as const, raison: "rien ne le dit" })) };
    }),
  } satisfies DepsRedaction;
};
const ecrit = (r: Awaited<ReturnType<typeof redigerReel>>) => { if ("abandon" in r) throw new Error(r.abandon); return r; };

describe("redigerReel", () => {
  it("un texte juste : une écriture, une relecture", async () => {
    const d = deps([sortie()]);
    const r = ecrit(await redigerReel(d, ENTREE));
    expect(r.ecrit.texte.pages).toEqual(PAGES);
    expect(r.reserves).toEqual([]);
    expect([d.ecrire.mock.calls.length, d.relire.mock.calls.length]).toEqual([1, 1]);
  });
  it("un fait inventé : une réécriture qui reçoit la raison, puis une nouvelle relecture", async () => {
    const d = deps([sortie({ pages: [...PAGES.slice(0, 4), "Il en existe 12.", PAGES[5]] }), sortie()]);
    ecrit(await redigerReel(d, ENTREE));
    expect(d.ecrire).toHaveBeenCalledTimes(2);
    expect(d.ecrire.mock.calls[1][0]).toContain("le nombre 12 n'est pas dans le dossier");
    expect(d.relire).toHaveBeenCalledTimes(2);
  });
  it("un doute de la relecture est transmis lui aussi", async () => {
    const d = deps([sortie()], [["Elle est gantée"], []]);
    ecrit(await redigerReel(d, ENTREE));
    expect(d.ecrire.mock.calls[1][0]).toContain("page 2, « Elle est gantée. » : rien ne le dit");
  });
  it("jamais plus de deux écritures ; la phrase qui reste douteuse est retirée", async () => {
    const d = deps([sortie()], [["Elle est gantée"]]);
    const r = ecrit(await redigerReel(d, ENTREE));
    expect(d.ecrire).toHaveBeenCalledTimes(2);
    expect(r.ecrit.texte.pages[1]).toBe("Il en reste une troisième sur la photo.");
  });
  it("une page entière douteuse est retirée tant qu'il en reste cinq", async () => {
    expect(ecrit(await redigerReel(deps([sortie()], [["nom de rue"]]), ENTREE)).ecrit.texte.pages).toEqual([...PAGES.slice(0, 4), PAGES[5]]);
  });
  it("plus assez de pages : abandon, avec une raison simple", async () => {
    const r = await redigerReel(deps([sortie()], [["nom de rue", "assez courte"]]), ENTREE);
    expect(r).toEqual({ abandon: "Trop de phrases ne se vérifient pas sur ce sujet." });
  });
  it("la seule page au « nous » est douteuse, ou le titre : abandon", async () => {
    expect(await redigerReel(deps([sortie()], [["plutôt le visage"]]), ENTREE)).toHaveProperty("abandon");
    expect(await redigerReel(deps([sortie()], [["À TROIS MAINS"]]), ENTREE)).toHaveProperty("abandon");
  });
  it("une phrase douteuse de la légende, une ligne de fin et la petite ligne sont retirées", async () => {
    const d = deps([sortie({ sous_titre: "Dior au Parc", fin_lignes: ["Dior", "Au Parc"] })], [["à qui elle appartient", "AU PARC", "au Parc"]]);
    const e = ecrit(await redigerReel(d, ENTREE)).ecrit;
    expect(e.legende).not.toContain("à qui elle appartient");
    expect(e.legende.split("\n\n")).toHaveLength(4);
    expect(e.texte.sousTitre).toBe("");
    expect(e.texte.fin.lignes).toEqual(["DIOR", "JMD"]);
  });
  it("un défaut de forme qui reste n'arrête pas le Reel : il est gardé en réserve", async () => {
    const d = deps([sortie({ titre: "La troisième main qui remet le col" })]);
    const r = ecrit(await redigerReel(d, ENTREE));
    expect(r.reserves.map((x) => x.ou)).toEqual(["titre"]);
  });
  it("la réécriture est pire que la première version : la première revient, sans ses phrases douteuses", async () => {
    const d = deps([sortie(), sortie({ pages: ["Il en existe 12.", "Et 13.", "Et 14."] })], [["Elle est gantée"]]);
    expect(ecrit(await redigerReel(d, ENTREE)).ecrit.texte.pages[1]).toBe("Il en reste une troisième sur la photo.");
  });
  it("la relecture connaît la marque, la campagne, les dates et les titres des sources : ils sont déjà vérifiés", async () => {
    const d = deps([sortie()]);
    const dossier = { ...DOSSIER, sources: [{ n: 1, url: "https://mag.fr/a", titre: "Dior dresses PSG <b>", editeur: "Mag", nature: "presse" as const }] };
    await redigerReel(d, { ...ENTREE, dossier, sujet: { ...ENTREE.sujet, campagne: "Garde-robe d'hiver", dates: "présentée le 23 décembre 2026" } });
    for (const m of ["marque : Dior", "campagne : Garde-robe d'hiver", "dates : présentée le 23 décembre 2026", "Mag : Dior dresses PSG &lt;b&gt;"]) expect(d.relire.mock.calls[0][0]).toContain(m);
  });
  describe("une demande de changement", () => {
    const avant = lireEcrit(sortie());
    const reprise = { ecrit: avant, demande: "Dis que la photo a été prise à Lyon." };
    it("part du texte en place, et ce qu'elle affirme compte comme un fait", async () => {
      const d = deps([sortie({ pages: [...PAGES.slice(0, 4), "La photo vient de Lyon.", PAGES[5]] })]);
      const r = ecrit(await redigerReel(d, { ...ENTREE, reprise }));
      expect(r.ecrit.texte.pages[4]).toBe("La photo vient de Lyon.");
      expect(d.ecrire).toHaveBeenCalledTimes(1);
      const prompt = d.ecrire.mock.calls[0][0];
      for (const m of ["LA VERSION EN PLACE", PAGES[1], "Dis que la photo a été prise à Lyon."]) expect(prompt).toContain(m);
      expect(d.relire.mock.calls[0][0]).toContain("Dis que la photo a été prise à Lyon.");
    });
    it("ne touche pas aux phrases déjà en place, même si la relecture en doute aujourd'hui", async () => {
      const d = deps([sortie({ pages: [...PAGES.slice(0, 5), "Nous garderions la manche."] })], [["Elle est gantée"]]);
      const r = ecrit(await redigerReel(d, { ...ENTREE, reprise }));
      expect(r.ecrit.texte.pages[1]).toBe(PAGES[1]);
      expect(d.ecrire).toHaveBeenCalledTimes(1);
    });
    it("une phrase nouvelle et fausse est refusée comme d'habitude", async () => {
      const d = deps([sortie({ pages: [...PAGES.slice(0, 4), "Il en existe 12.", PAGES[5]] })]);
      expect(ecrit(await redigerReel(d, { ...ENTREE, reprise })).ecrit.texte.pages).not.toContain("Il en existe 12.");
    });
  });
  it("un numéro inventé par la relecture est ignoré", async () => {
    const d = { ...deps([sortie()]), relire: vi.fn(async () => ({ phrases: [{ n: 99, verdict: "douteuse" as const, raison: "x" }] })) };
    ecrit(await redigerReel(d, ENTREE));
    expect(d.ecrire).toHaveBeenCalledTimes(1);
  });
  it("le schéma est accepté par les sorties structurées", () => expect(JSON.stringify(schemaJson(SCHEMA_RELECTURE))).toContain('"enum":["tenue","douteuse"]'));
});
