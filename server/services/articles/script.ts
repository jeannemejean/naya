/**
 * Chantier D : le script tourné d'un Reel, collé par l'utilisatrice sur sa carte. Il se colle à tout
 * moment, même après le tournage ou la publication, et ne touche jamais à l'état du post.
 */
import { peutAvoirScript } from "@shared/articles";

export { FORMATS_A_SCRIPT, peutAvoirScript } from "@shared/articles";
export const SCRIPT_MAX = 20000;

export interface DepsScript {
  lirePost(userId: string, id: number): Promise<{ id: number; postFormat?: string | null } | undefined>;
  majScript(userId: string, id: number, script: string | null): Promise<void>;
}

export async function enregistrerScript(
  userId: string, id: number, texte: string, deps: DepsScript,
): Promise<{ ok: true } | { erreur: "introuvable" | "format" | "trop_long" }> {
  const post = await deps.lirePost(userId, id);
  if (!post) return { erreur: "introuvable" };
  if (!peutAvoirScript(post.postFormat)) return { erreur: "format" };
  const propre = (texte ?? "").trim();
  if (propre.length > SCRIPT_MAX) return { erreur: "trop_long" };
  await deps.majScript(userId, id, propre || null);
  return { ok: true };
}
