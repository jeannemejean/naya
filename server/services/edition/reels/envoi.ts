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
import { envoyerPost, mettreAJourPost, problemesAvantEnvoi, retirerPost, routageMetricool, type DepsEnvoi, type ResultatEnvoi, type Routage } from "../../metricool/envoi/service";
import { MESSAGE_DISPARU, trierEnvoyes } from "../../metricool/suivi/envoyes";
import { enCours, identifications, videoAJour } from "./etats";
import { assezLoin, aRelire, heureLibre, premiereHeure } from "./horaires";
import { ordreARegarder, propositions } from "./vue";
import { PREFIXE_UUID_MC } from "@shared/envoi-metricool";

const MIN = 60_000;
const JOUR_MS = 86_400_000;
/** Comme l'atelier : plus près, Metricool ne programme plus. */
const INTERROMPU_MS = 15 * MIN;
const RELECTURE_MAX_MS = 3 * JOUR_MS;
/** Un départ se choisit dans les deux mois : plus loin, aucun Reel ne peut se trouver. */
const HORIZON_MS = 62 * JOUR_MS;

export interface DepsDepart {
  metricool: Pick<DepsEnvoi, "f" | "actif" | "connexion" | "profils" | "comptes" | "top" | "musiquesRecentes">;
  maintenant(): Date;
  /** EDITO_REELS_ENVOI=direct ; sinon, chaque Reel arrive en brouillon. */
  direct(): boolean;
  reel(userId: string, id: number): Promise<ReelEdito | null>;
  ouverts(userId: string): Promise<{ r: ReelEdito; s: Pick<SujetEdition, "jour" | "rang" | "etat"> }[]>;
  maj(id: number, userId: string, patch: Partial<ReelEdito>): Promise<ReelEdito | null>;
  /** Comme `maj`, seulement si aucun envoi n'est en cours et que le Reel est resté tel que `lu` : ce qui part est ce qu'elle a écrit. */
  verrouiller(id: number, userId: string, patch: Partial<ReelEdito>, lu: ReelEdito): Promise<ReelEdito | null>;
  video(userId: string, mediaId: number): Promise<string | null>;
  sujet(id: number, etat: EtatSujet): Promise<void>;
  /** Ce que Naya sait des heures déjà prises sur l'Instagram du projet. */
  occupees(userId: string, projectId: number): Promise<Date[]>;
  signaler(userId: string, r: ReelEdito, message: string): Promise<void>;
  apaiser(userId: string, r: ReelEdito): Promise<void>;
}

export type ResultatDepart =
  | { ok: true; etat: "programme" | "brouillon" | "retire" | "en_ligne" | "enregistre"; le: string | null }
  | { ok: false; etat: "refus" | "echec"; message: string };
const refus = (message: string): ResultatDepart => ({ ok: false, etat: "refus", message });
const echec = (message: string): ResultatDepart => ({ ok: false, etat: "echec", message });

const REFUS_RETRAIT = {
  nonRelie: "Metricool n'est plus relié à Naya : retire ce Reel dans Metricool, puis annule de nouveau ici.",
  illisible: "Naya n'a pas pu lire Metricool pour vérifier ce Reel : réessaie dans un instant.",
  refuse: "Metricool n'a pas voulu retirer ce Reel : retire-le dans Metricool, sinon il partira quand même.",
};

const iso = (x: Date | null | undefined) => x?.toISOString() ?? null;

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
    const confie = p.postStatus === "uploading" || !!reste.envoyeLe;
    q.envoiMetricool = {
      ...reste, parti: confie ? { legende: r.legende, le: iso(q.prevuLe ?? r.prevuLe) } : null,
      // Les comptes calculés ne deviennent pas un choix de Jeanne.
      ...(r.envoiMetricool?.identifications || !isDeepStrictEqual(ids, identifications(r)) ? { identifications: ids } : {}),
    };
  }
  return q;
}

/** `lu` : le Reel tel qu'il a été lu pour préparer cet envoi ; `bouge` : il a changé depuis, ou un autre envoi est en cours. */
function depsPour(d: DepsDepart, lu: ReelEdito, bouge?: () => void): DepsEnvoi {
  const majPost = async (id: number, userId: string, patch: Record<string, unknown>) => {
    const r = await d.reel(userId, id);
    const n = r && await d.maj(id, userId, patchDuReel(r, patch));
    return n ? postDuReel(n) : null;
  };
  const verrouiller = async (id: number, userId: string, patch: Record<string, unknown>) => {
    const n = await d.verrouiller(id, userId, patchDuReel(lu, patch), lu);
    if (!n) bouge?.();
    return n ? postDuReel(n) : null;
  };
  const avec = (f: DepsDepart["apaiser"]) => async (userId: string, post: { id: number }) => { const r = await d.reel(userId, post.id); if (r) await f(userId, r); };
  return {
    ...d.metricool, maintenant: d.maintenant, brouillon: () => !d.direct(), attendClient: async () => false,
    fichiers: async (userId, post) => { const url = post.mediaIds[0] && await d.video(userId, post.mediaIds[0]); return url ? [{ url, genre: "video" }] : []; },
    lirePost: async (id, userId) => { const r = await d.reel(userId, id); return r ? postDuReel(r) : undefined; },
    majPost, verrouiller, apaiser: avec(d.apaiser),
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

const rendu = (res: ResultatEnvoi, r: ReelEdito | null): ResultatDepart =>
  (res.envoi === "programme" || res.envoi === "brouillon" ? { ok: true, etat: res.envoi, le: iso(r?.prevuLe) } : echec("message" in res ? res.message : "Ce Reel n'est pas parti."));

// ─── Ce que Metricool a vraiment ─────────────────────────────────────────────

const serre = (t: string) => t.replace(/\s+/g, " ").trim();
const uuidDe = (r: ReelEdito) => r.providerContainerId?.replace(PREFIXE_UUID_MC, "") ?? null;
/** Son heure chez Metricool : celle de la dernière version confiée, même si Jeanne en a choisi une autre depuis. */
const heureConfiee = (r: ReelEdito): Date | null => (r.envoiMetricool?.parti?.le ? new Date(r.envoiMetricool.parti.le) : r.prevuLe);
const confie = (r: ReelEdito): boolean => !!r.metricoolRef || !!r.envoiMetricool?.parti;
/** Par sa référence ; par sa légende seulement si la réponse à sa création s'est perdue. */
const estLui = (r: ReelEdito) => (p: PostPlanifieMc): boolean => p.reseau === "instagram" && (r.metricoolRef
  ? `${p.id}:instagram` === r.metricoolRef || (!!p.uuid && p.uuid === uuidDe(r))
  : !!r.envoiMetricool?.parti && serre(p.texte) === serre(r.envoiMetricool.parti.legende));
const enLigneMc = (p: PostPlanifieMc) => p.statut === "PUBLISHED" || p.statut === "PUBLISHING";

async function chezMetricool(d: DepsDepart, userId: string, r: ReelEdito): Promise<{ ok: true; posts: PostPlanifieMc[] } | { ok: false; message: string }> {
  const cx = await d.metricool.connexion(userId);
  const blogId = r.envoiMetricool?.blogId ?? cx?.marques.find((m) => m.projectId === r.projectId)?.blogId;
  if (!cx || !blogId) return { ok: false, message: REFUS_RETRAIT.nonRelie };
  const debut = new Date(Math.min(r.createdAt.getTime(), heureConfiee(r)?.getTime() ?? Infinity) - JOUR_MS);
  const lus = await relirePostsMc({ jeton: cx.jeton, mcUserId: cx.mcUserId, blogId }, debut, new Date(d.maintenant().getTime() + HORIZON_MS), d.metricool.f);
  return lus.ok ? { ok: true, posts: lirePostsPlanifies(lus.liste).filter(estLui(r)) } : { ok: false, message: REFUS_RETRAIT.illisible };
}

type Sortie = { etat: "sorti" } | { etat: "en_ligne"; le: Date } | { etat: "echec"; message: string };
/** Avant d'en renvoyer un, ou de l'annuler : rien ne doit rester programmé, et un Reel déjà en ligne ne repart pas. */
async function sortirDeMetricool(d: DepsDepart, userId: string, r: ReelEdito): Promise<Sortie> {
  if (!confie(r)) return { etat: "sorti" };
  const lu = await chezMetricool(d, userId, r);
  if (!lu.ok) return { etat: "echec", message: lu.message };
  const publie = lu.posts.find(enLigneMc);
  const post = postDuReel(r);
  // Invisible à la lecture, mais sa référence existe : le retrait est demandé quand même.
  const aRetirer = lu.posts.length ? lu.posts.filter((p) => !enLigneMc(p)).map((p) => ({ ...post, metricoolRef: `${p.id}:instagram`, providerContainerId: p.uuid && `${PREFIXE_UUID_MC}${p.uuid}`, scheduledFor: new Date(p.prevuLe) })) : r.metricoolRef ? [{ ...post, scheduledFor: heureConfiee(r) }] : [];
  for (const p of aRetirer) {
    const retrait = await retirerPost(depsPour(d, r), userId, p);
    if (!retrait.ok) return { etat: "echec", message: REFUS_RETRAIT.refuse };
  }
  return publie ? { etat: "en_ligne", le: new Date(publie.prevuLe) } : { etat: "sorti" };
}

/** Les publications Instagram de la marque, lues dans Metricool à l'instant ; vide s'il ne répond pas. */
async function prisesDansMetricool(d: DepsDepart, r: ReelEdito, route: Extract<Routage, { par: "metricool" }>): Promise<Date[]> {
  const maintenant = d.maintenant(), cx = { jeton: route.cx.jeton, mcUserId: route.cx.mcUserId, blogId: route.marque.blogId };
  const lus = await relirePostsMc(cx, new Date(maintenant.getTime() - 60 * MIN), parisDayBoundsUTC(plusJours(parisTodayString(maintenant), 3)).end, d.metricool.f).catch(() => null);
  return lus?.ok ? lirePostsPlanifies(lus.liste).filter((p) => p.reseau === "instagram").map((p) => new Date(p.prevuLe)) : [];
}

/** `affiche` : l'heure et la musique que Jeanne a sous les yeux ; gardées tant qu'elles sont libres. */
export const validerReel = (d: DepsDepart, userId: string, id: number, affiche: Affiche = {}): Promise<ResultatDepart> => enFile(userId, async () => {
  for (let essai = 0; essai < 3; essai++) {
    const res = await validerUneFois(d, userId, id, affiche);
    if (res) return res;
  }
  return refus("Ce Reel vient de changer : relis-le, puis valide de nouveau.");
});

interface Affiche { depart?: Date; audioId?: string }
/** Null : Jeanne l'a corrigé ailleurs pendant la préparation, il faut le relire. */
async function validerUneFois(d: DepsDepart, userId: string, id: number, affiche: Affiche): Promise<ResultatDepart | null> {
  let r = await d.reel(userId, id);
  if (!r) return refus("Ce Reel n'existe plus.");
  if (r.postStatus === "uploading") return refus("Un envoi de ce Reel est déjà en cours.");
  if (r.etat === "publie") return { ok: true, etat: "en_ligne", le: iso(r.publieLe) };
  // Un second clic : il est déjà parti.
  if (r.etat === "valide" && r.postStatus !== "failed") return { ok: true, etat: r.envoiMetricool?.brouillon === false ? "programme" : "brouillon", le: iso(r.prevuLe) };
  if ((r.etat !== "a_regarder" && r.etat !== "valide") || !videoAJour(r)) return refus("La vidéo de ce Reel n'est pas prête.");

  const route = await routageMetricool(depsPour(d, r), userId, postDuReel(r));
  if (route.par === "actuel") return refus("Ce projet n'est pas relié à Metricool dans Naya : ce Reel ne peut pas partir.");
  if (route.par === "refus") return refus(route.message);

  // Raté, mais peut-être arrivé dans Metricool, ou même parti.
  if (confie(r)) {
    const s = await sortirDeMetricool(d, userId, r);
    if (s.etat === "echec") return echec(s.message);
    if (s.etat === "en_ligne") { await enLigne(d, userId, r, s.le); return { ok: true, etat: "en_ligne", le: iso(s.le) }; }
    r = (await d.reel(userId, id)) ?? r;
  }
  let bouge = false;
  const deps = depsPour(d, r, () => { bouge = true; });

  const maintenant = d.maintenant();
  const [top, recentes, connues, lues, ouverts] = await Promise.all([
    d.metricool.top().catch(() => ({ jour: null, morceaux: [] })), d.metricool.musiquesRecentes(userId, r.projectId, new Date(maintenant.getTime() - 30 * JOUR_MS)).catch(() => new Set<string>()),
    d.occupees(userId, r.projectId).catch(() => []), prisesDansMetricool(d, r, route), d.ouverts(userId),
  ]);
  const occupees = [...connues, ...lues];
  const jour = parisTodayString(maintenant);
  const propose = propositions(ordreARegarder(ouverts.filter((x) => enCours(x.r, jour))), { maintenant, occupees, top, recentes }).get(id);
  const vue = affiche.depart;
  const depart = assezLoin(r.prevuLe, maintenant) ? r.prevuLe : assezLoin(vue, maintenant) && heureLibre(vue, occupees) ? vue : propose?.depart ?? premiereHeure(maintenant, occupees);
  const entendue = affiche.audioId && !recentes.has(affiche.audioId) ? top.morceaux.find((x) => x.audioId === affiche.audioId) : undefined;
  const musique = r.envoiMetricool?.musique !== undefined ? r.envoiMetricool.musique
    : entendue ? { audioId: entendue.audioId, titre: entendue.titre, artiste: entendue.artiste, rang: entendue.rang, jour: top.jour } : propose?.musique;

  const post = postDuReel({ ...r, etat: "valide", prevuLe: depart, envoiMetricool: { ...(r.envoiMetricool ?? {}), ...(musique === undefined ? {} : { musique }) } });
  const problemes = await problemesAvantEnvoi(deps, userId, post);
  if (problemes.length) return refus(problemes.join(" "));
  const res = await envoyerPost(deps, userId, post, route, { contentStatus: "ready", scheduledFor: depart });
  const apres = await d.reel(userId, id);
  if (bouge) return null;
  if (apres?.etat === "valide") await d.sujet(apres.sujetId, "valide");
  return rendu(res, apres);
}

/** Naya relit d'abord Metricool : un Reel publié, ou qui l'est en ce moment, ne s'annule pas. */
export const annulerReel = (d: DepsDepart, userId: string, id: number): Promise<ResultatDepart> => enFile(userId, async () => {
  const r = await d.reel(userId, id);
  if (!r) return refus("Ce Reel n'existe plus.");
  if (r.etat === "publie") return { ok: true, etat: "en_ligne", le: iso(r.publieLe) };
  if (r.etat !== "valide") return { ok: true, etat: "retire", le: null };
  if (r.postStatus === "uploading") return refus("Un envoi de ce Reel est en cours : réessaie dans un instant.");
  const res = await sortirDeMetricool(d, userId, r);
  if (res.etat === "echec") return echec(res.message);
  if (res.etat === "en_ligne") { await enLigne(d, userId, r, res.le); return { ok: true, etat: "en_ligne", le: iso(res.le) }; }
  const encoreLoin = assezLoin(r.prevuLe, d.maintenant());
  await d.maj(id, userId, { etat: "a_regarder", postStatus: "pending", lastError: null, reluLe: null, ...(encoreLoin ? {} : { prevuLe: null }) });
  await d.sujet(r.sujetId, "a_relire");
  await d.apaiser(userId, r);
  return { ok: true, etat: "retire", le: null };
});

/** La légende, l'heure, la musique ou les comptes ont changé après la validation. */
export const suivreReel = (d: DepsDepart, userId: string, id: number): Promise<ResultatDepart> => enFile(userId, async () => {
  const r = await d.reel(userId, id);
  if (!r) return refus("Ce Reel n'existe plus.");
  if (!assezLoin(heureConfiee(r), d.maintenant())) {
    // Raté, son heure passée : la correction est gardée, « Réessayer » l'enverra.
    if (r.postStatus === "failed") return { ok: true, etat: "enregistre", le: null };
    const lu = await chezMetricool(d, userId, r);
    if (!lu.ok) return echec(lu.message);
    const publie = lu.posts.find(enLigneMc);
    if (publie) { const le = new Date(publie.prevuLe); await enLigne(d, userId, r, le); return { ok: true, etat: "en_ligne", le: iso(le) }; }
  }
  const res = await mettreAJourPost(depsPour(d, r), userId, postDuReel(r));
  if (!("rien" in res)) return rendu(res, await d.reel(userId, id));
  return r.postStatus === "failed" ? { ok: true, etat: "enregistre", le: null } : { ok: true, etat: r.envoiMetricool?.brouillon === false ? "programme" : "brouillon", le: iso(r.prevuLe) };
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

/** Toutes les deux minutes : un envoi interrompu se dit, une correction restée en route repart, et Metricool est relu après l'heure prévue. */
export async function passageReels(d: DepsDepart, userId: string): Promise<{ publies: number; rates: number }> {
  const bilan = { publies: 0, rates: 0 }, maintenant = d.maintenant();
  const valides = (await d.ouverts(userId)).map((x) => x.r).filter((r) => r.etat === "valide");
  for (const r of valides.filter((x) => x.postStatus === "uploading" && maintenant.getTime() - x.updatedAt.getTime() > INTERROMPU_MS)) {
    await rate(d, userId, r, MESSAGE_INTERROMPU);
    bilan.rates++;
  }
  // Rien n'est envoyé si rien n'a changé.
  for (const r of valides.filter((x) => x.postStatus === "pending" && x.metricoolRef && assezLoin(x.prevuLe, maintenant) && assezLoin(heureConfiee(x), maintenant))) {
    if (!(await suivreReel(d, userId, r.id)).ok) bilan.rates++;
  }
  // Un départ raté aussi : l'ancienne version, ou celle dont la réponse s'est perdue, a pu partir.
  const attendus = valides.filter((r) => {
    const le = heureConfiee(r);
    return (r.postStatus === "pending" || r.postStatus === "failed") && confie(r) && le && maintenant.getTime() - le.getTime() < RELECTURE_MAX_MS && aRelire(le, r.reluLe, maintenant);
  });
  const cx = attendus.length ? await d.metricool.connexion(userId) : null;
  for (const blogId of cx ? Array.from(new Set(attendus.flatMap((r) => r.envoiMetricool?.blogId ?? []))) : []) {
    const ceux = attendus.filter((r) => r.envoiMetricool?.blogId === blogId);
    const fenetre = { debut: new Date(Math.min(...ceux.map((r) => heureConfiee(r)!.getTime())) - JOUR_MS), fin: new Date(maintenant.getTime() + 14 * JOUR_MS) };
    const lus = await relirePostsMc({ jeton: cx!.jeton, mcUserId: cx!.mcUserId, blogId }, fenetre.debut, fenetre.fin, d.metricool.f);
    if (!lus.ok) { console.warn(`[edito/reels] Metricool illisible (${lus.raison}) : ${ceux.length} Reel(s) à relire au prochain passage`); continue; }
    const posts = lirePostsPlanifies(lus.liste);
    const t = trier(posts, ceux.flatMap((r) => { const ref = r.metricoolRef ?? refDe(posts.find(estLui(r))); return ref ? [{ ...r, metricoolRef: ref }] : []; }), fenetre, maintenant);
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

const refDe = (p: PostPlanifieMc | undefined) => p && `${p.id}:instagram`;
const trier = (lus: PostPlanifieMc[], ceux: ReelEdito[], fenetre: { debut: Date; fin: Date }, luLe: Date) => trierEnvoyes(lus, ceux.map((r) => ({
  id: r.id, metricoolRef: r.metricoolRef!, uuid: uuidDe(r), scheduledFor: iso(heureConfiee(r)), postStatus: r.postStatus, envoyeLe: r.envoiMetricool?.envoyeLe ?? null,
})), fenetre, luLe);
