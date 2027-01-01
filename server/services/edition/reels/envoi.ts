// Les Reels de L'édito : valider, annuler, corriger après coup, et relire Metricool. Le service d'envoi
// de l'atelier fait le travail ; ici, un Reel lui est présenté comme un post, et ce qu'il écrit revient
// sur le Reel. Toutes les entrées et sorties passent par DepsDepart.
import { isDeepStrictEqual } from "node:util";
import { plusJours } from "@shared/atelier";
import type { EtatSujet } from "@shared/edition";
import type { EnvoiMetricool } from "@shared/envoi-metricool";
import type { ReelEdito, SujetEdition } from "@shared/schema";
import { parisDayBoundsUTC, parisTodayString } from "../../../utils/timezone";
import { lirePostsPlanifies, type PostPlanifieMc } from "../../metricool/client";
import { relirePostsMc } from "../../metricool/envoi/api";
import { MESSAGE_INTERROMPU } from "../../metricool/envoi/rattrapage";
import { envoyerPost, mettreAJourPost, problemesAvantEnvoi, retirerPost, retirerPostPublie, routageMetricool, type DepsEnvoi, type ResultatEnvoi, type Routage } from "../../metricool/envoi/service";
import { MESSAGE_DISPARU, trierEnvoyes } from "../../metricool/suivi/envoyes";
import { identifications, videoAJour } from "./etats";
import { aRelire, heureLibre, premiereHeure } from "./horaires";
import { ordreARegarder, propositions } from "./vue";

const MIN = 60_000;
const JOUR_MS = 86_400_000;
/** Comme l'atelier : plus près, Metricool ne programme plus. */
const MARGE_MS = 5 * MIN;
const INTERROMPU_MS = 15 * MIN;
const RELECTURE_MAX_MS = 3 * JOUR_MS;

export interface DepsDepart {
  metricool: Pick<DepsEnvoi, "f" | "actif" | "connexion" | "profils" | "comptes" | "top" | "musiquesRecentes">;
  maintenant(): Date;
  /** EDITO_REELS_ENVOI=direct ; sinon, chaque Reel arrive en brouillon. */
  direct(): boolean;
  reel(userId: string, id: number): Promise<ReelEdito | null>;
  ouverts(userId: string): Promise<{ r: ReelEdito; s: Pick<SujetEdition, "jour" | "rang" | "etat"> }[]>;
  maj(id: number, userId: string, patch: Partial<ReelEdito>): Promise<ReelEdito | null>;
  /** Comme `maj`, seulement si le Reel est à regarder ou validé, et qu'aucun envoi n'est en cours. */
  verrouiller(id: number, userId: string, patch: Partial<ReelEdito>): Promise<ReelEdito | null>;
  video(userId: string, mediaId: number): Promise<string | null>;
  sujet(id: number, etat: EtatSujet): Promise<void>;
  /** Ce que Naya sait des heures déjà prises sur l'Instagram du projet. */
  occupees(userId: string, projectId: number): Promise<Date[]>;
  signaler(userId: string, r: ReelEdito, message: string): Promise<void>;
  apaiser(userId: string, r: ReelEdito): Promise<void>;
}

export type ResultatDepart =
  | { ok: true; etat: "programme" | "brouillon" | "retire" | "en_ligne"; le: string | null }
  | { ok: false; etat: "refus" | "echec"; message: string };
const refus = (message: string): ResultatDepart => ({ ok: false, etat: "refus", message });
const echec = (message: string): ResultatDepart => ({ ok: false, etat: "echec", message });

const REFUS_RETRAIT = {
  nonRelie: "Metricool n'est plus relié à Naya : retire ce Reel dans Metricool, puis annule de nouveau ici.",
  illisible: "Naya n'a pas pu lire Metricool pour vérifier ce Reel : réessaie dans un instant.",
  refuse: "Metricool n'a pas voulu retirer ce Reel : retire-le dans Metricool, sinon il partira quand même.",
};

/** Le Reel, tel que le service d'envoi lit un post. */
export function postDuReel(r: ReelEdito) {
  return {
    id: r.id, userId: r.userId, projectId: r.projectId, title: r.texte?.titre ?? "Reel", body: r.legende, platform: "instagram", postFormat: "trial_reel",
    contentStatus: r.etat === "valide" ? "ready" : "draft", scheduledFor: r.prevuLe, publishedAt: r.publieLe, mediaIds: r.mediaId ? [r.mediaId] : [], couvertureOffsetMs: 500, autoPost: false,
    postStatus: r.postStatus, lastError: r.lastError, metricoolRef: r.metricoolRef, providerContainerId: r.providerContainerId, updatedAt: r.updatedAt,
    envoiMetricool: { ...(r.envoiMetricool ?? {}), identifications: identifications(r) } as EnvoiMetricool,
  };
}

/** Ce que le service écrit sur un post, rendu au Reel. */
function patchDuReel(r: ReelEdito, p: Record<string, unknown>): Partial<ReelEdito> {
  const q: Partial<ReelEdito> = {};
  for (const k of ["postStatus", "lastError", "metricoolRef", "providerContainerId"] as const) if (k in p) (q as Record<string, unknown>)[k] = p[k];
  if (p.contentStatus === "ready") q.etat = "valide";
  if (p.scheduledFor instanceof Date) q.prevuLe = p.scheduledFor;
  if (p.envoiMetricool) {
    const { identifications: ids, ...reste } = p.envoiMetricool as EnvoiMetricool;
    // Les comptes calculés ne deviennent pas un choix de Jeanne.
    q.envoiMetricool = r.envoiMetricool?.identifications || !isDeepStrictEqual(ids, identifications(r)) ? { ...reste, identifications: ids } : reste;
  }
  return q;
}

function depsPour(d: DepsDepart): DepsEnvoi {
  const ecrire = (f: DepsDepart["maj"]) => async (id: number, userId: string, patch: Record<string, unknown>) => {
    const r = await d.reel(userId, id);
    const n = r && await f(id, userId, patchDuReel(r, patch));
    return n ? postDuReel(n) : null;
  };
  const avec = (f: DepsDepart["apaiser"]) => async (userId: string, post: { id: number }) => { const r = await d.reel(userId, post.id); if (r) await f(userId, r); };
  return {
    ...d.metricool, maintenant: d.maintenant, brouillon: () => !d.direct(), attendClient: async () => false,
    fichiers: async (userId, post) => { const url = post.mediaIds[0] && await d.video(userId, post.mediaIds[0]); return url ? [{ url, genre: "video" }] : []; },
    lirePost: async (id, userId) => { const r = await d.reel(userId, id); return r ? postDuReel(r) : undefined; },
    majPost: ecrire(d.maj), verrouiller: ecrire(d.verrouiller), apaiser: avec(d.apaiser),
    signaler: async (userId, post, message) => { const r = await d.reel(userId, post.id); if (r) await d.signaler(userId, r, message); },
  };
}

// Une validation à la fois par utilisatrice : deux Reels ne prennent jamais la même heure ni la même musique.
const files = new Map<string, Promise<unknown>>();
function enFile<T>(userId: string, f: () => Promise<T>): Promise<T> {
  const suite = (files.get(userId) ?? Promise.resolve()).then(f, f);
  const fin = suite.catch(() => {});
  files.set(userId, fin);
  void fin.then(() => { if (files.get(userId) === fin) files.delete(userId); });
  return suite;
}

const iso = (x: Date | null | undefined) => x?.toISOString() ?? null;
const rendu = (res: ResultatEnvoi, r: ReelEdito | null): ResultatDepart =>
  (res.envoi === "programme" || res.envoi === "brouillon" ? { ok: true, etat: res.envoi, le: iso(r?.prevuLe) } : echec("message" in res ? res.message : "Ce Reel n'est pas parti."));

/** Les publications Instagram de la marque, lues dans Metricool à l'instant ; vide s'il ne répond pas. */
async function prisesDansMetricool(d: DepsDepart, r: ReelEdito, route: Extract<Routage, { par: "metricool" }>): Promise<Date[]> {
  const maintenant = d.maintenant(), cx = { jeton: route.cx.jeton, mcUserId: route.cx.mcUserId, blogId: route.marque.blogId };
  const lus = await relirePostsMc(cx, new Date(maintenant.getTime() - 60 * MIN), parisDayBoundsUTC(plusJours(parisTodayString(maintenant), 3)).end, d.metricool.f).catch(() => null);
  return lus?.ok ? lirePostsPlanifies(lus.liste).filter((p) => p.reseau === "instagram" && `${p.id}:instagram` !== r.metricoolRef).map((p) => new Date(p.prevuLe)) : [];
}

/** `affiche` : l'heure et la musique que Jeanne a sous les yeux ; gardées tant qu'elles sont libres. */
export const validerReel = (d: DepsDepart, userId: string, id: number, affiche: { depart?: Date; audioId?: string } = {}): Promise<ResultatDepart> => enFile(userId, async () => {
  const deps = depsPour(d);
  let r = await d.reel(userId, id);
  if (!r) return refus("Ce Reel n'existe plus.");
  if (r.postStatus === "uploading") return refus("Un envoi de ce Reel est déjà en cours.");
  // Un second clic : il est déjà parti.
  if (r.etat === "valide" && r.postStatus !== "failed") return { ok: true, etat: r.envoiMetricool?.brouillon === false ? "programme" : "brouillon", le: iso(r.prevuLe) };
  if ((r.etat !== "a_regarder" && r.etat !== "valide") || !videoAJour(r)) return refus("La vidéo de ce Reel n'est pas prête.");

  const route = await routageMetricool(deps, userId, postDuReel(r));
  if (route.par === "actuel") return refus("Ce projet n'est pas relié à Metricool dans Naya : ce Reel ne peut pas partir.");
  if (route.par === "refus") return refus(route.message);

  // Raté, mais arrivé dans Metricool : il en sort d'abord, sinon il y serait deux fois.
  if (r.metricoolRef) {
    const retrait = await retirerPost(deps, userId, postDuReel(r));
    if (!retrait.ok) return echec(retrait.message);
    r = (await d.reel(userId, id)) ?? r;
  }

  const maintenant = d.maintenant(), assezLoin = (x?: Date | null) => !!x && x.getTime() - maintenant.getTime() > MARGE_MS;
  const [top, recentes, connues, lues, ouverts] = await Promise.all([
    d.metricool.top().catch(() => ({ jour: null, morceaux: [] })), d.metricool.musiquesRecentes(userId, r.projectId, new Date(maintenant.getTime() - 30 * JOUR_MS)).catch(() => new Set<string>()),
    d.occupees(userId, r.projectId).catch(() => []), prisesDansMetricool(d, r, route), d.ouverts(userId),
  ]);
  const occupees = [...connues, ...lues];
  const propose = propositions(ordreARegarder(ouverts), { maintenant, occupees, top, recentes }).get(id);
  const vue = affiche.depart;
  const depart = assezLoin(r.prevuLe) ? r.prevuLe! : vue && assezLoin(vue) && heureLibre(vue, occupees) ? vue : propose?.depart ?? premiereHeure(maintenant, occupees);
  const entendue = affiche.audioId && !recentes.has(affiche.audioId) ? top.morceaux.find((x) => x.audioId === affiche.audioId) : undefined;
  const musique = r.envoiMetricool?.musique !== undefined ? r.envoiMetricool.musique
    : entendue ? { audioId: entendue.audioId, titre: entendue.titre, artiste: entendue.artiste, rang: entendue.rang, jour: top.jour } : propose?.musique;

  const post = postDuReel({ ...r, etat: "valide", prevuLe: depart, envoiMetricool: { ...(r.envoiMetricool ?? {}), ...(musique === undefined ? {} : { musique }) } });
  const problemes = await problemesAvantEnvoi(deps, userId, post);
  if (problemes.length) return refus(problemes.join(" "));
  const res = await envoyerPost(deps, userId, post, route, { contentStatus: "ready", scheduledFor: depart });
  const apres = await d.reel(userId, id);
  if (apres?.etat === "valide") await d.sujet(apres.sujetId, "valide");
  return rendu(res, apres);
});

/** Naya relit d'abord Metricool : un Reel publié, ou qui l'est en ce moment, ne s'annule pas. */
export const annulerReel = (d: DepsDepart, userId: string, id: number): Promise<ResultatDepart> => enFile(userId, async () => {
  const r = await d.reel(userId, id);
  if (!r) return refus("Ce Reel n'existe plus.");
  if (r.etat === "publie") return { ok: true, etat: "en_ligne", le: iso(r.publieLe) };
  if (r.etat !== "valide") return { ok: true, etat: "retire", le: null };
  if (r.postStatus === "uploading") return refus("Un envoi de ce Reel est en cours : réessaie dans un instant.");
  const res = await retirerPostPublie(depsPour(d), userId, postDuReel(r), REFUS_RETRAIT);
  if (res.etat === "echec") return echec(res.message);
  if (res.etat === "publiee_par_metricool") { await enLigne(d, userId, r, res.le); return { ok: true, etat: "en_ligne", le: iso(res.le) }; }
  const encoreLoin = !!r.prevuLe && r.prevuLe.getTime() - d.maintenant().getTime() > MARGE_MS;
  await d.maj(id, userId, { etat: "a_regarder", postStatus: "pending", lastError: null, reluLe: null, ...(encoreLoin ? {} : { prevuLe: null }) });
  await d.sujet(r.sujetId, "a_relire");
  await d.apaiser(userId, r);
  return { ok: true, etat: "retire", le: null };
});

/** La légende, l'heure, la musique ou les comptes ont changé après la validation. */
export const suivreReel = (d: DepsDepart, userId: string, id: number): Promise<ResultatDepart> => enFile(userId, async () => {
  const r = await d.reel(userId, id);
  if (!r) return refus("Ce Reel n'existe plus.");
  const res = await mettreAJourPost(depsPour(d), userId, postDuReel(r));
  return "rien" in res ? { ok: true, etat: r.envoiMetricool?.brouillon === false ? "programme" : "brouillon", le: iso(r.prevuLe) } : rendu(res, await d.reel(userId, id));
});

async function enLigne(d: DepsDepart, userId: string, r: ReelEdito, le: Date): Promise<void> {
  await d.maj(r.id, userId, { etat: "publie", postStatus: "posted", publieLe: le, lastError: null });
  await d.sujet(r.sujetId, "valide");
  await d.apaiser(userId, r);
}

async function rate(d: DepsDepart, userId: string, r: ReelEdito, message: string): Promise<void> {
  await d.maj(r.id, userId, { postStatus: "failed", lastError: message });
  await d.sujet(r.sujetId, "valide");
  await d.signaler(userId, r, message);
}

/** Toutes les deux minutes : un envoi interrompu se dit, et Metricool est relu après l'heure prévue. */
export async function passageReels(d: DepsDepart, userId: string): Promise<{ publies: number; rates: number }> {
  const bilan = { publies: 0, rates: 0 }, maintenant = d.maintenant();
  const valides = (await d.ouverts(userId)).map((x) => x.r).filter((r) => r.etat === "valide");
  for (const r of valides.filter((x) => x.postStatus === "uploading" && maintenant.getTime() - x.updatedAt.getTime() > INTERROMPU_MS)) {
    await rate(d, userId, r, MESSAGE_INTERROMPU);
    bilan.rates++;
  }
  const attendus = valides.filter((r) => r.postStatus === "pending" && r.metricoolRef && r.prevuLe && maintenant.getTime() - r.prevuLe.getTime() < RELECTURE_MAX_MS && aRelire(r.prevuLe, r.reluLe, maintenant));
  const cx = attendus.length ? await d.metricool.connexion(userId) : null;
  for (const blogId of cx ? Array.from(new Set(attendus.flatMap((r) => r.envoiMetricool?.blogId ?? []))) : []) {
    const ceux = attendus.filter((r) => r.envoiMetricool?.blogId === blogId);
    const fenetre = { debut: new Date(Math.min(...ceux.map((r) => r.prevuLe!.getTime())) - JOUR_MS), fin: new Date(maintenant.getTime() + 14 * JOUR_MS) };
    const lus = await relirePostsMc({ jeton: cx!.jeton, mcUserId: cx!.mcUserId, blogId }, fenetre.debut, fenetre.fin, d.metricool.f);
    if (!lus.ok) { console.warn(`[edito/reels] Metricool illisible (${lus.raison}) : ${ceux.length} Reel(s) à relire au prochain passage`); continue; }
    const t = trier(lirePostsPlanifies(lus.liste), ceux, fenetre, maintenant);
    for (const r of ceux) {
      const ref = t.references.find((x) => x.id === r.id)?.ref;
      await d.maj(r.id, userId, { reluLe: maintenant, ...(ref ? { metricoolRef: ref } : {}) });
      const publie = t.publies.find((x) => x.id === r.id), erreur = t.erreurs.find((x) => x.id === r.id);
      if (publie) { await enLigne(d, userId, r, new Date(publie.le)); bilan.publies++; continue; }
      // Un brouillon retiré à la main n'est pas une panne.
      const message = erreur?.message ?? (t.disparus.includes(r.id) && r.envoiMetricool?.brouillon === false ? MESSAGE_DISPARU : null);
      if (message) { await rate(d, userId, r, message); bilan.rates++; }
    }
  }
  return bilan;
}

const trier = (lus: PostPlanifieMc[], ceux: ReelEdito[], fenetre: { debut: Date; fin: Date }, luLe: Date) => trierEnvoyes(lus, ceux.map((r) => ({
  id: r.id, metricoolRef: r.metricoolRef!, uuid: r.providerContainerId?.replace(/^mc:/, "") ?? null, scheduledFor: iso(r.prevuLe), postStatus: r.postStatus, envoyeLe: r.envoiMetricool?.envoyeLe ?? null,
})), fenetre, luLe);
