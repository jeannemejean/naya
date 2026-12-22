// Route du companion, servie par l'agent omniscient (boucle d'outils côté serveur).
// Web (NayaCompanion.tsx) et mobile ((tabs)/companion.tsx) appellent tous deux
// POST /api/companion/chat. Le contexte de session est enrichi comme avant (projets,
// tâches abandonnées, à venir, jalon actif, résumé business, énergie du jour).
import type { Express } from "express";
import { seanceActivePour } from "./services/redemarrage/seance-interrupteur";
import { reglesContenuActivesPour } from "./services/fil/interrupteur";
import { isAuthenticated } from "./auth";
import { storage } from "./storage";
import { isAiBlocked } from "./services/usage";
import { executerAgent } from "./services/agent/boucle";
import { annulerAction, FENETRE_ANNULATION_MS } from "./services/agent/journal";
import type { ChangementClaude } from "@shared/agent";
import { depot } from "./services/agent/depot";
import { historiqueSauvegarde } from "./services/agent/historique";
import { annulerProposition, validerProposition } from "./services/agent/propositions";
import { repondreAuConsentement } from "./services/agent/consentement";
import { blocSession, dateDansFuseau, evenementsPropres, fuseauUtilisatrice, tachesDuJourPropres } from "./services/agent/consignes";
import { buildSuggestions } from "./services/companion";
import { extractToMemory } from "./services/memory/extract";
import { resoudreMarqueSujet } from "./services/memory/brand-resolve";
import { etapesActives } from "./services/fil/carte";

type Tour = { role: "user" | "assistant"; content: string };

// Historique envoyé par le client : on ne garde que des tours bien formés.
function historiquePropre(brut: unknown): Tour[] {
  if (!Array.isArray(brut)) return [];
  return brut.filter((m: any): m is Tour =>
    !!m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim() !== "");
}

function decalerJours(jour: string, n: number): string {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function registerAgentRoutes(app: Express): void {
  // Annuler une action directe de l'agent (bouton « Annuler », 24 h). L'utilisatrice vient de
  // la session : l'action d'une autre est « introuvable ». 409 + raison si c'est impossible.
  app.post("/api/agent/actions/:id/annuler", isAuthenticated, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(409).json({ message: "introuvable" });
      const r = await annulerAction(userId, id, new Date());
      if (!r.ok) return res.status(409).json({ message: r.raison });
      // Annulation ligne à ligne (journée allégée) : les tâches modifiées depuis restent où elles sont.
      res.json({ ok: true, ...(r.nonRemises?.length ? { nonRemises: r.nonRemises } : {}) });
    } catch (error: any) {
      console.error("Annulation d'action de l'agent :", error?.message || error);
      res.status(500).json({ message: "Erreur lors de l'annulation" });
    }
  });

  // « Claude a changé » (accueil) : les gestes de Claude par le connecteur et ceux de Naya, 7 jours, « Annuler » 24 h.
  app.get("/api/agent/actions/connecteur", isAuthenticated, async (req: any, res) => {
    try {
      const depuis = new Date(Date.now() - 7 * 24 * 3600 * 1000);
      const lignes = await depot.actionsDuConnecteur(req.userId, depuis);
      const vue: ChangementClaude[] = lignes.filter((l): l is typeof l & { createdAt: Date } => !!l.createdAt).map((l) => ({
        actionId: l.id, resume: l.resume, le: new Date(l.createdAt).toISOString(),
        annulableJusqua: new Date(new Date(l.createdAt).getTime() + FENETRE_ANNULATION_MS).toISOString(),
        annulee: !!l.annuleeAt, par: l.outil.startsWith("naya:") ? "naya" : "claude",
      }));
      res.json(vue);
    } catch (error: any) {
      console.error("Gestes du connecteur :", error?.message || error);
      res.status(500).json({ message: "Erreur" });
    }
  });

  // Propositions à valider (spec §6.3). « Valider » exécute après avoir revérifié l'heure et
  // l'empreinte ; « Annuler » la ferme. « Ajuster » = l'utilisatrice répond dans le fil (le
  // client annule d'abord la proposition affichée). 409 + raison si c'est impossible.
  app.post("/api/agent/propositions/:id/valider", isAuthenticated, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(409).json({ message: "introuvable" });
      const prefs = await storage.getUserPreferences(userId).catch(() => null);
      const lignes = req.body?.lignes;
      if (lignes !== undefined && !(Array.isArray(lignes) && lignes.every((i: unknown) => Number.isInteger(i) && (i as number) >= 0))) {
        return res.status(400).json({ message: "lignes_invalides" });
      }
      const r = await validerProposition(userId, id, new Date(), {
        fuseau: fuseauUtilisatrice((prefs as any)?.timezone), ...(lignes !== undefined ? { lignes } : {}),
      });
      if (!r.ok) return res.status(r.raison === "lignes_invalides" ? 400 : 409).json({ message: r.raison });
      // `actionId` : l'exécution s'annule 24 h par /api/agent/actions/:id/annuler (journée allégée).
      res.json({ reussis: r.reussis, echecs: r.echecs, ...(r.actionId != null ? { actionId: r.actionId } : {}) });
    } catch (error: any) {
      console.error("Validation de proposition de l'agent :", error?.message || error);
      res.status(500).json({ message: "Erreur lors de la validation" });
    }
  });

  app.post("/api/agent/propositions/:id/annuler", isAuthenticated, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(409).json({ message: "introuvable" });
      const r = await annulerProposition(userId, id);
      if (!r.ok) return res.status(409).json({ message: r.raison });
      res.json({ ok: true });
    } catch (error: any) {
      console.error("Annulation de proposition de l'agent :", error?.message || error);
      res.status(500).json({ message: "Erreur lors de l'annulation" });
    }
  });

  app.post("/api/companion/chat", isAuthenticated, traiterChat);
}

// Un tour du companion. Servi par la route, et par le connecteur (Claude, ChatGPT) qui passe
// par le même chemin que l'app : mêmes outils, mêmes propositions à valider, même historique.
async function traiterChat(req: any, res: any) {
  try {
    const userId: string = req.userId;
    const { message, context, conversationHistory } = req.body ?? {};

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ message: "message requis" });
    }
    if (await isAiBlocked(userId)) return res.status(429).json({ message: "ai_monthly_limit_reached" });

    const clientContext = (context && typeof context === "object") ? context : {};
    const historiqueClient = historiquePropre(conversationHistory);
    // L'historique du modèle vient des messages SAUVEGARDÉS (le client n'envoie rien après un
    // rechargement), annotés des actions que l'utilisatrice a annulées depuis. Texte du client en secours.
    let sauvegardes: { content: string; createdAt?: Date | null }[] | null = null;
    const historique = await storage.getCompanionHistory(userId, 20)
      .then((rows) => {
        sauvegardes = rows as any[];
        return historiqueSauvegarde(userId, rows as any[], (u, ids) => depot.actionsAnnulees(u, ids), {
          etats: (u, ids) => depot.etatsPropositions(u, ids), maintenant: new Date(),
        });
      })
      .catch(() => historiqueClient);
    const plateforme = clientContext.platform === "mobile" ? "mobile" : "web";
    // Listes du client : seulement des objets bien formés (un élément nul = jamais une 500).
    const tachesDuJour = tachesDuJourPropres(clientContext.todayTasks);
    const evenementsAVenir = evenementsPropres(clientContext.upcomingEvents);

    const [userProjects, prefs, brandDna] = await Promise.all([
      storage.getProjects(userId),
      storage.getUserPreferences(userId).catch(() => null),
      storage.getBrandDna(userId).catch(() => null),
    ]);
    const maintenant = new Date();
    const fuseau = fuseauUtilisatrice((prefs as any)?.timezone);
    const aujourdHui = dateDansFuseau(maintenant, fuseau);

    // « oui » à une proposition en attente : elle est validée ici, comme le bouton « Valider »,
    // sans repasser par le modèle (qui la refaisait, puis prétendait avoir agi).
    const lignesRecentes = await Promise.resolve().then(() => storage.getCompanionHistory(userId, 4)).catch(() => [] as any[]);
    const parConsentement = await repondreAuConsentement({ userId, message, historique: lignesRecentes as any[], maintenant, fuseau })
      .catch((e: any) => { console.error("[agent] validation par « oui » :", e?.message ?? e); return null; });
    if (parConsentement) {
      try {
        await storage.saveCompanionMessage({ userId, role: "user", content: message, platform: plateforme });
        await storage.saveCompanionMessage({
          userId, role: "assistant", content: parConsentement.message, platform: plateforme,
          actions: { faites: parConsentement.faites, propositions: [], recherches: [] },
        });
      } catch (dbErr) {
        console.warn("saveCompanionMessage ignoré :", dbErr);
      }
      return res.json({ ...parConsentement, suggestions: [], actions: [] });
    }

    // Tâches abandonnées (reportées 3 fois ou plus) et tâches des 7 prochains jours.
    const [recentTasks, upcomingRawTasks] = await Promise.all([
      storage.getTasksInRange(userId, decalerJours(aujourdHui, -14), aujourdHui).catch(() => []),
      storage.getTasksInRange(userId, aujourdHui, decalerJours(aujourdHui, 7)).catch(() => []),
    ]);
    const staleTasks = (recentTasks as any[])
      .filter((t) => !t.completed && (t.learnedAdjustmentCount || 0) >= 3)
      .map((t) => ({ id: t.id, title: t.title, learnedAdjustmentCount: t.learnedAdjustmentCount as number }))
      .slice(0, 8);
    const upcomingTasks = (upcomingRawTasks as any[])
      .filter((t) => !t.completed && String(t.scheduledDate).slice(0, 10) > aujourdHui)
      .map((t) => ({ title: t.title, date: String(t.scheduledDate).slice(0, 10), time: t.scheduledTime || undefined, taskId: t.id }));

    // Projet actif : celui envoyé par le client, SEULEMENT s'il appartient à l'utilisatrice
    // (buildNayaContext lit objectifs et stratégie par projectId). Sinon, aucun projet actif :
    // ni repli sur un projet arbitraire, ni id étranger qui passerait jusqu'aux requêtes.
    const idClient = Number(clientContext.activeProject?.id);
    const projetActif = Number.isInteger(idClient)
      ? (userProjects as any[]).find((p) => p.id === idClient) ?? null
      : null;
    const activeProjectId: number | undefined = projetActif?.id ?? undefined;
    let jalonActif: { id: number; title: string; status: string } | null = null;
    if (activeProjectId) {
      const milestones = await storage.getMilestones(activeProjectId, userId).catch(() => []);
      // Plusieurs chaînes possibles (une par objectif) : la première étape en cours, comme avant.
      const found = etapesActives(milestones)[0];
      if (found) jalonActif = { id: found.id, title: found.title, status: found.status };
    }

    const gestesAnnules = await depot.annuleesDepuis(userId, new Date(maintenant.getTime() - 24 * 3600_000)).catch(() => []);
    const contexteSession = blocSession({
      maintenant,
      fuseau,
      plateforme,
      projetActif: projetActif ? { id: projetActif.id, name: projetActif.name } : null,
      projetsDisponibles: (userProjects as any[]).slice(0, 15).map((p) => ({ id: p.id, name: p.name, type: p.type })),
      energie: (prefs as any)?.currentEnergyLevel ?? null,
      energieMiseAJourLe: (prefs as any)?.energyUpdatedDate ?? null,
      jalonActif,
      tachesDuJour,
      tachesAbandonnees: staleTasks,
      tachesAVenir: upcomingTasks,
      evenementsAVenir,
      resumeBusiness: (brandDna as any)?.nayaIntelligenceSummary || null,
      gestesAnnules,
      viaConnecteur: clientContext.canal === "connecteur"
        ? (typeof clientContext.depuis === "string" && clientContext.depuis.trim() ? clientContext.depuis.trim().slice(0, 40) : "son assistant")
        : null,
    });

    // Séance de redémarrage en cours : la consigne du projet courant et ses outils, pour ce tour.
    let consigneSeance = "";
    let outilsEnPlus: import("./services/agent/registre").Outil[] | undefined;
    if (seanceActivePour(userId)) {
      try {
        const { synchroniser } = await import("./services/redemarrage/seance");
        const consignes = await import("./services/redemarrage/consigne");
        const seanceMod = await import("./services/redemarrage/seance");
        // Un message à elle (pas un message automatique de la séance) : elle parle du projet courant.
        if (!clientContext.seanceAuto) await seanceMod.noterRecit(userId);
        const sync = await synchroniser(userId, maintenant);
        if (sync.termineeMaintenant && sync.seance) consigneSeance = consignes.consigneFinSeance(sync.seance);
        else if (sync.seance?.statut === "en_cours") {
          consigneSeance = consignes.consigneSeance(sync.seance);
          outilsEnPlus = (await import("./services/redemarrage/outils")).OUTILS_SEANCE;
        }
      } catch (e: any) {
        console.error("[redemarrage] consigne du chat :", e?.message ?? e);
      }
    }

    // Naya t'écoute (spec 2026-12-06) : la conversation peut proposer de retenir une règle de contenu.
    if (reglesContenuActivesPour(userId)) {
      const { OUTIL_RETENIR_REGLE } = await import("./services/regles/outils");
      outilsEnPlus = [...(outilsEnPlus ?? []), OUTIL_RETENIR_REGLE];
    }

    // prospectLu est interne : retiré de ce qui part au client et en base.
    const { prospectLu, ...reponse } = await executerAgent({
      userId,
      message,
      historique,
      contexteSession: consigneSeance ? `${contexteSession}\n\n${consigneSeance}` : contexteSession,
      projetActifId: activeProjectId,
      fuseau,
      ...(outilsEnPlus ? { outilsEnPlus } : {}),
    });
    const suggestions = buildSuggestions({
      staleTasks,
      todayTasks: tachesDuJour,
      activeProject: projetActif ? { id: projetActif.id, name: projetActif.name } : null,
    });

    // Persistance (non bloquante pour la réponse : une table absente ne casse pas le chat).
    try {
      await storage.saveCompanionMessage({ userId, role: "user", content: message, platform: plateforme });
      await storage.saveCompanionMessage({
        userId, role: "assistant", content: reponse.message, platform: plateforme,
        actions: { faites: reponse.faites, propositions: reponse.propositions, recherches: reponse.recherches },
      });
    } catch (dbErr) {
      console.warn("saveCompanionMessage ignoré :", dbErr);
    }

    res.json({ ...reponse, suggestions, actions: [] });

    // Mémoire (best-effort) : extraire de ce tour de conversation. La marque-sujet est la
    // marque NOMMÉE dans le message, sinon la dernière nommée dans la conversation, pas le projet actif.
    // Si un outil a rendu une réponse de prospect, la réponse de Naya peut la citer : on ne
    // donne alors que le message de l'utilisatrice (des mots de tiers ne deviennent jamais
    // des souvenirs, ni des embeddings, ni du contexte hors <donnees>).
    const projets = (userProjects as any[]).map((p) => ({ id: p.id, name: p.name }));
    const subject = resoudreMarqueSujet(message, sauvegardes ?? historique, projets, maintenant);
    console.info(`[brand-routing] companion active=${activeProjectId ?? "null"} subject=${subject.projectId ?? "null"} matched=[${subject.matched.join(", ")}] ambiguous=${subject.ambiguous}`);
    extractToMemory({
      userId,
      projectId: activeProjectId ?? null,
      subjectProjectId: subject.projectId,
      projets,
      sourceText: prospectLu ? `Utilisateur : ${message}` : `Utilisateur : ${message}\nNaya : ${reponse.message}`,
      sourceType: "companion",
    }).catch(() => {});
  } catch (error: any) {
    console.error("Companion chat error:", error?.message || error);
    if (!res.headersSent) res.status(500).json({ message: "Erreur du Companion" });
  }
}

/** Le même tour, appelé hors HTTP (connecteur). Rend le statut et le corps qu'aurait rendus la route. */
export async function tourCompanion(userId: string, body: { message: string; context?: Record<string, unknown> }): Promise<{ statut: number; corps: any }> {
  let statut = 200;
  let corps: any = null;
  const res: any = {
    headersSent: false,
    status(s: number) { statut = s; return res; },
    json(c: any) { corps = c; res.headersSent = true; return res; },
  };
  await traiterChat({ userId, body }, res);
  return { statut, corps };
}
