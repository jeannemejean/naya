// Lectures du suivi de prospection (spec 2026-12-14 « prospection lisible ») : le fil d'un
// prospect et ce qui attend l'utilisatrice (« À toi de jouer »). Aucune action ici : les écrans et le connecteur appellent les routes existantes.
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { storage } from "./storage";
import { construireSuivi } from "./services/prospection/suivi";
import { reactionsDuProspect } from "./services/prospection/reactions-deps";
import { messageHorsLangue } from "@shared/language";
import { langueDuProspect } from "@shared/langue-prospect";
import { contexteLead, messagesEtapesAffichables } from "./routes-prospection-apprentissage";
import { construireAFaire } from "./services/prospection/a-faire";
import { lireFil } from "./services/prospection/fil-deps";
import { bilanDeSalve } from "./services/prospection-salves";
import { stepOrderFromMessageType } from "./services/sequence-engine";
import { estLeadTest } from "@shared/mode-test";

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
      // Un plus dans le fil : illisibles, la fiche s'ouvre quand même.
      const reactions = await reactionsDuProspect(req.userId, lead.id).catch((e: any) => {
        console.error("[suivi] réactions illisibles", lead.id, e?.message ?? e);
        return [];
      });
      const c = await contexteLead(req.userId, lead.id);
      if (!c) {
        // Sans campagne, sa fiche s'ouvre aussi : seulement ses échanges et ses réactions, s'il y en a.
        return res.json({
          ...construireSuivi({ lead, steps: [], etat: null, envois: [], messages: [], aVenir: [], conversations, reactions, maintenant: new Date() }),
          personne: null,
        });
      }
      const [etat, envois, messages, aVenir, personne] = await Promise.all([
        storage.getLeadSequenceState(lead.id),
        storage.getStepSendsForLead(lead.id),
        storage.getOutreachMessages(req.userId, lead.id),
        messagesEtapesAffichables(c),
        // Son étape, lue comme sur l'écran de la campagne : deux calculs finiraient par se contredire.
        lireFil(req.userId, [c.campaign], c.campaign.id).then((f) => f.personnes.find((p) => p.id === lead.id) ?? null, (e: any) => {
          console.error("[suivi] étape illisible", lead.id, e?.message ?? e);
          return null;
        }),
      ]);
      const suivi = construireSuivi({
        lead, steps: c.steps, etat: (etat as any) ?? null, envois: envois as any, messages: messages as any,
        aVenir: aVenir as any, conversations, reactions, maintenant: new Date(),
      });
      // Dans quelle langue on lui écrit, pourquoi, et les messages à venir qui ne la suivent pas.
      const l = langueDuProspect(c.lead, c.campaign);
      const autres = l.langue ? suivi.fil.filter((e) => e.type === "a_venir" && e.stepId != null && messageHorsLangue(e.texte, l.langue!)).map((e) => e.stepId) : [];
      res.json({ ...suivi, personne, langue: { ...l, autres } });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Ce qui attend l'utilisatrice, toutes campagnes ou une seule (?campagneId=).
  app.get("/api/prospection/a-faire", isAuthenticated, async (req: any, res) => {
    try {
      const toutes: any[] = await storage.getProspectionCampaigns(req.userId);
      let campagnes = toutes.filter((c) => c.userId === req.userId);
      const filtre = req.query.campagneId;
      if (filtre !== undefined) {
        const id = idPositif(filtre);
        campagnes = campagnes.filter((c) => c.id === id);
        if (!campagnes.length) return res.status(404).json({ message: "not_found" });
      }
      // Tout part en même temps : un aller-retour vers la base coûte ≈ 250 ms, et dix campagnes lues
      // l'une après l'autre, trois requêtes chacune, faisaient 15 s. L'état seul des prospects, filtré
      // en base : la fiche entière (profil LinkedIn compris) en coûtait 8,7 pour une campagne.
      const [leads, parCampagne, conversations] = await Promise.all([
        storage.getEtatsProspects(req.userId, filtre === undefined ? undefined : campagnes[0].id) as Promise<any[]>,
        Promise.all(campagnes.map(async (c) => {
          const [inscrits, brouillons, sesSalves] = await Promise.all([
            storage.getEnrollmentsByCampaign(c.id),
            storage.getLinkedInDraftsForCampaign(c.id, req.userId),
            storage.salvesDeCampagne(c.id, req.userId),
          ]);
          return { c, inscrits, brouillons, sesSalves };
        })),
        storage.listerConversationsInbox(req.userId, { statut: "a_traiter" }),
      ]);
      const sequences = new Map<number, string>();
      const linkedinAEnvoyer: { leadId: number; campagneId: number; bloquant: boolean }[] = [];
      const salves: { id: number; campagneId: number; parJour: number; enAttente: number; prochainEnvoi: Date | null }[] = [];
      for (const { c, inscrits, brouillons, sesSalves } of parCampagne) {
        for (const e of inscrits) sequences.set(e.leadId, e.status);
        for (const d of brouillons) {
          const rang = stepOrderFromMessageType(d.message.messageType);
          linkedinAEnvoyer.push({ leadId: d.lead.id, campagneId: c.id, bloquant: d.sequenceStatus === "awaiting_linkedin" && rang === d.currentStep + 1 });
        }
        for (const { salve, etats } of sesSalves) {
          const b = bilanDeSalve(etats);
          salves.push({ id: salve.id, campagneId: c.id, parJour: salve.parJour, enAttente: b.enAttente, prochainEnvoi: b.prochainEnvoi });
        }
      }
      const aTraiter = new Set(conversations.map((c: any) => c.leadId));
      res.json(construireAFaire({
        campagnes: campagnes.map((c) => ({ id: c.id, nom: c.name, active: c.status === "active" })),
        prospects: leads.map((l) => ({
          id: l.id, campagneId: l.prospectionCampaignId ?? null, stage: l.stage ?? null, validatedAt: l.validatedAt ?? null,
          archivedAt: l.archivedAt ?? null, test: estLeadTest(l), sequence: sequences.get(l.id) ?? null,
          conversationATraiter: aTraiter.has(l.id),
        })),
        linkedinAEnvoyer, salves,
      }));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });
}
