// Le suivi des salons (spec 2026-12-28) : la page d'un salon et ses gestes. Derrière SALONS_USERS.
// Aucune route n'envoie de message ni ne publie.
import type { Express } from "express";
import type { ResumeSalon, VueSalon } from "@shared/salons";
import { isAuthenticated } from "./auth";
import { salonsActifsPour } from "./services/fil/interrupteur";

type Issue = ({ ok: true } & Record<string, unknown>) | { ok: false; raison: string };
export interface ServiceSalons {
  liste(userId: string): Promise<ResumeSalon[]>;
  vue(userId: string, id: number): Promise<VueSalon | null>;
  /** Prépare ou écrit en fond ; la page se relit. Faux : fiche inconnue. */
  lancer(userId: string, id: number): Promise<boolean>;
  valider(userId: string, id: number, gardees: string[]): Promise<Issue>;
  jours(userId: string, id: number, jours: unknown): Promise<Issue>;
  annuler(userId: string, id: number): Promise<Issue>;
  revenir(userId: string, id: number): Promise<Issue>;
  voir(userId: string, id: number, corps: any): Promise<Issue>;
  rencontre(userId: string, id: number, rencontreId: number, corps: any): Promise<Issue>;
  envoyee(userId: string, id: number, rencontreId: number): Promise<Issue>;
  notes(userId: string, id: number, corps: any): Promise<Issue>;
}

const charger = async () => {
  const [deps, geste, rencontres] = await Promise.all([import("./services/salons/deps"), import("./services/salons/geste"), import("./services/salons/rencontres")]);
  return { ...deps, geste, rencontres };
};
const reel: ServiceSalons = {
  async liste(userId) {
    const [{ lireFiches }, { resumer }, { parisTodayString }] = await Promise.all([import("./services/salons/stockage"), import("./services/salons/vue"), import("./utils/timezone")]);
    return resumer(await lireFiches(userId), parisTodayString(new Date()));
  },
  vue: async (userId, id) => (await charger()).vueDe(userId, id),
  lancer: async (userId, id) => (await charger()).lancer(userId, id),
  async valider(userId, id, gardees) { const c = await charger(); return c.geste.validerSuite(c.depsGeste, userId, id, gardees); },
  async jours(userId, id, jours) { const c = await charger(); return c.geste.changerJours(c.depsGeste, userId, id, jours); },
  async annuler(userId, id) { const c = await charger(); return c.geste.annuler(c.depsGeste, userId, id); },
  async revenir(userId, id) { const c = await charger(); return c.geste.revenir(c.depsGeste, userId, id); },
  async voir(userId, id, corps) { const c = await charger(); return c.rencontres.voir(c.depsRencontres, userId, id, corps); },
  async rencontre(userId, id, rid, corps) { const c = await charger(); return c.rencontres.modifierRencontre(c.depsRencontres, userId, id, rid, corps); },
  async envoyee(userId, id, rid) { const c = await charger(); return c.rencontres.envoyee(c.depsRencontres, userId, id, rid); },
  async notes(userId, id, corps) { const c = await charger(); return c.rencontres.noterSalon(c.depsRencontres, userId, id, corps); },
};

const idPositif = (v: unknown): number | null => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const STATUTS: Record<string, number> = { introuvable: 404, dates: 400, invalide: 400 };

export function registerSalonsRoutes(app: Express, service: ServiceSalons = reel): void {
  const route = (nom: string, traiter: (req: any, res: any, id: number, rid: number) => Promise<unknown>) => async (req: any, res: any) => {
    const id = idPositif(req.params.id), rid = req.params.rid === undefined ? 0 : idPositif(req.params.rid);
    if (!salonsActifsPour(req.userId) || id === null || rid === null) return res.status(404).json({ message: "not_found" });
    try {
      await traiter(req, res, id, rid);
    } catch (e: any) {
      // Une erreur SQL porte les valeurs de la requête après « params: » : jamais dans le journal.
      console.error(`[salons] ${nom} :`, String(e?.message ?? e).split(/\bparams:/)[0].slice(0, 200));
      if (!res.headersSent) res.status(500).json({ message: "salons_indisponibles" });
    }
  };
  /** Le geste, puis la page relue : l'écran n'a pas à la redemander. */
  const repondre = async (req: any, res: any, id: number, r: Issue) =>
    r.ok ? res.json({ ...r, salon: await service.vue(req.userId, id) }) : res.status(STATUTS[r.raison] ?? 409).json({ message: r.raison });

  app.get("/api/salons", isAuthenticated, async (req: any, res) => {
    if (!salonsActifsPour(req.userId)) return res.json({ salons: [] });
    try { res.json({ salons: await service.liste(req.userId) }); }
    catch (e: any) { console.error("[salons] liste :", String(e?.message ?? e).split(/\bparams:/)[0].slice(0, 200)); res.status(500).json({ message: "salons_indisponibles" }); }
  });
  app.get("/api/salons/:id", isAuthenticated, route("lecture", async (req, res, id) => {
    const v = await service.vue(req.userId, id);
    v ? res.json(v) : res.status(404).json({ message: "not_found" });
  }));
  app.post("/api/salons/:id/valider", isAuthenticated, route("validation", async (req, res, id) => {
    const g = req.body?.gardees;
    if (!Array.isArray(g) || g.length > 200 || !g.every((x) => typeof x === "string")) return res.status(400).json({ message: "invalide" });
    await repondre(req, res, id, await service.valider(req.userId, id, g));
  }));
  app.post("/api/salons/:id/jours", isAuthenticated, route("jours", async (req, res, id) => {
    const r = await service.jours(req.userId, id, req.body?.jours);
    // Encore proposée, la suite est à refaire aux nouveaux jours ; déjà suivie, il n'y a rien à préparer.
    if (r.ok) await service.lancer(req.userId, id);
    await repondre(req, res, id, r);
  }));
  app.post("/api/salons/:id/annuler", isAuthenticated, route("annulation", async (req, res, id) => repondre(req, res, id, await service.annuler(req.userId, id))));
  app.post("/api/salons/:id/revenir", isAuthenticated, route("retour", async (req, res, id) => repondre(req, res, id, await service.revenir(req.userId, id))));
  app.post("/api/salons/:id/preparer", isAuthenticated, route("préparation", async (req, res, id) => {
    (await service.lancer(req.userId, id)) ? res.status(202).json({ ok: true }) : res.status(404).json({ message: "not_found" });
  }));
  app.post("/api/salons/:id/rencontres", isAuthenticated, route("rencontre", async (req, res, id) => repondre(req, res, id, await service.voir(req.userId, id, req.body ?? {}))));
  app.patch("/api/salons/:id/rencontres/:rid", isAuthenticated, route("note d'une rencontre", async (req, res, id, rid) => repondre(req, res, id, await service.rencontre(req.userId, id, rid, req.body ?? {}))));
  app.post("/api/salons/:id/rencontres/:rid/envoyee", isAuthenticated, route("envoi noté", async (req, res, id, rid) => repondre(req, res, id, await service.envoyee(req.userId, id, rid))));
  app.patch("/api/salons/:id/notes", isAuthenticated, route("notes", async (req, res, id) => repondre(req, res, id, await service.notes(req.userId, id, req.body ?? {}))));
}
