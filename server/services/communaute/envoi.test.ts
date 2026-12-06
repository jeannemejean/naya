import { describe, expect, it, vi } from "vitest";
import type { MessageCommunaute } from "@shared/schema";
import { IgErreur } from "./instagram";
import {
  annulerReponse, envoyerReponseManuelle, ignorer, passerEnvois, passerFenetres, reafficher, supprimerReponse, type DepsEnvoi,
} from "./envoi";

const MAINTENANT = new Date("2026-12-07T10:00:00Z"); // 11 h Paris
const H = 3600_000;

const msg = (o: Partial<MessageCommunaute> & { id: number }): MessageCommunaute => ({
  userId: "u", projectId: 15, socialAccountId: 6, type: "commentaire", externalId: `c${o.id}`, parentExternalId: null, mediaExternalId: "m1",
  contentId: null, conversationId: null, auteurId: "u9", auteurHandle: "lea", auteurNom: null, texte: "merci", recuLe: new Date(MAINTENANT.getTime() - H),
  categorie: "simple", motif: "remerciement", raison: null, prospect: false, important: false, categorieCorrigee: null, statut: "reponse_en_attente",
  brouillon: "Merci à toi !", texteEnvoye: null, reponseExternalId: null, envoyerApres: new Date(MAINTENANT.getTime() - 60_000), tacheId: null, leadId: null,
  createdAt: null, updatedAt: null, ...o,
});

function monde(messages: MessageCommunaute[], maintenant = MAINTENANT) {
  const base = messages.map((m) => ({ ...m }));
  const deps: DepsEnvoi = {
    enAttente: vi.fn(async (_u, now) => base.filter((m) => m.statut === "reponse_en_attente" && m.envoyerApres! <= now)),
    privesATraiter: vi.fn(async () => base.filter((m) => m.type === "message_prive" && m.statut === "a_toi")),
    message: vi.fn(async (userId, id) => base.find((m) => m.id === id && m.userId === userId) ?? null),
    compte: vi.fn(async () => ({ id: 6, userId: "u", projectId: 15, accountId: "ig6", accountName: "agencejmd", accessToken: "tok", permissions: [] })),
    majSiStatut: vi.fn(async (id, attendus, patch) => {
      const m = base.find((x) => x.id === id)!;
      if (!attendus.includes(m.statut)) return false;
      Object.assign(m, patch); return true;
    }),
    majMessage: vi.fn(async (id, patch) => { Object.assign(base.find((x) => x.id === id)!, patch); }),
    repondreCommentaire: vi.fn(async () => ({ id: "r1" })),
    envoyerMessagePrive: vi.fn(async () => ({ id: "mm1" })),
    supprimerCommentaire: vi.fn(async () => {}),
    masquerCommentaire: vi.fn(async () => {}),
    prolongerRodage: vi.fn(async () => {}),
    reglage: vi.fn(async () => ({ repondSeule: true, pauseJusqua: null as Date | null, projectId: 15 as number | null })),
    bloquesEnCours: vi.fn(async (_u, avant) => base.filter((m) => m.statut === "envoi_en_cours" && (m.updatedAt ?? new Date(0)) < avant)),
    now: () => maintenant,
  };
  return { deps, base };
}

describe("passerEnvois", () => {
  it("succès → répondu par Naya, texte et id gardés", async () => {
    const w = monde([msg({ id: 1 })]);
    expect(await passerEnvois(w.deps, "u")).toEqual({ envoyes: 1, abandons: 0 });
    expect(w.deps.repondreCommentaire).toHaveBeenCalledWith("c1", "Merci à toi !", "tok");
    expect(w.base[0]).toMatchObject({ statut: "repondu_naya", texteEnvoye: "Merci à toi !", reponseExternalId: "r1" });
  });
  it("erreur réseau après le CAS → à vérifier, et jamais renvoyée", async () => {
    const w = monde([msg({ id: 1 })]);
    (w.deps.repondreCommentaire as any).mockRejectedValueOnce(new IgErreur("autre", "réseau : ECONNRESET"));
    await passerEnvois(w.deps, "u");
    expect(w.base[0].statut).toBe("a_verifier");
    await passerEnvois(w.deps, "u");
    expect(w.deps.repondreCommentaire).toHaveBeenCalledTimes(1);
  });
  it("deux passages concurrents → un seul appel", async () => {
    const w = monde([msg({ id: 1 })]);
    await Promise.all([passerEnvois(w.deps, "u"), passerEnvois(w.deps, "u")]);
    expect(w.deps.repondreCommentaire).toHaveBeenCalledTimes(1);
  });
  it("message privé reçu il y a 25 h → aucun appel, à toi", async () => {
    const w = monde([msg({ id: 1, type: "message_prive", recuLe: new Date(MAINTENANT.getTime() - 25 * H), conversationId: "conv" })]);
    await passerEnvois(w.deps, "u");
    expect(w.deps.envoyerMessagePrive).not.toHaveBeenCalled();
    expect(w.base[0].statut).toBe("a_toi");
  });
  it("message privé dans la fenêtre → envoyé à l'auteur", async () => {
    const w = monde([msg({ id: 1, type: "message_prive", conversationId: "conv" })]);
    await passerEnvois(w.deps, "u");
    expect(w.deps.envoyerMessagePrive).toHaveBeenCalledWith("ig6", "u9", "Merci à toi !", "tok");
  });
  it("erreur fenêtre → à toi", async () => {
    const w = monde([msg({ id: 1, type: "message_prive", conversationId: "conv" })]);
    (w.deps.envoyerMessagePrive as any).mockRejectedValueOnce(new IgErreur("fenetre", "outside of allowed window"));
    await passerEnvois(w.deps, "u");
    expect(w.base[0].statut).toBe("a_toi");
  });
  it("la nuit (2 h Paris) → aucun envoi", async () => {
    const nuit = new Date("2026-12-07T01:00:00Z");
    const w = monde([msg({ id: 1, envoyerApres: new Date(nuit.getTime() - 60_000) })], nuit);
    expect(await passerEnvois(w.deps, "u")).toEqual({ envoyes: 0, abandons: 0 });
    expect(w.deps.repondreCommentaire).not.toHaveBeenCalled();
  });
});

describe("revérifié au moment d'envoyer", () => {
  it("réponse non sûre (mention) → à toi, sans appel", async () => {
    const w = monde([msg({ id: 1, brouillon: "Suivez @promo_xyz !" })]);
    await passerEnvois(w.deps, "u");
    expect(w.deps.repondreCommentaire).not.toHaveBeenCalled();
    expect(w.base[0].statut).toBe("a_toi");
  });
  it("pause, répond seule coupé, sans projet, reclassé à toi → à toi, sans appel", async () => {
    for (const [reglage, extra] of [
      [{ repondSeule: true, pauseJusqua: new Date(MAINTENANT.getTime() + H), projectId: 15 }, {}],
      [{ repondSeule: false, pauseJusqua: null, projectId: 15 }, {}],
      [{ repondSeule: true, pauseJusqua: null, projectId: null }, {}],
      [{ repondSeule: true, pauseJusqua: null, projectId: 15 }, { categorieCorrigee: "a_toi" }],
    ] as const) {
      const w = monde([msg({ id: 1, ...extra })]);
      (w.deps.reglage as any).mockResolvedValue(reglage);
      await passerEnvois(w.deps, "u");
      expect(w.deps.repondreCommentaire).not.toHaveBeenCalled();
      expect(w.base[0].statut).toBe("a_toi");
    }
  });
  it("message de plus de 48 h (jeton expiré tout le week-end) → rien, sans appel", async () => {
    const w = monde([msg({ id: 1, recuLe: new Date(MAINTENANT.getTime() - 60 * H) })]);
    await passerEnvois(w.deps, "u");
    expect(w.deps.repondreCommentaire).not.toHaveBeenCalled();
    expect(w.base[0].statut).toBe("rien");
  });
  it("envoi resté « en cours » plus de 10 min (redémarrage) → à vérifier", async () => {
    const w = monde([
      msg({ id: 1, statut: "envoi_en_cours", updatedAt: new Date(MAINTENANT.getTime() - 20 * 60_000) }),
      msg({ id: 2, statut: "envoi_en_cours", updatedAt: new Date(MAINTENANT.getTime() - 2 * 60_000) }),
    ]);
    await passerEnvois(w.deps, "u");
    expect(w.base.map((m) => m.statut)).toEqual(["a_verifier", "envoi_en_cours"]);
  });
});

describe("écrivain Metricool", () => {
  const ecrivain = () => ({
    repondre: vi.fn(async () => ({ id: "mc1" })), envoyerPrive: vi.fn(async () => ({ id: "mc2" })), supprimer: vi.fn(async () => {}),
  });
  it("réponse et message privé partent par l'écrivain, pas par l'API Instagram", async () => {
    const w = monde([msg({ id: 1 }), msg({ id: 2, type: "message_prive", conversationId: "conv" })]);
    const e = ecrivain();
    w.deps.ecrivainPour = vi.fn(async () => e);
    await passerEnvois(w.deps, "u");
    expect(e.repondre).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), "Merci à toi !");
    expect(e.envoyerPrive).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }), "Merci à toi !");
    expect(w.deps.repondreCommentaire).not.toHaveBeenCalled();
    expect(w.deps.envoyerMessagePrive).not.toHaveBeenCalled();
    expect(w.base.map((m) => [m.statut, m.reponseExternalId])).toEqual([["repondu_naya", "mc1"], ["repondu_naya", "mc2"]]);
  });
  it("COMMUNAUTE_ENVOI_ESSAI=1 : l'écrivain n'est jamais appelé", async () => {
    process.env.COMMUNAUTE_ENVOI_ESSAI = "1";
    try {
      const w = monde([msg({ id: 1 })]);
      const e = ecrivain();
      w.deps.ecrivainPour = vi.fn(async () => e);
      await passerEnvois(w.deps, "u");
      expect(e.repondre).not.toHaveBeenCalled();
      expect(w.base[0]).toMatchObject({ statut: "repondu_naya", reponseExternalId: "essai" });
    } finally { delete process.env.COMMUNAUTE_ENVOI_ESSAI; }
  });
  it("supprimer la réponse passe par l'écrivain", async () => {
    const w = monde([msg({ id: 1, statut: "repondu_naya", reponseExternalId: "mc1" })]);
    const e = ecrivain();
    w.deps.ecrivainPour = vi.fn(async () => e);
    expect(await supprimerReponse(w.deps, "u", 1)).toEqual({ ok: true });
    expect(e.supprimer).toHaveBeenCalledWith("mc1");
    expect(w.deps.supprimerCommentaire).not.toHaveBeenCalled();
  });
});

describe("actions", () => {
  it("annulerReponse : en attente → annulé, rodage prolongé ; déjà répondu → deja_traite", async () => {
    const w = monde([msg({ id: 1 }), msg({ id: 2, statut: "repondu_naya" })]);
    expect(await annulerReponse(w.deps, "u", 1)).toEqual({ ok: true });
    expect(w.base[0].statut).toBe("annule");
    expect(w.deps.prolongerRodage).toHaveBeenCalledWith(6, MAINTENANT);
    expect(await annulerReponse(w.deps, "u", 2)).toEqual({ ok: false, erreur: "deja_traite" });
    expect(await annulerReponse(w.deps, "autre", 1)).toEqual({ ok: false, erreur: "introuvable" });
  });
  it("envoyerReponseManuelle : à toi → répondu par toi ; fenêtre fermée d'un message privé → refusé", async () => {
    const w = monde([
      msg({ id: 1, statut: "a_toi" }),
      msg({ id: 2, statut: "fenetre_fermee", type: "message_prive", conversationId: "c", recuLe: new Date(MAINTENANT.getTime() - 30 * H) }),
      msg({ id: 3, statut: "repondu_naya" }),
    ]);
    expect(await envoyerReponseManuelle(w.deps, "u", 1, "Coucou")).toEqual({ ok: true });
    expect(w.base[0]).toMatchObject({ statut: "repondu_toi", texteEnvoye: "Coucou", reponseExternalId: "r1" });
    expect(await envoyerReponseManuelle(w.deps, "u", 2, "Hey")).toEqual({ ok: false, erreur: "fenetre_fermee" });
    expect(await envoyerReponseManuelle(w.deps, "u", 3, "Hey")).toEqual({ ok: false, erreur: "deja_traite" });
  });
  it("envoi manuel en échec → à vérifier", async () => {
    const w = monde([msg({ id: 1, statut: "a_toi" })]);
    (w.deps.repondreCommentaire as any).mockRejectedValueOnce(new Error("boom"));
    expect(await envoyerReponseManuelle(w.deps, "u", 1, "Coucou")).toEqual({ ok: false, erreur: "envoi" });
    expect(w.base[0].statut).toBe("a_verifier");
  });
  it("supprimerReponse : commentaire répondu par Naya → réponse supprimée, annulé", async () => {
    const w = monde([msg({ id: 1, statut: "repondu_naya", reponseExternalId: "r1" })]);
    expect(await supprimerReponse(w.deps, "u", 1)).toEqual({ ok: true });
    expect(w.deps.supprimerCommentaire).toHaveBeenCalledWith("r1", "tok");
    expect(w.base[0].statut).toBe("annule");
  });
  it("reafficher : commentaire masqué → API ; message privé masqué → sans appel", async () => {
    const w = monde([msg({ id: 1, statut: "masque" }), msg({ id: 2, statut: "masque", type: "message_prive", conversationId: "c" })]);
    await reafficher(w.deps, "u", 1);
    await reafficher(w.deps, "u", 2);
    expect(w.deps.masquerCommentaire).toHaveBeenCalledTimes(1);
    expect(w.deps.masquerCommentaire).toHaveBeenCalledWith("c1", false, "tok");
    expect(w.base.map((m) => m.statut)).toEqual(["rien", "rien"]);
  });
  it("ignorer : à toi → ignoré", async () => {
    const w = monde([msg({ id: 1, statut: "a_toi" }), msg({ id: 2 })]);
    expect(await ignorer(w.deps, "u", 1)).toEqual({ ok: true });
    expect(await ignorer(w.deps, "u", 2)).toEqual({ ok: false, erreur: "deja_traite" });
  });
  it("passerFenetres : message privé à toi hors fenêtre → fenêtre fermée", async () => {
    const w = monde([
      msg({ id: 1, statut: "a_toi", type: "message_prive", conversationId: "c", recuLe: new Date(MAINTENANT.getTime() - 25 * H) }),
      msg({ id: 2, statut: "a_toi", type: "message_prive", conversationId: "c", recuLe: new Date(MAINTENANT.getTime() - 2 * H) }),
    ]);
    await passerFenetres(w.deps, "u");
    expect(w.base.map((m) => m.statut)).toEqual(["fenetre_fermee", "a_toi"]);
  });
});
