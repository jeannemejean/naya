import { describe, it, expect, vi } from "vitest";
import type { Magazine } from "@shared/edition";
import { aPlusieurs, faireLeTour, fenetreHeures } from "./tour";
import { cleAdresse, garderRecents, regrouper } from "./regrouper";
import { RECHERCHES_MAX, requetesDuJour } from "./recherches";
import type { ArticleLu } from "./flux";

const T = new Date("2026-12-23T05:30:00Z");
const a = (titre: string, o: Partial<ArticleLu> = {}): ArticleLu => ({ titre, resume: "", url: `https://m.fr/${encodeURIComponent(titre)}`, magazine: "M", date: "2026-12-22T10:00:00.000Z", ...o });
const mag = (nom: string, o: Partial<Magazine> = {}): Magazine => ({ nom, url: `https://${nom}.fr/`, type: "flux", langue: "fr", actif: true, ...o });
const rss = (titre: string, date = "2026-12-22T10:00:00Z") => `<item><title>${titre}</title><link>https://m.fr/${encodeURIComponent(titre)}</link><pubDate>${date}</pubDate></item>`;

describe("regrouper", () => {
  it("la même page à un paramètre de suivi près : un seul article", () => {
    expect(cleAdresse("https://www.m.fr/a/?utm_source=rss")).toBe(cleAdresse("https://m.fr/a"));
    expect(cleAdresse("https://m.fr/?id=1")).not.toBe(cleAdresse("https://m.fr/?id=2"));
    const p = regrouper([a("Mixa suit la routine du soleil", { url: "https://m.fr/x?utm_medium=rss", date: null }), a("Mixa suit la routine du soleil", { url: "https://m.fr/x" })]);
    expect(p).toHaveLength(1);
    expect(p[0].articles).toEqual([expect.objectContaining({ url: "https://m.fr/x", date: "2026-12-22T10:00:00.000Z" })]);
  });
  it("deux magazines sur la même campagne : une piste, deux magazines", () => {
    const p = regrouper([a("COS unveils Spring Festival campaign with Cai Xukun"), a("Cai Xukun, trois fois chez COS", { magazine: "N", resume: "Un portrait aux miroirs." })]);
    expect(p).toEqual([expect.objectContaining({ n: 1, magazines: 2, resume: "Un portrait aux miroirs.", origine: "magazine" })]);
  });
  it("une même marque, deux sujets : deux pistes", () => {
    expect(regrouper([a("Burberry opens Shanghai flagship with teahouse"), a("Burberry names Daniel Lee successor")])).toHaveLength(2);
  });
  it("les mots de la presse ne rapprochent pas deux sujets", () => {
    expect(regrouper([a("H&M Sells Stake in Textile Startup"), a("Armani Sells Stake to L’Oréal"), a("The Deals That Shaped 2026"), a("The Trends That Shaped 2026")])).toHaveLength(4);
  });
  it("garde l'origine : recherche seule, anticipation prioritaire", () => {
    const p = regrouper([{ ...a("QUEO bathware remember the name"), origine: "recherche" }, { ...a("Le Smoking Saint Laurent soixante"), origine: "recherche" }, { ...a("Saint Laurent Smoking icône", { magazine: "N" }), origine: "anticipation" }]);
    expect(p.map((x) => x.origine)).toEqual(["recherche", "anticipation"]);
  });
  it("garderRecents : 48 h, et ce qui n'a pas de date reste sans date", () => {
    expect(garderRecents([a("vieux", { date: "2026-12-21T05:29:00Z" }), a("bon", { date: "2026-12-21T05:31:00Z" }), a("une", { date: null })], T, 48).map((x) => x.titre)).toEqual(["bon", "une"]);
  });
});

describe("faireLeTour", () => {
  it("un titre en panne ou vide est nommé, les autres sont lus, un titre désactivé n'est pas demandé", async () => {
    const telecharger = vi.fn(async (u: string) => {
      if (u.includes("panne")) throw new Error("réponse 403");
      return u.includes("vide") ? "<html>Access denied</html>" : rss("Lacoste et son crocodile") + rss("Trop vieux", "2026-12-01T00:00:00Z");
    });
    const r = await faireLeTour({ telecharger, instagram: async () => [a("Diet Prada", { magazine: "Diet Prada" })], rechercher: async (m: Magazine) => [a(`Vu par la recherche : ${m.nom}`)] },
      [mag("panne"), mag("vide"), mag("bon"), mag("off", { actif: false }), mag("ig", { type: "instagram" }), mag("refus", { type: "recherche" })], "2026-12-23", T);
    expect(r.muets).toEqual(["panne", "vide"]);
    expect(r.articles.map((x) => x.titre)).toEqual(["Lacoste et son crocodile", "Diet Prada", "Vu par la recherche : refus"]);
    expect(telecharger).toHaveBeenCalledTimes(3);
  });
  it("un titre très bavard est plafonné, sans compter ses vieux articles", async () => {
    const xml = Array.from({ length: 90 }, (_, i) => rss(`Communiqué numéro ${i}`, i < 20 ? "2026-12-01T00:00:00Z" : undefined)).join("");
    const r = await faireLeTour({ telecharger: async () => xml, instagram: async () => [], rechercher: async () => [] }, [mag("pr")], "2026-12-23", T);
    expect(r.articles).toHaveLength(60);
    expect(r.muets).toEqual([]);
  });
  it("tous en panne : l'étape échoue, elle n'invente rien", async () => {
    await expect(faireLeTour({ telecharger: async () => { throw new Error("réseau"); }, instagram: async () => [], rechercher: async () => [] }, [mag("a"), mag("b")], "2026-12-23", T)).rejects.toThrow("aucun magazine");
  });
  it("une page d'accueil ne ramène pas ce qui y était déjà hier", async () => {
    const html = `<a href="/hier">Un article déjà présent sur la page hier</a><a href="/neuf">Un article arrivé sur la page cette nuit</a>`;
    const r = await faireLeTour({ telecharger: async () => html, instagram: async () => [], rechercher: async () => [] }, [mag("une", { type: "une" })], "2026-12-23", T, new Set(["une.fr/hier"]));
    expect(r.articles.map((x) => x.url)).toEqual(["https://une.fr/neuf"]);
    expect(r.sansDate).toEqual(["une.fr/hier", "une.fr/neuf"]);
  });
  it("72 heures le lundi, 48 les autres jours", () => {
    expect(["2026-12-21", "2026-12-22", "2026-12-25"].map(fenetreHeures)).toEqual([72, 48, 48]);
  });
  it("aPlusieurs : jamais plus de n à la fois, dans l'ordre", async () => {
    let [enCours, max] = [0, 0];
    const r = await aPlusieurs([5, 1, 4, 2, 3], 2, async (x) => { max = Math.max(max, ++enCours); await new Promise((f) => setTimeout(f, x)); enCours--; return x * 10; });
    expect(r).toEqual([50, 10, 40, 20, 30]);
    expect(max).toBe(2);
  });
});

describe("requetesDuJour", () => {
  const due = { jour: "2026-12-01", etat: "a_suivre" as const, marque: "Saint Laurent", campagne: "Le Smoking, 60 Years of an Icon — Hiver 2026", mecanisme: "", relance: "2026-12-20" };
  it("au plus 15, anticipations comprises, et le monde tourne", () => {
    const l = requetesDuJour("2026-12-23", Array(10).fill(due));
    expect(l).toHaveLength(RECHERCHES_MAX);
    expect(l.filter((x) => x.anticipation).length).toBe(4);
    expect(l.at(-1)!.requete).toBe("Saint Laurent Le Smoking 60 Years of an");
    const trois = ["2026-12-21", "2026-12-22", "2026-12-23"].flatMap((j) => requetesDuJour(j, []).map((x) => x.requete));
    expect(new Set(trois).size).toBe(17);
  });
  it("les relances anciennes ont chacune leur jour ; celle qui vient d'arriver passe tout de suite", () => {
    const vieille = (i: number) => ({ ...due, marque: `Marque${i}`, campagne: `Projet${i}`, relance: "2026-11-01" });
    const dues = Array.from({ length: 10 }, (_, i) => vieille(i));
    const cherchees = (jour: string, l: typeof dues) => requetesDuJour(jour, l).filter((x) => x.anticipation).map((x) => x.requete);
    const vues = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"].flatMap((j) => cherchees(j, dues));
    expect(new Set(vues).size).toBe(10);
    expect(cherchees("2026-12-23", [...dues, { ...due, marque: "Neuve", campagne: "Lancement", relance: "2026-12-23" }])[0]).toContain("Neuve");
  });
});
