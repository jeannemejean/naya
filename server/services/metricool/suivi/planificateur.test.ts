import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { doitTourner, executerTour, scheduleSuiviMetricool, tourSuiviMetricool, type DepsSuivi } from "./planificateur";
import { suiviMetricoolActifPour } from "./interrupteur";
import type { PostPlanifieMc } from "../client";
import type { LigneExterne } from "./synchro";
import type { PostNaya } from "./rapprochement";

// 10 déc. 2026, 8 h 05 à Paris (UTC+1).
const T = new Date("2026-12-10T07:05:00Z");

const mc = (o: Partial<PostPlanifieMc> & { id: string }): PostPlanifieMc => ({
  reseau: "instagram", statut: "PENDING", prevuLe: "2026-12-11T09:00:00.000Z", texte: "Un post de Jeanne.",
  media: null, format: "feed_image", essaiNews: false, typeLinkedin: null, ...o,
});
const ligne = (o: Partial<LigneExterne> & { id: number; metricoolRef: string }): LigneExterne => ({
  texte: "Un post de Jeanne.", scheduledFor: "2026-12-11T09:00:00.000Z", postStatus: "pending", sourceId: null,
  remplaceContentId: null, rapprochement: null, supprimeLe: null, ...o,
});
const postNaya = (o: Partial<PostNaya> & { id: number }): PostNaya => ({
  projectId: 15, platform: "instagram", scheduledFor: "2026-12-11T10:00:00.000Z", postStatus: "pending", publishedAt: null,
  supprimeLe: null, origine: null, texte: "Le post de Naya.", compteType: null, ...o,
});

function deps(o: Partial<DepsSuivi> = {}): DepsSuivi & { [k: string]: any } {
  let prochainId = 100;
  return {
    utilisateurs: () => ["u1", "u2"],
    actif: (u) => u === "u1",
    connexion: vi.fn(async () => ({ jeton: "j", mcUserId: "m", marques: [{ blogId: "b15", nom: "Agence JMD", projectId: 15 }, { blogId: "bx", nom: "Sans projet", projectId: null }] })),
    lire: vi.fn(async () => ({ ok: true as const, posts: [] as PostPlanifieMc[] })),
    lignesExternes: vi.fn(async () => [] as LigneExterne[]),
    etatNaya: vi.fn(async () => new Map()),
    inserer: vi.fn(async () => prochainId++),
    idDeRef: vi.fn(async () => null),
    mettreAJour: vi.fn(async () => {}),
    corbeille: vi.fn(async () => true),
    restaurer: vi.fn(async () => true),
    ecrireEssais: vi.fn(async () => {}),
    postsNaya: vi.fn(async () => [] as PostNaya[]),
    reclamer: vi.fn(async () => true),
    poser: vi.fn(async () => {}),
    message: vi.fn(async () => {}),
    ia: vi.fn(async () => '{"remplace": null, "confiance": 0.9}'),
    apprendre: vi.fn(async () => {}),
    envoyes: vi.fn(async () => []),
    majEnvoye: vi.fn(async () => {}),
    signalerEnvoye: vi.fn(async () => {}),
    ...o,
  } as any;
}

/** Les deps qui écrivent en base ou parlent à Jeanne. */
const ECRITURES = ["inserer", "mettreAJour", "corbeille", "restaurer", "ecrireEssais", "reclamer", "poser", "message", "apprendre", "majEnvoye", "signalerEnvoye"] as const;

describe("suiviMetricoolActifPour", () => {
  it("lit METRICOOL_SUIVI_USERS ; vide ou absente → faux", () => {
    expect(suiviMetricoolActifPour("u1", { METRICOOL_SUIVI_USERS: " u0, u1 " } as any)).toBe(true);
    expect(suiviMetricoolActifPour("u2", { METRICOOL_SUIVI_USERS: "u1" } as any)).toBe(false);
    expect(suiviMetricoolActifPour("u1", {} as any)).toBe(false);
  });
});

describe("scheduleSuiviMetricool", () => {
  it("tic toutes les 15 min, premier passage à 120 s", () => {
    const intervalle = vi.spyOn(globalThis, "setInterval").mockImplementation((() => 0) as any);
    const delai = vi.spyOn(globalThis, "setTimeout").mockImplementation((() => 0) as any);
    vi.spyOn(console, "log").mockImplementation(() => {});
    scheduleSuiviMetricool();
    expect(intervalle).toHaveBeenCalledWith(expect.any(Function), 15 * 60_000);
    expect(delai).toHaveBeenCalledWith(expect.any(Function), 120_000);
    vi.restoreAllMocks();
  });
});

describe("doitTourner", () => {
  const paris = (iso: string) => new Date(iso);
  it("7 h 59 Paris : non", () => expect(doitTourner(paris("2026-12-10T06:59:00Z"), null)).toBe(false));
  it("8 h 05 Paris : oui", () => expect(doitTourner(paris("2026-12-10T07:05:00Z"), null)).toBe(true));
  it("8 h 40 Paris, déjà tourné à 8 h 05 : non", () =>
    expect(doitTourner(paris("2026-12-10T07:40:00Z"), paris("2026-12-10T07:05:00Z"))).toBe(false));
  it("13 h Paris après le tour de 8 h : oui", () =>
    expect(doitTourner(paris("2026-12-10T12:00:00Z"), paris("2026-12-10T07:05:00Z"))).toBe(true));
  it("19 h Paris : oui ; 8 h le lendemain : oui", () => {
    expect(doitTourner(paris("2026-12-10T18:10:00Z"), paris("2026-12-10T12:00:00Z"))).toBe(true);
    expect(doitTourner(paris("2026-12-11T07:01:00Z"), paris("2026-12-10T07:05:00Z"))).toBe(true);
  });
  it("10 h Paris : non", () => expect(doitTourner(paris("2026-12-10T09:00:00Z"), null)).toBe(false));
});

describe("tour du suivi Metricool", () => {
  // Les erreurs journalisées sont attendues dans ces tests : la sortie reste propre.
  beforeEach(() => { for (const k of ["error", "warn", "log"] as const) vi.spyOn(console, k).mockImplementation(() => {}); });
  afterEach(() => vi.restoreAllMocks());

  it("utilisatrice hors interrupteur : ignorée, rien n'est lu", async () => {
    const d = deps();
    const r = await executerTour(d, T);
    expect(d.connexion).toHaveBeenCalledTimes(1);
    expect(d.connexion).toHaveBeenCalledWith("u1");
    expect(r.utilisatrices.find((u) => u.userId === "u2")?.ignoree).toBe("interrupteur");
  });

  it("une marque sans projet n'est pas lue ; la fenêtre va de J-1 à J+14 (Paris)", async () => {
    const d = deps();
    await executerTour(d, T);
    expect(d.lire).toHaveBeenCalledTimes(1);
    const [cx, debut, fin] = d.lire.mock.calls[0];
    expect(cx).toEqual({ jeton: "j", mcUserId: "m", blogId: "b15" });
    expect(debut.toISOString()).toBe("2026-12-08T23:00:00.000Z");
    expect(fin.toISOString()).toBe("2026-12-24T22:59:59.000Z");
  });

  it("lecture refusée : aucune écriture, même avec une ligne future qui semblerait disparue (Review Focus 1)", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: false as const, raison: "refuse" as const })),
      lignesExternes: vi.fn(async () => [ligne({ id: 1, metricoolRef: "9:instagram", remplaceContentId: 7 })]),
    });
    const r = await executerTour(d, T);
    for (const k of ECRITURES) expect(d[k], k).not.toHaveBeenCalled();
    expect(d.ia).not.toHaveBeenCalled();
    expect(r.utilisatrices[0].projets[0]).toMatchObject({ projectId: 15, lu: false, refus: "Agence JMD : refuse" });
  });

  it("lecture qui lève : traitée comme un refus, aucune écriture", async () => {
    const d = deps({ lire: vi.fn(async () => { throw new Error("réseau"); }) });
    const r = await executerTour(d, T);
    for (const k of ECRITURES) expect(d[k], k).not.toHaveBeenCalled();
    expect(r.utilisatrices[0].projets[0].lu).toBe(false);
  });

  it("deux marques d'un même projet, l'une refusée : aucune écriture pour ce projet", async () => {
    const d = deps({
      connexion: vi.fn(async () => ({ jeton: "j", mcUserId: "m", marques: [{ blogId: "a", nom: "A", projectId: 15 }, { blogId: "b", nom: "B", projectId: 15 }] })),
      lire: vi.fn(async (cx: any) => (cx.blogId === "a" ? { ok: true as const, posts: [mc({ id: "1" })] } : { ok: false as const, raison: "erreur" as const })),
    });
    await executerTour(d, T);
    for (const k of ECRITURES) expect(d[k], k).not.toHaveBeenCalled();
  });

  it("lecture OK : insertions marquées Metricool, statuts traduits, déclinaison rattachée", async () => {
    const d = deps({
      lire: vi.fn(async () => ({
        ok: true as const, posts: [
          mc({ id: "1", reseau: "instagram", statut: "PUBLISHED", prevuLe: "2026-12-09T17:00:00.000Z", texte: "Publié hier.", media: "https://m/1.jpg" }),
          mc({ id: "1", reseau: "linkedin", statut: "PUBLISHED", prevuLe: "2026-12-09T17:00:00.000Z", texte: "Publié hier." }),
          mc({ id: "2", reseau: "instagram", statut: "ERROR", prevuLe: "2026-12-10T09:00:00.000Z", texte: "En erreur." }),
          mc({ id: "3", reseau: "instagram", statut: "PENDING", prevuLe: "2026-12-12T09:00:00.000Z", texte: "À venir.", format: "reel" }),
        ],
      })),
    });
    const r = await executerTour(d, T);
    const lignes = d.inserer.mock.calls.map((c: any[]) => c[0]);
    expect(lignes).toHaveLength(4);
    for (const l of lignes) expect(l).toMatchObject({ userId: "u1", projectId: 15, origine: "metricool", autoPost: false, campaignId: null, rapprochement: null });
    expect(lignes[0]).toMatchObject({ metricoolRef: "1:instagram", platform: "instagram", postStatus: "posted", sourceId: null, body: "Publié hier.", mediaUrl: "https://m/1.jpg" });
    expect(lignes[0].publishedAt?.toISOString()).toBe("2026-12-09T17:00:00.000Z");
    expect(lignes[0].scheduledFor.toISOString()).toBe("2026-12-09T17:00:00.000Z");
    expect(lignes[1]).toMatchObject({ metricoolRef: "1:linkedin", postStatus: "posted", sourceId: 100 });
    expect(lignes[2]).toMatchObject({ metricoolRef: "2:instagram", postStatus: "failed", publishedAt: null });
    expect(lignes[3]).toMatchObject({ metricoolRef: "3:instagram", postStatus: "pending", publishedAt: null, postFormat: "reel" });
    // ERROR : un statut, rien d'autre (pas de corbeille, pas de message).
    expect(d.corbeille).not.toHaveBeenCalled();
    expect(d.message).not.toHaveBeenCalled();
    expect(r.utilisatrices[0].projets[0]).toMatchObject({ lu: true, inseres: 4 });
  });

  it("source déjà en base hors fenêtre : la déclinaison la retrouve par sa référence", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "5", reseau: "linkedin" })] })),
      lignesExternes: vi.fn(async () => [ligne({ id: 40, metricoolRef: "5:instagram" })]),
    });
    await executerTour(d, T);
    expect(d.inserer.mock.calls[0][0]).toMatchObject({ metricoolRef: "5:linkedin", sourceId: 40 });
  });

  it("post connu déjà rapproché, modifié : mise à jour, pas de nouveau rapprochement", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1", statut: "ERROR", texte: "Nouveau texte." })] })),
      lignesExternes: vi.fn(async () => [ligne({ id: 50, metricoolRef: "1:instagram", rapprochement: "aucun" })]),
      postsNaya: vi.fn(async () => [postNaya({ id: 7 })]),
    });
    await executerTour(d, T);
    expect(d.inserer).not.toHaveBeenCalled();
    expect(d.mettreAJour).toHaveBeenCalledWith("u1", 50, expect.objectContaining({ body: "Nouveau texte.", postStatus: "failed", publishedAt: null }));
    expect(d.ia).not.toHaveBeenCalled();
    expect(d.poser).not.toHaveBeenCalled();
  });

  it("Reels d'essai : jamais insérés, nombre par jour réécrit sur toute la fenêtre", async () => {
    const d = deps({
      lire: vi.fn(async () => ({
        ok: true as const, posts: [
          mc({ id: "e1", essaiNews: true, prevuLe: "2026-12-10T10:00:00.000Z" }),
          mc({ id: "e2", essaiNews: true, prevuLe: "2026-12-10T15:00:00.000Z" }),
        ],
      })),
      postsNaya: vi.fn(async () => [postNaya({ id: 7, scheduledFor: "2026-12-10T11:00:00.000Z" })]),
    });
    const r = await executerTour(d, T);
    expect(d.inserer).not.toHaveBeenCalled();
    expect(d.ia).not.toHaveBeenCalled();
    expect(d.ecrireEssais).toHaveBeenCalledWith("u1", 15, "2026-12-09", "2026-12-24", [{ jour: "2026-12-10", nombre: 2 }]);
    expect(r.utilisatrices[0].projets[0].essais).toEqual([{ jour: "2026-12-10", nombre: 2 }]);
  });

  it("aucun Reel d'essai : la fenêtre est quand même réécrite (à zéro)", async () => {
    const d = deps();
    await executerTour(d, T);
    expect(d.ecrireEssais).toHaveBeenCalledWith("u1", 15, "2026-12-09", "2026-12-24", []);
  });

  it("rapprochement : seulement les insérés ; 0 candidat → aucun sans IA", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1" }), mc({ id: "2", reseau: "tiktok" })] })),
      postsNaya: vi.fn(async () => [postNaya({ id: 7 })]),
    });
    const r = await executerTour(d, T);
    expect(d.ia).toHaveBeenCalledTimes(1); // le post TikTok n'a pas de candidat
    expect(d.poser).toHaveBeenCalledWith("u1", 100, { rapprochement: "aucun" });
    expect(d.poser).toHaveBeenCalledWith("u1", 101, { rapprochement: "aucun" });
    expect(r.utilisatrices[0].projets[0].rapprochements).toEqual({ fait: 0, a_confirmer: 0, aucun: 2 });
  });

  it("ligne existante jamais rapprochée (posts Naya illisibles au tour d'avant) : rapprochée au tour suivant", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1", texte: "Texte lu." })] })),
      lignesExternes: vi.fn(async () => [ligne({ id: 50, metricoolRef: "1:instagram", texte: "Texte lu." })]),
      postsNaya: vi.fn(async () => [postNaya({ id: 7 })]),
      ia: vi.fn(async () => '{"remplace": 7, "confiance": 0.95}'),
    });
    const r = await executerTour(d, T);
    expect(d.inserer).not.toHaveBeenCalled();
    expect(d.corbeille).toHaveBeenCalledWith(7, "u1");
    expect(d.poser).toHaveBeenCalledWith("u1", 50, { remplaceContentId: 7, rapprochement: "fait" });
    expect(d.apprendre).toHaveBeenCalledWith("u1", 15, { texte: "Le post de Naya." }, { texte: "Texte lu.", ref: "1:instagram" });
    expect(r.utilisatrices[0].projets[0].rapprochements.fait).toBe(1);
  });

  it("post sorti hier soir, retiré du calendrier dans Naya avant ce tour : noté publié, à sa vraie date", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1", prevuLe: "2026-12-09T19:00:00.000Z", statut: "PUBLISHED" })] })),
      lignesExternes: vi.fn(async () => [{ ...ligne({ id: 50, metricoolRef: "1:instagram", rapprochement: "aucun" }), scheduledFor: null }]),
    });
    await executerTour(d, T);
    expect(d.mettreAJour).toHaveBeenCalledTimes(1);
    expect(d.mettreAJour).toHaveBeenCalledWith("u1", 50, expect.objectContaining({
      scheduledFor: new Date("2026-12-09T19:00:00.000Z"), publishedAt: new Date("2026-12-09T19:00:00.000Z"),
      postStatus: "posted", status: "published", contentStatus: "published",
    }));
    expect(d.inserer).not.toHaveBeenCalled();
    expect(d.corbeille).not.toHaveBeenCalled();
  });

  it("ligne existante non lue mais à venir et jamais rapprochée : jugée sur ses données en base", async () => {
    const d = deps({
      lignesExternes: vi.fn(async () => [ligne({ id: 50, metricoolRef: "1:instagram", scheduledFor: "2026-12-30T09:00:00.000Z" })]),
      postsNaya: vi.fn(async () => [postNaya({ id: 7, scheduledFor: "2026-12-30T10:00:00.000Z" })]),
    });
    await executerTour(d, T);
    expect(d.ia).toHaveBeenCalledTimes(1);
    expect(d.poser).toHaveBeenCalledWith("u1", 50, { rapprochement: "aucun" });
  });

  it("jamais rejugées : lignes déjà rapprochées (aucun, a_confirmer, fait), à la corbeille, ou passées", async () => {
    const lus = [mc({ id: "1" }), mc({ id: "2" }), mc({ id: "3" }), mc({ id: "5", prevuLe: "2026-12-09T09:00:00.000Z" })];
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: lus })),
      lignesExternes: vi.fn(async () => [
        ligne({ id: 51, metricoolRef: "1:instagram", rapprochement: "aucun" }),
        ligne({ id: 52, metricoolRef: "2:instagram", rapprochement: "a_confirmer" }),
        ligne({ id: 53, metricoolRef: "3:instagram", rapprochement: "fait", remplaceContentId: 9 }),
        ligne({ id: 54, metricoolRef: "4:instagram", supprimeLe: "2026-12-09T10:00:00.000Z" }),
        ligne({ id: 55, metricoolRef: "5:instagram", scheduledFor: "2026-12-09T09:00:00.000Z" }),
      ]),
      postsNaya: vi.fn(async () => [postNaya({ id: 7 }), postNaya({ id: 8, scheduledFor: "2026-12-09T10:00:00.000Z" })]),
    });
    await executerTour(d, T);
    expect(d.postsNaya).not.toHaveBeenCalled();
    expect(d.ia).not.toHaveBeenCalled();
    expect(d.poser).not.toHaveBeenCalled();
  });

  it("ligne disparue de Metricool et mise à la corbeille ce tour : pas rapprochée", async () => {
    const d = deps({
      lignesExternes: vi.fn(async () => [ligne({ id: 50, metricoolRef: "1:instagram" })]),
      postsNaya: vi.fn(async () => [postNaya({ id: 7 })]),
    });
    await executerTour(d, T);
    expect(d.corbeille).toHaveBeenCalledWith(50, "u1");
    expect(d.ia).not.toHaveBeenCalled();
    expect(d.poser).not.toHaveBeenCalled();
  });

  it("ligne déjà réservée par un autre tour (reclamer faux) : ni juge, ni corbeille, ni message", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1" })] })),
      postsNaya: vi.fn(async () => [postNaya({ id: 7 })]),
      ia: vi.fn(async () => '{"remplace": 7, "confiance": 0.95}'),
      reclamer: vi.fn(async () => false),
    });
    const r = await executerTour(d, T);
    expect(d.reclamer).toHaveBeenCalledWith(100, "u1");
    expect(d.ia).not.toHaveBeenCalled();
    expect(d.corbeille).not.toHaveBeenCalled();
    expect(d.poser).not.toHaveBeenCalled();
    expect(d.message).not.toHaveBeenCalled();
    expect(d.apprendre).not.toHaveBeenCalled();
    expect(r.utilisatrices[0].projets[0].rapprochements).toEqual({ fait: 0, a_confirmer: 0, aucun: 0 });
  });

  it("réservation obtenue (reclamer vrai) : réservée avant le juge, puis remplacement comme avant", async () => {
    const ordre: string[] = [];
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1" })] })),
      postsNaya: vi.fn(async () => [postNaya({ id: 7 })]),
      reclamer: vi.fn(async () => { ordre.push("reclamer"); return true; }),
      ia: vi.fn(async () => { ordre.push("ia"); return '{"remplace": 7, "confiance": 0.95}'; }),
    });
    await executerTour(d, T);
    expect(ordre).toEqual(["reclamer", "ia"]);
    expect(d.corbeille).toHaveBeenCalledWith(7, "u1");
    // Réservée « en_jugement » par reclamer : appliquer (dejaReclame) ne pose pas de marque préalable.
    expect(d.poser.mock.calls).toEqual([["u1", 100, { remplaceContentId: 7, rapprochement: "fait" }]]);
  });

  it("remplacement clair mais corbeille refusée : la ligne réservée repasse à confirmer", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1" })] })),
      postsNaya: vi.fn(async () => [postNaya({ id: 7 })]),
      ia: vi.fn(async () => '{"remplace": 7, "confiance": 0.95}'),
      corbeille: vi.fn(async () => false),
    });
    const r = await executerTour(d, T);
    expect(d.poser.mock.calls).toEqual([["u1", 100, { rapprochement: "a_confirmer" }]]);
    expect(r.utilisatrices[0].projets[0].rapprochements.a_confirmer).toBe(1);
  });

  it("remplacement clair : post Naya à la corbeille, ligne notée, Jeanne prévenue, règle proposée", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1", texte: "Le post de Jeanne." })] })),
      postsNaya: vi.fn(async () => [postNaya({ id: 7, texte: "Le post de Naya." })]),
      ia: vi.fn(async () => '{"remplace": 7, "confiance": 0.95}'),
    });
    const r = await executerTour(d, T);
    expect(d.corbeille).toHaveBeenCalledWith(7, "u1");
    expect(d.poser).toHaveBeenCalledWith("u1", 100, { remplaceContentId: 7, rapprochement: "fait" });
    expect(d.message).toHaveBeenCalledWith("u1", expect.stringContaining("J'ai remplacé"), expect.stringContaining("post=100"));
    expect(d.apprendre).toHaveBeenCalledWith("u1", 15, { texte: "Le post de Naya." }, { texte: "Le post de Jeanne.", ref: "1:instagram" });
    expect(r.utilisatrices[0].projets[0].rapprochements.fait).toBe(1);
  });

  it("un post Naya remplacé n'est plus candidat pour le post suivant du tour", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1" }), mc({ id: "2", prevuLe: "2026-12-11T12:00:00.000Z" })] })),
      postsNaya: vi.fn(async () => [postNaya({ id: 7 })]),
      ia: vi.fn(async () => '{"remplace": 7, "confiance": 0.95}'),
    });
    await executerTour(d, T);
    expect(d.ia).toHaveBeenCalledTimes(1);
    expect(d.corbeille).toHaveBeenCalledTimes(1);
  });

  it("apprentissage en échec : le tour continue", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1" })] })),
      postsNaya: vi.fn(async () => [postNaya({ id: 7 })]),
      ia: vi.fn(async () => '{"remplace": 7, "confiance": 0.95}'),
      apprendre: vi.fn(async () => { throw new Error("IA"); }),
    });
    const r = await executerTour(d, T);
    expect(r.utilisatrices[0].projets[0].rapprochements.fait).toBe(1);
  });

  it("doute : ligne à confirmer et message de doute, aucune corbeille", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1" })] })),
      postsNaya: vi.fn(async () => [postNaya({ id: 7 })]),
      ia: vi.fn(async () => '{"remplace": 7, "confiance": 0.4}'),
    });
    const r = await executerTour(d, T);
    expect(d.corbeille).not.toHaveBeenCalled();
    expect(d.poser).toHaveBeenCalledWith("u1", 100, { rapprochement: "a_confirmer" });
    expect(d.message).toHaveBeenCalledWith("u1", expect.stringContaining("remplace-t-il un des miens"), expect.stringContaining("post=100"));
    expect(r.utilisatrices[0].projets[0].rapprochements.a_confirmer).toBe(1);
  });

  it("plus de 3 lignes externes disparues d'un coup (liste tronquée ?) : ni corbeille ni restauration ce tour, le reste s'applique", async () => {
    const disparues = [1, 2, 3, 4].map((i) => ligne({ id: 50 + i, metricoolRef: `${i}:instagram`, remplaceContentId: i === 1 ? 7 : null, rapprochement: i === 1 ? "fait" : "aucun" }));
    const revenue = ligne({ id: 60, metricoolRef: "9:instagram", remplaceContentId: 8, rapprochement: "fait", supprimeLe: "2026-12-09T10:00:00.000Z" });
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "9" }), mc({ id: "10", reseau: "tiktok" }), mc({ id: "11", essaiNews: true })] })),
      lignesExternes: vi.fn(async () => [...disparues, revenue]),
      etatNaya: vi.fn(async () => new Map([
        [7, { supprimeLe: "2026-12-09T10:00:00.000Z", scheduledFor: "2026-12-11T10:00:00.000Z" }],
        [8, { supprimeLe: null, scheduledFor: "2026-12-11T10:00:00.000Z" }],
      ])),
    });
    const r = await executerTour(d, T);
    expect(d.corbeille).not.toHaveBeenCalled();
    expect(d.restaurer).not.toHaveBeenCalled();
    expect(d.inserer).toHaveBeenCalledTimes(1);
    expect(d.ecrireEssais).toHaveBeenCalledWith("u1", 15, "2026-12-09", "2026-12-24", [{ jour: "2026-12-11", nombre: 1 }]);
    expect(r.utilisatrices[0].projets[0]).toMatchObject({ corbeilleSuspendue: 4, corbeille: 0, restaures: 0, revenus: 0, recorbeille: 0, inseres: 1 });
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("corbeille suspendue"));
    // Les lignes « disparues » douteuses ne sont pas jugées pour autant.
    expect(d.reclamer).toHaveBeenCalledTimes(1);
    expect(d.reclamer).toHaveBeenCalledWith(100, "u1");
  });

  it("3 lignes disparues : corbeille appliquée normalement (corbeilleSuspendue 0)", async () => {
    const d = deps({ lignesExternes: vi.fn(async () => [1, 2, 3].map((i) => ligne({ id: 50 + i, metricoolRef: `${i}:instagram`, rapprochement: "aucun" }))) });
    const r = await executerTour(d, T);
    expect(d.corbeille).toHaveBeenCalledTimes(3);
    expect(r.utilisatrices[0].projets[0]).toMatchObject({ corbeilleSuspendue: 0, corbeille: 3 });
  });

  it("plusieurs doutes dans le tour : un seul message groupé pour le projet, lien vers la semaine", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [
        mc({ id: "1" }), mc({ id: "2", prevuLe: "2026-12-11T12:00:00.000Z" }), mc({ id: "3", prevuLe: "2026-12-16T09:00:00.000Z" }),
      ] })),
      postsNaya: vi.fn(async () => [postNaya({ id: 7 }), postNaya({ id: 8, scheduledFor: "2026-12-16T10:00:00.000Z" })]),
      ia: vi.fn(async () => { throw new Error("IA indisponible"); }),
    });
    const r = await executerTour(d, T);
    expect(r.utilisatrices[0].projets[0].rapprochements.a_confirmer).toBe(3);
    expect(d.message).toHaveBeenCalledTimes(1);
    expect(d.message).toHaveBeenCalledWith("u1", "3 posts : remplacent-ils un des miens ? Dis-le-moi sur leurs cartes.", "/atelier?semaine=2026-12-07");
  });

  it("post fraîchement inséré daté du passé (J-1) : jamais rapproché ; à venir : rapproché", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [
        mc({ id: "1", prevuLe: "2026-12-09T09:00:00.000Z", statut: "PUBLISHED" }), mc({ id: "2", prevuLe: "2026-12-10T07:00:00.000Z" }), mc({ id: "3" }),
      ] })),
      postsNaya: vi.fn(async () => [postNaya({ id: 7, scheduledFor: "2026-12-10T09:00:00.000Z" }), postNaya({ id: 8 })]),
    });
    const r = await executerTour(d, T);
    expect(d.inserer).toHaveBeenCalledTimes(3);
    expect(d.reclamer.mock.calls).toEqual([[102, "u1"]]);
    expect(r.utilisatrices[0].projets[0].rapprochements).toEqual({ fait: 0, a_confirmer: 0, aucun: 1 });
  });

  it("post futur disparu : ligne à la corbeille, post Naya restauré, Jeanne prévenue", async () => {
    const d = deps({
      lignesExternes: vi.fn(async () => [ligne({ id: 50, metricoolRef: "1:instagram", remplaceContentId: 7, rapprochement: "fait" })]),
      etatNaya: vi.fn(async () => new Map([[7, { supprimeLe: "2026-12-09T10:00:00.000Z", scheduledFor: "2026-12-11T10:00:00.000Z" }]])),
    });
    const r = await executerTour(d, T);
    expect(d.etatNaya).toHaveBeenCalledWith("u1", [7]);
    expect(d.corbeille).toHaveBeenCalledWith(50, "u1");
    expect(d.restaurer).toHaveBeenCalledWith(7, "u1");
    expect(d.message).toHaveBeenCalledWith("u1", "Ton post de vendredi a disparu de Metricool : j'ai remis le mien dans ton planning. Il ne partira pas tout seul : reprogramme-le si tu veux qu'il sorte.", expect.stringContaining("post=7"));
    expect(r.utilisatrices[0].projets[0]).toMatchObject({ corbeille: 1, restaures: 1 });
  });

  it("corbeille de la ligne externe refusée : le post Naya n'est pas restauré", async () => {
    const d = deps({
      lignesExternes: vi.fn(async () => [ligne({ id: 50, metricoolRef: "1:instagram", remplaceContentId: 7, rapprochement: "fait" })]),
      etatNaya: vi.fn(async () => new Map([[7, { supprimeLe: "2026-12-09T10:00:00.000Z", scheduledFor: "2026-12-11T10:00:00.000Z" }]])),
      corbeille: vi.fn(async () => false),
    });
    await executerTour(d, T);
    expect(d.restaurer).not.toHaveBeenCalled();
    expect(d.message).not.toHaveBeenCalled();
  });

  it("ligne revenue dans Metricool : restaurée, et le post Naya repart à la corbeille", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1" })] })),
      lignesExternes: vi.fn(async () => [ligne({ id: 50, metricoolRef: "1:instagram", remplaceContentId: 7, rapprochement: "fait", supprimeLe: "2026-12-09T10:00:00.000Z" })]),
      etatNaya: vi.fn(async () => new Map([[7, { supprimeLe: null, scheduledFor: "2026-12-11T10:00:00.000Z" }]])),
    });
    const r = await executerTour(d, T);
    expect(d.restaurer).toHaveBeenCalledWith(50, "u1");
    expect(d.corbeille).toHaveBeenCalledWith(7, "u1");
    expect(r.utilisatrices[0].projets[0]).toMatchObject({ revenus: 1, recorbeille: 1 });
    expect(d.ia).not.toHaveBeenCalled();
  });

  it("restauration de la ligne revenue refusée : le post Naya reste en place", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1" })] })),
      lignesExternes: vi.fn(async () => [ligne({ id: 50, metricoolRef: "1:instagram", remplaceContentId: 7, supprimeLe: "2026-12-09T10:00:00.000Z" })]),
      etatNaya: vi.fn(async () => new Map([[7, { supprimeLe: null, scheduledFor: "2026-12-11T10:00:00.000Z" }]])),
      restaurer: vi.fn(async () => false),
    });
    await executerTour(d, T);
    expect(d.corbeille).not.toHaveBeenCalled();
  });

  it("conflit d'index unique (déjà inséré par un autre tour) : ignoré sans planter, pas de rapprochement (Review Focus 4)", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1" }), mc({ id: "2", reseau: "linkedin", prevuLe: "2026-12-12T09:00:00.000Z" })] })),
      inserer: vi.fn(async (l: any) => (l.metricoolRef === "1:instagram" ? null : 101)),
      postsNaya: vi.fn(async () => [postNaya({ id: 7 }), postNaya({ id: 8, platform: "linkedin", scheduledFor: "2026-12-12T10:00:00.000Z" })]),
    });
    const r = await executerTour(d, T);
    expect(d.ia).toHaveBeenCalledTimes(1);
    expect(d.poser).toHaveBeenCalledTimes(1);
    expect(d.poser).toHaveBeenCalledWith("u1", 101, { rapprochement: "aucun" });
    expect(r.utilisatrices[0].projets[0]).toMatchObject({ inseres: 1, dejaLa: 1 });
  });

  it("insertion qui lève : erreur comptée, le reste du tour continue", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "1" }), mc({ id: "2", prevuLe: "2026-12-12T09:00:00.000Z" })] })),
      inserer: vi.fn(async (l: any) => { if (l.metricoolRef === "1:instagram") throw new Error("duplicate key"); return 101; }),
    });
    const r = await executerTour(d, T);
    expect(r.utilisatrices[0].projets[0]).toMatchObject({ inseres: 1, erreurs: 1 });
    expect(d.ecrireEssais).toHaveBeenCalled();
  });

  it("deux tours simultanés : le second sort aussitôt (verrou)", async () => {
    let lacher!: () => void;
    const bloque = new Promise<void>((r) => { lacher = r; });
    const d = deps({ connexion: vi.fn(async () => { await bloque; return null; }) });
    const premier = executerTour(d, T);
    const second = await executerTour(d, T);
    expect(second.verrouille).toBe(true);
    lacher();
    expect((await premier).verrouille).toBe(false);
    expect(d.connexion).toHaveBeenCalledTimes(1);
    // Le verrou est rendu : un tour suivant passe.
    expect((await executerTour(d, T)).verrouille).toBe(false);
  });

  it("connexion qui lève : utilisatrice passée, le tour ne plante pas", async () => {
    const d = deps({ connexion: vi.fn(async () => { throw new Error("base"); }) });
    await expect(tourSuiviMetricool(d, T)).resolves.toBeUndefined();
  });
});

describe("executerTour — posts envoyés par Naya (spec 2026-12-21-metricool-envoi § 5)", () => {
  const envoye = { id: 7, metricoolRef: "901:instagram", uuid: "uuid-901", scheduledFor: "2026-12-11T09:00:00.000Z", postStatus: "pending", envoyeLe: "2026-12-09T10:00:00.000Z" };

  it("lu dans Metricool : jamais inséré comme post externe, jamais rapproché ; publié → le post Naya est publié", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "901", statut: "PUBLISHED", uuid: "uuid-901" } as any)] })),
      envoyes: vi.fn(async () => [envoye]),
      postsNaya: vi.fn(async () => [postNaya({ id: 3 })]),
    });
    const r = await executerTour(d, T);
    expect(d.inserer).not.toHaveBeenCalled();
    expect(d.reclamer).not.toHaveBeenCalled();
    expect(d.majEnvoye).toHaveBeenCalledWith("u1", 7, { postStatus: "posted", status: "published", contentStatus: "published", publishedAt: new Date("2026-12-11T09:00:00.000Z"), lastError: null });
    expect(r.utilisatrices[0].projets[0]).toMatchObject({ inseres: 0, envoyes: { publies: 1, erreurs: 0, disparus: 0, disparusSuspendus: 0 } });
  });

  it("id changé dans Metricool : la référence suit ; en erreur : échec et tâche", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "933", statut: "ERROR", uuid: "uuid-901", detail: "Media expired" } as any)] })),
      envoyes: vi.fn(async () => [envoye]),
    });
    await executerTour(d, T);
    expect(d.majEnvoye).toHaveBeenCalledWith("u1", 7, { metricoolRef: "933:instagram" });
    const message = "Metricool n'a pas pu le publier : Media expired";
    expect(d.majEnvoye).toHaveBeenCalledWith("u1", 7, { postStatus: "failed", lastError: message });
    expect(d.signalerEnvoye).toHaveBeenCalledWith("u1", 7, message);
  });

  it("un Reel de L'édito, même sans #ReadingRoom : compté en essai, jamais une carte ni un rapprochement", async () => {
    const lus = [mc({ id: "950", uuid: "u-950", reseau: "instagram", texte: "Reel" } as any), mc({ id: "977", uuid: "u-2", reseau: "instagram", statut: "PUBLISHED", texte: "Reel 2" } as any)];
    const d = deps({ lire: vi.fn(async () => ({ ok: true as const, posts: lus })), reelsEdito: vi.fn(async () => new Set(["950:instagram", "uuid:u-2"])), postsNaya: vi.fn(async () => [postNaya({ id: 3 })]) } as any);
    const r = await executerTour(d, T);
    expect(d.inserer).not.toHaveBeenCalled();
    expect(d.reclamer).not.toHaveBeenCalled();
    expect(r.utilisatrices[0].projets[0].essais.reduce((n: number, e: any) => n + e.nombre, 0)).toBe(2);
    const panne = deps({ lire: vi.fn(async () => ({ ok: true as const, posts: lus })), reelsEdito: vi.fn(async () => { throw new Error("base"); }) } as any);
    await executerTour(panne, T);
    for (const k of ECRITURES) expect(panne[k]).not.toHaveBeenCalled();
  });

  it("disparu de Metricool : échec et tâche", async () => {
    const d = deps({ envoyes: vi.fn(async () => [envoye]) });
    await executerTour(d, T);
    expect(d.majEnvoye).toHaveBeenCalledWith("u1", 7, { postStatus: "failed", lastError: "Il n'est plus dans Metricool : il ne partira pas." });
    expect(d.signalerEnvoye).toHaveBeenCalledWith("u1", 7, "Il n'est plus dans Metricool : il ne partira pas.");
  });

  it("lecture des posts envoyés impossible : rien n'est écrit pour le projet", async () => {
    const d = deps({
      lire: vi.fn(async () => ({ ok: true as const, posts: [mc({ id: "901" })] })),
      envoyes: vi.fn(async () => { throw new Error("base"); }),
    });
    const r = await executerTour(d, T);
    for (const k of ECRITURES) expect(d[k]).not.toHaveBeenCalled();
    expect(r.utilisatrices[0].projets[0]).toMatchObject({ lu: false, erreurs: 1 });
  });
});
