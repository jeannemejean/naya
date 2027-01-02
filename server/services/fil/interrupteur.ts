// Interrupteur du fil conducteur : activé par utilisatrice via FIL_CONDUCTEUR_USERS (ids séparés
// par des virgules), puis date de mise en route posée une seule fois en base.
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../../db";
import { userPreferences } from "@shared/schema";

/** Vrai si l'utilisatrice figure dans FIL_CONDUCTEUR_USERS. Variable vide ou absente : faux. */
export function filActifPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.FIL_CONDUCTEUR_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return ids.includes(userId);
}

/**
 * Plan à rebours (spec 2026-12-02, lot b) : remplace la proposition d'étapes du fil pour une
 * utilisatrice listée dans PLAN_REBOURS_USERS, et seulement si son fil est actif.
 */
export function planReboursActifPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.PLAN_REBOURS_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return filActifPour(userId, env) && ids.includes(userId);
}

/**
 * Projets et Stratégie (spec 2026-12-27) : une stratégie à la fois par projet, et les écrans qui
 * vont avec. Suppose le fil et le plan à rebours : c'est leur plan qu'elle pose et qu'elle suit.
 */
export function strategiesActivesPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.STRATEGIES_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return planReboursActifPour(userId, env) && ids.includes(userId);
}

/** Suivi des salons (spec 2026-12-28) : un salon annoncé dans la prospection se suit jusqu'aux posts d'après. */
export function salonsActifsPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.SALONS_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return filActifPour(userId, env) && ids.includes(userId);
}

/**
 * Campagnes dans un budget de production (spec 2026-12-04) : posts écrits semaine après semaine,
 * déclinés, au plus N sources par projet. Pour une utilisatrice listée dans CAMPAGNES_BUDGET_USERS
 * dont le fil est actif.
 */
export function budgetProductionActifPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.CAMPAGNES_BUDGET_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return filActifPour(userId, env) && ids.includes(userId);
}

/** Lot 2 des campagnes (spec 2026-12-09) : la semaine suivante s'écrit après lecture de la réception. */
export function lectureCampagnesActivePour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.CAMPAGNES_LECTURE_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return budgetProductionActifPour(userId, env) && ids.includes(userId);
}

/**
 * Tâches « Répondre à » tirées des mails : coupées par défaut (Jeanne, 19 nov. 2026 : « pour
 * l'instant on s'en fout des mails »). Rallumées pour une utilisatrice du fil listée dans
 * FIL_MAILS_USERS.
 */
export function mailsActifsPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.FIL_MAILS_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return filActifPour(userId, env) && ids.includes(userId);
}

/**
 * Pose `filConducteurDepuis` s'il est vide et renvoie la valeur en base. `nouveau` n'est vrai que
 * si CET appel a posé la date (sert à déclencher une proposition unique). La mise à jour est
 * conditionnée à « encore vide » : deux appels concurrents ne se piétinent pas.
 */
export async function miseEnRoute(userId: string, maintenant: Date): Promise<{ depuis: Date; nouveau: boolean }> {
  await db.insert(userPreferences).values({ userId }).onConflictDoNothing();
  const posees = await db.update(userPreferences)
    .set({ filConducteurDepuis: maintenant })
    .where(and(eq(userPreferences.userId, userId), isNull(userPreferences.filConducteurDepuis)))
    .returning({ filConducteurDepuis: userPreferences.filConducteurDepuis });
  if (posees.length > 0) return { depuis: posees[0].filConducteurDepuis ?? maintenant, nouveau: true };
  const [ligne] = await db.select({ filConducteurDepuis: userPreferences.filConducteurDepuis })
    .from(userPreferences).where(eq(userPreferences.userId, userId));
  return { depuis: ligne?.filConducteurDepuis ?? maintenant, nouveau: false };
}

/**
 * Règles de contenu retenues avec accord (spec 2026-12-06, « Naya t'écoute ») : pour une
 * utilisatrice listée dans REGLES_CONTENU_USERS dont le fil est actif.
 */
export function reglesContenuActivesPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.REGLES_CONTENU_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return filActifPour(userId, env) && ids.includes(userId);
}

/**
 * Accueil « ta journée seule » et nouveau look (spec 2026-12-06-accueil-nouveau-look) : pour une
 * utilisatrice listée dans ACCUEIL_V2_USERS dont le fil est actif.
 */
export function accueilV2ActifPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.ACCUEIL_V2_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return filActifPour(userId, env) && ids.includes(userId);
}

/**
 * Atelier v2 : board de production, ce qui marche, tes envies (spec 2026-12-06-atelier-board) :
 * pour une utilisatrice listée dans ATELIER_V2_USERS dont le fil est actif.
 */
export function atelierV2ActifPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.ATELIER_V2_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return filActifPour(userId, env) && ids.includes(userId);
}

/**
 * Communauté (chantier 4, spec 2026-12-06-communaute) : commentaires et messages Instagram triés,
 * réponses simples envoyées seules. Pour une utilisatrice listée dans COMMUNAUTE_USERS dont le
 * fil est actif.
 */
export function communauteActivePour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.COMMUNAUTE_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return filActifPour(userId, env) && ids.includes(userId);
}

/** Style aquarelle (conception du 2 janv. 2027) : suppose l'accueil v2, dont il habille les écrans. */
export function aquarelleActivePour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.AQUARELLE_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return accueilV2ActifPour(userId, env) && ids.includes(userId);
}
