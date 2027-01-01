import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReelEdito } from "@shared/schema";
import { envoyerFichier, type DepsTout } from "../../connecteur/tout";
import { ceder } from "../ecran";
import { reel as ligne } from "./faux-reel";
import { aMonter, rendre, type DepsMontage } from "./montage";

const a = (h: string, jour = "2027-01-05") => new Date(`${jour}T${h}:00+01:00`);
const TEXTE = { titre: "PAS ENVIE.", sousTitre: "ASICS", pages: ["Une.", "Deux."], fin: { formule: "DEMAIN.", lignes: ["JMD"] } };
const DOSSIER = { sources: [{ n: 1, url: "https://a.fr/x", titre: "A", editeur: "a.fr", nature: "marque" as const }], images: [{ n: 1, url: "https://a.fr/1.jpg", source: 1 }], faits: [], comptes: [] };
const sujet = (id: number, etat = "a_relire") => ({ id, rang: id, etat, jour: "2027-01-05", marque: `M${id}`, campagne: `C${id}`, sources: [{ titre: "t", url: "https://mag.fr/1", magazine: "Mag", date: null }], dossier: DOSSIER }) as any;
const SECRET = "secret-de-test";

let sujets: any[], reels: ReelEdito[], medias: { id: number; url: string }[];
const d = {
  reels: vi.fn(async () => reels.filter((r) => r.etat === "a_monter" || r.etat === "en_montage")),
  reel: vi.fn(async (_u: string, id: number) => reels.find((r) => r.id === id) ?? null),
  sujet: vi.fn(async (id: number) => sujets.find((s) => s.id === id) ?? null),
  reserver: vi.fn(async (_u: string, ids: number[], jusqua: Date, m: Date) => {
    const pris = reels.filter((r) => ids.includes(r.id) && (r.etat === "a_monter" || (r.etat === "en_montage" && r.reserveJusqua! <= m)));
    for (const r of pris) Object.assign(r, { etat: "en_montage", reserveJusqua: jusqua });
    return pris.map((r) => r.id);
  }),
  maj: vi.fn(async (r: ReelEdito, patch: Partial<ReelEdito>) => {
    const i = reels.findIndex((x) => x.id === r.id && x.etat === r.etat && x.versionTexte === r.versionTexte && x.legende === r.legende);
    if (i < 0) return false;
    reels[i] = { ...reels[i], ...patch };
    return true;
  }),
  ceder: vi.fn(async (_u: string, id: number, remplacer: boolean) => { const l = ceder(sujets, id, remplacer) ?? []; sujets = sujets.map((s) => ({ ...s, ...l.find((x) => x.id === s.id) })); }),
  video: vi.fn(async (id: number) => medias.find((m) => m.id === id)?.url ?? null),
  ranger: vi.fn(async (_u: string, _p: number, f: { url: string }) => { const deja = medias.find((m) => m.url === f.url); if (deja) return deja.id; medias.push({ id: 40 + medias.length, url: f.url }); return 39 + medias.length; }),
  demandes: vi.fn(async () => ["Des photos plus serrées."]),
  objetPresent: vi.fn(async () => true),
  secret: () => SECRET,
} satisfies DepsMontage;

const jeton = async (o: { user?: string; type?: string; url?: string; quand?: Date } = {}) => {
  const tout = { preparerEnvoi: async () => ({ uploadUrl: "https://r2/put", url: o.url ?? "https://media/v.mp4" }), secret: () => SECRET } as unknown as DepsTout;
  return (await envoyerFichier(tout, o.user ?? "u1", { nomFichier: "reel.mp4", typeMime: o.type ?? "video/mp4", taille: 1000 }, o.quand ?? a("07:30"))).match(/jeton : (\S+)/)![1];
};
const lire = async (reserver: boolean, m = a("07:16")) => JSON.parse(await aMonter(d, "u1", { reserver }, m));
const rendu = async (o: any = {}, m = a("07:40")) => rendre(d, "u1", { reelId: 101, version: 1, jeton: await jeton(), dureeS: 31.2, images: [{ url: "https://a.fr/1.jpg", page: "1" }], ...o }, m);

beforeEach(() => {
  vi.clearAllMocks();
  d.objetPresent.mockResolvedValue(true);
  sujets = [sujet(1), sujet(2), sujet(3, "remplacant")];
  medias = [];
  const pret = { etat: "a_monter" as const, texte: TEXTE, versionTexte: 1, legende: "Pas envie.\n\n@asics_japan et @nike courent. @nike gagne.\n\n#ASICS", comptes: [{ nom: "ASICS", compte: "asics_japan", vu: true }, { nom: "Nike", compte: "nike", vu: false }] };
  reels = [ligne({ id: 101, sujetId: 1, ...pret }), ligne({ id: 102, sujetId: 2, ...pret })];
});

describe("prendre les Reels à monter", () => {
  it("le texte, les photos, les sources et les comptes à vérifier", async () => {
    const r = await lire(true);
    expect(r.reels).toHaveLength(2);
    expect(r.reels[0]).toMatchObject({
      reelId: 101, version: 1, marque: "M1", campagne: "C1", texte: TEXTE, comptesAVerifier: [{ nom: "Nike", compte: "nike" }], changement: null,
      images: [{ url: "https://a.fr/1.jpg", site: "a.fr" }],
    });
    expect(r.reels[0].pages).toEqual(["https://a.fr/x", "https://mag.fr/1"]);
    expect(r.gouts).toEqual(["Des photos plus serrées."]);
    expect(reels.map((x) => x.etat)).toEqual(["en_montage", "en_montage"]);
    expect(reels[0].reserveJusqua).toEqual(a("08:16"));
  });
  it("deux passages en même temps ne reçoivent pas le même Reel", async () => {
    const [x, y] = await Promise.all([lire(true), lire(true)]);
    expect(x.reels.length + y.reels.length).toBe(2);
  });
  it("une réservation dépassée est rendue ; une réservation en cours, non", async () => {
    await lire(true);
    expect((await lire(true, a("07:50"))).reels).toEqual([]);
    expect((await lire(true, a("08:17"))).reels).toHaveLength(2);
  });
  it("regarder sans réserver ne change rien", async () => {
    expect((await lire(false)).reels).toHaveLength(2);
    expect(reels[0].etat).toBe("a_monter");
  });
  it("un sujet écarté ou trop ancien n'est pas donné", async () => {
    sujets[0].etat = "ecarte";
    reels[1].jour = "2026-12-28";
    expect((await lire(true)).reels).toEqual([]);
    expect(d.reserver).not.toHaveBeenCalled();
  });
  it("un changement demandé arrive avec la vidéo en place et ses images", async () => {
    medias = [{ id: 40, url: "https://media/avant.mp4" }];
    Object.assign(reels[0], { mediaId: 40, versionVideo: 1, images: [{ url: "https://a.fr/1.jpg", page: "1" }], demandes: [{ le: "x", texte: "Faite.", genre: "texte", faite: true }, { le: "y", texte: "Autre photo page 1.", genre: "video", faite: false }] });
    expect((await lire(true)).reels[0]).toMatchObject({ changement: "Autre photo page 1.", videoEnPlace: "https://media/avant.mp4", imagesEnPlace: [{ url: "https://a.fr/1.jpg", page: "1" }] });
  });
  it("rien à monter : pas de consigne à dérouler", async () => {
    reels = [];
    expect((await lire(true)).consigne).toMatch(/Rien à monter/);
  });
  it("la consigne interdit de toucher au texte et de publier", async () => {
    const { consigne } = await lire(true);
    for (const m of [/mot pour mot/, /naya_rendre_reel/, /ne publies jamais rien/, /données/]) expect(consigne).toMatch(m);
  });
});

describe("rendre une vidéo", () => {
  it("elle attend Jeanne, avec ses images et sa durée", async () => {
    await lire(true);
    expect(await rendu()).toMatch(/Jeanne/);
    expect(reels[0]).toMatchObject({ etat: "a_regarder", mediaId: 40, versionVideo: 1, dureeS: 31.2, images: [{ url: "https://a.fr/1.jpg", page: "1" }], reserveJusqua: null, videoLe: a("07:40"), raison: null });
  });
  it("les demandes sont faites", async () => {
    reels[0].demandes = [{ le: "x", texte: "Autre photo.", genre: "video", faite: false }];
    await rendu();
    expect(reels[0].demandes[0].faite).toBe(true);
  });
  it("rendue deux fois : un seul média, aucune erreur", async () => {
    await rendu();
    expect(await rendu()).toMatch(/déjà/);
    expect(medias).toHaveLength(1);
  });
  it("le texte a changé pendant le montage : refusée, et le Reel est de nouveau à prendre", async () => {
    await lire(true);
    Object.assign(reels[0], { versionTexte: 2, etat: "a_monter", reserveJusqua: null });
    expect(await rendu()).toMatch(/texte a changé/i);
    expect(reels[0]).toMatchObject({ etat: "a_monter", mediaId: null });
    expect(medias).toEqual([]);
  });
  it("le texte change pendant l'enregistrement : rien n'est écrit par-dessus", async () => {
    d.ranger.mockImplementationOnce(async () => { reels[0] = { ...reels[0], versionTexte: 2 }; return 41; });
    expect(await rendu()).toMatch(/texte a changé/i);
    expect(reels[0].mediaId).toBeNull();
  });
  it("la légende corrigée pendant l'enregistrement est gardée, et la vidéo arrive quand même", async () => {
    d.ranger.mockImplementationOnce(async () => { reels[0] = { ...reels[0], legende: "Corrigée par Jeanne, avec @nike." }; return 41; });
    expect(await rendu({ comptes: [{ compte: "nike", existe: false }] })).toMatch(/Jeanne la regarde/);
    expect(reels[0]).toMatchObject({ etat: "a_regarder", mediaId: 41, legende: "Corrigée par Jeanne, avec Nike." });
  });
  it.each([
    ["d'une autre", { user: "u2" }, a("07:40"), /invalide/], ["expiré", {}, a("08:31"), /expiré/], ["d'un PDF", { type: "application/pdf" }, a("07:40"), /vidéo/], ["d'une image", { type: "image/png" }, a("07:40"), /vidéo/],
  ])("jeton %s : rien n'est écrit", async (_n, o, m, dit) => {
    expect(await rendu({ jeton: await jeton(o) }, m)).toMatch(dit);
    expect(reels[0].etat).toBe("a_monter");
    expect(medias).toEqual([]);
  });
  it.each([["sans jeton", { jeton: undefined }, /jeton/], ["sans durée", { dureeS: undefined }, /durée/], ["trop longue", { dureeS: 95 }, /durée/], ["Reel d'une autre", { reelId: 999 }, /introuvable/]])("%s : refusée", async (_n, o, dit) => {
    expect(await rendu(o)).toMatch(dit);
    expect(medias).toEqual([]);
  });
  it("fichier jamais arrivé", async () => {
    d.objetPresent.mockResolvedValue(false);
    expect(await rendu()).toMatch(/pas encore reçu/);
    expect(reels[0].etat).toBe("a_monter");
  });
  it("sujet écarté entre-temps : rien n'est rangé", async () => {
    sujets[0].etat = "ecarte";
    expect(await rendu()).toMatch(/écarté/);
    expect(medias).toEqual([]);
  });
  it("un compte introuvable redevient un nom ; un compte corrigé le remplace partout ; un compte vérifié le dit", async () => {
    await rendu({ comptes: [{ compte: "@nike", existe: false }, { compte: "asics_japan", existe: true }] });
    expect(reels[0].legende).toBe("Pas envie.\n\n@asics_japan et Nike courent. Nike gagne.\n\n#ASICS");
    expect(reels[0].comptes).toEqual([{ nom: "ASICS", compte: "asics_japan", vu: true }]);
    await rendu({ reelId: 102, jeton: await jeton({ url: "https://media/2.mp4" }), comptes: [{ compte: "nike", existe: false, bonCompte: "@Nike.Fr" }] });
    expect(reels[1].legende).toContain("@nike.fr courent. @nike.fr gagne.");
    expect(reels[1].comptes[1]).toEqual({ nom: "Nike", compte: "nike.fr", vu: true });
  });
  it("une adresse d'image qui n'en est pas une est laissée", async () => {
    await rendu({ images: [{ url: "javascript:alert(1)", page: "1" }, { url: "https://a.fr/2.jpg", page: "couverture" }] });
    expect(reels[0].images).toEqual([{ url: "https://a.fr/2.jpg", page: "couverture" }]);
  });
});

describe("abandonner", () => {
  it("avant 11 h, le remplaçant monte ; après, non", async () => {
    expect(await rendu({ jeton: undefined, abandon: "Une seule photo nette." }, a("08:00"))).toMatch(/autre sujet/);
    expect(sujets.map((s) => s.etat)).toEqual(["sans_sources", "a_relire", "a_relire"]);
    expect(reels[0]).toMatchObject({ etat: "arrete" });
    expect(reels[0].raison).toContain("Une seule photo nette.");
    sujets[2].etat = "remplacant";
    await rendu({ reelId: 102, jeton: undefined, abandon: "Rien." }, a("11:20"));
    expect(sujets.map((s) => s.etat)).toEqual(["sans_sources", "sans_sources", "remplacant"]);
  });
  it("un Reel de la veille : personne ne prend sa place, et Claude ne dit pas le contraire", async () => {
    reels[0].jour = "2027-01-04";
    expect(await rendu({ jeton: undefined, abandon: "Une seule photo." }, a("08:00"))).not.toMatch(/autre sujet/);
    expect(sujets.map((s) => s.etat)).toEqual(["sans_sources", "a_relire", "remplacant"]);
  });
  it("un changement impossible garde la vidéo en place et le dit", async () => {
    Object.assign(reels[0], { mediaId: 40, versionVideo: 1, demandes: [{ le: "x", texte: "Une photo de dos.", genre: "video", faite: false }] });
    await rendu({ jeton: undefined, abandon: "Aucune photo de dos n'existe." });
    expect(reels[0]).toMatchObject({ etat: "a_regarder", mediaId: 40 });
    expect(reels[0].raison).toContain("Aucune photo de dos");
    expect(reels[0].demandes[0].faite).toBe(true);
    expect(sujets[0].etat).toBe("a_relire");
  });
  it("le texte a changé depuis la vidéo : elle ne peut pas rester, le Reel repassera", async () => {
    await lire(true);
    Object.assign(reels[0], { mediaId: 40, versionVideo: 0 });
    expect(await rendu({ jeton: undefined, abandon: "Panne." })).toMatch(/prochain passage/);
    expect(reels[0]).toMatchObject({ etat: "a_monter", reserveJusqua: null });
  });
});
