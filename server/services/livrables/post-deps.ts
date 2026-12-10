// Le câblage réel de « le dépôt nourrit le post » : partagé par la route des livrables et l'agent
// (ecrire_dans_tache), pour qu'un dépôt fait par Naya ait exactement le même effet que celui de l'app.
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import type { PostDeps } from "./post";

export const postDeps: PostDeps = {
  lirePost: (id, userId) => storage.getContentById(id, userId) as any,
  majPost: (id, patch) => storage.updateContent(id, patch as any),
  ajouterMedia: (id, mediaId) => db.execute(sql`
    UPDATE content
       SET media_ids = COALESCE(media_ids, '[]'::jsonb) || jsonb_build_array(${mediaId}::int),
           updated_at = now()
     WHERE id = ${id}
       AND NOT (COALESCE(media_ids, '[]'::jsonb) @> jsonb_build_array(${mediaId}::int))`),
};
