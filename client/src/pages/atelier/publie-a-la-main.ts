// « Déjà publié » : la case d'un post publié directement dans l'app (22 déc. 2026).
// Une story garde ses mots à elle : « Faite et publiée ».
import { estStory } from "@shared/stories-du-jour";

/** Les textes de la case : `atelierV2.board.publie.story.*` ou `atelierV2.board.publie.post.*`. */
export const motsPublie = (format: string | null | undefined): "story" | "post" => (estStory(format) ? "story" : "post");

/** Un post que le réseau a publié n'a rien à cocher ; une story publiée montre toujours sa case. */
export const caseAMontrer = (p: { etat: string; postFormat: string | null; publieParReseau?: boolean }): boolean =>
  estStory(p.postFormat) || !(p.etat === "publie" && p.publieParReseau === true);
