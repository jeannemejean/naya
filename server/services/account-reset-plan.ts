// Plan de remise à zéro d'un compte (« Reset » des Réglages).
//
// Pourquoi ce fichier existe : beaucoup de FK sont en ON DELETE NO ACTION.
// UNE SEULE table enfant oubliée fait échouer TOUT le reset (transaction annulée,
// l'utilisateur voit « Échec de la sauvegarde des paramètres »). C'est déjà arrivé
// deux fois — d'abord à l'ajout de prospection_usage, puis de lead_step_messages.
//
// Le plan ci-dessous décrit, DANS L'ORDRE, ce que fait `storage.resetUserOnboardingState`.
// `findUnsafeReferences` le confronte au graphe de FK réel du schéma Drizzle :
// si quelqu'un ajoute une table qui référence une table supprimée par le reset,
// le test `account-reset-plan.test.ts` échoue avant que la prod ne casse.
//
// ⚠️ Toute modification de `resetUserOnboardingState` doit être reflétée ici.

import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";

export type ResetMode =
  | "delete" // les lignes sont supprimées
  | "detach"; // les lignes sont GARDÉES, seules les colonnes FK listées passent à NULL

export interface ResetStep {
  table: string; // nom SQL de la table
  mode: ResetMode;
  columns?: string[]; // requis pour "detach" : colonnes FK mises à NULL
  note?: string;
}

// Ce que le reset NE touche JAMAIS (décision produit, 2026-07-24) :
//  - users, subscriptions, access_code_redemptions → compte et facturation
//  - social_accounts, google_calendar_tokens       → connexions (pas de OAuth à refaire) —
//    sauf les comptes rattachés à un projet client, qui partent avec lui (mode agence)
//  - user_preferences                              → réglages (seul active_project_id est détaché)
//  - ai_invocations                                → corpus propriétaire Naya (FK en SET NULL)

/** Ordre exact des opérations de `storage.resetUserOnboardingState`. */
export const ACCOUNT_RESET_PLAN: ResetStep[] = [
  // ── Phase 1 : libérer les FK des enregistrements qu'on GARDE ────────────────
  {
    table: "user_preferences",
    mode: "detach",
    columns: ["active_project_id"],
    note: "les réglages sont conservés",
  },

  // ── Phase 2 : mémoire, captures et contenus transverses ─────────────────────
  // behavioral_signals et business_memory pointent sur quick_capture_entries,
  // qui pointe elle-même sur tasks et projects → tout part en premier.
  { table: "behavioral_signals", mode: "delete" },
  { table: "business_memory", mode: "delete" },
  { table: "quick_capture_entries", mode: "delete" },
  { table: "companion_conversations", mode: "delete" },
  { table: "saved_articles", mode: "delete" },
  { table: "metrics", mode: "delete" },
  { table: "weekends", mode: "delete", note: "week-ends décidés le vendredi (choix, prénom, réponses)" },
  { table: "day_availability", mode: "delete" },
  { table: "evenements_agenda_faits", mode: "delete", note: "Google Agenda lui-même n'est pas touché" },
  { table: "livrables", mode: "delete", note: "⚠️ les objets R2 (médias et fichiers privés) ne sont pas supprimés" },
  { table: "reels_edito", mode: "delete", note: "Reels de L'édito (media_id)" },
  { table: "media_library", mode: "delete", note: "⚠️ les fichiers R2 eux-mêmes ne sont pas supprimés" },
  { table: "prospection_usage", mode: "delete", note: "remet aussi le compteur LinkedIn hebdo à zéro" },

  // ── Phase 3 : enfants de tasks, puis tasks ──────────────────────────────────
  { table: "companion_pending_messages", mode: "delete" },
  { table: "task_workspace_entries", mode: "delete" },
  { table: "task_feedback", mode: "delete" },
  { table: "task_schedule_events", mode: "delete" },
  { table: "tasks", mode: "delete", note: "task_dependencies suit en ON DELETE CASCADE" },

  // ── Phase 4 : enfants de leads, puis leads ──────────────────────────────────
  { table: "lead_step_messages", mode: "delete", note: "cache de messages sur-mesure" },
  { table: "outreach_step_sends", mode: "delete", note: "réservations d'envoi (garde d'idempotence)" },
  { table: "linkedin_send_attempts", mode: "delete", note: "journal des tentatives (garde de risque LinkedIn)" },
  { table: "inbox_messages", mode: "delete", note: "messages de la boîte de réponses (enfants de inbox_conversations)" },
  { table: "inbox_conversations", mode: "delete", note: "boîte de réponses (FK leads)" },
  { table: "lead_sequence_state", mode: "delete" },
  { table: "outreach_messages", mode: "delete" },
  { table: "leads", mode: "delete" },

  // ── Phase 5 : content, séquences, puis campagnes ────────────────────────────
  // content_reception.content_id est en ON DELETE CASCADE (géré par Postgres), mais
  // content_reception.project_id ne l'est pas → doit être explicitement traitée avant
  // la suppression de projects (Phase 10).
  { table: "content_reception", mode: "delete" },
  { table: "content", mode: "delete" },
  { table: "campaigns", mode: "delete" },
  { table: "campaign_sequence_steps", mode: "delete" },
  { table: "prospection_campaigns", mode: "delete" },

  // ── Phase 6 : jalons ────────────────────────────────────────────────────────
  { table: "milestone_conditions", mode: "delete" },
  { table: "project_milestones", mode: "delete" },
  { table: "milestone_triggers", mode: "delete" },

  // ── Phase 7 : listes de tâches ──────────────────────────────────────────────
  { table: "task_list_items", mode: "delete" },
  { table: "task_lists", mode: "delete" },

  // ── Phase 8 : personas ──────────────────────────────────────────────────────
  { table: "persona_strategy_mapping", mode: "delete" },
  { table: "persona_analysis_results", mode: "delete" },
  { table: "target_personas", mode: "delete" },

  // ── Phase 9 : autres enfants de projects ────────────────────────────────────
  { table: "project_goals", mode: "delete" },
  { table: "project_strategy_profiles", mode: "delete" },
  { table: "clients", mode: "delete" },
  // Les tâches (phase 3) sont déjà supprimées : les rituels peuvent partir.
  { table: "recurring_rituals", mode: "delete" },
  // competitor_reception.competitor_id est en ON DELETE CASCADE : géré par Postgres.
  { table: "competitors", mode: "delete" },
  { table: "strategy_reports", mode: "delete" },
  { table: "brand_dna", mode: "delete" },
  { table: "memory_entries", mode: "delete" },
  // conversion_attributions.conversion_id est en ON DELETE CASCADE (géré par Postgres),
  // mais brand_conversions.project_id ne l'est pas → doit être explicitement traitée
  // avant la suppression de projects (Phase 10).
  { table: "brand_conversions", mode: "delete" },
  { table: "project_proofs", mode: "delete", note: "bibliothèque de preuves" },
  { table: "prospection_message_feedback", mode: "delete", note: "apprentissage de rédaction" },
  { table: "prospection_learned_rules", mode: "delete", note: "règles apprises" },
  { table: "routine_runs", mode: "delete", note: "journal des routines" },
  { table: "routines", mode: "delete", note: "routines planifiées (sourcing…)" },
  { table: "veille_constats", mode: "delete", note: "veille : constats" },
  { table: "veille_releves", mode: "delete", note: "veille : relevés" },
  { table: "veille_items", mode: "delete", note: "veille : liste suivie" },
  { table: "fondations", mode: "delete", note: "fondations et plan d'acquisition" },
  { table: "mesures_mensuelles", mode: "delete", note: "mesure : registre mensuel" },
  { table: "connexions_projet", mode: "delete", note: "connexions des projets client" },
  { table: "rapports_client", mode: "delete", note: "rapports client (leurs liens cessent de répondre)" },
  { table: "social_accounts", mode: "delete", note: "SEULEMENT les comptes rattachés à un projet client (project_id non nul)" },

  // ── Phase 10 : projects ──────────────────────────────────────────────────────
  { table: "projects", mode: "delete" },

  // ── Phase 11 : profil opératoire ────────────────────────────────────────────
  { table: "user_operating_profiles", mode: "delete" },
];

export interface UnsafeReference {
  child: string;
  column: string;
  parent: string;
  reason: string;
}

/**
 * Confronte un plan de reset au graphe de FK réel.
 *
 * Une référence est SÛRE si, pour chaque FK enfant → parent supprimé par le plan :
 *  - la FK est en ON DELETE cascade / set null (Postgres s'en charge), OU
 *  - la ligne enfant est supprimée AVANT le parent, OU
 *  - la colonne FK est détachée (mise à NULL) AVANT le parent.
 *
 * Fonction pure : `tables` est injecté par l'appelant (les tables du schéma Drizzle).
 */
export function findUnsafeReferences(tables: PgTable[], plan: ResetStep[] = ACCOUNT_RESET_PLAN): UnsafeReference[] {
  const deletedAt = new Map<string, number>();
  const detachedAt = new Map<string, number>(); // clé "table.colonne"

  plan.forEach((step, index) => {
    if (step.mode === "delete") {
      deletedAt.set(step.table, index);
    } else {
      for (const column of step.columns ?? []) {
        detachedAt.set(`${step.table}.${column}`, index);
      }
    }
  });

  const unsafe: UnsafeReference[] = [];

  for (const table of tables) {
    const config = getTableConfig(table);
    const childName = config.name;

    for (const foreignKey of config.foreignKeys) {
      const reference = foreignKey.reference();
      const parentName = getTableConfig(reference.foreignTable as PgTable).name;

      const parentDeletedAt = deletedAt.get(parentName);
      if (parentDeletedAt === undefined) continue; // le parent survit au reset

      const onDelete = (foreignKey as { onDelete?: string }).onDelete;
      if (onDelete === "cascade" || onDelete === "set null") continue; // Postgres gère

      for (const column of reference.columns) {
        const columnName = (column as { name: string }).name;

        const childDeletedAt = deletedAt.get(childName);
        if (childDeletedAt !== undefined && childDeletedAt < parentDeletedAt) continue;

        const columnDetachedAt = detachedAt.get(`${childName}.${columnName}`);
        if (columnDetachedAt !== undefined && columnDetachedAt < parentDeletedAt) continue;

        const reason =
          childDeletedAt === undefined
            ? `« ${childName} » n'est pas traitée par le plan de reset`
            : `« ${childName} » est traitée APRÈS « ${parentName} » (position ${childDeletedAt} > ${parentDeletedAt})`;

        unsafe.push({ child: childName, column: columnName, parent: parentName, reason });
      }
    }
  }

  return unsafe;
}
