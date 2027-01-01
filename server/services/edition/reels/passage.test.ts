import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DossierReel, EcritReel } from "@shared/edition";
import type { ReelEdito } from "@shared/schema";
import { ceder } from "../ecran";
import { reel as ligne } from "./faux-reel";
import { avancerReels, type DepsReels } from "./passage";

const a = (h: string, jour = "2027-01-05") => new Date(`${jour}T${h}:00+01:00`);
const DOSSIER: DossierReel = { sources: [{ n: 1, url: "https://a.fr/", titre: "A", editeur: "a.fr", nature: "marque" }], images: [{ n: 1, url: "https://a.fr/1.jpg", source: 1 }], faits: [], comptes: [] };
const ecrit = (titre = "PAS ENVIE."): EcritReel => ({
  texte: { titre, sousTitre: "", pages: ["Une.", "Deux."], fin: { formule: "DEMAIN.", lignes: ["JMD"] } }, legende: "Pas envie.\n\nASICS court.", motsCles: ["#ASICS", "#ReadingRoom"], comptes: [{ nom: "ASICS", compte: "asics", vu: true }],
});
const sujet = (id: number, etat = "a_relire") => ({ id, rang: id, etat, editionId: 7, jour: "2027-01-05", marque: `M${id}`, campagne: `C${id}`, mecanisme: "idée", these: "", dates: "", stade: null, sources: [], dossier: null }) as any;

let sujets: any[], reels: ReelEdito[], edition: any;
const d = {
  actif: vi.fn(() => true),
  reglages: vi.fn(async () => ({ id: 1, projectId: 15, jours: [1, 2, 3, 4, 5], plafondEur: 5, sources: [{ nom: "Vogue", url: "https://www.vogue.fr/", type: "flux", langue: "fr", actif: true }], gabarit: null }) as any),
  enVacances: vi.fn(async () => false),
  depensePermise: vi.fn(async () => true),
  editionDuJour: vi.fn(async () => edition),
  edition: vi.fn(async () => edition),
  sujets: vi.fn(async () => sujets),
  sujet: vi.fn(async (id: number) => sujets.find((s) => s.id === id) ?? null),
  reels: vi.fn(async () => reels.filter((r) => r.etat === "a_ecrire" || r.etat === "a_reprendre")),
  creer: vi.fn(async (_u: string, _p: number, l: { id: number; jour: string }[]) => { for (const s of l) if (!reels.some((r) => r.sujetId === s.id)) reels.push(ligne({ id: 100 + s.id, sujetId: s.id, jour: s.jour })); }),
  maj: vi.fn(async (r: ReelEdito, patch: Partial<ReelEdito>) => {
    const i = reels.findIndex((x) => x.id === r.id && x.etat === r.etat && x.versionTexte === r.versionTexte);
    if (i < 0) return false;
    reels[i] = { ...reels[i], ...patch };
    return true;
  }),
  rangerDossier: vi.fn(async (id: number, dossier: DossierReel) => { sujets.find((s) => s.id === id).dossier = dossier; }),
  ceder: vi.fn(async (_u: string, id: number, remplacer: boolean) => { const l = ceder(sujets, id, remplacer) ?? []; sujets = sujets.map((s) => ({ ...s, ...l.find((x) => x.id === s.id) })); }),
  demandes: vi.fn(async () => ["Moins d'adjectifs."]),
  constituer: vi.fn(async (): Promise<any> => ({ dossier: DOSSIER, images: [] })),
  rediger: vi.fn(async (_e: any, _r: any, _a: any): Promise<any> => ({ ecrit: ecrit(), reserves: [] })),
  classer: vi.fn(async (): Promise<any> => "texte"),
  seul: vi.fn(async (_u: string, fn: any) => fn()),
} satisfies DepsReels;
const etats = () => reels.map((r) => `${r.sujetId} ${r.etat}`);
const payes = () => d.constituer.mock.calls.length + d.rediger.mock.calls.length + d.classer.mock.calls.length;

beforeEach(() => {
  vi.clearAllMocks();
  d.constituer.mockResolvedValue({ dossier: DOSSIER, images: [] });
  d.rediger.mockResolvedValue({ ecrit: ecrit(), reserves: [] });
  d.classer.mockResolvedValue("texte");
  d.depensePermise.mockResolvedValue(true);
  d.enVacances.mockResolvedValue(false);
  sujets = [sujet(1), sujet(2), sujet(3), sujet(4, "remplacant"), sujet(5, "remplacant")];
  reels = [];
  edition = { id: 7, userId: "u1", projectId: 15, jour: "2027-01-05", etape: "prete", coutEur: 0.5 };
});

describe("les textes du matin", () => {
  it("le dossier, puis le texte : une étape par passage et par sujet", async () => {
    expect(await avancerReels(d, "u1", a("06:35"))).toBe(3);
    expect(etats()).toEqual(["1 a_ecrire", "2 a_ecrire", "3 a_ecrire"]);
    expect([d.constituer.mock.calls.length, d.rediger.mock.calls.length]).toEqual([3, 0]);
    expect(await avancerReels(d, "u1", a("06:40"))).toBe(3);
    expect(reels[0]).toMatchObject({ etat: "a_monter", versionTexte: 1, legende: "Pas envie.\n\n@asics court.\n\n#ASICS #ReadingRoom", essais: 0 });
    expect(reels[0].comptes).toEqual([{ nom: "ASICS", compte: "asics", vu: true }]);
    // Un redémarrage entre les deux ne refait rien.
    expect(d.constituer).toHaveBeenCalledTimes(3);
    expect(await avancerReels(d, "u1", a("06:45"))).toBe(0);
    expect(payes()).toBe(6);
  });
  it("les magazines réglés et ses demandes passées accompagnent l'écriture", async () => {
    await avancerReels(d, "u1", a("06:35"));
    expect((d.constituer.mock.calls[0] as any[])[4]).toEqual(["vogue.fr"]);
    await avancerReels(d, "u1", a("06:40"));
    expect(d.rediger.mock.calls[0][2]).toMatchObject({ demandes: ["Moins d'adjectifs."], jour: "2027-01-05", dossier: DOSSIER });
  });
  it("un sujet sans sources cède sa place ; le remplaçant est écrit au passage suivant", async () => {
    d.constituer.mockResolvedValueOnce({ manque: "Une seule page lisible sur ce sujet." });
    await avancerReels(d, "u1", a("06:35"));
    expect(sujets.map((s) => s.etat)).toEqual(["sans_sources", "a_relire", "a_relire", "a_relire", "remplacant"]);
    expect(reels[0]).toMatchObject({ etat: "arrete", raison: "Une seule page lisible sur ce sujet." });
    await avancerReels(d, "u1", a("06:40"));
    expect(etats()).toEqual(["1 arrete", "2 a_monter", "3 a_monter", "4 a_ecrire"]);
  });
  it("un texte abandonné par la relecture cède sa place lui aussi", async () => {
    await avancerReels(d, "u1", a("06:35"));
    d.rediger.mockResolvedValueOnce({ abandon: "Trop de phrases ne se vérifient pas sur ce sujet." });
    await avancerReels(d, "u1", a("06:40"));
    expect(sujets[0].etat).toBe("sans_sources");
    expect(sujets[3].etat).toBe("a_relire");
  });
  it("trois pannes : le Reel s'arrête et le dit ; les autres avancent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    d.constituer.mockImplementation((async (_e: any, _r: any, s: any) => { if (s.marque === "M1") throw new Error("panne"); return { dossier: DOSSIER, images: [] }; }) as any);
    for (const h of ["06:35", "06:40", "06:45"]) await avancerReels(d, "u1", a(h));
    expect(etats()).toEqual(["1 arrete", "2 a_monter", "3 a_monter"]);
    expect(reels[0].raison).toMatch(/Naya n'a pas réussi/);
  });
  it("le plafond approche : le moins bien classé s'arrête, les deux autres gardent leur texte", async () => {
    edition.coutEur = 3.7;
    await avancerReels(d, "u1", a("06:35"));
    await avancerReels(d, "u1", a("06:40"));
    expect(etats()).toEqual(["1 a_monter", "2 a_monter", "3 arrete"]);
    expect(reels[2].raison).toMatch(/budget/);
  });
  it("le plafond de dépense du compte arrête tout, sans rien payer", async () => {
    d.depensePermise.mockResolvedValue(false);
    await avancerReels(d, "u1", a("06:35"));
    expect(etats()).toEqual(["1 arrete", "2 arrete", "3 arrete"]);
    expect(payes()).toBe(0);
  });
  it("après 11 h, plus de nouveau texte ; ce qui n'était pas écrit le dit", async () => {
    await avancerReels(d, "u1", a("10:58"));
    await avancerReels(d, "u1", a("11:01"));
    expect(etats()).toEqual(["1 arrete", "2 arrete", "3 arrete"]);
    expect(reels[0].raison).toMatch(/pas eu le temps/);
    expect(d.rediger).not.toHaveBeenCalled();
    reels = [];
    await avancerReels(d, "u1", a("11:06"));
    expect(reels).toEqual([]);
  });
  it("un sujet écarté entre-temps n'est plus écrit ; repris, il continue où il en était", async () => {
    await avancerReels(d, "u1", a("06:35"));
    sujets[0].etat = "ecarte";
    await avancerReels(d, "u1", a("06:40"));
    expect(etats()).toEqual(["1 a_ecrire", "2 a_monter", "3 a_monter"]);
    sujets[0].etat = "a_relire";
    await avancerReels(d, "u1", a("06:45"));
    expect(etats()[0]).toBe("1 a_monter");
    expect(d.constituer).toHaveBeenCalledTimes(3);
  });
  it.each([
    ["interrupteur vide", () => d.actif.mockReturnValueOnce(false), a("06:35")],
    ["vacances ou salon", () => d.enVacances.mockResolvedValue(true), a("06:35")],
    ["samedi", () => {}, a("06:35", "2027-01-09")], ["6 h 10", () => {}, a("06:10")], ["20 h", () => {}, a("20:00")],
    ["sujets pas encore choisis", () => { edition.etape = "choix"; }, a("06:35")], ["pas d'édition", () => { edition = null; }, a("06:35")],
  ])("%s : rien n'est créé, rien n'est payé", async (_n, avant, quand) => {
    avant();
    expect(await avancerReels(d, "u1", quand)).toBe(0);
    expect(reels).toEqual([]);
    expect(payes()).toBe(0);
  });
});

describe("les changements demandés", () => {
  const demande = (o = {}) => ({ le: "2027-01-05T13:00:00Z", texte: "La page 2 est trop longue.", genre: null, faite: false, ...o });
  const enPlace = (o: Partial<ReelEdito> = {}) => {
    sujets[0].dossier = DOSSIER;
    reels = [ligne({ id: 101, sujetId: 1, etat: "a_reprendre", mediaId: 4, versionTexte: 1, versionVideo: 1, texte: ecrit().texte, legende: "Pas envie.\n\n@asics court.\n\n#ASICS #ReadingRoom", comptes: ecrit().comptes, demandes: [demande()], ...o })];
  };
  it("même à 15 h, et même si l'édition du jour n'existe pas", async () => {
    enPlace({ jour: "2027-01-04" });
    const avant = edition;
    d.editionDuJour.mockResolvedValueOnce(null);
    d.rediger.mockResolvedValueOnce({ ecrit: ecrit("DEMAIN."), reserves: [] });
    expect(await avancerReels(d, "u1", a("15:00"))).toBe(1);
    expect(avant).toBe(edition);
    expect(reels[0]).toMatchObject({ etat: "a_monter", versionTexte: 2, versionVideo: 1, mediaId: 4 });
    expect(reels[0].texte!.titre).toBe("DEMAIN.");
    expect(reels[0].demandes).toEqual([demande({ genre: "texte" })]);
    expect(d.rediger.mock.calls[0][2].reprise).toEqual({ ecrit: ecrit(), demande: "La page 2 est trop longue." });
  });
  it.each([["le soir", a("21:30")], ["le samedi", a("10:00", "2027-01-09")], ["en vacances", a("10:00")]])("%s aussi : sa demande n'attend pas lundi", async (n, quand) => {
    enPlace();
    d.enVacances.mockResolvedValue(n === "en vacances");
    d.rediger.mockResolvedValueOnce({ ecrit: ecrit("DEMAIN."), reserves: [] });
    expect(await avancerReels(d, "u1", quand)).toBe(1);
    expect(reels.map((r) => r.etat)).toEqual(["a_monter"]);
  });
  it("la vidéo seule : aucun texte réécrit, une nouvelle version à monter", async () => {
    enPlace();
    d.classer.mockResolvedValue("video");
    await avancerReels(d, "u1", a("09:00"));
    expect(d.rediger).not.toHaveBeenCalled();
    // La vidéo en place montre toujours le bon texte : si Claude échoue, elle reste valable.
    expect(reels[0]).toMatchObject({ etat: "a_monter", versionTexte: 2, versionVideo: 2 });
  });
  it("la légende seule : pas de nouveau montage", async () => {
    enPlace();
    d.rediger.mockResolvedValueOnce({ ecrit: { ...ecrit(), legende: "Pas envie.\n\nASICS marche." }, reserves: [] });
    await avancerReels(d, "u1", a("09:00"));
    expect(reels[0]).toMatchObject({ etat: "a_regarder", versionTexte: 1 });
    expect(reels[0].legende).toContain("@asics marche.");
    expect(reels[0].demandes[0].faite).toBe(true);
  });
  it("impossible sans se tromper : l'ancien texte reste et la carte dit pourquoi", async () => {
    enPlace();
    d.rediger.mockResolvedValueOnce({ abandon: "Trop de phrases ne se vérifient pas sur ce sujet." });
    await avancerReels(d, "u1", a("09:00"));
    expect(reels[0]).toMatchObject({ etat: "a_regarder", versionTexte: 1, texte: ecrit().texte });
    expect(reels[0].raison).toMatch(/Naya n'a pas pu changer le texte/);
    expect(reels[0].demandes[0].faite).toBe(true);
  });
  it("les deux, et le texte ne peut pas changer : la vidéo est refaite quand même", async () => {
    enPlace();
    d.classer.mockResolvedValue("les_deux");
    d.rediger.mockResolvedValueOnce({ abandon: "Trop de phrases." });
    await avancerReels(d, "u1", a("09:00"));
    expect(reels[0]).toMatchObject({ etat: "a_monter", versionTexte: 2 });
    expect(reels[0].demandes[0]).toMatchObject({ genre: "video", faite: false });
  });
  it("rien n'a changé : la carte le dit au lieu de faire semblant", async () => {
    enPlace();
    await avancerReels(d, "u1", a("09:00"));
    expect(reels[0]).toMatchObject({ etat: "a_regarder", versionTexte: 1 });
    expect(reels[0].raison).toMatch(/rien changé/);
  });
  it("le texte avait été corrigé depuis la vidéo : un changement impossible laisse la vidéo à refaire", async () => {
    enPlace({ versionTexte: 2 });
    d.rediger.mockResolvedValueOnce({ abandon: "Trop de phrases." });
    await avancerReels(d, "u1", a("09:00"));
    expect(reels[0].etat).toBe("a_monter");
  });
  it("deux demandes à la suite sont lues ensemble ; celle déjà transmise à Claude ne bouge pas", async () => {
    enPlace({ demandes: [demande({ texte: "Autre photo.", genre: "video" }), demande(), demande({ texte: "Et un autre titre." })] });
    d.rediger.mockResolvedValueOnce({ ecrit: ecrit("DEMAIN."), reserves: [] });
    await avancerReels(d, "u1", a("09:00"));
    expect(d.rediger.mock.calls[0][2].reprise.demande).toBe("La page 2 est trop longue.\nEt un autre titre.");
    expect(reels[0].demandes.map((x) => x.genre)).toEqual(["video", "texte", "texte"]);
  });
  it("trois pannes ou plus de budget : rien n'est perdu, la carte le dit", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    enPlace();
    d.classer.mockRejectedValue(new Error("panne"));
    for (const h of ["09:00", "09:05", "09:10"]) await avancerReels(d, "u1", a(h));
    expect(reels[0]).toMatchObject({ etat: "a_regarder", essais: 0 });
    expect(reels[0].raison).toMatch(/Redemande/);
    enPlace();
    edition.coutEur = 5;
    await avancerReels(d, "u1", a("09:15"));
    expect(reels[0].etat).toBe("a_regarder");
    expect(reels[0].raison).toMatch(/budget/);
  });
  it("elle a corrigé le texte pendant la réécriture : sa version gagne", async () => {
    enPlace();
    d.rediger.mockImplementationOnce(async () => { reels[0] = { ...reels[0], versionTexte: 2, etat: "a_monter" }; return { ecrit: ecrit("AUTRE."), reserves: [] }; });
    await avancerReels(d, "u1", a("09:00"));
    expect(reels[0].texte!.titre).toBe("PAS ENVIE.");
    expect(reels[0].versionTexte).toBe(2);
  });
});
