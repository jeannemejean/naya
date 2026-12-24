import { describe, it, expect, vi } from "vitest";
import type { Edition, EditionReglages } from "@shared/schema";
import { avancer, dansLaFenetre, duSite, resultatsEnArticles, type Collecte, type DepsEdition } from "./passage";
import type { Choix } from "./choisir";

const T = new Date("2026-12-23T05:30:00Z"); // mercredi, 6 h 30 à Paris
const rss = `<item><title>Lacoste met son crocodile au tribunal</title><link>https://m.fr/1</link><pubDate>2026-12-22T10:00:00Z</pubDate></item>`;

function monde(o: { edition?: Partial<Edition>; reglages?: Partial<EditionReglages> | null; actif?: boolean; permis?: boolean; vacances?: boolean } = {}) {
  const e = { id: 7, userId: "u", projectId: 3, jour: "2026-12-23", etape: "collecte", essais: 0, collecte: null, coutEur: 0, raison: null, ...o.edition } as Edition;
  const r = o.reglages === null ? null : { projectId: 3, jours: [1, 2, 3, 4, 5], plafondEur: 5, ligneEditoriale: "", corrections: [], sources: [{ nom: "Mag", url: "https://m.fr/rss", type: "flux", langue: "fr", actif: true }], ...o.reglages } as EditionReglages;
  const choix: Choix[] = [];
  const telecharger = vi.fn(async (_: string) => rss);
  const ia = {
    trier: vi.fn(async (_: string) => ({ gardees: [{ n: 1, interet: 8 }] })),
    choisir: vi.fn(async (_: string) => ({ sujets: [{ pistes: [1], marque: "Lacoste", campagne: "Crocodile Affairs", mecanisme: "m", these: "t", hypothese: "h", decision: "d", stade: "lance" as const, dates: "", nouveaute: "" }], raison: "Une seule piste." })),
    memeIdee: vi.fn(async (_: string) => ({ sujets: [] })),
  };
  const d: DepsEdition = {
    actif: () => o.actif ?? true, reglages: async () => r, edition: vi.fn(async () => e), memoire: async () => [], dejaVus: async () => new Set(),
    depensePermise: async () => o.permis ?? true,
    tour: () => ({ telecharger, instagram: async () => [], rechercher: async () => [] }), chercher: vi.fn(async () => [{ link: "https://x.fr/2", title: "Une marque dévoile autre chose", publishedAtRaw: "il y a 2 jours" }]),
    lireArticle: vi.fn(async (_u: string, _m: number): Promise<string | null> => "Le texte."), ia: async () => ia, coutRecherche: 0.001,
    ajouterCout: vi.fn(async (_i, eur) => { e.coutEur += eur; }),
    enregistrerCollecte: vi.fn(async (_i, c) => { e.collecte = c; e.etape = "choix"; e.essais = 0; }),
    enregistrerChoix: vi.fn(async (_e, c) => { choix.push(c); e.etape = "prete"; e.essais = 0; }),
    noterEchec: vi.fn(async (_i, _etape, essais, raison) => { e.essais = essais; e.raison = raison; }),
    seul: async (_u, fn) => fn(), enVacances: async (_u, jour) => !!o.vacances && jour === "2026-12-23",
  };
  return { d, e, ia, telecharger, choix };
}

describe("dansLaFenetre", () => {
  it.each([
    ["2026-12-23T05:14:00Z", false], ["2026-12-23T05:15:00Z", true], ["2026-12-23T07:59:00Z", true], ["2026-12-23T08:00:00Z", false], // hiver, UTC+1
    ["2026-07-01T04:14:00Z", false], ["2026-07-01T04:15:00Z", true], ["2026-07-01T07:00:00Z", false], // été, UTC+2
    ["2026-12-26T06:00:00Z", false], ["2026-12-27T06:00:00Z", false], ["2026-12-28T06:00:00Z", true],
  ])("%s → %s", (t, r) => expect(dansLaFenetre(new Date(t))).toBe(r));
  it("suit les jours choisis (7 = dimanche)", () => expect(dansLaFenetre(new Date("2026-12-27T06:00:00Z"), [7])).toBe(true));
});

describe("résultats de recherche", () => {
  it("écarte les liens illisibles et ceux d'un autre site", () => {
    const l = resultatsEnArticles([{ link: "https://www.thedrum.com/a", title: "A", source: "The Drum", publishedAtRaw: "2 days ago" }, { link: "/goto?url=x", title: "B" }, { link: "https://notthedrum.com/c", title: "C" }, { link: "https://youtube.com/thedrum.com", title: "D" }], T);
    expect(l.map((a) => [a.titre, a.magazine])).toEqual([["A", "The Drum"], ["C", "notthedrum.com"], ["D", "youtube.com"]]);
    expect(l[0].date).toBe("2026-12-21T05:30:00.000Z");
    expect(duSite(l, "thedrum.com").map((a) => a.titre)).toEqual(["A"]);
  });
});

describe("avancer", () => {
  it.each([
    ["interrupteur éteint", { actif: false }, T], ["en vacances", { vacances: true }, T], ["aucun réglage", { reglages: null }, T],
    ["hors de la fenêtre", {}, new Date("2026-12-23T09:00:00Z")], ["édition prête", { edition: { etape: "prete" } }, T], ["trois essais ratés", { edition: { essais: 3 } }, T],
  ] as const)("%s : rien, et rien n'est lu ni payé", async (_n, o, quand) => {
    const { d, telecharger, ia } = monde(o as any);
    expect(await avancer(d, "u", quand)).toBe("rien");
    expect(telecharger).not.toHaveBeenCalled();
    expect(ia.choisir).not.toHaveBeenCalled();
    expect(d.noterEchec).not.toHaveBeenCalled();
  });
  it("la collecte, puis le choix, sans refaire la collecte ; puis plus rien", async () => {
    const { d, e, telecharger, ia, choix } = monde();
    expect(await avancer(d, "u", T)).toBe("collecte");
    const c = e.collecte as Collecte;
    expect(c).toMatchObject({ lus: 1, muets: [], unes: [] });
    expect(c.pistes).toEqual([expect.objectContaining({ n: 1, titre: "Lacoste met son crocodile au tribunal", texte: "Le texte." })]);
    expect(ia.choisir).not.toHaveBeenCalled();
    expect(await avancer(d, "u", T)).toBe("choix");
    expect(choix[0]).toMatchObject({ sujets: [{ marque: "Lacoste" }], raison: "Une seule piste." });
    expect(await avancer(d, "u", T)).toBe("rien");
    expect(telecharger).toHaveBeenCalledTimes(1);
    expect(ia.trier).toHaveBeenCalledTimes(1);
  });
  it("trois essais en tout, puis une raison lisible, sans le message technique", async () => {
    const { d, e, telecharger } = monde();
    telecharger.mockRejectedValue(new Error("ECONNRESET 10.0.0.1"));
    for (let i = 0; i < 5; i++) await avancer(d, "u", T);
    expect(telecharger).toHaveBeenCalledTimes(3);
    expect(e.essais).toBe(3);
    expect(e.etape).toBe("collecte");
    expect(e.raison).toMatch(/^La presse n'a pas pu être lue/);
  });
  it("un choix raté puis réussi : la collecte n'est pas refaite", async () => {
    const { d, e, ia, telecharger } = monde();
    await avancer(d, "u", T);
    ia.choisir.mockRejectedValueOnce(new Error("surcharge"));
    expect(await avancer(d, "u", T)).toBe("rien");
    expect(e).toMatchObject({ etape: "choix", essais: 1, raison: null });
    expect(await avancer(d, "u", T)).toBe("choix");
    expect(telecharger).toHaveBeenCalledTimes(1);
  });
  it.each([[{ edition: { etape: "choix", coutEur: 5 } }], [{ permis: false }]])("budget atteint (%j) : arrêt avec une raison", async (o) => {
    const { d, e, ia, telecharger } = monde(o as any);
    expect(await avancer(d, "u", T)).toBe("rien");
    expect(e.raison).toContain("budget");
    expect(ia.choisir).not.toHaveBeenCalled();
    expect(telecharger).not.toHaveBeenCalled();
  });
  it("les recherches en panne n'arrêtent pas la collecte ; celles qui aboutissent sont comptées", async () => {
    const { d, e } = monde();
    (d.chercher as any).mockRejectedValueOnce(new Error("quota"));
    expect(await avancer(d, "u", T)).toBe("collecte");
    expect(d.ajouterCout).toHaveBeenCalledTimes(10);
    expect(e.coutEur).toBeCloseTo(0.01);
  });
  it("une page illisible laisse la piste avec son résumé", async () => {
    const { d, e } = monde();
    (d.lireArticle as any).mockRejectedValue(new Error("réponse 403"));
    await avancer(d, "u", T);
    expect((e.collecte as Collecte).pistes[0].texte).toBeNull();
  });
  it("un autre passage en cours : rien", async () => {
    const { d, telecharger } = monde();
    d.seul = async () => null;
    expect(await avancer(d, "u", T)).toBe("rien");
    expect(telecharger).not.toHaveBeenCalled();
  });
});
