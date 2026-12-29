// Les vraies dépendances des versions d'un post (base, médiathèque, marque Metricool).
import { randomUUID } from "node:crypto";
import { and, between, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { content } from "@shared/schema";
import { depsValidation } from "../atelier/deps";
import { enregistrerPost } from "../atelier/enregistrer";
import { journaliser } from "../gestion-posts/historique";
import { projetParMetricool, reseauxDeLaMarque } from "../metricool/envoi/deps";
import type { DepsVersions } from "./service";

/** Un peu plus large que la règle (shared/versions-post.ts), qui tranche. */
const ECART_MS = 4 * 24 * 3600_000;

export const depsVersions: DepsVersions = {
  post: (id, userId) => storage.getContentById(id, userId),
  voisins(userId, post) {
    const date = post.scheduledFor ? new Date(post.scheduledFor).getTime() : null;
    const memeProjet = and(
      post.projectId == null ? isNull(content.projectId) : eq(content.projectId, post.projectId),
      date === null ? isNull(content.scheduledFor) : between(content.scheduledFor, new Date(date - ECART_MS), new Date(date + ECART_MS)),
    );
    return db.select().from(content).where(and(
      eq(content.userId, userId), isNull(content.supprimeLe), ne(content.id, post.id),
      post.crossPostGroupId ? or(eq(content.crossPostGroupId, post.crossPostGroupId), memeProjet) : memeProjet,
    )).orderBy(desc(content.id)).limit(500);
  },
  medias: (userId, post) => depsValidation.mediasDuPost(userId, post),
  enregistrer: (userId, post, patch) => enregistrerPost(userId, post, patch),
  // Le lien seul : ni la date de modification ni l'état ne bougent (un post validé reste tel que validé).
  async relier(userId, ids, groupe) {
    await db.update(content).set({ crossPostGroupId: groupe }).where(and(eq(content.userId, userId), inArray(content.id, ids)));
  },
  creer: (row) => storage.createContent(row as any),
  journaliser,
  parMetricool: projetParMetricool,
  reseauxDeLaMarque,
  nouveauGroupe: () => `post-${randomUUID()}`,
  maintenant: () => new Date(),
};
