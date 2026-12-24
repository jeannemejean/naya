// Un jour est-il pris par des vacances ? Illisible : non, pour ne jamais arrêter le planning.
import { estJourDeVacances } from "@shared/vacances";

/** Ce jour-là, Naya ne place rien, ne prépare rien et ne demande rien. Un jour off posé à la main n'en est pas un. */
export async function enVacances(userId: string, jour: string): Promise<boolean> {
  try {
    const { storage } = await import("../../storage");
    const j = await storage.getDayAvailability(userId, jour);
    return !!j && estJourDeVacances(j);
  } catch { return false; }
}
