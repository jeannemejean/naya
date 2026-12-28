// Les salons d'une utilisatrice, pour la retenue juste avant un envoi. Hors interrupteur : aucune lecture.
import { salonsActifsPour } from "../fil/interrupteur";
import type { SalonDeRetenue } from "./retenue";

export async function salonsDeRetenue(userId: string): Promise<SalonDeRetenue[]> {
  if (!salonsActifsPour(userId)) return [];
  const [{ db }, { salons }, { eq }] = await Promise.all([import("../../db"), import("@shared/schema"), import("drizzle-orm")]);
  return db.select({ nom: salons.nom, statut: salons.statut, jours: salons.jours, debut: salons.debut, fin: salons.fin, changement: salons.changement })
    .from(salons).where(eq(salons.userId, userId));
}
