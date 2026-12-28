// La journée de travail de ce jour-là : une demi-journée réglée dans le Planning n'en laisse que la moitié.
import { dansLaFenetre, estDemiJournee, horairesDe, journeeDe, type DemiJournee, type Journee } from "@shared/journee";

/** Le réglage du jour (« Demi-journée AM »…). Illisible : aucun, la journée est complète. */
export async function typeDuJour(userId: string, jour: string): Promise<string | null> {
  try {
    const { storage } = await import("../storage");
    return (await storage.getDayAvailability(userId, jour))?.dayType ?? null;
  } catch { return null; }
}

/** Le réglage du jour quand cette heure tombe dans la moitié où elle ne travaille pas ; sinon null. */
export async function moitieFermee(userId: string, jour: string, heure: unknown, duree: number): Promise<DemiJournee | null> {
  if (typeof heure !== "string" || !/^\d{2}:\d{2}$/.test(heure)) return null;
  const type = await typeDuJour(userId, jour);
  if (!estDemiJournee(type)) return null;
  const { storage } = await import("../storage");
  const [h, m] = heure.split(":").map(Number);
  return dansLaFenetre(h * 60 + m, duree, journeeDe(type, horairesDe(await storage.getUserPreferences(userId)))) ? null : type;
}

/** Ses heures de travail ce jour-là, en minutes. */
export const journeeDuJour = async (userId: string, jour: string, prefs: unknown): Promise<Journee> =>
  journeeDe(await typeDuJour(userId, jour), horairesDe(prefs));
