// Conditions SQL de garde partagées par « repenser » (repenser-db.ts) et
// `storage.deleteCampaignContentItems` (/regenerate-content). Module sans dépendance vers
// `storage` : l'importer depuis storage.ts ne crée pas de cycle.
import { and, isNull, sql, type SQL } from "drizzle-orm";
import { content, tasks } from "@shared/schema";

/**
 * Les conditions de garde, REDITES dans le DELETE : entre la lecture et la suppression, le
 * publieur (`claimContentForPosting` → `posting`) peut prendre un post, ou une tâche être
 * cochée. Mêmes signaux que `contenuEstPublie` + `estPublieOuEnCours`, insensibles à la
 * casse et aux espaces comme eux, et sûrs face à NULL.
 */
export const STATUTS_POST_GARDES = ["posted", "uploading", "processing", "posting"] as const;

export function contenuSupprimable(): SQL {
  return and(
    isNull(content.publishedAt),
    sql`lower(trim(coalesce(${content.postStatus}, ''))) not in (${sql.join(STATUTS_POST_GARDES.map((v) => sql`${v}`), sql`, `)})`,
    sql`lower(trim(coalesce(${content.contentStatus}, ''))) <> 'published'`,
  )!;
}

/** Une idée brute, jamais touchée : redit en SQL pour qu'un texte écrit entre-temps ne parte jamais (regenerer.ts). */
export function contenuBrut(): SQL {
  return and(
    contenuSupprimable(),
    sql`lower(trim(coalesce(${content.contentStatus}, 'idea'))) in ('', 'idea')`,
    sql`${content.autoPost} is not true`,
    isNull(content.mediaUrl), isNull(content.consigne), isNull(content.script),
  )!;
}

export function tacheSupprimable(): SQL {
  return sql`${tasks.completed} is not true`;
}

/**
 * Le statut d'un post mis à la corbeille. La corbeille le déprogramme : un post programmé y redevient
 * un brouillon, comme quand on annule sa validation. Sinon, restauré, il resterait « validé » sans
 * que personne ne le publie jamais (ni Naya, ni une tâche « Publier »).
 */
export const statutALaCorbeille = () =>
  sql<string>`case when ${content.autoPost} = true and ${content.publishedAt} is null and ${content.contentStatus} = 'ready' then 'draft' else ${content.contentStatus} end`;
