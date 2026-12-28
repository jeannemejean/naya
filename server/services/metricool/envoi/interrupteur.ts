// Envoi à Metricool (spec 2026-12-21-metricool-envoi, § 1) : activé par utilisatrice via
// METRICOOL_ENVOI_USERS (ids séparés par des virgules), relue à chaque appel. Vide : rien ne change.
// METRICOOL_ENVOI_BROUILLON_USERS : les envois partent en brouillon (premier vrai envoi).
// METRICOOL_ENVOI_NORMAL_RESEAUX : les réseaux déjà contrôlés, qui partent normalement malgré le mode
// brouillon (« linkedin », oui de Jeanne du 28 déc. 2026). Vide : tous les réseaux restent en brouillon.
// Jamais sans le suivi (METRICOOL_SUIVI_USERS) : c'est lui qui marque le post publié, ou en erreur.
import { sql, type SQL } from "drizzle-orm";
import { utilisatricesSuiviMetricool } from "../suivi/interrupteur";
import { reseauEnvoi } from "./charge";

const liste = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export function utilisatricesEnvoiMetricool(env: NodeJS.ProcessEnv = process.env): string[] {
  const suivi = new Set(utilisatricesSuiviMetricool(env));
  return liste(env.METRICOOL_ENVOI_USERS).filter((u) => suivi.has(u));
}
export function envoiMetricoolActifPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return utilisatricesEnvoiMetricool(env).includes(userId);
}
/** Ce réseau part-il en brouillon ? Un réseau illisible y reste : jamais publié par défaut. */
export function brouillonMetricoolPour(userId: string, plateforme: string | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!liste(env.METRICOOL_ENVOI_BROUILLON_USERS).includes(userId)) return false;
  const reseau = reseauEnvoi(plateforme);
  return !reseau || !liste(env.METRICOOL_ENVOI_NORMAL_RESEAUX).some((r) => reseauEnvoi(r) === reseau);
}

/**
 * Garde SQL du worker OAuth : vrai pour un post d'un projet qui publie par Metricool (son
 * utilisatrice est dans l'interrupteur et le projet est relié à une marque). Ces posts ne
 * partent JAMAIS par le worker : un seul chemin, jamais de double publication. Les colonnes du
 * post sont qualifiées à la main (dans la sous-requête, « user_id » seul serait celle de
 * connexions_metricool).
 */
export function sqlParMetricool(env: NodeJS.ProcessEnv = process.env): SQL {
  const ids = utilisatricesEnvoiMetricool(env);
  if (!ids.length) return sql.raw("false");
  return sql`(${sql.raw(`"content"."user_id"`)} in (${sql.join(ids.map((i) => sql`${i}`), sql.raw(", "))}) and ${sqlProjetRelie()})`;
}

/** Le projet du post est relié à une marque Metricool de son utilisatrice (interrupteur non regardé). */
export function sqlProjetRelie(): SQL {
  return sql.raw(`exists (select 1 from connexions_metricool cm, jsonb_array_elements(coalesce(cm.marques, '[]'::jsonb)) m where cm.user_id = "content"."user_id" and (m->>'projectId') = "content"."project_id"::text)`);
}
