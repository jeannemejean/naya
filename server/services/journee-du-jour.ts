// La journée de travail de ce jour-là : une demi-journée réglée dans le Planning n'en laisse que la moitié.
import { horairesDe, journeeDe, type Journee } from "@shared/journee";

/** Le réglage du jour (« Demi-journée AM »…). Illisible : aucun, la journée est complète. */
export async function typeDuJour(userId: string, jour: string): Promise<string | null> {
  try {
    const { storage } = await import("../storage");
    return (await storage.getDayAvailability(userId, jour))?.dayType ?? null;
  } catch { return null; }
}

/** Ses heures de travail ce jour-là, en minutes. */
export const journeeDuJour = async (userId: string, jour: string, prefs: unknown): Promise<Journee> =>
  journeeDe(await typeDuJour(userId, jour), horairesDe(prefs));
