// Les objets que le corps d'une requête RATTACHE (projet, campagne, jalon…) doivent être au même
// compte que la requête (audit du 16 déc. 2026). À poser après isAuthenticated sur toute route qui
// enregistre un de ces numéros ou s'en sert pour lire : sans lui, « ma note, dans TON projet » était
// acceptée, et certaines lectures par projet rendaient les objectifs de quelqu'un d'autre.
import type { RequestHandler } from "express";
import { storage } from "../storage";
import { jalonDe, objectifDe } from "../services/appartenance";

const aCeCompte = (userId: string) => (o: { userId?: string | null } | null | undefined) => !!o && o.userId === userId;

/** Par champ du corps : l'objet visé est-il à cette personne ? */
const REFERENCES: Record<string, (userId: string, id: number) => Promise<boolean>> = {
  projectId: async (u, id) => !!(await storage.getProject(id, u)),
  parentProjectId: async (u, id) => !!(await storage.getProject(id, u)),
  campaignId: async (u, id) => !!(await storage.getCampaign(id, u)), // campagne de contenus
  prospectionCampaignId: async (u, id) => aCeCompte(u)(await storage.getProspectionCampaign(id)),
  milestoneId: async (u, id) => !!(await jalonDe(u, id)),
  goalId: async (u, id) => !!(await objectifDe(u, id)),
  clientId: async (u, id) => aCeCompte(u)(await storage.getClient(id)),
  leadId: async (u, id) => !!(await storage.getLead(id, u)),
  contentId: async (u, id) => !!(await storage.getContentByIdMemeSupprime(id, u)),
  // Simple repère, sans clé étrangère : une tâche supprimée depuis ne bloque pas l'écriture.
  linkedTaskId: async (u, id) => { const t = await storage.getTask(id); return !t || t.userId === u; },
  sourceTaskId: async (u, id) => { const t = await storage.getTask(id); return !t || t.userId === u; },
};

/** Le premier champ du corps qui vise l'objet de quelqu'un d'autre (ou inexistant), sinon null. */
export async function referenceEtrangere(userId: string, corps: unknown): Promise<string | null> {
  if (typeof corps !== "object" || corps === null) return null;
  for (const [champ, aMoi] of Object.entries(REFERENCES)) {
    const v = (corps as Record<string, unknown>)[champ];
    if (v === undefined || v === null || v === "") continue;
    // Lu comme les routes le lisent (parseInt) : « 2abc » vise bien le 2. Illisible : la route tranche.
    const id = Number.parseInt(String(v), 10);
    if (Number.isSafeInteger(id) && id > 0 && !(await aMoi(userId, id))) return champ;
  }
  return null;
}

export const referencesAMoi: RequestHandler = async (req, res, next) => {
  try {
    if (await referenceEtrangere((req as any).userId, req.body)) return void res.status(404).json({ message: "not_found" });
    next();
  } catch (e: any) {
    console.error("[references] vérification impossible :", e?.message ?? e);
    res.status(500).json({ message: "reference_check_failed" });
  }
};
