// Les suites de la prospection (spec 2026-12-16) : ce que Naya propose quand un prospect signe ou
// qu'une séquence finit sans réponse. Réservé aux utilisatrices du fil. Aucune route n'envoie de message.
import type { Express } from "express";
import { z } from "zod";
import type { BilanSuites, Brouillon, DemandeValidation, SuiteAVenir, SuitesDuProspect } from "@shared/suites";
import { isAuthenticated } from "./auth";
import { filActifPour } from "./services/fil/interrupteur";

type Issue<T> = ({ ok: true } & T) | { ok: false; raison: string };
export interface ServiceSuites {
  suites(userId: string, campagneId: number): Promise<SuiteAVenir[]>;
  prospect(userId: string, leadId: number): Promise<SuitesDuProspect>;
  valider(userId: string, demandes: DemandeValidation[]): Promise<BilanSuites>;
  brouillon(userId: string, taskId: number): Promise<Issue<{ brouillon: Brouillon }>>;
  envoyee(userId: string, taskId: number, message: Brouillon): Promise<Issue<{}>>;
}

const charger = async () => {
  const [s, { depsSequences }] = await Promise.all([import("./services/suites/sequences"), import("./services/suites/sequences-deps")]);
  return { s, deps: depsSequences };
};
const reel: ServiceSuites = {
  async suites(userId, campagneId) { const { s, deps } = await charger(); return s.suitesAVenir(userId, { campagneId }, deps); },
  async prospect(userId, leadId) {
    const { s, deps } = await charger();
    const [{ accueilsEnAttente }, { depsAccueil }] = await Promise.all([import("./services/suites/accueil-client"), import("./services/suites/accueil-client-deps")]);
    const [accueils, suites, tache] = await Promise.all([
      accueilsEnAttente(userId, new Date(), depsAccueil), s.suitesAVenir(userId, { leadIds: [leadId] }, deps), s.tacheDuProspect(userId, leadId, deps),
    ]);
    return { accueil: accueils.find((a) => a.leadId === leadId) ?? null, suite: suites[0]?.suite ?? null, tache };
  },
  async valider(userId, demandes) { const { s, deps } = await charger(); return s.validerSuites(userId, demandes, deps); },
  async brouillon(userId, taskId) { const { s, deps } = await charger(); return s.brouillonDeSuite(userId, taskId, deps); },
  async envoyee(userId, taskId, message) { const { s, deps } = await charger(); return s.suiteEnvoyee(userId, taskId, message, deps); },
};

const idPositif = (v: unknown): number | null => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const corpsValider = z.object({
  suites: z.array(z.object({
    leadId: z.number().int().positive(), type: z.enum(["autre_canal", "reposer", "clore"]), date: z.string().max(10).optional(),
  })).min(1).max(500),
});
const corpsEnvoyee = z.object({ texte: z.string(), sujet: z.string().max(500).nullish() });
const STATUTS: Record<string, number> = { demande_invalide: 400, introuvable: 404, echec: 502, limite_ia: 429, texte_vide: 400, texte_trop_long: 400 };
const refus = (res: any, raison: string) => res.status(STATUTS[raison] ?? 409).json({ message: raison });

export function registerSuitesRoutes(app: Express, service: ServiceSuites = reel): void {
  const route = (nom: string, traiter: (req: any, res: any) => Promise<unknown>) => async (req: any, res: any) => {
    if (!filActifPour(req.userId)) return res.status(404).json({ message: "not_found" });
    try {
      await traiter(req, res);
    } catch (e: any) {
      // Une erreur SQL porte les valeurs de la requête après « params: » : jamais dans le journal.
      console.error(`[suites] ${nom} :`, String(e?.message ?? e).split(/\bparams:/)[0].slice(0, 200));
      res.status(500).json({ message: "suites_indisponibles" });
    }
  };

  app.get("/api/suites", isAuthenticated, route("lecture", async (req, res) => {
    const campagneId = idPositif(req.query.campagneId);
    if (!campagneId) return refus(res, "demande_invalide");
    res.json({ suites: await service.suites(req.userId, campagneId) });
  }));
  app.get("/api/suites/leads/:id", isAuthenticated, route("fiche", async (req, res) => {
    const id = idPositif(req.params.id);
    if (!id) return refus(res, "demande_invalide");
    res.json(await service.prospect(req.userId, id));
  }));
  app.post("/api/suites/valider", isAuthenticated, route("validation", async (req, res) => {
    const corps = corpsValider.safeParse(req.body);
    if (!corps.success) return refus(res, "demande_invalide");
    res.json(await service.valider(req.userId, corps.data.suites));
  }));
  app.post("/api/suites/taches/:id/brouillon", isAuthenticated, route("brouillon", async (req, res) => {
    const id = idPositif(req.params.id);
    if (!id) return refus(res, "demande_invalide");
    const r = await service.brouillon(req.userId, id);
    if (!r.ok) return refus(res, r.raison);
    res.json(r.brouillon);
  }));
  app.post("/api/suites/taches/:id/envoyee", isAuthenticated, route("envoi noté", async (req, res) => {
    const id = idPositif(req.params.id);
    const corps = corpsEnvoyee.safeParse(req.body);
    if (!id || !corps.success) return refus(res, "demande_invalide");
    const r = await service.envoyee(req.userId, id, { texte: corps.data.texte, sujet: corps.data.sujet ?? null });
    if (!r.ok) return refus(res, r.raison);
    res.json({ ok: true });
  }));
}
