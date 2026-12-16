// À qui est cet objet ? (audit du 16 déc. 2026.) Un identifiant reçu d'une route ou d'un corps
// n'est jamais cru : on relit l'objet et on vérifie le compte. La route répond 404 dans les deux
// cas (inexistant, ou à quelqu'un d'autre), pour ne pas révéler qu'il existe.
import { storage } from "../storage";

/** Un identifiant lisible : entier positif, sinon null (« abc », « 12abc », NaN, -3). */
export function idPositif(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export async function tacheDe(userId: string, id: unknown) {
  const n = idPositif(id);
  const t = n ? await storage.getTask(n) : undefined;
  return t && t.userId === userId ? t : null;
}

/** Un objectif n'a pas de compte : c'est celui de son projet qui fait foi. */
export async function objectifDe(userId: string, id: unknown) {
  const n = idPositif(id);
  const o = n ? await storage.getProjectGoal(n) : null;
  return o && (await storage.getProject(o.projectId, userId)) ? o : null;
}

export async function jalonDe(userId: string, id: unknown) {
  const n = idPositif(id);
  const j = n ? await storage.getMilestone(n) : undefined;
  return j && j.userId === userId ? j : null;
}

/**
 * Le corps d'une modification, sans ce qui dit À QUI est la ligne ni son numéro : ces champs ne
 * viennent jamais du client (un corps écrit tel quel pouvait donner la ligne à un autre compte).
 */
export function sansChampsProteges(corps: unknown, ...autres: string[]): Record<string, any> {
  if (typeof corps !== "object" || corps === null || Array.isArray(corps)) return {};
  const interdits = new Set(["id", "userId", "createdAt", ...autres]);
  return Object.fromEntries(Object.entries(corps).filter(([k]) => !interdits.has(k)));
}
