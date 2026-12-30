// Le week-end décidé le vendredi (spec 2026-12-29) : ses routes. Derrière WEEKENDS_USERS.
// Aucune n'envoie de message ni ne publie ; les prénoms et les réponses ne vont pas au journal.
import type { Express } from "express";
import { z } from "zod/v4";
import { samediDe, type Raison, type Reponse } from "@shared/weekend";
import { suivreTravail } from "./arret-propre";
import { isAuthenticated } from "./auth";
import { weekendsActifsPour } from "./services/weekend/interrupteur";
import { fichierAgenda } from "./services/weekend/agenda";
import { avantParams } from "./services/weekend/journal";
import type { apercu } from "./services/weekend/projet";
import type { creneauAgenda, decider } from "./services/weekend/service";
import type { idees } from "./services/weekend/ecrire";
import type { CibleAnnuler, Geste, Issue, VueWeekend } from "./services/weekend/types";

export interface ServiceWeekend {
  vue(userId: string): Promise<VueWeekend>;
  idees(userId: string, o: { autres: boolean }): ReturnType<typeof idees>;
  decider(userId: string, x: Parameters<typeof decider>[1]): Promise<Issue>;
  geste(userId: string, g: Geste, cible?: CibleAnnuler): Promise<Issue>;
  repondre(userId: string, r: Reponse, raison: Raison | null): Promise<Issue>;
  cocherCourse(userId: string, index: number, coche: boolean): Promise<Issue>;
  /** Ce que Naya écrit pour la décision du moment ; sans effet si c'est déjà fait ou déjà tenté. */
  preparer(userId: string): Promise<void>;
  creneau(userId: string): ReturnType<typeof creneauAgenda>;
  /** Undefined : ce projet n'existe pas, ou n'est pas à elle. */
  projet(userId: string, id: number): Promise<{ seFaitLeWeekend: boolean } | undefined>;
  apercu(userId: string, id: number): ReturnType<typeof apercu>;
  allumer(userId: string, id: number): Promise<Issue>;
  eteindre(userId: string, id: number): Promise<Issue>;
  refuser(userId: string, id: number): Promise<Issue>;
}

const charger = async () => {
  const [{ depsWeekend }, service] = await Promise.all([import("./services/weekend/deps"), import("./services/weekend/service")]);
  return { d: depsWeekend, service };
};
const ecrire = async () => {
  const [{ depsEcrire }, e] = await Promise.all([import("./services/weekend/ecrire-deps"), import("./services/weekend/ecrire")]);
  return { d: depsEcrire, e };
};
const projets = async () => {
  const [{ depsProjetWeekend }, p] = await Promise.all([import("./services/weekend/projet-deps"), import("./services/weekend/projet")]);
  return { d: depsProjetWeekend, p };
};
const reel: ServiceWeekend = {
  async vue(u) { const c = await charger(); return c.service.vue(u, c.d); },
  async idees(u, o) { const c = await ecrire(); return c.e.idees(u, o, c.d); },
  async decider(u, x) { const c = await charger(); return c.service.decider(u, x, c.d); },
  async geste(u, g, cible) { const c = await charger(); return c.service.geste(u, g, c.d, cible); },
  async repondre(u, r, raison) { const c = await charger(); return c.service.repondre(u, r, raison, c.d); },
  async cocherCourse(u, i, coche) { const c = await charger(); return c.service.cocherCourse(u, i, coche, c.d); },
  async preparer(u) { const c = await ecrire(); await c.e.preparer(u, samediDe(c.d.maintenant()), c.d); },
  async creneau(u) { const c = await charger(); return c.service.creneauAgenda(u, c.d); },
  async projet(u, id) { const c = await projets(); return c.d.projet(u, id); },
  async apercu(u, id) { const c = await projets(); return c.p.apercu(u, id, c.d); },
  async allumer(u, id) { const c = await projets(); return c.p.allumer(u, id, c.d); },
  async eteindre(u, id) { const c = await projets(); return c.p.eteindre(u, id, c.d); },
  async refuser(u, id) { const c = await projets(); return c.p.refuser(u, id, c.d); },
};

const court = (n: number) => z.string().trim().max(n);
const HEURE = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const IDEES = z.strictObject({ autres: z.boolean() });
const DECIDER = z.strictObject({
  choix: z.enum(["cuisiner", "monde", "bouger", "rien", "autre"]),
  jour: z.iso.date().optional(), heure: HEURE.optional(),
  // L'idée telle que l'écran l'a reçue : seul le titre est cru par le service.
  idee: z.strictObject({ titre: court(200), dureeMin: z.number().default(0), pourquoi: court(200).default("") }).optional(),
  quoi: court(200).optional(), qui: court(80).optional(),
});
const GESTE = z.discriminatedUnion("geste", [
  z.strictObject({ geste: z.enum(["pas_maintenant", "pas_cette_fois", "changer", "flemme"]) }),
  z.strictObject({ geste: z.literal("annuler"), cible: z.enum(["reponse", "statut", "flemme"]) }),
]);
const REPONSE = z.strictObject({
  reponse: z.enum(["fait", "flemme", "pas_fait"]),
  raison: z.enum(["pas_envie", "pas_le_temps", "trop_gros", "mieux_a_faire"]).nullish(),
});
const COURSE = z.strictObject({ index: z.number().int().min(0), coche: z.boolean() });
const PROJET = z.strictObject({ action: z.enum(["allumer", "eteindre", "refuser"]) });

const STATUTS = { introuvable: 404, invalide: 400, trop_tard: 409, prise: 409, passee: 409 } as const;
const journal = (nom: string, e: unknown) => console.error(`[weekend] ${nom} :`, avantParams(e));
const sansCache = (_req: any, res: any, next: () => void) => { res.setHeader("Cache-Control", "no-store"); next(); };
const nonTrouve = (res: any) => res.status(404).json({ message: "not_found" });

export function registerWeekendRoutes(app: Express, service: ServiceWeekend = reel): void {
  /** Connexion, puis interrupteur, avant tout : sans l'option, aucun service n'est appelé. */
  const route = (methode: "get" | "post", chemin: string, nom: string, traiter: (req: any, res: any) => Promise<unknown>) =>
    app[methode](chemin, sansCache, isAuthenticated, async (req: any, res: any) => {
      try {
        if (!weekendsActifsPour(req.userId)) return chemin === "/api/weekend" ? res.json({ actif: false }) : nonTrouve(res);
        await traiter(req, res);
      } catch (e) {
        journal(nom, e);
        if (!res.headersSent) res.status(500).json({ message: "weekend_indisponible" });
      }
    });
  /** Un POST : le corps vérifié, ou 400. */
  const avecCorps = <T>(chemin: string, nom: string, schema: z.ZodType<T>, traiter: (req: any, res: any, corps: T) => Promise<unknown>) =>
    route("post", `/api/weekend${chemin}`, nom, async (req, res) => {
      const lu = schema.safeParse(req.body ?? {});
      if (!lu.success) return res.status(400).json({ erreur: "invalide" });
      await traiter(req, res, lu.data);
    });

  const vue = async (userId: string) => ({ actif: true as const, ...(await service.vue(userId)) });
  /** En fond : la réponse ne l'attend pas, mais une mise en ligne, oui (la recette finit de s'écrire). */
  const preparer = (userId: string) => void suivreTravail("préparation du week-end", service.preparer(userId)).catch((e) => journal("préparation", e));
  /** Le geste, puis la vue relue (réussi, ou refusé parce que les choses ont changé) : l'écran se redessine. */
  const repondre = async (req: any, res: any, r: Issue) => {
    if (r.ok) return res.json({ vue: await vue(req.userId) });
    const statut = STATUTS[r.erreur];
    res.status(statut).json({ erreur: r.erreur, proposition: r.proposition, ...(statut === 409 && { vue: await vue(req.userId) }) });
  };

  route("get", "/api/weekend", "lecture", async (req, res) => res.json(await vue(req.userId)));
  avecCorps("/idees", "idées", IDEES, async (req, res, c) => {
    const f = await service.idees(req.userId, c);
    res.json({ ...f, vue: await vue(req.userId) });
  });
  avecCorps("/decider", "choix", DECIDER, async (req, res, c) => {
    const r = await service.decider(req.userId, c);
    if (r.ok) preparer(req.userId);
    await repondre(req, res, r);
  });
  avecCorps("/geste", "geste", GESTE, async (req, res, c) => {
    const cible = c.geste === "annuler" ? c.cible : undefined;
    const r = await service.geste(req.userId, c.geste, cible);
    // Défaire « Pas cette fois » repose une décision neuve : elle est à préparer.
    if (r.ok && cible === "statut") preparer(req.userId);
    await repondre(req, res, r);
  });
  avecCorps("/reponse", "réponse", REPONSE, async (req, res, c) => repondre(req, res, await service.repondre(req.userId, c.reponse, c.raison ?? null)));
  avecCorps("/courses", "courses", COURSE, async (req, res, c) => repondre(req, res, await service.cocherCourse(req.userId, c.index, c.coche)));

  route("get", "/api/weekend/agenda.ics", "agenda", async (req, res) => {
    const c = await service.creneau(req.userId);
    if (!c) return nonTrouve(res);
    const { samedi, ...creneau } = c;
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="week-end-${samedi}.ics"`);
    res.send(fichierAgenda({
      ...creneau, uid: `weekend-${samedi}@hellonaya.app`, description: "",
      // Les secondes depuis 2026 : un fichier repris plus tard l'emporte toujours sur le précédent.
      revision: Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 1000),
    }));
  });

  /** La page d'un projet : l'aperçu et le réglage. Null : ce projet n'est pas à elle. */
  const etatProjet = async (userId: string, id: number) => {
    const p = await service.projet(userId, id);
    return p ? { seFaitLeWeekend: p.seFaitLeWeekend, ...(await service.apercu(userId, id)) } : null;
  };
  const idPositif = (v: string) => (/^\d{1,9}$/.test(v) && Number(v) > 0 ? Number(v) : null);
  route("get", "/api/weekend/projet/:id", "projet", async (req, res) => {
    const id = idPositif(req.params.id);
    const etat = id && (await etatProjet(req.userId, id));
    etat ? res.json(etat) : nonTrouve(res);
  });
  avecCorps("/projet/:id", "réglage du projet", PROJET, async (req, res, c) => {
    const id = idPositif(req.params.id);
    // Vérifié ici aussi : rien n'est lancé sur le projet d'une autre.
    if (!id || !(await service.projet(req.userId, id))) return nonTrouve(res);
    if (!(await service[c.action](req.userId, id)).ok) return nonTrouve(res);
    const etat = await etatProjet(req.userId, id);
    etat ? res.json(etat) : nonTrouve(res);
  });
}
