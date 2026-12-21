// Ajout de contenus : l'écriture en base (la ligne vient de ajout.ts, pure et testée).
import { db } from "../../db";
import { content } from "@shared/schema";
import { ligneCarteContenu, type ContenuAAjouter } from "./ajout";

/** Crée une carte dans l'atelier du projet ; rend son id. L'appelant a vérifié le projet. */
export async function creerCarteContenu(userId: string, projectId: number, c: ContenuAAjouter, origine: "connecteur" | "agent"): Promise<number> {
  const [l] = await db.insert(content).values(ligneCarteContenu(userId, projectId, c, origine)).returning({ id: content.id });
  return l.id;
}
