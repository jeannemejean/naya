// Envoi à Metricool (spec 2026-12-21-metricool-envoi) : quel chemin prend un post, l'envoi, sa
// confirmation, et les changements après l'envoi (retrait, mise à jour, renvoi). Jamais un échec
// silencieux : chaque raté pose `failed`, un message en clair et une tâche du jour.
import { instantMc, type ConnexionMarquesMc, type MarqueMc } from "../client";
import { estEnvoyeParNaya, MARGE_ENVOI_MS, PREFIXE_UUID_MC, type EnvoiMetricool } from "@shared/envoi-metricool";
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
}

export type Routage =
  | { par: "actuel" }
  | { par: "refus"; message: string }
  | { par: "metricool"; cx: ConnexionMarquesMc; marque: MarqueMc };

export type ResultatEnvoi =
  | { envoi: "programme" | "brouillon" | "attente_client" }
  | { envoi: "incomplet" | "echec"; message: string };

const nomReseau = (r: string) => nomDuReseau(r) || "Ce réseau";
const JOUR_MS = 24 * 3600_000;
export { MARGE_ENVOI_MS };
const EN_COURS = ["uploading", "posting", "processing"];
export const MESSAGE_RETRAIT_MAIN = "Retire ce post de Metricool à la main : il partirait quand même.";

const cxDe = (cx: ConnexionMarquesMc, blogId: string): CxEnvoi => ({ jeton: cx.jeton, mcUserId: cx.mcUserId, blogId });
const idMc = (post: any) => String(post.metricoolRef ?? "").split(":")[0];
const uuidMc = (post: any) => (typeof post.providerContainerId === "string" && post.providerContainerId.startsWith(PREFIXE_UUID_MC)
  ? post.providerContainerId.slice(PREFIXE_UUID_MC.length) : null);
const envoiDe = (post: any): EnvoiMetricool => ({ ...((post?.envoiMetricool as EnvoiMetricool | null) ?? {}) });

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
  const medias = await deps.fichiers(userId, post);
  const brouillon = deps.brouillon(userId, post.platform);
  const cx = cxDe(r.cx, r.marque.blogId);
  const compte = await compteDe(deps, cx);
  const e = await avecMusique(deps, userId, post, medias, { ...envoiDe(post), blogId: r.marque.blogId, brouillon, attendClient: false }, compte);
  const charge = chargeMetricool({ ...post, envoiMetricool: e }, medias, { brouillon, compte });
  // Le verrou d'abord : la musique proposée est enregistrée avec lui (elle part telle quelle).
  const verrouille = await deps.verrouiller(post.id, userId, { ...valider, autoPost: false, postStatus: "uploading", lastError: null, envoiMetricool: e });
  if (!verrouille) return { envoi: "echec", message: "Un envoi de ce post est déjà en cours." };
  const cree = await creerPostMc(cx, charge, deps.f);
  if (!cree.ok) {
    const message = messageEchec(cree);
    await echouer(deps, userId, verrouille, message);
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

/**
 * Retire de Metricool un post envoyé par Naya (dévalidé, à la corbeille, supprimé), vérifie
 * qu'il n'y est plus, puis vide sa référence. Un retrait raté laisse la référence et une tâche.
 */
export async function retirerPost(deps: DepsEnvoi, userId: string, post: any): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!post || !estEnvoyeParNaya(post) || post.publishedAt || post.postStatus === "posted") return { ok: true };
  const cx = await connexionDuPost(deps, userId, post);
  if (!cx) {
    await deps.majPost(post.id, userId, { lastError: MESSAGE_RETRAIT_MAIN });
    await deps.signaler(userId, post, MESSAGE_RETRAIT_MAIN);
    return { ok: false, message: MESSAGE_RETRAIT_MAIN };
  }
  const uuid = uuidMc(post);
  let ids = [idMc(post)];
  for (let essai = 0; essai < 2; essai++) {
    for (const id of ids) {
      const sup = await supprimerPostMc(cx, id, deps.f);
      if (!sup.ok) {
        await deps.majPost(post.id, userId, { lastError: MESSAGE_RETRAIT_MAIN });
        await deps.signaler(userId, post, MESSAGE_RETRAIT_MAIN);
        return { ok: false, message: MESSAGE_RETRAIT_MAIN };
      }
    }
    const quand = post.scheduledFor ? new Date(post.scheduledFor) : deps.maintenant();
    const lus = await relirePostsMc(cx, new Date(quand.getTime() - JOUR_MS), new Date(quand.getTime() + JOUR_MS), deps.f);
    // Relecture impossible : la référence reste, le rattrapage réessaie (sans tâche, rien n'est perdu).
    if (!lus.ok) return { ok: false, message: "Naya n'a pas pu vérifier le retrait dans Metricool : elle réessaie dans deux minutes." };
    const restants = lus.liste.filter((p) => ids.includes(String(p?.id)) || (uuid && p?.uuid === uuid)).map((p) => String(p.id));
    if (!restants.length) {
      await deps.majPost(post.id, userId, {
        metricoolRef: null, providerContainerId: null, lastError: null, autoPost: false,
        postStatus: post.postStatus === "failed" ? "pending" : post.postStatus ?? "pending",
        envoiMetricool: { ...envoiDe(post), empreinte: null, envoyeLe: null },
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
  /** Metricool l'a publié, ou le publie en ce moment : rien n'est retiré. */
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
 * « Déjà publié » coché sur un post envoyé à Metricool (les stories le 21 déc. 2026, tous
 * les formats le 22) : avant de le noter publié, Naya le retire du planificateur, sinon Metricool le
 * publierait une seconde fois. Si Metricool l'a déjà publié (ou le publie), rien n'est retiré : c'est
 * le réseau qui l'a publié. Un retrait impossible se dit en clair ; le post reste comme il était.
 */
export async function retirerPostPublie(
  deps: DepsEnvoi, userId: string, post: any, refus: (typeof REFUS_RETRAIT)["post"] = REFUS_RETRAIT[estStory(post?.postFormat) ? "story" : "post"],
): Promise<RetraitPostPublie> {
  if (!post || !estEnvoyeParNaya(post)) return { etat: "retire" };
  const cx = await connexionDuPost(deps, userId, post);
  if (!cx) return { etat: "echec", message: refus.nonRelie };
  const quand = post.scheduledFor ? new Date(post.scheduledFor) : deps.maintenant();
  const lus = await relirePostsMc(cx, new Date(quand.getTime() - JOUR_MS), new Date(quand.getTime() + JOUR_MS), deps.f);
  if (!lus.ok) return { etat: "echec", message: refus.illisible };
  const uuid = uuidMc(post);
  const lu = lus.liste.find((p) => String(p?.id) === idMc(post) || (uuid && p?.uuid === uuid));
  const reseau = String(post.platform ?? "").toLowerCase();
  const statut = String((Array.isArray(lu?.providers) ? lu.providers : []).find((x: any) => String(x?.network ?? "").toLowerCase() === reseau)?.status ?? "").toUpperCase();
  if (lu && (statut === "PUBLISHED" || statut === "PUBLISHING")) {
    const le = new Date(instantMc(String(lu.publicationDate?.dateTime ?? ""), lu.publicationDate?.timezone));
    await deps.apaiser(userId, post);
    return { etat: "publiee_par_metricool", le: isNaN(le.getTime()) ? deps.maintenant() : le };
  }
  const r = await retirerPost(deps, userId, post);
  // Réglé : l'alerte d'un retrait refusé plus tôt n'a plus d'objet.
  if (r.ok) { await deps.apaiser(userId, post); return { etat: "retire" }; }
  return { etat: "echec", message: refus.refuse };
}

/** Un post validé modifié dans Naya après l'envoi : PUT du post entier, puis confirmation. */
export async function mettreAJourPost(deps: DepsEnvoi, userId: string, post: any): Promise<ResultatEnvoi | { rien: true }> {
  if (!post || !estEnvoyeParNaya(post) || post.publishedAt || post.supprimeLe || post.postStatus === "posted"
    || EN_COURS.includes(post.postStatus) || etatPost(post) !== "valide") return { rien: true };
  // Renvoyé au client (modifié, ou « Envoyer en validation ») : retiré de Metricool jusqu'à son accord.
  if (await deps.attendClient(userId, post)) {
    const retrait = await retirerPost(deps, userId, post);
    if (!retrait.ok) return { envoi: "echec", message: retrait.message };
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
  return confirmer(deps, userId, verrouille, cx, charge, r, { ...e, brouillon }, empreinte);
}

/** « Renvoyer » : un envoi en échec. Ce qui en est arrivé dans Metricool est retiré d'abord. */
export async function renvoyerPost(deps: DepsEnvoi, userId: string, post: any): Promise<ResultatEnvoi | { envoi: "refus"; message: string }> {
  if (!post || post.postStatus !== "failed" || etatPost(post) !== "valide" || post.supprimeLe) {
    return { envoi: "refus", message: "Ce post n'est pas un envoi en échec." };
  }
  let courant = post;
  if (estEnvoyeParNaya(post)) {
    const retrait = await retirerPost(deps, userId, post);
    if (!retrait.ok) return { envoi: "echec", message: retrait.message };
    courant = (await deps.lirePost(post.id, userId)) ?? post;
  }
  const r = await routageMetricool(deps, userId, courant);
  if (r.par === "refus") return { envoi: "refus", message: r.message };
  if (r.par === "actuel") return { envoi: "refus", message: "Ce projet ne publie plus par Metricool." };
  const problemes = await problemesAvantEnvoi(deps, userId, courant);
  if (problemes.length) return { envoi: "refus", message: problemes.join(" ") };
  return envoyerPost(deps, userId, courant, r);
}
