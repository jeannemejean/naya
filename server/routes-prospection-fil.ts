// Le fil de la prospection (spec 2027-01-02) : qui est à quelle étape, et les gestes qui font avancer
// une personne. Les règles sont dans services/prospection ; ici, à qui est la campagne et la forme
// des demandes. Chaque geste part d'un clic de l'utilisatrice, aucun minuteur n'appelle ces routes.
import type { Express } from "express";
import { ACCEPTABLES } from "@shared/fil-prospection";
import { isAuthenticated } from "./auth";
import { storage } from "./storage";
import { RYTHME_MAX } from "./services/prospection/creneaux";
import { depsProgrammer, depsRajouter, depsTri, lireFil, prochainsDeparts } from "./services/prospection/fil-deps";
import { construireRelire } from "./services/prospection/fil-relire";
import { deprogrammer, programmer } from "./services/prospection/programmer";
import { rajouter } from "./services/prospection/rajouter";
import { validerTri } from "./services/prospection/trier";

/** Au-delà, ce n'est plus un clic sur une campagne mais une erreur. */
const IDS_MAX = 500;

const entier = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const ids = (v: unknown): number[] | null =>
  Array.isArray(v) && v.length <= IDS_MAX && v.every((x) => entier(x, 1, Number.MAX_SAFE_INTEGER)) ? v : null;
const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export function registerFilProspectionRoutes(app: Express) {
  // Express 4 n'achemine pas un rejet async : sans ce garde-fou la requête pend.
  const sur = (h: (req: any, res: any) => Promise<any>) => async (req: any, res: any) => {
    try { await h(req, res); } catch (e: any) { console.error("[fil] route :", e?.message); if (!res.headersSent) res.status(500).json({ message: "fil_failed" }); }
  };
  /** La campagne demandée, si elle est à elle ; sinon répond 404. */
  const surCampagne = (h: (req: any, res: any, campagne: any) => Promise<any>) => sur(async (req, res) => {
    const id = Number(req.params.id);
    const campagne = Number.isInteger(id) && id > 0 ? await storage.getProspectionCampaign(id) : undefined;
    if (!campagne || campagne.userId !== req.userId) return res.status(404).json({ message: "not_found" });
    return h(req, res, campagne);
  });

  app.get("/api/prospection/fil", isAuthenticated, sur(async (req, res) => {
    const siennes = (await storage.getProspectionCampaigns(req.userId)).filter((c: any) => c.userId === req.userId);
    if (req.query.campagneId === undefined) {
      const { comptes } = await lireFil(req.userId, siennes, undefined);
      return res.json({ comptes, personnes: [] });
    }
    const campagne = siennes.find((c: any) => c.id === Number(req.query.campagneId));
    if (!campagne) return res.status(404).json({ message: "not_found" });
    const fil = await lireFil(req.userId, [campagne], campagne.id);
    const aRelire = fil.personnes.filter((p) => p.motif === "relire").length;
    res.json({ ...fil, depart: await prochainsDeparts(req.userId, campagne.id, aRelire) });
  }));

  app.get("/api/prospection/campaigns/:id/relire", isAuthenticated, surCampagne(async (req, res, campagne) => {
    const fil = await lireFil(req.userId, [campagne], campagne.id);
    const personnes = fil.personnes.filter((p) => p.motif === "relire");
    const ids = personnes.map((p) => p.id);
    const [fiches, etapes, messages, depart, envois] = await Promise.all([
      storage.getLeadsByCampaign(campagne.id, req.userId),
      storage.getSequenceSteps(campagne.id),
      storage.getMessagesEcrits(ids),
      prochainsDeparts(req.userId, campagne.id, personnes.length),
      // Arrêtées en route, ou rajoutées : ce qui est déjà parti ne se relit pas.
      storage.getEnvoisEtapes(ids, campagne.id),
    ]);
    const partis = new Map<number, Set<number>>();
    for (const e of envois) partis.set(e.leadId, (partis.get(e.leadId) ?? new Set()).add(e.stepOrder));
    res.json({ personnes: construireRelire({ personnes, fiches, campagne, etapes, messages, partis, maintenant: new Date() }), depart });
  }));

  app.post("/api/prospection/campaigns/:id/programmer", isAuthenticated, surCampagne(async (req, res, campagne) => {
    const leadIds = ids(req.body?.leadIds);
    if (!leadIds?.length) return res.status(400).json({ message: "ids_invalides" });
    const accepter = ACCEPTABLES.filter((a) => Array.isArray(req.body?.accepter) && req.body.accepter.includes(a));
    const { ok, ...r } = await programmer(req.userId, campagne, leadIds, { accepter }, depsProgrammer);
    if (!ok) return res.status(409).json({ message: (r as any).raison });
    res.json(r);
  }));

  app.post("/api/prospection/campaigns/:id/deprogrammer", isAuthenticated, surCampagne(async (req, res) => {
    const leadIds = ids(req.body?.leadIds);
    if (!leadIds?.length) return res.status(400).json({ message: "ids_invalides" });
    res.json(await deprogrammer(req.userId, leadIds, depsProgrammer));
  }));

  app.post("/api/prospection/campaigns/:id/tri", isAuthenticated, surCampagne(async (req, res, campagne) => {
    const garder = ids(req.body?.garder), ecarter = ids(req.body?.ecarter);
    if (!garder || !ecarter || garder.length + ecarter.length === 0) return res.status(400).json({ message: "ids_invalides" });
    res.json(await validerTri(req.userId, campagne, { garder, ecarter }, depsTri));
  }));

  // Le rythme vit dans `prospection_salves` : la dernière ligne fait foi (creneaux.ts).
  app.post("/api/prospection/campaigns/:id/rythme", isAuthenticated, surCampagne(async (req, res, campagne) => {
    const parJour = req.body?.parJour;
    if (!entier(parJour, 1, RYTHME_MAX)) return res.status(400).json({ message: "rythme_invalide" });
    await storage.creerSalve(req.userId, campagne.id, parJour);
    res.json({ parJour });
  }));

  app.post("/api/leads/:id/rajouter", isAuthenticated, sur(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(404).json({ message: "not_found" });
    const r = await rajouter(req.userId, id, { raison: texte(req.body?.raison), email: texte(req.body?.email) }, depsRajouter);
    if (r.ok) return res.json({ etape: r.etape });
    res.status(r.raison === "introuvable" ? 404 : r.raison === "email_invalide" ? 400 : 409).json({ message: r.raison });
  }));
}
