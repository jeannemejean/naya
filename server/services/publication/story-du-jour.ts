// Les stories gardent leur journée (shared/stories-du-jour.ts), côté base : une story programmée
// aujourd'hui (Paris) dont l'heure est passée reste due pour le worker et n'est jamais « manquée »
// avant minuit. Après minuit, la marge habituelle (120 min, 3 h en validation client) reprend.
import { sql, type SQL } from "drizzle-orm";
import { content } from "@shared/schema";
import { debutDuJourParis } from "@shared/stories-du-jour";

/** Vrai pour une story dont l'heure tombe aujourd'hui (Paris) ou plus tard. */
export function sqlStoryDuJour(maintenant: Date): SQL {
  return sql`(coalesce(${content.postFormat}, '') = 'story' and ${content.scheduledFor} >= ${debutDuJourParis(maintenant)})`;
}
