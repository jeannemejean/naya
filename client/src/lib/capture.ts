// Capture rapide : à quel rythme relire les notes, et quand la journée a changé. PUR.
import type { QuickCaptureEntry } from "@shared/schema";

const RAPIDE = 4_000;
const LENT = 60_000;
/** Au-delà, Naya n'a pas réussi à ranger la note : on arrête de relire toutes les 4 secondes. */
const ATTENTE_MAX = 2 * 60_000;

export function rythmeCapture(entries: QuickCaptureEntry[] | undefined, visible: boolean, maintenant = new Date()): number | false {
  if (!visible) return false;
  const enCours = Array.isArray(entries) && entries.some((e) =>
    !e.classifiedType && e.createdAt != null && maintenant.getTime() - new Date(e.createdAt).getTime() < ATTENTE_MAX);
  return enCours ? RAPIDE : LENT;
}

/** Notes devenues des tâches (« task:42 »). */
export const nombreDeTachesCreees = (entries: QuickCaptureEntry[]): number =>
  entries.filter((e) => e.routedTo?.startsWith("task")).length;
