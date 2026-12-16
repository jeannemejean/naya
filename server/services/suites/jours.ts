// Le jour et les jours travaillés de l'utilisatrice, dans son fuseau.
import { storage } from "../../storage";
import { fuseauUtilisatrice } from "../../utils/timezone";
import { joursTravailDe } from "../reponses/relance";
import { jourDans } from "../reponses/relance-date";

export async function joursDe(userId: string, maintenant: Date): Promise<{ aujourdhui: string; joursTravail: Set<string> }> {
  const prefs: any = await storage.getUserPreferences(userId);
  return { aujourdhui: jourDans(maintenant, fuseauUtilisatrice(prefs?.timezone)), joursTravail: joursTravailDe(prefs) };
}
