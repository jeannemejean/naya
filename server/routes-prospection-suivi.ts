// Lectures du suivi de prospection (spec 2026-12-14 « prospection lisible ») : le fil d'un
// prospect. Aucune action ici : les écrans et le connecteur appellent les routes existantes.
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { storage } from "./storage";
import { construireSuivi } from "./services/prospection/suivi";
import { contexteLead, messagesEtapesAffichables } from "./routes-prospection-apprentissage";

function idPositif(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function conversationsDe(leadId: number) {
  const out = [];
  for (const canal of ["linkedin", "email"]) {
    const c: any = await storage.getInboxConversation(leadId, canal);
    if (!c) continue;
    out.push({ id: c.id, channel: c.channel, statut: c.statut, messages: await storage.getInboxMessages(c.id) });
  }
  return out;
}

export function registerSuiviRoutes(app: Express) {
  app.get("/api/leads/:id/suivi", isAuthenticated, async (req: any, res) => {
    try {
      const leadId = idPositif(req.params.id);
      const lead: any = leadId ? await storage.getLead(leadId, req.userId) : undefined;
      if (!lead) return res.status(404).json({ message: "not_found" });
      const conversations = await conversationsDe(lead.id);
      const c = await contexteLead(req.userId, lead.id);
      if (!c) {
        // Sans campagne, sa fiche s'ouvre aussi : seulement ses échanges, s'il y en a.
        return res.json(construireSuivi({
          lead, steps: [], etat: null, envois: [], messages: [], aVenir: [], conversations, maintenant: new Date(),
        }));
      }
      const [etat, envois, messages, aVenir] = await Promise.all([
        storage.getLeadSequenceState(lead.id),
        storage.getStepSendsForLead(lead.id),
        storage.getOutreachMessages(req.userId, lead.id),
        messagesEtapesAffichables(c),
      ]);
      res.json(construireSuivi({
        lead, steps: c.steps, etat: (etat as any) ?? null, envois: envois as any, messages: messages as any,
        aVenir: aVenir as any, conversations, maintenant: new Date(),
      }));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });
}
