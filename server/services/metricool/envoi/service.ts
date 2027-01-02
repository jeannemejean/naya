// Envoi à Metricool (spec 2026-12-21-metricool-envoi) : quel chemin prend un post, l'envoi, sa
// confirmation, et les changements après l'envoi (retrait, mise à jour, renvoi). Jamais un échec
// silencieux : chaque raté pose `failed`, un message en clair et une tâche du jour.
import { instantMc, type ConnexionMarquesMc, type MarqueMc } from "../client";
import { confieAMetricool, estEnvoyeParNaya, MARGE_ENVOI_MS, PREFIXE_UUID_MC, type EnvoiMetricool } from "@shared/envoi-metricool";
import { etatPost } from "@shared/atelier";
import { etatCarteMetricool, optionsRetirees, type AnnonceMetricool, type ComptesMarque } from "@shared/envoi-metricool";
import { nomReseau as nomDuReseau } from "@shared/formats-reseaux";
import { chargeMetricool, empreinteEnvoi, problemesEnvoi, messageProbleme, reseauEnvoi, typeInstagram, RESEAUX_ENVOI, type MediaEnvoi } from "./charge";
import { confirmerEnvoi } from "./confirmation";
import { creerPostMc, modifierPostMc, supprimerPostMc, relirePostsMc, messageEchec, type CxEnvoi } from "./api";
import { proposerMorceau, type TopInstagram } from "./musique";
import { estStory } from "@shared/stories-du-jour";

export interface DepsEnvoi {
  f: typeof fetch;
  maintenant(): Date;
  /** Interrupteur METRICOOL_ENVOI_USERS. */
  actif(userId: string): boolean;
  /** METRICOOL_ENVOI_BROUILLON_USERS : les envois partent en brouillon, sauf les réseaux déjà contrôlés. */
  brouillon(userId: string, plateforme: string | null | undefined): boolean;
  connexion(userId: string): Promise<ConnexionMarquesMc | null>;
  /** blogId → réseaux connectés ; null si Metricool n'a pas pu le dire. */
  profils(cx: ConnexionMarquesMc): Promise<Map<string, string[]> | null>;
  /** blogId → type de chaque compte (spec § 8) ; null si Metricool n'a pas pu le dire. */
  comptes(cx: { jeton: string; mcUserId: string }): Promise<Map<string, ComptesMarque> | null>;
  fichiers(userId: string, post: any): Promise<MediaEnvoi[]>;
  lirePost(id: number, userId: string): Promise<any | undefined>;
  majPost(id: number, userId: string, patch: Record<string, unknown>): Promise<any>;
  /** Pose le verrou (`uploading`) si le post n'est ni en cours ni publié : le post écrit, ou null. */
  verrouiller(id: number, userId: string, patch: Record<string, unknown>): Promise<any | null>;
  /** Tâche du jour, une seule ouverte par post (source `metricool_envoi`). */
  signaler(userId: string, post: any, message: string): Promise<void>;
  /** Ferme la tâche ouverte de ce post (source `metricool_envoi`) : son envoi est réparé. */
  apaiser(userId: string, post: any): Promise<void>;
  top(): Promise<TopInstagram>;
  /** Les audios des Reels du projet depuis cette date (pour ne pas reproposer le même). */
  musiquesRecentes(userId: string, projectId: number | null, depuis: Date): Promise<Set<string>>;
  /** Validation client (lot 8) : vrai si le post est « à valider » ou « refusé » et la validation de sa marque active. */
  attendClient(userId: string, post: any): Promise<boolean>;
  /** Les autres lignes qui portent déjà une de ces références (`<id>:<réseau>`) ou un de ces uuids. « Renvoyer » seulement. */
  tenus?(userId: string, saufId: number, refs: string[], uuids: string[]): Promise<Array<{ ref: string | null; uuid: string | null; externe: boolean }>>;
}

export type Routage =
  | { par: "actuel" }
  | { par: "refus"; message: string }
  | { par: "metricool"; cx: ConnexionMarquesMc; marque: MarqueMc };

export type ResultatEnvoi =
  | { envoi: "programme" | "brouillon" | "attente_client" }
  | { envoi: "incomplet" | "echec"; message: string }
  /** Rien n'est parti : `raison` dit pourquoi, pour l'écran. */
  | { envoi: "echec"; message: string; raison: keyof typeof REFUS_RENVOI }
  /** Metricool l'avait publié (ou le publie). `ancienneVersion` : le texte en ligne n'est pas celui de Naya. */
  | { envoi: "deja_publie"; le: string; ancienneVersion: boolean };

const nomReseau = (r: string) => nomDuReseau(r) || "Ce réseau";
const JOUR_MS = 24 * 3600_000;
export { MARGE_ENVOI_MS };
const EN_COURS = ["uploading", "posting", "processing"];
export const MESSAGE_RETRAIT_MAIN = "Retire ce post de Metricool à la main : il partirait quand même.";
const MESSAGE_RETRAIT_A_VERIFIER = "Naya n'a pas pu vérifier le retrait dans Metricool : elle réessaie dans deux minutes.";
const MESSAGE_CHANGEMENT_A_REPRENDRE = "Naya n'a pas pu lire Metricool pour savoir si ce post est déjà sorti : ton changement n'y est pas parti. Clique sur « Renvoyer » dans un instant.";
const MESSAGE_PEUT_ETRE_LA = "Ce post est peut-être dans Metricool, et Naya n'arrive pas à le vérifier : regarde, et retire-le s'il y est.";

const cxDe = (cx: ConnexionMarquesMc, blogId: string): CxEnvoi => ({ jeton: cx.jeton, mcUserId: cx.mcUserId, blogId });
const idMc = (post: any) => String(post.metricoolRef ?? "").split(":")[0];
const uuidMc = (post: any) => (typeof post.providerContainerId === "string" && post.providerContainerId.startsWith(PREFIXE_UUID_MC)
  ? post.providerContainerId.slice(PREFIXE_UUID_MC.length) : null);
const envoiDe = (post: any): EnvoiMetricool => ({ ...((post?.envoiMetricool as EnvoiMetricool | null) ?? {}) });
/** La version confiée à Metricool, notée avant l'appel : elle la retrouve si la réponse s'est perdue. */
const partiDe = (post: any, charge: Record<string, any>): NonNullable<EnvoiMetricool["parti"]> =>
  ({ legende: charge.text, le: post.scheduledFor ? new Date(post.scheduledFor).toISOString() : null, reseau: reseauEnvoi(post.platform) });

/** Le chemin d'un post : par Metricool (projet relié à une marque), refusé (avec la raison), ou l'actuel. */
export async function routageMetricool(deps: DepsEnvoi, userId: string, post: any): Promise<Routage> {
  if (!deps.actif(userId) || post?.projectId == null || (post.origine ?? "").startsWith("metricool")) return { par: "actuel" };
  // Un article et « À finir sur le téléphone » se publient à la main, comme aujourd'hui.
  if (post.postFormat === "article" || post.finirSurTelephone === true) return { par: "actuel" };
  const cx = await deps.connexion(userId);
  const marques = (cx?.marques ?? []).filter((m) => m.projectId === post.projectId);
  if (!cx || !marques.length) return { par: "actuel" };
  const reseau = reseauEnvoi(post.platform);
  if (!(RESEAUX_ENVOI as readonly string[]).includes(reseau)) {
    return { par: "refus", message: `${nomReseau(reseau)} ne part pas par Metricool : coche « À finir sur le téléphone » pour le publier toi-même.` };
  }
  const profils = await deps.profils(cx).catch(() => null);
  const avec = profils ? marques.filter((m) => (profils.get(m.blogId) ?? []).includes(reseau)) : [];
  if (marques.length === 1) {
    if (profils && !avec.length) {
      return { par: "refus", message: `${nomReseau(reseau)} n'est pas connecté à la marque Metricool ${marques[0].nom} : connecte-le dans Metricool, ou coche « À finir sur le téléphone ».` };
    }
    return { par: "metricool", cx, marque: marques[0] };
  }
  if (!profils) return { par: "refus", message: "Naya n'a pas pu lire tes marques Metricool : réessaie dans un instant." };
  if (avec.length === 1) return { par: "metricool", cx, marque: avec[0] };
  if (!avec.length) return { par: "refus", message: `Aucune marque Metricool du projet n'a ${nomReseau(reseau)} : connecte-le dans Metricool, ou coche « À finir sur le téléphone ».` };
  return { par: "refus", message: `Plusieurs marques Metricool du projet ont ${nomReseau(reseau)} (${avec.map((m) => m.nom).join(", ")}) : ne relie qu'une marque par réseau à ce projet.` };
}

/** Ce que Metricool refuserait, en phrases : dit à la validation, avant tout envoi. */
export async function problemesAvantEnvoi(deps: DepsEnvoi, userId: string, post: any): Promise<string[]> {
  const medias = await deps.fichiers(userId, post);
  return problemesEnvoi(post, medias, deps.maintenant(), MARGE_ENVOI_MS).map((x) => messageProbleme(x, reseauEnvoi(post.platform), post.postFormat));
}

async function echouer(deps: DepsEnvoi, userId: string, post: any, message: string, patch: Record<string, unknown> = {}): Promise<void> {
  await deps.majPost(post.id, userId, { ...patch, postStatus: "failed", lastError: message });
  await deps.signaler(userId, post, message);
}

/** Le type des comptes de la marque ; inconnu si Metricool ne le dit pas (rien n'est alors retiré). */
async function compteDe(deps: DepsEnvoi, cx: CxEnvoi): Promise<ComptesMarque | null> {
  const comptes = await deps.comptes(cx).catch(() => null);
  return comptes?.get(cx.blogId) ?? null;
}

/**
 * Le type du compte de la marque d'un post (spec § 8) : la marque de son dernier envoi, sinon celle
 * que le routage choisirait. null hors Metricool, ou si Metricool ne le dit pas.
 */
export async function compteDuPost(deps: DepsEnvoi, userId: string, post: any): Promise<ComptesMarque | null> {
  const blogId = envoiDe(post).blogId;
  if (blogId) {
    const cx = deps.actif(userId) ? await deps.connexion(userId) : null;
    return cx ? compteDe(deps, cxDe(cx, blogId)) : null;
  }
  const r = await routageMetricool(deps, userId, post);
  return r.par === "metricool" ? compteDe(deps, cxDe(r.cx, r.marque.blogId)) : null;
}

/**
 * Ce que la fenêtre du calendrier annonce d'un post ; null : Naya le publie elle-même (projet sans
 * marque, ou envoi éteint). Le compte relié à Naya n'est jamais annoncé pour un projet Metricool.
 */
export async function annonceMetricool(deps: DepsEnvoi, userId: string, post: any): Promise<AnnonceMetricool | null> {
  const publie = etatPost(post) === "publie";
  if ((post.origine ?? "").startsWith("metricool")) return { par: publie ? "publie" : "externe" };
  if (!publie && (post.finirSurTelephone === true || post.postFormat === "article")) return { par: "a_la_main" };
  const cx = deps.actif(userId) && post.projectId != null ? await deps.connexion(userId) : null;
  const marques = (cx?.marques ?? []).filter((m) => m.projectId === post.projectId);
  if (!cx || !marques.length) return null;
  const carte = { ...etatCarteMetricool(post, true)!, enBrouillon: deps.brouillon(userId, post.platform) };
  // Déjà parti : la marque de son envoi, même si le projet en a changé depuis.
  const envoyeA = cx.marques.find((m) => m.blogId === envoiDe(post).blogId);
  // Publié sans être passé par Metricool : le compte relié à Naya s'il l'a envoyé, sinon le réseau seul.
  if (publie && !envoyeA) return post.socialAccountId != null ? null : { par: "publie" };
  let marque = envoyeA ?? null;
  if (!marque) {
    const r = await routageMetricool(deps, userId, post);
    if (r.par === "refus") return { par: "refus", message: r.message };
    marque = r.par === "metricool" ? r.marque : marques[0];
  }
  const compte = reseauEnvoi(post.platform) === "linkedin" ? (await compteDe(deps, cxDe(cx, marque.blogId)))?.linkedin ?? null : null;
  return { par: "metricool", marque: marque.nom, compte, carte };
}

/**
 * Le Reel sans musique choisie reçoit la proposition du jour (le mieux classé pas encore utilisé),
 * sauf sur un compte qui n'a pas la musique (Instagram en connexion seule).
 */
async function avecMusique(deps: DepsEnvoi, userId: string, post: any, medias: MediaEnvoi[], e: EnvoiMetricool, compte: ComptesMarque | null): Promise<EnvoiMetricool> {
  if (reseauEnvoi(post.platform) !== "instagram" || e.musique !== undefined) return e;
  if (optionsRetirees("instagram", compte).includes("musique")) return e;
  const type = typeInstagram({ ...post, envoiMetricool: e }, medias);
  if (type !== "REEL" && type !== "TRIAL_REEL") return e;
  const top = await deps.top().catch((): TopInstagram => ({ jour: null, morceaux: [] }));
  const deja = await deps.musiquesRecentes(userId, post.projectId ?? null, new Date(deps.maintenant().getTime() - 30 * JOUR_MS)).catch(() => new Set<string>());
  const m = proposerMorceau(top, deja);
  return m ? { ...e, musique: m } : e;
}

/** Relit Metricool autour de la date du post et enregistre ce qui y est vraiment. */
/**
 * L'empreinte de ce que Naya veut envoyer, avant ce que le compte retire : une option retirée
 * (musique d'un Instagram seul) n'est jamais lue comme un changement à renvoyer.
 */
const empreinteDe = (post: any, medias: MediaEnvoi[], brouillon: boolean) => empreinteEnvoi(chargeMetricool(post, medias, { brouillon }));

async function confirmer(deps: DepsEnvoi, userId: string, post: any, cx: CxEnvoi, charge: Record<string, any>, cree: { id: string; uuid: string | null }, e: EnvoiMetricool, empreinte: string): Promise<ResultatEnvoi> {
  const reseau = reseauEnvoi(post.platform);
  const quand = new Date(post.scheduledFor);
  const trace: EnvoiMetricool = { ...e, blogId: cx.blogId, empreinte, envoyeLe: deps.maintenant().toISOString() };
  const base = { metricoolRef: `${cree.id}:${reseau}`, providerContainerId: cree.uuid ? `${PREFIXE_UUID_MC}${cree.uuid}` : null, envoiMetricool: trace };
  const lus = await relirePostsMc(cx, new Date(quand.getTime() - JOUR_MS), new Date(quand.getTime() + JOUR_MS), deps.f);
  if (!lus.ok) {
    const message = "Envoyé à Metricool, mais Naya n'a pas pu vérifier qu'il y est : regarde dans Metricool.";
    await echouer(deps, userId, post, message, base);
    return { envoi: "incomplet", message };
  }
  const c = confirmerEnvoi(charge, cree.id, lus.liste);
  if (!c.ok) {
    const message = c.manques.join(" ");
    await echouer(deps, userId, post, message, c.id ? { ...base, metricoolRef: `${c.id}:${reseau}` } : base);
    return { envoi: "incomplet", message };
  }
  await deps.majPost(post.id, userId, {
    ...base, metricoolRef: `${c.id}:${reseau}`, providerContainerId: c.uuid ? `${PREFIXE_UUID_MC}${c.uuid}` : base.providerContainerId,
    postStatus: "pending", lastError: null, autoPost: false,
  });
  await deps.apaiser(userId, post);
  return { envoi: charge.draft ? "brouillon" : "programme" };
}

/**
 * Envoie un post validé à Metricool (création), puis confirme. `valider` (la validation de
 * l'atelier) s'écrit avec le verrou : un post n'est jamais validé sans être parti.
 */
export async function envoyerPost(deps: DepsEnvoi, userId: string, post: any, r: Extract<Routage, { par: "metricool" }>, valider: Record<string, unknown> = {}): Promise<ResultatEnvoi> {
  // Validation client (lot 8) : un post « à valider » ou « refusé » ne part jamais seul. Il reste
  // validé dans Naya et attend ; le rattrapage l'envoie quand le client l'a validé.
  if (await deps.attendClient(userId, post)) {
    const attente = await deps.verrouiller(post.id, userId, {
      ...valider, autoPost: false, postStatus: "pending", lastError: null, envoiMetricool: { ...envoiDe(post), attendClient: true },
    });
    return attente ? { envoi: "attente_client" } : { envoi: "echec", message: "Un envoi de ce post est déjà en cours." };
  }
  // Une ancienne version y est peut-être encore (retrait raté, réponse perdue) : jamais deux.
  if (confieAMetricool(post)) {
    const s = await sortirDeMetricool(deps, userId, post);
    if (s.etat === "en_ligne") return noterPublie(deps, userId, post, s);
    if (s.etat === "echec") {
      const message = REFUS_RENVOI[s.raison];
      // Validé, en échec : sa carte le dit, et « Renvoyer » reprend d'ici.
      await echouer(deps, userId, post, message, { ...valider, autoPost: false });
      return { envoi: "echec", raison: s.raison, message };
    }
    post = (await deps.lirePost(post.id, userId)) ?? post;
  }
  const medias = await deps.fichiers(userId, post);
  const brouillon = deps.brouillon(userId, post.platform);
  const cx = cxDe(r.cx, r.marque.blogId);
  const compte = await compteDe(deps, cx);
  const choix = await avecMusique(deps, userId, post, medias, { ...envoiDe(post), blogId: r.marque.blogId, brouillon, attendClient: false }, compte);
  const charge = chargeMetricool({ ...post, envoiMetricool: choix }, medias, { brouillon, compte });
  const e: EnvoiMetricool = { ...choix, parti: partiDe(post, charge) };
  // Le verrou d'abord : la musique proposée est enregistrée avec lui (elle part telle quelle).
  const verrouille = await deps.verrouiller(post.id, userId, { ...valider, autoPost: false, postStatus: "uploading", lastError: null, envoiMetricool: e });
  if (!verrouille) return { envoi: "echec", message: "Un envoi de ce post est déjà en cours." };
  const cree = await creerPostMc(cx, charge, deps.f);
  if (!cree.ok) {
    const message = messageEchec(cree);
    // Un refus net : il n'y est pas. Sans réponse lisible, il y est peut-être : `parti` reste.
    await echouer(deps, userId, verrouille, message, cree.raison === "erreur" ? {} : { envoiMetricool: { ...e, parti: null } });
    return { envoi: "echec", message };
  }
  return confirmer(deps, userId, verrouille, cx, charge, cree, e, empreinteDe({ ...post, envoiMetricool: e }, medias, brouillon));
}

/** La connexion de la marque du dernier envoi (ou null si Metricool n'est plus relié). */
async function connexionDuPost(deps: DepsEnvoi, userId: string, post: any): Promise<CxEnvoi | null> {
  const cx = await deps.connexion(userId);
  const blogId = envoiDe(post).blogId ?? cx?.marques.find((m) => m.projectId === post.projectId)?.blogId;
  return cx && blogId ? cxDe(cx, blogId) : null;
}

// ─── Ce que Metricool a vraiment d'un post ───────────────────────────────────

const serre = (t: unknown) => String(t ?? "").replace(/\s+/g, " ").trim();
const minute = (d: Date) => Math.floor(d.getTime() / 60_000);
const heureMc = (p: any): Date => new Date(instantMc(String(p?.publicationDate?.dateTime ?? ""), p?.publicationDate?.timezone));
/** Le réseau de la version confiée : celui de sa référence, même si le post en a changé depuis. */
const reseauMc = (post: any): string => String(post.metricoolRef ?? "").split(":")[1] || envoiDe(post).parti?.reseau || reseauEnvoi(post.platform);
const statutMc = (p: any, reseau: string): string | null => {
  const x = (Array.isArray(p?.providers) ? p.providers : []).find((y: any) => String(y?.network ?? "").toLowerCase() === reseau);
  return x ? String(x.status ?? "").toUpperCase() : null;
};

/**
 * Où chercher un post dans Metricool : de son envoi à maintenant, et autour de chaque heure qu'il a eue.
 * Son heure dans Naya ne suffit pas : reporté après une correction refusée, l'ancienne version garde la sienne.
 */
function fenetreDuPost(deps: DepsEnvoi, post: any): { debut: Date; fin: Date } {
  const e = envoiDe(post);
  const t = [deps.maintenant(), post.scheduledFor, e.envoyeLe, e.parti?.le].flatMap((d) => (d ? [new Date(d).getTime()] : [])).filter(Number.isFinite);
  return { debut: new Date(Math.min(...t) - JOUR_MS), fin: new Date(Math.max(...t) + JOUR_MS) };
}

/**
 * Ce post dans Metricool, par sa référence ; par son texte et son heure seulement si la réponse à sa
 * création s'est perdue, et jamais celui d'un autre post de Naya. null : Metricool ne se lit pas.
 */
async function chezMetricool(deps: DepsEnvoi, userId: string, cx: CxEnvoi, post: any): Promise<any[] | null> {
  const { debut, fin } = fenetreDuPost(deps, post);
  const lus = await relirePostsMc(cx, debut, fin, deps.f);
  if (!lus.ok) return null;
  if (post.metricoolRef) {
    const uuid = uuidMc(post);
    return lus.liste.filter((p) => String(p?.id) === idMc(post) || (uuid && p?.uuid === uuid));
  }
  const reseau = reseauMc(post);
  const parti = envoiDe(post).parti ?? partiDe(post, chargeMetricool(post, await deps.fichiers(userId, post), { brouillon: false }));
  const memes = lus.liste.filter((p) => p?.id != null && statutMc(p, reseau) != null && serre(p.text) === serre(parti.legende)
    && parti.le != null && minute(heureMc(p)) === minute(new Date(parti.le)));
  const autres = (await tenusPar(deps, userId, post, memes)).filter((t) => !t.externe);
  return memes.filter((p) => !autres.some((t) => t.ref === `${p.id}:${reseau}` || (t.uuid && t.uuid === p.uuid)));
}

const tenusPar = async (deps: DepsEnvoi, userId: string, post: any, lus: any[]) => (lus.length && deps.tenus
  ? deps.tenus(userId, post.id, lus.map((p) => `${p.id}:${reseauMc(post)}`), lus.flatMap((p) => (p.uuid ? [String(p.uuid)] : []))) : []);

/** Publié, ou en train de l'être. `reference` : à écrire sur le post, sauf si une autre ligne la porte déjà. */
type EnLigne = { etat: "en_ligne"; le: Date; texte: string; reference: { metricoolRef?: string; providerContainerId?: string } };

/** Ses versions dans Metricool : celle qui est en ligne, et celles qui attendent leur heure. null : il ne se lit pas. */
async function versionsDuPost(deps: DepsEnvoi, userId: string, cx: CxEnvoi, post: any): Promise<{ enLigne: EnLigne | null; attendent: any[] } | null> {
  const lus = await chezMetricool(deps, userId, cx, post);
  if (!lus) return null;
  const reseau = reseauMc(post);
  const estEnLigne = (p: any) => ["PUBLISHED", "PUBLISHING"].includes(statutMc(p, reseau) ?? "");
  const publie = lus.find(estEnLigne), attendent = lus.filter((p) => !estEnLigne(p));
  if (!publie) return { enLigne: null, attendent };
  const ref = `${publie.id}:${reseau}`;
  const prise = ref !== post.metricoolRef && (await tenusPar(deps, userId, post, [publie])).some((t) => t.ref === ref);
  const le = heureMc(publie);
  return {
    attendent,
    enLigne: {
      etat: "en_ligne", le: isNaN(le.getTime()) ? deps.maintenant() : le, texte: String(publie.text ?? ""),
      reference: prise ? {} : { metricoolRef: ref, ...(publie.uuid ? { providerContainerId: `${PREFIXE_UUID_MC}${publie.uuid}` } : {}) },
    },
  };
}

type RaisonRefus = "nonRelie" | "illisible" | "refuse";
type Sortie =
  | { etat: "sorti" }
  | EnLigne
  /** `message` : ce que le retrait refusé a déjà dit (tâche, carte). */
  | { etat: "echec"; raison: RaisonRefus; message?: string };

/** Avant d'en renvoyer un, ou de le noter publié : rien ne reste programmé, et ce qui est en ligne n'est pas touché. */
async function sortirDeMetricool(deps: DepsEnvoi, userId: string, post: any): Promise<Sortie> {
  const cx = await connexionDuPost(deps, userId, post);
  if (!cx) return { etat: "echec", raison: "nonRelie" };
  const vu = await versionsDuPost(deps, userId, cx, post);
  if (!vu) return { etat: "echec", raison: "illisible" };
  // Invisible à la lecture, mais sa référence existe : le retrait est demandé quand même.
  if (vu.attendent.length || (!vu.enLigne && estEnvoyeParNaya(post))) {
    const r = await retirerPost(deps, userId, post, vu.attendent);
    if (!r.ok) return { etat: "echec", raison: "refuse", message: r.message };
  }
  return vu.enLigne ?? { etat: "sorti" };
}

/** Metricool l'a publié (ou le publie) avant que Naya l'apprenne : noté publié, avec sa vraie référence et sa vraie date. */
async function noterPublie(deps: DepsEnvoi, userId: string, post: any, s: EnLigne): Promise<Extract<ResultatEnvoi, { envoi: "deja_publie" }>> {
  // Déplacé entre-temps : sa nouvelle date n'aura pas lieu, le calendrier ne doit pas l'afficher.
  const deplace = post.scheduledFor && minute(new Date(post.scheduledFor)) !== minute(s.le);
  await deps.majPost(post.id, userId, {
    ...s.reference, ...(deplace ? { scheduledFor: s.le } : {}), publishedAt: s.le, postStatus: "posted", status: "published", contentStatus: "published", autoPost: false, lastError: null,
  });
  await deps.apaiser(userId, post);
  const voulu = chargeMetricool(post, await deps.fichiers(userId, post), { brouillon: false }).text;
  return { envoi: "deja_publie", le: s.le.toISOString(), ancienneVersion: serre(s.texte) !== serre(voulu) };
}

/**
 * « Modifier », la corbeille, le rattrapage : le post sort de Metricool, sauf s'il est déjà en ligne
 * (ou en train de l'être). Il est alors noté publié : redevenu brouillon, le valider le republierait.
 */
export async function retirerSaufEnLigne(deps: DepsEnvoi, userId: string, post: any): Promise<{ ok: true; publie?: true } | { ok: false; message: string }> {
  if (!post || !confieAMetricool(post) || post.publishedAt || post.postStatus === "posted") return { ok: true };
  const s = await sortirDeMetricool(deps, userId, post);
  if (s.etat === "en_ligne") { await noterPublie(deps, userId, post, s); return { ok: true, publie: true }; }
  if (s.etat === "sorti") return { ok: true };
  if (s.message) return { ok: false, message: s.message };
  // Sans référence, le rattrapage ne le suit pas : c'est à elle de regarder.
  if (!estEnvoyeParNaya(post)) return { ok: false, message: MESSAGE_PEUT_ETRE_LA };
  // Plus relié : retirerPost le dit, avec une tâche.
  return s.raison === "nonRelie" ? retirerPost(deps, userId, post) : { ok: false, message: MESSAGE_RETRAIT_A_VERIFIER };
}

/**
 * Retire de Metricool un post envoyé par Naya, sans regarder s'il est sorti (voir retirerSaufEnLigne),
 * vérifie qu'il n'y est plus, puis vide sa référence. Un retrait raté laisse la référence et une tâche.
 * `vus` : ses versions lues dans Metricool, quand sa référence ne suffit pas à les désigner.
 */
export async function retirerPost(deps: DepsEnvoi, userId: string, post: any, vus: any[] = []): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!post || !(estEnvoyeParNaya(post) || vus.length) || post.publishedAt || post.postStatus === "posted") return { ok: true };
  const cx = await connexionDuPost(deps, userId, post);
  if (!cx) {
    await deps.majPost(post.id, userId, { lastError: MESSAGE_RETRAIT_MAIN });
    await deps.signaler(userId, post, MESSAGE_RETRAIT_MAIN);
    return { ok: false, message: MESSAGE_RETRAIT_MAIN };
  }
  const uuids = new Set([uuidMc(post), ...vus.map((p) => p.uuid)].filter(Boolean));
  const { debut, fin } = fenetreDuPost(deps, post);
  let ids = vus.length ? vus.map((p) => String(p.id)) : [idMc(post)];
  for (let essai = 0; essai < 2; essai++) {
    for (const id of ids) {
      const sup = await supprimerPostMc(cx, id, deps.f);
      if (!sup.ok) {
        await deps.majPost(post.id, userId, { lastError: MESSAGE_RETRAIT_MAIN });
        await deps.signaler(userId, post, MESSAGE_RETRAIT_MAIN);
        return { ok: false, message: MESSAGE_RETRAIT_MAIN };
      }
    }
    const lus = await relirePostsMc(cx, debut, fin, deps.f);
    // Relecture impossible : la référence reste, le rattrapage réessaie (sans tâche, rien n'est perdu).
    if (!lus.ok) return { ok: false, message: MESSAGE_RETRAIT_A_VERIFIER };
    const restants = lus.liste.filter((p) => ids.includes(String(p?.id)) || uuids.has(p?.uuid)).map((p) => String(p.id));
    if (!restants.length) {
      await deps.majPost(post.id, userId, {
        metricoolRef: null, providerContainerId: null, lastError: null, autoPost: false,
        postStatus: post.postStatus === "failed" ? "pending" : post.postStatus ?? "pending",
        envoiMetricool: { ...envoiDe(post), empreinte: null, envoyeLe: null, parti: null },
      });
      return { ok: true };
    }
    // Modifié dans Metricool depuis l'envoi : son id a changé, on retire celui-là.
    ids = restants;
  }
  await deps.majPost(post.id, userId, { lastError: MESSAGE_RETRAIT_MAIN });
  await deps.signaler(userId, post, MESSAGE_RETRAIT_MAIN);
  return { ok: false, message: MESSAGE_RETRAIT_MAIN };
}

export type RetraitPostPublie =
  | { etat: "retire" }
  /** Metricool l'a publié, ou le publie en ce moment : rien n'est retiré, et le post est déjà noté publié. */
  | { etat: "publiee_par_metricool"; le: Date }
  | { etat: "echec"; message: string };

/** Les phrases d'un retrait impossible : une story ou un post, avec le nom de sa case. */
const REFUS_RETRAIT = {
  story: {
    nonRelie: "Metricool n'est plus relié à Naya : retire cette story dans Metricool, puis recoche « Faite et publiée ».",
    illisible: "Naya n'a pas pu lire Metricool pour vérifier cette story : réessaie dans un instant.",
    refuse: "Metricool n'a pas voulu la retirer de son planificateur : elle partirait une seconde fois. Retire-la dans Metricool, puis recoche « Faite et publiée ».",
  },
  post: {
    nonRelie: "Metricool n'est plus relié à Naya : retire ce post dans Metricool, puis recoche « Déjà publié ».",
    illisible: "Naya n'a pas pu lire Metricool pour vérifier ce post : réessaie dans un instant.",
    refuse: "Metricool n'a pas voulu le retirer de son planificateur : il partirait une seconde fois. Retire-le dans Metricool, puis recoche « Déjà publié ».",
  },
};

/**
 * « Déjà publié » coché sur un post confié à Metricool (les stories le 21 déc. 2026, tous
 * les formats le 22) : avant de le noter publié, Naya le retire du planificateur, sinon Metricool le
 * publierait une seconde fois. Un envoi resté sans réponse y est cherché aussi (2 janv. 2027). Si
 * Metricool l'a déjà publié (ou le publie), rien n'est retiré : c'est le réseau qui l'a publié, et il est
 * noté publié ici, avec sa référence. Un retrait impossible se dit en clair ; le post reste comme il était.
 */
export async function retirerPostPublie(
  deps: DepsEnvoi, userId: string, post: any, refus: (typeof REFUS_RETRAIT)["post"] = REFUS_RETRAIT[estStory(post?.postFormat) ? "story" : "post"],
): Promise<RetraitPostPublie> {
  if (!post || !confieAMetricool(post)) return { etat: "retire" };
  const s = await sortirDeMetricool(deps, userId, post);
  if (s.etat === "en_ligne") { await noterPublie(deps, userId, post, s); return { etat: "publiee_par_metricool", le: s.le }; }
  if (s.etat === "echec") {
    // Plus relié, et rien ne prouve qu'il soit là-bas : la case ne reste pas bloquée, c'est à elle de regarder.
    if (s.raison === "nonRelie" && !estEnvoyeParNaya(post)) { await deps.signaler(userId, post, MESSAGE_PEUT_ETRE_LA); return { etat: "retire" }; }
    return { etat: "echec", message: refus[s.raison] };
  }
  // Réglé : l'alerte d'un retrait refusé plus tôt n'a plus d'objet.
  await deps.apaiser(userId, post);
  return { etat: "retire" };
}

/**
 * Avant d'écrire un changement (date, texte, visuel) sur un post confié : si Metricool l'a déjà publié
 * (ou le publie), il est noté publié et le changement n'a plus lieu (true). Illisible : false, et
 * mettreAJourPost n'enverra rien à l'aveugle.
 */
export async function publieAvantChangement(deps: DepsEnvoi, userId: string, post: any, changements: Record<string, unknown>): Promise<boolean> {
  if (!post || !confieAMetricool(post) || post.publishedAt || post.supprimeLe || post.postStatus === "posted" || EN_COURS.includes(post.postStatus)) return false;
  // Rien de ce qui part ne change : Metricool n'est pas dérangé.
  const empreinte = async (p: any) => empreinteDe(p, await deps.fichiers(userId, p), false);
  if (await empreinte(post) === await empreinte({ ...post, ...changements })) return false;
  const cx = await connexionDuPost(deps, userId, post);
  const vu = cx && await versionsDuPost(deps, userId, cx, post);
  if (!vu || !vu.enLigne) return false;
  await noterPublie(deps, userId, post, vu.enLigne);
  return true;
}

/** Un post validé modifié dans Naya après l'envoi : PUT du post entier, puis confirmation. Jamais s'il est déjà en ligne. */
export async function mettreAJourPost(deps: DepsEnvoi, userId: string, post: any): Promise<ResultatEnvoi | { rien: true }> {
  if (!post || !estEnvoyeParNaya(post) || post.publishedAt || post.supprimeLe || post.postStatus === "posted"
    || EN_COURS.includes(post.postStatus) || etatPost(post) !== "valide") return { rien: true };
  // Renvoyé au client (modifié, ou « Envoyer en validation ») : retiré de Metricool jusqu'à son accord.
  if (await deps.attendClient(userId, post)) {
    const retrait = await retirerSaufEnLigne(deps, userId, post);
    if (!retrait.ok) return { envoi: "echec", message: retrait.message };
    if (retrait.publie) return { rien: true };
    const lu = (await deps.lirePost(post.id, userId)) ?? post;
    await deps.majPost(post.id, userId, { envoiMetricool: { ...envoiDe(lu), attendClient: true } });
    return { envoi: "attente_client" };
  }
  const e = envoiDe(post);
  const medias = await deps.fichiers(userId, post);
  // Un brouillon le reste. Un post programmé dont le réseau a changé suit le mode de son nouveau
  // réseau : passé de LinkedIn à Instagram encore en brouillon, il ne se publie pas seul.
  const reseauChange = String(post.metricoolRef ?? "").split(":")[1] !== reseauEnvoi(post.platform);
  const brouillon = e.brouillon === true || ((e.brouillon == null || reseauChange) && deps.brouillon(userId, post.platform));
  const empreinte = empreinteDe(post, medias, brouillon);
  if (e.empreinte && empreinte === e.empreinte && post.postStatus !== "failed") return { rien: true };
  const cx = await connexionDuPost(deps, userId, post);
  const ancienne = "L'ancienne version est toujours programmée dans Metricool.";
  if (!cx) {
    const message = `Metricool n'est plus connecté : ${ancienne}`;
    await echouer(deps, userId, post, message);
    return { envoi: "echec", message };
  }
  const vu = await versionsDuPost(deps, userId, cx, post);
  if (!vu) {
    await echouer(deps, userId, post, MESSAGE_CHANGEMENT_A_REPRENDRE);
    return { envoi: "echec", message: MESSAGE_CHANGEMENT_A_REPRENDRE };
  }
  if (vu.enLigne) return noterPublie(deps, userId, post, vu.enLigne);
  const problemes = problemesEnvoi(post, medias, deps.maintenant(), 0).map((x) => messageProbleme(x, reseauEnvoi(post.platform), post.postFormat));
  if (problemes.length) {
    const message = `${problemes.join(" ")} ${ancienne}`;
    await echouer(deps, userId, post, message);
    return { envoi: "echec", message };
  }
  const charge = chargeMetricool(post, medias, { brouillon, compte: await compteDe(deps, cx) });
  const verrouille = await deps.verrouiller(post.id, userId, { postStatus: "uploading", lastError: null });
  if (!verrouille) return { envoi: "echec", message: "Un envoi de ce post est déjà en cours." };
  const r = await modifierPostMc(cx, idMc(post), charge, deps.f);
  if (!r.ok) {
    const message = `${messageEchec(r)} ${ancienne}`;
    await echouer(deps, userId, verrouille, message);
    return { envoi: "echec", message };
  }
  return confirmer(deps, userId, verrouille, cx, charge, r, { ...e, brouillon, parti: partiDe(post, charge) }, empreinte);
}

const REFUS_RENVOI: Record<RaisonRefus | "enCours", string> = {
  enCours: "Un envoi de ce post est déjà en cours : rien d'autre n'a été renvoyé.",
  nonRelie: "Metricool n'est plus relié à Naya : rien n'a été renvoyé. Relie-le dans les réglages, puis clique de nouveau sur « Renvoyer ».",
  illisible: "Naya n'a pas pu lire Metricool pour savoir si ce post est déjà sorti : rien n'a été renvoyé. Réessaie dans un instant.",
  refuse: "L'ancienne version est peut-être encore dans Metricool, Naya n'a pas pu la retirer : rien n'a été renvoyé, sinon ce post sortirait deux fois. Réessaie, ou retire-la dans Metricool.",
};

export type ResultatRenvoi = ResultatEnvoi | { envoi: "refus"; message: string };

/** Un renvoi à la fois par post : deux fenêtres ouvertes n'en créent pas deux. */
const renvois = new Set<string>();

/**
 * « Renvoyer » : un envoi en échec. Metricool est relu d'abord : l'ancienne version a pu partir, ou la
 * réponse à la création se perdre. Ce qui y attend encore est retiré ; ce qui est en ligne ne repart jamais.
 */
export async function renvoyerPost(deps: DepsEnvoi, userId: string, post: any): Promise<ResultatRenvoi> {
  const cle = `${userId}:${post?.id}`;
  if (renvois.has(cle)) return { envoi: "echec", raison: "enCours", message: REFUS_RENVOI.enCours };
  renvois.add(cle);
  try {
    // Relu sous la garde : un premier clic a pu le renvoyer depuis.
    return await renvoyerUneFois(deps, userId, post && (await deps.lirePost(post.id, userId)));
  } finally {
    renvois.delete(cle);
  }
}

async function renvoyerUneFois(deps: DepsEnvoi, userId: string, post: any): Promise<ResultatRenvoi> {
  if (!post || post.postStatus !== "failed" || etatPost(post) !== "valide" || post.supprimeLe) {
    return { envoi: "refus", message: "Ce post n'est pas un envoi en échec." };
  }
  let courant = post;
  if (confieAMetricool(post)) {
    const s = await sortirDeMetricool(deps, userId, post);
    if (s.etat === "echec") return { envoi: "echec", raison: s.raison, message: REFUS_RENVOI[s.raison] };
    if (s.etat === "en_ligne") return noterPublie(deps, userId, post, s);
    courant = (await deps.lirePost(post.id, userId)) ?? post;
  }
  const r = await routageMetricool(deps, userId, courant);
  if (r.par === "refus") return { envoi: "refus", message: r.message };
  if (r.par === "actuel") return { envoi: "refus", message: "Ce projet ne publie plus par Metricool." };
  const problemes = await problemesAvantEnvoi(deps, userId, courant);
  if (problemes.length) return { envoi: "refus", message: problemes.join(" ") };
  return envoyerPost(deps, userId, courant, r);
}
