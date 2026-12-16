// Ce que l'équipe ignore encore d'un projet, lu une fois par plan. Au mieux : une lecture en panne rend
// une liste vide, jamais une journée sans plan. Le dossier du projet, lui, est déjà dans le contexte de
// chaque appel (naya-context.ts).
import { chargerEtats } from "./dossier-deps";
import { manques, type Manque } from "./informations";

export async function chargerManques(userId: string, projetId: number | null, maintenant = new Date()): Promise<Manque[]> {
  if (projetId == null) return [];
  try {
    const [etat] = await chargerEtats(userId, projetId);
    return etat ? manques(etat, maintenant) : [];
  } catch (e: any) { console.error("[equipe] manques :", e?.message ?? e); return []; }
}
