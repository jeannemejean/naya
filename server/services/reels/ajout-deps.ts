// Ajout de Reels : l'écriture en base (la ligne vient de ajout.ts, pure et testée).
import { db } from "../../db";
import { content } from "@shared/schema";
import { ligneCarteReel, type ReelAAjouter } from "./ajout";

/** Crée une carte Reel dans l'atelier du projet ; rend son id. L'appelant a vérifié le projet. */
export async function creerCarteReel(userId: string, projectId: number, r: ReelAAjouter, origine: "connecteur" | "agent"): Promise<number> {
  const [c] = await db.insert(content).values(ligneCarteReel(userId, projectId, r, origine)).returning({ id: content.id });
  return c.id;
}
