// Posts programmés hors de Naya (spec 2026-12-10-posts-metricool) : le tour de suivi, trois fois
// par jour (8 h, 13 h, 19 h Paris). Pour chaque utilisatrice de METRICOOL_SUIVI_USERS et chaque
// projet relié à une marque Metricool : lecture de J-1 à J+14, plan PUR (synchro.ts), exécution,
// Reels d'essai réécrits, rapprochement des nouveaux posts (rapprochement.ts, apprendre.ts).
// Règle d'or : une lecture refusée ou illisible n'écrit RIEN. Toutes les E/S passent par DepsSuivi
// (le câblage réel est dans deps.ts) ; une erreur est journalisée et comptée, jamais levée.
import type { ConnexionMarquesMc, ConnexionMc, MarqueMc, PostPlanifieMc, RefusMc } from "../client";
import { daterLignes, planifierSynchro, statutNaya, type LigneLue, type PlanSynchro } from "./synchro";
import { appliquer, candidats, jourSemaine, juger, type DepsRemplacement, type EtatRapprochement, type PostNaya } from "./rapprochement";
import { heureParis, jourParis } from "../../communaute/pur";
import { lundiDe } from "../../campagne/budget/budget";
import { parisDayBoundsUTC } from "../../../utils/timezone";
import { utilisatricesSuiviMetricool } from "./interrupteur";
import { passage } from "../../../arret-propre";
import { MESSAGE_DISPARU, trierEnvoyes, type EnvoyeNaya } from "./envoyes";

const MIN = 60_000;
const JOUR_MS = 86_400_000;
const ECART_RAPPROCHEMENT_MS = 48 * 3600 * 1000;
const HEURES_DU_TOUR = new Set([8, 13, 19]);
/** Au-delà, des « disparitions » en un seul tour font douter de la lecture (liste tronquée ?). */
const CORBEILLE_MAX_PAR_TOUR = 3;

/** Ligne `content` d'un post externe, telle qu'insérée. */
export interface NouvelleLigneExterne {
  userId: string; projectId: number; metricoolRef: string; sourceId: number | null;
  title: string; body: string; platform: string; postFormat: string; mediaUrl: string | null;
  scheduledFor: Date; publishedAt: Date | null; postStatus: string; status: string; contentStatus: string;
  contentType: "post"; pillar: string; goal: string;
  origine: "metricool"; autoPost: false; campaignId: null; rapprochement: null;
}
export type MajLigneExterne = Pick<NouvelleLigneExterne, "title" | "body" | "platform" | "postFormat" | "mediaUrl" | "scheduledFor" | "publishedAt" | "postStatus" | "status" | "contentStatus">;

export interface DepsSuivi {
  utilisateurs(): string[];
  actif(userId: string): boolean;
  connexion(userId: string): Promise<ConnexionMarquesMc | null>;
  lire(cx: ConnexionMc, debut: Date, fin: Date): Promise<{ ok: true; posts: PostPlanifieMc[] } | RefusMc>;
  /** Lignes externes du projet datées dans la fenêtre (corbeille comprise), plus celles dont la référence vient d'être lue. */
  lignesExternes(userId: string, projectId: number, debut: Date, fin: Date, refs: string[]): Promise<LigneLue[]>;
  etatNaya(userId: string, ids: number[]): Promise<Map<number, { supprimeLe: string | null; scheduledFor: string }>>;
  /** L'id inséré, ou null si la référence existe déjà (index unique : un autre tour l'a posée). */
  inserer(ligne: NouvelleLigneExterne): Promise<number | null>;
  idDeRef(userId: string, ref: string): Promise<number | null>;
  mettreAJour(userId: string, id: number, maj: MajLigneExterne): Promise<void>;
  corbeille(id: number, userId: string): Promise<boolean>;
  restaurer(id: number, userId: string): Promise<boolean>;
  /** Réécrit les Reels d'essai du projet, jours `premier`…`dernier` compris (un jour absent = 0). */
  ecrireEssais(userId: string, projectId: number, premier: string, dernier: string, essais: PlanSynchro["essais"]): Promise<void>;
  postsNaya(userId: string, projectId: number, debut: Date, fin: Date): Promise<PostNaya[]>;
  /** Réserve la ligne pour le rapprochement (rapprochement null → « en_jugement », atomique) : faux si un autre tour l'a prise. */
  reclamer(idExterne: number, userId: string): Promise<boolean>;
  poser(userId: string, idExterne: number, patch: { remplaceContentId?: number | null; rapprochement: EtatRapprochement }): Promise<void>;
  message(userId: string, texte: string, lien: string): Promise<void>;
  ia(prompt: string, userId: string, projectId: number): Promise<string>;
  apprendre(userId: string, projetId: number, naya: { texte: string }, jeanne: { texte: string; ref: string }): Promise<unknown>;
  /** Posts du projet envoyés par Naya à Metricool, non publiés (spec 2026-12-21-metricool-envoi). */
  envoyes(userId: string, projectId: number): Promise<EnvoyeNaya[]>;
  majEnvoye(userId: string, id: number, patch: Record<string, unknown>): Promise<void>;
  /** Les références de ses Reels de L'édito (`<id>:<réseau>`, `uuid:<uuid>`) : comptés en Reels d'essai, jamais des cartes. */
  reelsEdito?(userId: string): Promise<Set<string>>;
  /** Une tâche du jour sur le post (une seule ouverte par post). */
  signalerEnvoye(userId: string, id: number, message: string): Promise<void>;
}

export interface RapportProjet {
  projectId: number; marques: string[]; lu: boolean; refus: string | null;
  inseres: number; dejaLa: number; misAJour: number; corbeille: number; restaures: number; revenus: number; recorbeille: number;
  /** Lignes que le plan aurait mises à la corbeille, quand il y en avait trop pour un tour (0 sinon) : rien n'est parti ni revenu. */
  corbeilleSuspendue: number;
  essais: PlanSynchro["essais"];
  rapprochements: { fait: number; a_confirmer: number; aucun: number };
  /** Posts envoyés par Naya : leur état revenu de Metricool. */
  envoyes: { publies: number; erreurs: number; disparus: number; disparusSuspendus: number };
  erreurs: number;
}
export interface RapportTour {
  le: string;
  /** Un autre tour tournait déjà : celui-ci n'a rien fait. */
  verrouille: boolean;
  utilisatrices: Array<{ userId: string; ignoree: "interrupteur" | "connexion" | null; projets: RapportProjet[] }>;
}

/** Vrai si l'heure de Paris est 8, 13 ou 19 h et qu'aucun tour n'a eu lieu dans cette heure-là. */
export function doitTourner(maintenant: Date, dernier: Date | null): boolean {
  const h = heureParis(maintenant);
  if (!HEURES_DU_TOUR.has(h)) return false;
  return !(dernier && jourParis(dernier) === jourParis(maintenant) && heureParis(dernier) === h);
}

const plusJours = (jour: string, n: number) => new Date(Date.parse(jour + "T00:00:00Z") + n * JOUR_MS).toISOString().slice(0, 10);
const lienAtelier = (iso: string, id: number) => `/atelier?semaine=${lundiDe(jourParis(new Date(iso)))}&post=${id}`;

/** Fenêtre lue : J-1 0 h à J+14 23 h 59 min 59 s (Paris), jours entiers pour les Reels d'essai. */
export function fenetreDe(maintenant: Date): { debut: Date; fin: Date } {
  const aujourdhui = jourParis(maintenant);
  return {
    debut: parisDayBoundsUTC(plusJours(aujourdhui, -1)).start,
    fin: new Date(parisDayBoundsUTC(plusJours(aujourdhui, 14)).end.getTime() - 1000),
  };
}

function majDePost(p: PostPlanifieMc): MajLigneExterne {
  const postStatus = statutNaya(p.statut);
  const publie = postStatus === "posted";
  const premiereLigne = p.texte.trim().split("\n", 1)[0].trim();
  return {
    title: (premiereLigne || "Post Metricool").slice(0, 120), body: p.texte, platform: p.reseau,
    postFormat: p.format, mediaUrl: p.media, scheduledFor: new Date(p.prevuLe), publishedAt: publie ? new Date(p.prevuLe) : null,
    postStatus, status: publie ? "published" : "scheduled", contentStatus: publie ? "published" : "ready",
  };
}

function ligneDePost(userId: string, projectId: number, p: PostPlanifieMc, ref: string, sourceId: number | null): NouvelleLigneExterne {
  return {
    userId, projectId, metricoolRef: ref, sourceId, ...majDePost(p),
    contentType: "post", pillar: "hors Naya", goal: "visibility",
    origine: "metricool", autoPost: false, campaignId: null, rapprochement: null,
  };
}

/** Marques reliées à un projet, groupées par projet (deux marques d'un projet = une seule lecture jugée). */
function marquesParProjet(marques: MarqueMc[]): Map<number, MarqueMc[]> {
  const parProjet = new Map<number, MarqueMc[]>();
  for (const m of marques) {
    if (m.projectId == null) continue;
    parProjet.set(m.projectId, [...(parProjet.get(m.projectId) ?? []), m]);
  }
  return parProjet;
}

async function suivreProjet(deps: DepsSuivi, userId: string, cx: ConnexionMarquesMc, projectId: number, marques: MarqueMc[], maintenant: Date): Promise<RapportProjet> {
  const rp: RapportProjet = {
    projectId, marques: marques.map((m) => m.nom), lu: false, refus: null,
    inseres: 0, dejaLa: 0, misAJour: 0, corbeille: 0, restaures: 0, revenus: 0, recorbeille: 0, corbeilleSuspendue: 0,
    essais: [], rapprochements: { fait: 0, a_confirmer: 0, aucun: 0 },
    envoyes: { publies: 0, erreurs: 0, disparus: 0, disparusSuspendus: 0 }, erreurs: 0,
  };
  const essayer = async <T>(quoi: string, f: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await f();
    } catch (e: any) {
      rp.erreurs++;
      console.error(`[metricool/suivi] ${quoi} (projet ${projectId}) :`, e?.message ?? e);
      return undefined;
    }
  };
  const { debut, fin } = fenetreDe(maintenant);

  // 1. Lecture : toutes les marques du projet, ou rien (jamais de plan sur une lecture partielle).
  let lus: PostPlanifieMc[] = [];
  for (const m of marques) {
    let r: Awaited<ReturnType<DepsSuivi["lire"]>>;
    try {
      r = await deps.lire({ jeton: cx.jeton, mcUserId: cx.mcUserId, blogId: m.blogId }, debut, fin);
    } catch {
      r = { ok: false, raison: "erreur" };
    }
    if (!r.ok) {
      rp.refus = `${m.nom} : ${r.raison}`;
      return rp;
    }
    lus.push(...r.posts);
  }

  // 1 bis. Les posts envoyés par Naya : retirés de la lecture (jamais pris pour des posts écrits
  // hors de Naya), leur état Metricool revient sur le post Naya. Sans eux, rien n'est écrit.
  const envoyes = await essayer("posts envoyés", () => deps.envoyes(userId, projectId));
  if (!envoyes) return rp;
  const reels = await essayer("Reels de L'édito", async () => (await deps.reelsEdito?.(userId)) ?? new Set<string>());
  if (!reels) return rp;
  const tri = trierEnvoyes(lus, envoyes, { debut, fin }, maintenant);
  lus = tri.externes.map((p) => (reels.has(`${p.id}:${p.reseau}`) || (p.uuid && reels.has(`uuid:${p.uuid}`)) ? { ...p, essaiNews: true } : p));
  for (const { id, ref } of tri.references) await essayer(`référence ${id}`, () => deps.majEnvoye(userId, id, { metricoolRef: ref }));
  for (const { id, le } of tri.publies) {
    const patch = { postStatus: "posted", status: "published", contentStatus: "published", publishedAt: new Date(le), lastError: null };
    if (await essayer(`publié ${id}`, () => deps.majEnvoye(userId, id, patch).then(() => true))) rp.envoyes.publies++;
  }
  const echec = async (id: number, message: string) => {
    if (!(await essayer(`échec ${id}`, () => deps.majEnvoye(userId, id, { postStatus: "failed", lastError: message }).then(() => true)))) return false;
    await essayer(`tâche ${id}`, () => deps.signalerEnvoye(userId, id, message));
    return true;
  };
  for (const { id, message } of tri.erreurs) if (await echec(id, message)) rp.envoyes.erreurs++;
  for (const id of tri.disparus) if (await echec(id, MESSAGE_DISPARU)) rp.envoyes.disparus++;
  if (tri.disparusSuspendus) {
    rp.envoyes.disparusSuspendus = tri.disparusSuspendus;
    console.warn(`[metricool/suivi] projet ${projectId} : ${tri.disparusSuspendus} posts envoyés par Naya disparus d'un coup, rien de marqué ce tour (lecture tronquée ?)`);
  }

  // 2. État en base. Une lecture de base en échec → rien n'est écrit.
  const refs = Array.from(new Set(lus.map((p) => `${p.id}:${p.reseau}`)));
  const lignes = await essayer("lignes externes", () => deps.lignesExternes(userId, projectId, debut, fin, refs));
  if (!lignes) return rp;
  const existantes = daterLignes(lignes, lus);
  const remplaces = Array.from(new Set(existantes.map((l) => l.remplaceContentId).filter((id): id is number => id != null)));
  const naya = await essayer("posts remplacés", () => deps.etatNaya(userId, remplaces));
  if (!naya) return rp;
  rp.lu = true;
  const plan = planifierSynchro(existantes, lus, maintenant, fin, naya);
  // Garde-fou : trop de lignes « disparues » d'un coup (pagination ou plafond Metricool ?) → ni
  // corbeille ni restauration pour ce projet ce tour-ci ; insertions, mises à jour et essais restent.
  const disparues = new Set(plan.corbeille);
  const corbeilleSuspendue = plan.corbeille.length > CORBEILLE_MAX_PAR_TOUR;
  if (corbeilleSuspendue) {
    rp.corbeilleSuspendue = plan.corbeille.length;
    console.warn(`[metricool/suivi] projet ${projectId} : ${plan.corbeille.length} posts disparus de Metricool d'un coup, corbeille suspendue ce tour (lecture tronquée ?)`);
  }

  // 3. Insertions, dans l'ordre du plan (une source avant ses déclinaisons).
  const idParRef = new Map(existantes.map((l) => [l.metricoolRef, l.id]));
  const inseres: Array<{ id: number; ref: string; post: PostPlanifieMc }> = [];
  for (const { ref, post, sourceRef } of plan.inserer) {
    const sourceId = sourceRef == null ? null
      : idParRef.get(sourceRef) ?? (await essayer("source", () => deps.idDeRef(userId, sourceRef))) ?? null;
    const id = await essayer(`insertion ${ref}`, () => deps.inserer(ligneDePost(userId, projectId, post, ref, sourceId)));
    if (id === undefined) continue;
    if (id === null) {
      rp.dejaLa++;
      const deja = await essayer("référence existante", () => deps.idDeRef(userId, ref));
      if (deja != null) idParRef.set(ref, deja);
      continue;
    }
    idParRef.set(ref, id);
    inseres.push({ id, ref, post });
    rp.inseres++;
  }

  for (const { id, post } of plan.mettreAJour) {
    if ((await essayer(`mise à jour ${id}`, () => deps.mettreAJour(userId, id, majDePost(post)).then(() => true)))) rp.misAJour++;
  }

  // 4. Disparus : la ligne externe d'abord ; le post Naya ne revient que si elle est bien partie.
  const parties = new Set<number>();
  for (const id of corbeilleSuspendue ? [] : plan.corbeille) {
    if (await essayer(`corbeille ${id}`, () => deps.corbeille(id, userId))) { parties.add(id); rp.corbeille++; }
  }
  for (const nayaId of corbeilleSuspendue ? [] : plan.restaurer) {
    const l = existantes.find((x) => x.remplaceContentId === nayaId && parties.has(x.id));
    if (!l || !(await essayer(`restauration ${nayaId}`, () => deps.restaurer(nayaId, userId)))) continue;
    rp.restaures++;
    await essayer("message", () => deps.message(userId, `Ton post de ${jourSemaine(l.scheduledFor)} a disparu de Metricool : j'ai remis le mien dans ton planning. Il ne partira pas tout seul : reprogramme-le si tu veux qu'il sorte.`,
      lienAtelier(naya.get(nayaId)?.scheduledFor ?? l.scheduledFor, nayaId)));
  }

  // 5. Revenus : la ligne externe d'abord ; le post Naya ne repart que si elle est bien revenue.
  const revenues = new Set<number>();
  for (const id of corbeilleSuspendue ? [] : plan.revenir) {
    if (await essayer(`retour ${id}`, () => deps.restaurer(id, userId))) { revenues.add(id); rp.revenus++; }
  }
  for (const nayaId of plan.recorbeille) {
    const l = existantes.find((x) => x.remplaceContentId === nayaId && revenues.has(x.id));
    if (!l || !(await essayer(`recorbeille ${nayaId}`, () => deps.corbeille(nayaId, userId)))) continue;
    rp.recorbeille++;
    await essayer("message", () => deps.message(userId, `Ton post de ${jourSemaine(l.scheduledFor)} est revenu dans Metricool : j'ai retiré le mien.`,
      lienAtelier(l.scheduledFor, l.id)));
  }

  // 6. Reels d'essai : le nombre par jour, réécrit sur toute la fenêtre lue.
  rp.essais = plan.essais;
  await essayer("Reels d'essai", () => deps.ecrireEssais(userId, projectId, jourParis(debut), jourParis(fin), plan.essais));

  // 7. Rapprochement : les posts insérés à l'instant, plus les lignes encore jamais rapprochées
  // (vivantes) — un tour où les posts Naya n'ont pas pu être lus se rattrape ainsi. Seulement les
  // posts à venir (un post d'hier, même tout juste inséré, ne remplace rien). Jamais un Reel
  // d'essai (jamais inséré), ni une ligne disparue de la lecture (corbeille faite ou suspendue).
  // Un post externe n'est jugé qu'une fois : le verdict est réservé (« en_jugement ») avant le
  // juge, puis le verdict pose son état final.
  const aVenir = (iso: string) => new Date(iso).getTime() >= maintenant.getTime();
  const luParRef = new Map(lus.map((p) => [`${p.id}:${p.reseau}`, p]));
  const aJuger: AJuger[] = inseres.filter(({ post }) => aVenir(post.prevuLe)).map(({ id, ref, post }) => ({ id, ref, post }));
  for (const l of existantes) {
    if (l.rapprochement != null || l.supprimeLe != null || disparues.has(l.id)) continue;
    const lu = luParRef.get(l.metricoolRef);
    if (lu?.essaiNews) continue;
    const post = lu ?? { reseau: l.metricoolRef.slice(l.metricoolRef.lastIndexOf(":") + 1), prevuLe: l.scheduledFor, texte: l.texte, typeLinkedin: null };
    if (!aVenir(post.prevuLe)) continue;
    aJuger.push({ id: l.id, ref: l.metricoolRef, post });
  }
  if (aJuger.length > 0) {
    const posts = await essayer("posts Naya", () =>
      deps.postsNaya(userId, projectId, new Date(debut.getTime() - ECART_RAPPROCHEMENT_MS), new Date(fin.getTime() + ECART_RAPPROCHEMENT_MS)));
    if (posts) await rapprocher(deps, userId, projectId, aJuger, posts, rp, essayer);
  }
  return rp;
}

/** Le geste du remplacement (corbeille, marque, message), borné à l'utilisatrice : le tour et la confirmation dans l'atelier. */
export function depsRemplacementDe(deps: Pick<DepsSuivi, "corbeille" | "poser" | "message">, userId: string): DepsRemplacement {
  return {
    corbeille: (id, u) => deps.corbeille(id, u),
    poser: (idExterne, patch) => deps.poser(userId, idExterne, patch),
    message: (u, texte, lien) => deps.message(u, texte, lien),
  };
}

/** Un post externe à rapprocher : sa ligne, sa référence, et ce qu'on en sait (lu ou en base). */
type AJuger = { id: number; ref: string; post: Pick<PostPlanifieMc, "reseau" | "prevuLe" | "texte" | "typeLinkedin"> };

async function rapprocher(
  deps: DepsSuivi, userId: string, projectId: number, aJuger: AJuger[],
  posts: PostNaya[], rp: RapportProjet, essayer: <T>(quoi: string, f: () => Promise<T>) => Promise<T | undefined>,
): Promise<void> {
  const depsRemplacement = depsRemplacementDe(deps, userId);
  // Doutes du tour : un seul message pour le projet (l'IA indisponible n'inonde pas Jeanne).
  const doutes: Array<{ id: number; prevuLe: string }> = [];
  for (const { id, ref, post } of aJuger) {
    // Verrou en base, valable entre processus (serveur et tour manuel) : un seul tour juge une ligne.
    if (!(await essayer(`réservation ${id}`, () => deps.reclamer(id, userId)))) continue;
    const cands = candidats({ projectId, reseau: post.reseau, prevuLe: post.prevuLe, typeLinkedin: post.typeLinkedin }, posts);
    const verdict = await juger({ texte: post.texte }, cands, (prompt) => deps.ia(prompt, userId, projectId));
    if ("aucun" in verdict) {
      if (await essayer(`rapprochement ${id}`, () => deps.poser(userId, id, { rapprochement: "aucun" }).then(() => true))) rp.rapprochements.aucun++;
    } else if ("aConfirmer" in verdict) {
      if (!(await essayer(`rapprochement ${id}`, () => deps.poser(userId, id, { rapprochement: "a_confirmer" }).then(() => true)))) continue;
      rp.rapprochements.a_confirmer++;
      doutes.push({ id, prevuLe: post.prevuLe });
    } else {
      const remplace = cands.find((c) => c.id === verdict.remplace)!;
      // Déjà réservée (« en_jugement ») : pas de marque préalable ; corbeille refusée → à confirmer.
      const fait = await appliquer(userId, { id, jourLibelle: jourSemaine(post.prevuLe) }, remplace, depsRemplacement, { dejaReclame: true });
      if (!fait) { rp.rapprochements.a_confirmer++; continue; }
      rp.rapprochements.fait++;
      remplace.supprimeLe = new Date().toISOString(); // plus candidat pour la suite du tour
      await essayer("apprentissage", () => deps.apprendre(userId, projectId, { texte: remplace.texte }, { texte: post.texte, ref }));
    }
  }
  if (doutes.length === 1) {
    const [d] = doutes;
    await essayer("message", () => deps.message(userId,
      `Ton post de ${jourSemaine(d.prevuLe)} remplace-t-il un des miens ? Dis-le-moi sur sa carte.`, lienAtelier(d.prevuLe, d.id)));
  } else if (doutes.length > 1) {
    // Lien vers la semaine du premier doute.
    const premier = doutes.reduce((a, b) => (new Date(b.prevuLe).getTime() < new Date(a.prevuLe).getTime() ? b : a));
    await essayer("message", () => deps.message(userId,
      `${doutes.length} posts : remplacent-ils un des miens ? Dis-le-moi sur leurs cartes.`, `/atelier?semaine=${lundiDe(jourParis(new Date(premier.prevuLe)))}`));
  }
}

// Verrou du processus : un seul tour à la fois (tic horaire, premier passage, tour manuel).
let tourEnCours = false;

/** Un tour, pour toutes les utilisatrices de l'interrupteur, ou seulement celles données. */
export async function executerTour(deps: DepsSuivi, maintenant: Date = new Date(), seulement?: string[]): Promise<RapportTour> {
  const rapport: RapportTour = { le: maintenant.toISOString(), verrouille: false, utilisatrices: [] };
  if (tourEnCours) {
    rapport.verrouille = true;
    return rapport;
  }
  tourEnCours = true;
  try {
    for (const userId of seulement ?? deps.utilisateurs()) {
      const ru: RapportTour["utilisatrices"][number] = { userId, ignoree: null, projets: [] };
      rapport.utilisatrices.push(ru);
      if (!deps.actif(userId)) { ru.ignoree = "interrupteur"; continue; }
      let cx: ConnexionMarquesMc | null = null;
      try {
        cx = await deps.connexion(userId);
      } catch (e: any) {
        console.error(`[metricool/suivi] connexion (${userId}) :`, e?.message ?? e);
      }
      if (!cx) { ru.ignoree = "connexion"; continue; }
      for (const [projectId, marques] of Array.from(marquesParProjet(cx.marques))) {
        try {
          ru.projets.push(await suivreProjet(deps, userId, cx, projectId, marques, maintenant));
        } catch (e: any) {
          console.error(`[metricool/suivi] projet ${projectId} (${userId}) :`, e?.message ?? e);
        }
      }
    }
  } finally {
    tourEnCours = false;
  }
  return rapport;
}

export async function tourSuiviMetricool(deps: DepsSuivi, maintenant: Date = new Date()): Promise<void> {
  const r = await executerTour(deps, maintenant);
  if (r.verrouille) return console.log("[metricool/suivi] un tour est déjà en cours : passage sauté");
  for (const u of r.utilisatrices) for (const p of u.projets) {
    if (p.refus) console.warn(`[metricool/suivi] projet ${p.projectId} non lu (${p.refus}) : rien n'a changé`);
    else console.log(`[metricool/suivi] projet ${p.projectId} : ${p.inseres} nouveau(x), ${p.misAJour} mis à jour, ${p.corbeille} à la corbeille${p.corbeilleSuspendue ? ` (corbeille suspendue : ${p.corbeilleSuspendue})` : ""}, ${p.restaures} restauré(s), ${p.revenus} revenu(s) ; rapprochements ${JSON.stringify(p.rapprochements)} ; envoyés par Naya ${JSON.stringify(p.envoyes)}${p.erreurs ? `, ${p.erreurs} erreur(s)` : ""}`);
  }
}

/** Premier tour de la mise en route, lancé à la main pour une utilisatrice : le rapport à relire. */
export async function lancerTourPour(userId: string): Promise<RapportTour> {
  const { depsSuivi } = await import("./deps");
  return executerTour(depsSuivi, new Date(), [userId]);
}

let dernierTour: Date | null = null;

async function tic(): Promise<void> {
  const maintenant = new Date();
  if (utilisatricesSuiviMetricool().length === 0 || !doitTourner(maintenant, dernierTour)) return;
  dernierTour = maintenant;
  try {
    const { depsSuivi } = await import("./deps");
    await tourSuiviMetricool(depsSuivi, maintenant);
  } catch (e: any) {
    console.error("[metricool/suivi] tour :", e?.message ?? e);
  }
}

export function scheduleSuiviMetricool(): void {
  // Tic de 15 min : jamais une heure du tour sautée par la dérive des minuteurs (doitTourner
  // ne laisse passer qu'un tour par heure).
  setInterval(passage("metricool/suivi", tic), 15 * MIN);
  setTimeout(passage("metricool/suivi", tic), 120_000);
  console.log("[metricool/suivi] suivi des posts Metricool planifié (tic de 15 min, tours à 8 h, 13 h, 19 h Paris ; METRICOOL_SUIVI_USERS)");
}
