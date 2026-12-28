// L'atelier de contenu dans le planning (spec 2026-10-14-atelier-contenu-design.md).
//
// Avant : chaque post de campagne devenait 3 à 5 tâches éparpillées sur les jours (Rédiger J-2,
// Visuel J-1, Relire J-1, Publier J0) — une douzaine de petites tâches de contenu par semaine.
// Maintenant : UNE session par semaine (« Atelier contenu »), puis une relecture à froid
// (« Valider la semaine »). Seules les étapes qui ne se font pas derrière un écran (tourner,
// monter une vidéo) restent des tâches du post.
//
// Idempotent : relancé à chaque lancement, reprise, redéploiement, remplacement de post ou
// bascule, il ne crée qu'un atelier par semaine. Il en ajuste la durée tant qu'il n'est pas
// fait ; une fois fait, seul un post CRÉÉ APRÈS lui ouvre un petit atelier de rattrapage.
//
// Le passage du matin (fil/suites.ts) couvre aussi les semaines sans campagne, mais plus légèrement :
// un atelier « unique », en une seule tâche (`poserAteliersUniques`).
import {
  requis, joursTravailles, grilleCreneaux, heureDansLaJournee, hhmmToMin, minToHHMM,
  type PlacementDeps, type PostPlacable, type Grille,
} from "../campagne/placement";
import { estEtapeEcran, etapesHorsAtelier, jourDeProduction, jourDuPost, postAProduire } from "../campagne/production";
import {
  DUREE_ATELIER, DUREE_DECLINAISON, PLAFOND_ATELIER, TYPE_ATELIER, TYPE_VALIDATION, decouperAtelier, dureeValidation, etatPost,
  genreDuPost, libelleSemaine, lienAtelier, lundiDe, planAtelier, plusJours,
} from "@shared/atelier";
import { rattacheurDuPassage, type BrouillonTache, type Rattachement } from "../fil/rattachement";

type Tache = Record<string, any>;

const titreAtelier = (lundi: string, partie: number, parties: number) =>
  `Atelier contenu — semaine du ${libelleSemaine(lundi)}${parties > 1 ? ` (${partie}/${parties})` : ""}`;
const titreRattrapage = (lundi: string) => `Atelier contenu — semaine du ${libelleSemaine(lundi)} (rattrapage)`;
// Déplacé dans @shared/atelier (partagé avec le suivi de création du fil) ; réexporté ici.
export { lienAtelier };
const titreValidation = (lundi: string) => `Valider la semaine — ${libelleSemaine(lundi)}`;

const DESCRIPTION_ATELIER =
  "Naya a pré-rédigé les posts de la semaine : relis, corrige, ajoute les visuels et valide. Un post validé part tout seul à son heure.";
const DESCRIPTION_UNIQUE =
  "Les posts de la semaine qui attendent encore : relis, complète, ajoute les visuels et valide.";
const DESCRIPTION_VALIDATION =
  "Dernier regard à froid sur les posts de la semaine avant qu'ils partent.";

/** Posts de la semaine (lundi → dimanche) encore à produire : ni validés, ni publiés, ni passés. */
async function postsDeLaSemaine(deps: PlacementDeps, userId: string, lundi: string, aujourdhui: string) {
  const bruts = await requis(deps, "getPostsEntre")(
    userId, new Date(`${plusJours(lundi, -1)}T00:00:00Z`), new Date(`${plusJours(lundi, 8)}T00:00:00Z`),
  );
  return (bruts as PostPlacable[]).filter((p) =>
    typeof p?.id === "number" && postAProduire(p, aujourdhui) && lundiDe(jourDuPost(p.scheduledFor!)) === lundi);
}

const lireTachesLiees = async (deps: PlacementDeps, userId: string, ids: number[]): Promise<Tache[]> =>
  ids.length && deps.getTasksForContents ? requis(deps, "getTasksForContents")(userId, ids) : [];

/** Posts qui suivent encore l'ancien parcours : une étape d'écran non faite et non archivée. */
const anciensParcours = (liees: Tache[]) =>
  new Set(liees.filter((t) => !t.completed && !t.archivedAt && estEtapeEcran(t.title)).map((t) => t.contentId as number));

interface Contexte {
  deps: PlacementDeps; userId: string; aujourdhui: string; controleCreneaux: boolean;
  grille: Grille; isWorkDay: (d: string) => boolean;
  /** Fil conducteur : objectif et étape d'une tâche, `{}` hors interrupteur (carte chargée une fois par passage). */
  rattacher: (b: BrouillonTache) => Promise<Partial<Rattachement>>;
}

/** Le projet des posts de l'atelier s'ils en partagent un seul, sinon null (l'atelier couvre la semaine). */
const projetCommun = (posts: PostPlacable[]): number | null => {
  const ids = new Set(posts.map((p) => p.projectId ?? null));
  return ids.size === 1 ? Array.from(ids)[0] : null;
};

/** Jour réellement pris : le jour prévu s'il a la place, sinon un autre jour travaillé dans [aujourdhui, échéance]. */
function jourAvecPlace(ctx: Contexte, jour: string, echeance: string, duree: number): string {
  if (ctx.grille.aDeLaPlace(jour, duree)) return jour;
  for (let d = plusJours(jour, 1); d <= echeance; d = plusJours(d, 1)) if (ctx.isWorkDay(d) && ctx.grille.aDeLaPlace(d, duree)) return d;
  for (let d = plusJours(jour, -1); d >= ctx.aujourdhui; d = plusJours(d, -1)) if (ctx.isWorkDay(d) && ctx.grille.aDeLaPlace(d, duree)) return d;
  return jour;
}

async function creer(ctx: Contexte, t: { titre: string; description: string; taskType: string; jour: string; echeance: string; duree: number; energie: string; actionData: Record<string, unknown>; projetPosts: number | null }) {
  const jour = jourAvecPlace(ctx, t.jour, t.echeance, t.duree);
  const heure = await heureDansLaJournee(ctx.deps, ctx.grille, ctx.userId, jour, t.duree, ctx.controleCreneaux);
  // Le projet ne sert qu'au rattachement : la tâche d'atelier reste sans projet, comme avant.
  const rattachement = await ctx.rattacher({ projectId: t.projetPosts, type: "content", taskType: t.taskType });
  return requis(ctx.deps, "createTask")({
    userId: ctx.userId,
    title: t.titre,
    description: t.description,
    type: "content",
    category: "engagement",
    priority: 2,
    estimatedDuration: t.duree,
    taskEnergyType: t.energie,
    canBeFragmented: false,
    source: "campaign",
    taskType: t.taskType,
    // `lien` : la tâche ouvre l'atelier de sa semaine (voir client/src/lib/lien-tache.ts).
    actionData: { ...t.actionData, lien: lienAtelier(String(t.actionData.semaine)) },
    scheduledDate: jour,
    scheduledTime: heure,
    scheduledEndTime: heure ? minToHHMM(hhmmToMin(heure) + t.duree) : null,
    completed: false,
    ...rattachement,
  });
}

/** Met une tâche existante à la bonne durée / au bon titre ; n'écrit que ce qui change. */
async function ajuster(ctx: Contexte, t: Tache, voulu: { duree: number; titre?: string; actionData: Record<string, unknown>; jour?: string | null }): Promise<boolean> {
  const patch: Record<string, unknown> = {};
  // Un autre jour : sans heure (celle d'un autre jour peut tomber sur autre chose), le re-tassage en donne une.
  const deplacer = !!voulu.jour && voulu.jour !== t.scheduledDate;
  if (deplacer) { patch.scheduledDate = voulu.jour; patch.scheduledTime = null; patch.scheduledEndTime = null; }
  if ((t.estimatedDuration ?? 0) !== voulu.duree) {
    patch.estimatedDuration = voulu.duree;
    if (!deplacer && t.scheduledTime && /^\d{2}:\d{2}$/.test(t.scheduledTime)) patch.scheduledEndTime = minToHHMM(hhmmToMin(t.scheduledTime) + voulu.duree);
  }
  if (voulu.titre && t.title !== voulu.titre) patch.title = voulu.titre;
  const ad = { ...(t.actionData ?? {}), ...voulu.actionData };
  if (typeof ad.semaine === "string") ad.lien = lienAtelier(ad.semaine);
  if (JSON.stringify(ad) !== JSON.stringify(t.actionData ?? {})) patch.actionData = ad;
  if (Object.keys(patch).length === 0) return false;
  await requis(ctx.deps, "updateTask")(t.id, patch);
  return true;
}

/**
 * Un post qui ouvre un atelier à lui seul : de campagne, proposé pour la présence, ou l'article de
 * la semaine (chantier D, relecture rattrapée comme les autres).
 */
export function ouvreUnAtelier(p: Pick<PostPlacable, "campaignId" | "origine" | "salonId">): boolean {
  return p.campaignId != null || p.salonId != null || p.origine === "presence" || p.origine === "article";
}

/** Relire un article de 1 200 à 2 000 mots prend plus qu'une déclinaison. */
export const DUREE_ARTICLE = 20;

export function dureeAtelierDuPost(p: PostPlacable): number {
  if ((p as any).origine === "article") return DUREE_ARTICLE;
  return (p as any).sourceId != null ? DUREE_DECLINAISON : DUREE_ATELIER[genreDuPost(p)];
}

/** Les posts de la semaine qui restent à faire (du plus proche au plus lointain) et ses tâches d'atelier. */
async function lireSemaine({ deps, userId, aujourdhui }: Contexte, lundi: string) {
  const posts = await postsDeLaSemaine(deps, userId, lundi, aujourdhui);
  const anciens = anciensParcours(await lireTachesLiees(deps, userId, posts.map((p) => p.id)));
  const aFaire = posts
    .filter((p) => !anciens.has(p.id) && ["a_rediger", "brouillon"].includes(etatPost(p as any)))
    .sort((a, b) => new Date(a.scheduledFor!).getTime() - new Date(b.scheduledFor!).getTime());
  const existants = (await requis(deps, "getTachesAtelier")(userId, lundi)) as Tache[];
  const ateliers = existants.filter((t) => t.taskType === TYPE_ATELIER).sort((a, b) => (a.actionData?.partie ?? 0) - (b.actionData?.partie ?? 0));
  return { aFaire, ateliers, validations: existants.filter((t) => t.taskType === TYPE_VALIDATION) };
}

/** Les posts créés après la fin de l'atelier (tous faits) : eux seuls ouvrent un rattrapage. */
function postsApresAtelier(aFaire: PostPlacable[], ateliers: Tache[]): PostPlacable[] {
  const fin = Math.max(...ateliers.map((t) => (t.completedAt ? new Date(t.completedAt).getTime() : 0)));
  return aFaire.filter((p: any) => p.createdAt && new Date(p.createdAt).getTime() > fin);
}

const totalMinutes = (posts: PostPlacable[]) => posts.reduce((somme, p) => somme + dureeAtelierDuPost(p), 0);

/**
 * Pose (ou ajuste) l'atelier d'une semaine. Renvoie le nombre de tâches créées et le jour de
 * la première partie d'atelier non faite (plancher des étapes vidéo), ou null.
 */
async function assurerAtelierSemaine(ctx: Contexte, lundi: string): Promise<{ creees: number; jourAtelier: string | null }> {
  const { deps, aujourdhui } = ctx;
  const { aFaire, ateliers, validations } = await lireSemaine(ctx, lundi);
  const premierNonFait = ateliers.find((t) => !t.completed)?.scheduledDate ?? null;

  // Un post manuel ne crée pas d'atelier à lui seul (spec : arbitrage) ; il compte dans un atelier qui existe.
  // Un post proposé par Naya pour la présence (fil/presence.ts) en ouvre un, comme un post de campagne.
  if (aFaire.length === 0 || (ateliers.length === 0 && !aFaire.some(ouvreUnAtelier))) {
    return { creees: 0, jourAtelier: premierNonFait };
  }

  const duree = dureeAtelierDuPost;
  const projetPosts = projetCommun(aFaire);
  const plan = planAtelier({
    joursPosts: aFaire.map((p) => jourDuPost(p.scheduledFor!)), durees: aFaire.map(duree), aujourdhui, estTravaille: ctx.isWorkDay,
  });
  const echeance = plan.echeance;
  let creees = 0;

  // 1. Aucun atelier : on pose le plan.
  if (ateliers.length === 0) {
    const n = plan.parties.length;
    for (let i = 0; i < n; i++) {
      await creer(ctx, {
        titre: titreAtelier(lundi, i + 1, n), description: DESCRIPTION_ATELIER, taskType: TYPE_ATELIER,
        jour: plan.parties[i].jour, echeance, duree: plan.parties[i].duree, energie: "creative",
        actionData: { semaine: lundi, partie: i + 1, parties: n, echeance }, projetPosts,
      });
      creees++;
    }
    if (plan.validation) {
      await creer(ctx, {
        titre: titreValidation(lundi), description: DESCRIPTION_VALIDATION, taskType: TYPE_VALIDATION,
        jour: plan.validation.jour, echeance, duree: plan.validation.duree, energie: "execution",
        actionData: { semaine: lundi, echeance }, projetPosts,
      });
      creees++;
    }
    return { creees, jourAtelier: plan.parties[0]?.jour ?? null };
  }

  const nonFaits = ateliers.filter((t) => !t.completed);

  // 2. Un atelier reste à faire : il absorbe les posts de la semaine. Ses parties non faites
  //    prennent les durées recalculées ; celles en trop sont archivées (jamais supprimées),
  //    celles qui manquent sont ajoutées après la dernière.
  if (nonFaits.length > 0) {
    // Un atelier unique (passage du matin) reste une seule tâche, même si une campagne arrive dans sa semaine.
    const unique = nonFaits.some((t) => t.actionData?.unique);
    const durees = unique ? [Math.min(totalMinutes(aFaire), PLAFOND_ATELIER)] : decouperAtelier(aFaire.map(duree));
    const faits = ateliers.length - nonFaits.length;
    const total = faits + durees.length;
    for (let i = 0; i < nonFaits.length; i++) {
      const t = nonFaits[i];
      if (i >= durees.length) {
        await requis(deps, "updateTask")(t.id, { archivedAt: new Date() });
        continue;
      }
      const rattrapage = !!t.actionData?.rattrapage;
      // L'échéance a pu avancer (post ajouté plus tôt dans la semaine) : la partie revient avant.
      const jour = t.scheduledDate && t.scheduledDate > echeance ? plan.parties[Math.min(i, plan.parties.length - 1)]?.jour ?? echeance : null;
      await ajuster(ctx, t, {
        jour,
        duree: durees[i],
        titre: rattrapage ? undefined : titreAtelier(lundi, faits + i + 1, total),
        actionData: rattrapage ? { echeance } : { partie: faits + i + 1, parties: total, echeance },
      });
    }
    let jour = nonFaits[nonFaits.length - 1].scheduledDate ?? plan.parties[0]?.jour ?? aujourdhui;
    if (jour > echeance) jour = echeance;
    for (let i = nonFaits.length; i < durees.length; i++) {
      for (let x = plusJours(jour, 1); x <= echeance; x = plusJours(x, 1)) if (ctx.isWorkDay(x)) { jour = x; break; }
      await creer(ctx, {
        titre: titreAtelier(lundi, faits + i + 1, total), description: DESCRIPTION_ATELIER, taskType: TYPE_ATELIER,
        jour, echeance, duree: durees[i], energie: "creative", actionData: { semaine: lundi, partie: faits + i + 1, parties: total, echeance }, projetPosts,
      });
      creees++;
    }
    for (const v of validations.filter((x) => !x.completed)) {
      const jour = v.scheduledDate && v.scheduledDate > echeance ? plan.validation?.jour ?? echeance : null;
      await ajuster(ctx, v, { jour, duree: dureeValidation(aFaire.length), actionData: { echeance } });
    }
    return { creees, jourAtelier: premierNonFait };
  }

  // 3. Tout l'atelier est fait : seuls les posts créés APRÈS lui ouvrent un rattrapage.
  const nouveaux = postsApresAtelier(aFaire, ateliers);
  if (nouveaux.length === 0) return { creees: 0, jourAtelier: null };
  const planR = planAtelier({
    joursPosts: nouveaux.map((p) => jourDuPost(p.scheduledFor!)), durees: nouveaux.map(duree), aujourdhui, estTravaille: ctx.isWorkDay,
  });
  await creer(ctx, {
    titre: titreRattrapage(lundi), description: DESCRIPTION_ATELIER, taskType: TYPE_ATELIER,
    jour: planR.parties[0].jour, echeance: planR.echeance, duree: totalMinutes(nouveaux), energie: "creative",
    actionData: { semaine: lundi, partie: ateliers.length + 1, parties: ateliers.length + 1, echeance: planR.echeance, rattrapage: true },
    projetPosts: projetCommun(nouveaux),
  });
  return { creees: 1, jourAtelier: planR.parties[0].jour };
}

/**
 * Crée une tâche si elle ne l'a pas déjà été, et en garde la trace. `moment` : une création depuis
 * cet instant suffit. Rend false si rien n'est créé. Une création en échec ne laisse pas de trace.
 */
export type UneFois = (semaine: string, moment: Date, creer: () => Promise<void>) => Promise<boolean>;

/**
 * L'atelier « unique » d'une semaine : UNE tâche de 90 min au plus, sans validation à part, sans
 * « Tourner » ni « Monter ». Un atelier encore ouvert suffit ; un atelier fait n'est complété que
 * pour les posts créés après lui.
 */
async function assurerAtelierUnique(ctx: Contexte, lundi: string, apres: Date, uneFois: UneFois): Promise<number> {
  const { aFaire, ateliers } = await lireSemaine(ctx, lundi);
  if (ateliers.some((t) => !t.completed)) return 0;
  const rattrapage = ateliers.length > 0;
  const posts = (rattrapage ? postsApresAtelier(aFaire, ateliers) : aFaire)
    .filter((p) => new Date(p.scheduledFor!).getTime() > apres.getTime());
  if (posts.length === 0) return 0;

  const duree = Math.min(totalMinutes(posts), PLAFOND_ATELIER);
  const plan = planAtelier({
    joursPosts: posts.map((p) => jourDuPost(p.scheduledFor!)), durees: [duree], aujourdhui: ctx.aujourdhui, estTravaille: ctx.isWorkDay,
  });
  const partie = ateliers.length + 1;
  // Archivé ou supprimé, l'atelier ne revient pas : une seule création par semaine. Un rattrapage ne
  // revient que pour un post créé après le précédent.
  const moment = new Date(rattrapage ? Math.max(...posts.map((p: any) => new Date(p.createdAt).getTime())) : 0);
  const cree = await uneFois(lundi, moment, async () => {
    await creer(ctx, {
      titre: rattrapage ? titreRattrapage(lundi) : titreAtelier(lundi, 1, 1), description: DESCRIPTION_UNIQUE, taskType: TYPE_ATELIER,
      jour: plan.parties[0].jour, echeance: plan.echeance, duree, energie: "creative",
      actionData: { semaine: lundi, partie, parties: partie, echeance: plan.echeance, unique: true, ...(rattrapage ? { rattrapage: true } : {}) },
      projetPosts: projetCommun(posts),
    });
  });
  return cree ? 1 : 0;
}

// Un placement à la fois par utilisatrice : deux placements simultanés (double clic sur
// « lancer », remplacement d'un post pendant le passage du matin) liraient tous deux « pas
// d'atelier » et en créeraient deux. Le serveur tourne en une seule instance (Railway).
const enCours = new Map<string, Promise<unknown>>();

async function chacunSonTour<T>(userId: string, placer: () => Promise<T>): Promise<T> {
  const precedent = enCours.get(userId) ?? Promise.resolve();
  const courant = precedent.catch(() => {}).then(placer);
  enCours.set(userId, courant);
  try {
    return await courant;
  } finally {
    if (enCours.get(userId) === courant) enCours.delete(userId);
  }
}

/** Ce qu'il faut pour placer des tâches entre aujourd'hui et `dernierJour`. */
async function ouvrirContexte(deps: PlacementDeps, userId: string, aujourdhui: string, dernierJour: string, controleCreneaux: boolean): Promise<Contexte> {
  const existantes = await requis(deps, "getTasksInRange")(userId, aujourdhui, dernierJour);
  const { prefs, isWorkDay, demi } = await joursTravailles(deps, userId, aujourdhui, dernierJour);
  return {
    deps, userId, aujourdhui, controleCreneaux, grille: grilleCreneaux(prefs, existantes, demi), isWorkDay,
    rattacher: rattacheurDuPassage(userId),
  };
}

/**
 * Le passage du matin : l'atelier unique de chacune de ces semaines (lundis), posts manuels compris.
 * `apres` : les posts prévus avant cet instant ont déjà leur propre « Valider », ils ne comptent pas.
 */
export function poserAteliersUniques(
  deps: PlacementDeps,
  { userId, semaines, aujourdhui, apres, uneFois }: { userId: string; semaines: string[]; aujourdhui: string; apres: Date; uneFois: UneFois },
): Promise<{ creees: number }> {
  return chacunSonTour(userId, async () => {
    if (semaines.length === 0) return { creees: 0 };
    const lundis = [...semaines].sort();
    const ctx = await ouvrirContexte(deps, userId, aujourdhui, plusJours(lundis[lundis.length - 1], 6), true);
    let creees = 0;
    for (const lundi of lundis) creees += await assurerAtelierUnique(ctx, lundi, apres, uneFois);
    return { creees };
  });
}

/**
 * Production des posts : l'atelier de chaque semaine concernée, puis les étapes qui restent
 * des tâches du post (tourner, monter une vidéo), jamais avant l'atelier.
 */
export async function placerAteliers(
  deps: PlacementDeps,
  args: { userId: string; posts: PostPlacable[]; aujourdhui: string; controleCreneaux?: boolean },
): Promise<{ creees: number }> {
  return chacunSonTour(args.userId, () => placerAteliersSeul(deps, args));
}

async function placerAteliersSeul(
  deps: PlacementDeps,
  { userId, posts, aujourdhui, controleCreneaux = true }: {
    userId: string; posts: PostPlacable[]; aujourdhui: string; controleCreneaux?: boolean;
  },
): Promise<{ creees: number }> {
  const aProduire = posts
    .filter((p) => typeof p?.id === "number" && postAProduire(p, aujourdhui))
    .sort((a, b) => new Date(a.scheduledFor!).getTime() - new Date(b.scheduledFor!).getTime());
  if (aProduire.length === 0) return { creees: 0 };

  const dernierJour = jourDuPost(aProduire[aProduire.length - 1].scheduledFor!);
  const ctx = await ouvrirContexte(deps, userId, aujourdhui, dernierJour, controleCreneaux);

  let creees = 0;
  const jourAtelier = new Map<string, string | null>();
  const semaines = Array.from(new Set(aProduire.map((p) => lundiDe(jourDuPost(p.scheduledFor!))))).sort();
  for (const lundi of semaines) {
    const r = await assurerAtelierSemaine(ctx, lundi);
    creees += r.creees;
    jourAtelier.set(lundi, r.jourAtelier);
  }

  // Étapes hors écran (vidéo) : par post, à rebours de la publication, jamais avant l'atelier.
  const videos = aProduire.filter((p) => etapesHorsAtelier(p).length > 0 && etatPost(p as any) !== "valide");
  const liees = await lireTachesLiees(deps, userId, videos.map((p) => p.id));
  const anciens = anciensParcours(liees);
  for (const post of videos) {
    if (anciens.has(post.id)) continue;
    const jourPost = jourDuPost(post.scheduledFor!);
    const atelier = jourAtelier.get(lundiDe(jourPost));
    let plancher = atelier && atelier > aujourdhui ? atelier : aujourdhui;
    for (const etape of etapesHorsAtelier(post)) {
      const jour = jourDeProduction({ cible: plusJours(jourPost, -etape.joursAvant), jourPost, aujourdhui, estTravaille: ctx.isWorkDay, plancher });
      plancher = jour;
      if (liees.some((t) => t.contentId === post.id && (t.title ?? "").startsWith(`${etape.cle} — `))) continue;
      const heure = await heureDansLaJournee(deps, ctx.grille, userId, jour, etape.duree, controleCreneaux);
      const rattachement = await ctx.rattacher({
        projectId: post.projectId ?? null, contentId: post.id, campaignId: post.campaignId ?? null, type: "content",
      });
      await requis(deps, "createTask")({
        userId,
        projectId: post.projectId ?? undefined,
        campaignId: post.campaignId ?? undefined,
        contentId: post.id,
        title: etape.titre,
        description: etape.description,
        type: "content",
        category: "engagement",
        priority: 2,
        estimatedDuration: etape.duree,
        taskEnergyType: etape.energie,
        source: "campaign",
        scheduledDate: jour,
        scheduledTime: heure,
        scheduledEndTime: heure ? minToHHMM(hhmmToMin(heure) + etape.duree) : null,
        completed: false,
        ...rattachement,
      });
      creees++;
    }
  }
  return { creees };
}
