// Communauté (chantier 4, spec 2026-12-06-communaute) : lire les messages triés, répondre, ignorer,
// annuler une réponse en attente, supprimer ou ré-afficher, reclasser, ajouter aux prospects (un
// lead simple, sans campagne ni envoi), régler chaque compte. Hors COMMUNAUTE_USERS : 404.
import type { Express } from "express";
import type { InsertLead, MessageCommunaute, ReglageCommunaute } from "@shared/schema";
import type { PropositionVue } from "@shared/agent";
import { isAuthenticated } from "./auth";
import { communauteActivePour } from "./services/fil/interrupteur";
import { metricoolCommunautePour } from "./services/communaute/source";
import { finFenetre } from "./services/communaute/pur";
import { PERM_COMMENTAIRES, PERM_MESSAGES } from "./services/communaute/releve";
import { messagesPriveesActifs } from "./services/social-oauth";
import type { Regle } from "./services/regles/pur";
import { fichePourMessage, prospectExistant } from "./services/communaute/prospect";
import type { LeadConnu } from "./services/engagement/regles";

export type Onglet = "a_toi" | "journal" | "tout";
type Resultat = { ok: true } | { ok: false; erreur: string };

export interface DepsRoutesCommunaute {
  actif(userId: string): boolean;
  comptes(userId: string): Promise<{ id: number; nom: string; projectId: number | null; permissions: string[] }[]>;
  reglage(userId: string, compte: { id: number; projectId: number | null }): Promise<ReglageCommunaute>;
  majReglage(compteId: number, patch: Partial<ReglageCommunaute>): Promise<void>;
  projet(userId: string, projectId: number): Promise<{ id: number; name: string } | null>;
  messages(userId: string, onglet: Onglet, compteId: number | null): Promise<MessageCommunaute[]>;
  /** Début du texte des posts Naya (contentId → texte). */
  legendes(userId: string, contentIds: number[]): Promise<Map<number, string>>;
  message(userId: string, id: number): Promise<MessageCommunaute | null>;
  envoyer(userId: string, id: number, texte: string): Promise<Resultat>;
  ignorer(userId: string, id: number): Promise<Resultat>;
  annuler(userId: string, id: number): Promise<Resultat>;
  supprimerReponse(userId: string, id: number): Promise<Resultat>;
  reafficher(userId: string, id: number): Promise<Resultat>;
  majMessage(id: number, patch: Partial<MessageCommunaute>): Promise<void>;
  prolongerRodage(compteId: number, maintenant: Date): Promise<void>;
  proposerRegle(userId: string, projectId: number, messageId: number, proposee: string, envoyee: string): Promise<PropositionVue | null>;
  creerLead(lead: InsertLead): Promise<{ id: number }>;
  /** Les prospects de l'utilisatrice, hors archivés. */
  prospects(userId: string): Promise<(LeadConnu & { id: number })[]>;
  reglesCommunaute(userId: string, projectId: number): Promise<Regle[]>;
  /** Vrai si la communauté de l'utilisatrice passe par Metricool (lit sans permission Instagram). */
  viaMetricool?(userId: string): boolean;
  /** Retire une règle de réponse (portée communauté) de l'utilisatrice ; faux si introuvable. */
  retirerRegle(userId: string, id: number): Promise<boolean>;
  /** Une réponse encore en attente repasse « à toi » (elle ne partira pas) ; faux sinon. */
  remettreAToi(id: number): Promise<boolean>;
  now(): Date;
}

const id = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const STATUT_HTTP: Record<string, number> = { introuvable: 404, deja_traite: 409, fenetre_fermee: 409, envoi: 502 };
const ONGLETS: Onglet[] = ["a_toi", "journal", "tout"];

export function vueMessage(m: MessageCommunaute, legendes: Map<number, string>) {
  return {
    id: m.id, socialAccountId: m.socialAccountId, type: m.type, auteurHandle: m.auteurHandle, auteurNom: m.auteurNom,
    texte: m.texte, recuLe: m.recuLe.toISOString(), categorie: m.categorie, categorieCorrigee: m.categorieCorrigee, motif: m.motif,
    raison: m.raison, prospect: m.prospect, important: m.important, statut: m.statut, brouillon: m.brouillon, texteEnvoye: m.texteEnvoye,
    envoyerApres: m.envoyerApres?.toISOString() ?? null, leadId: m.leadId,
    legendePost: m.contentId != null ? legendes.get(m.contentId) ?? null : null,
    finFenetre: m.type === "message_prive" ? finFenetre(m.recuLe).toISOString() : null,
  };
}
export type VueMessage = ReturnType<typeof vueMessage>;

export const depsRoutesCommunaute: DepsRoutesCommunaute = {
  actif: (u) => communauteActivePour(u),
  comptes: async (u) => (await (await import("./services/communaute/releve-deps")).comptesCommunaute(u))
    .map((c) => ({ id: c.id, nom: c.accountName, projectId: c.projectId, permissions: c.permissions })),
  reglage: async (u, c) => (await import("./services/communaute/releve-deps")).reglageDe({ id: c.id, userId: u, projectId: c.projectId }),
  majReglage: async (c, p) => (await import("./services/communaute/releve-deps")).majReglage(c, p),
  projet: async (u, p) => {
    const { storage } = await import("./storage");
    const pr = await storage.getProject(p, u);
    return pr ? { id: pr.id, name: pr.name } : null;
  },
  messages: async (u, o, c) => (await import("./services/communaute/stockage")).messagesDe(u, o, c),
  legendes: async (u, ids) => (await import("./services/communaute/stockage")).legendesDe(u, ids),
  message: async (u, i) => (await import("./services/communaute/envoi-deps")).depsEnvoi.message(u, i),
  envoyer: async (u, i, t) => {
    const [{ envoyerReponseManuelle }, { depsEnvoiPour }] = await Promise.all([import("./services/communaute/envoi"), import("./services/communaute/envoi-deps")]);
    return envoyerReponseManuelle(await depsEnvoiPour(u), u, i, t);
  },
  ignorer: async (u, i) => {
    const [e, { depsEnvoiPour }] = await Promise.all([import("./services/communaute/envoi"), import("./services/communaute/envoi-deps")]);
    const depsEnvoi = await depsEnvoiPour(u);
    return e.ignorer(depsEnvoi, u, i);
  },
  annuler: async (u, i) => {
    const [e, { depsEnvoiPour }] = await Promise.all([import("./services/communaute/envoi"), import("./services/communaute/envoi-deps")]);
    const depsEnvoi = await depsEnvoiPour(u);
    return e.annulerReponse(depsEnvoi, u, i);
  },
  supprimerReponse: async (u, i) => {
    const [e, { depsEnvoiPour }] = await Promise.all([import("./services/communaute/envoi"), import("./services/communaute/envoi-deps")]);
    const depsEnvoi = await depsEnvoiPour(u);
    return e.supprimerReponse(depsEnvoi, u, i);
  },
  reafficher: async (u, i) => {
    const [e, { depsEnvoiPour }] = await Promise.all([import("./services/communaute/envoi"), import("./services/communaute/envoi-deps")]);
    const depsEnvoi = await depsEnvoiPour(u);
    return e.reafficher(depsEnvoi, u, i);
  },
  majMessage: async (i, p) => (await import("./services/communaute/releve-deps")).majMessage(i, p),
  prolongerRodage: async (c, m) => (await import("./services/communaute/envoi-deps")).depsEnvoi.prolongerRodage(c, m),
  proposerRegle: async (u, p, i, a, b) => {
    const { proposerRegleCommunaute, depsRegleCommunaute } = await import("./services/communaute/regle");
    return proposerRegleCommunaute(depsRegleCommunaute, u, p, i, a, b);
  },
  creerLead: async (l) => ({ id: (await (await import("./storage")).storage.createLead(l)).id }),
  prospects: async (u) => (await import("./storage")).storage.getLeads(u),
  viaMetricool: (u) => metricoolCommunautePour(u),
  reglesCommunaute: async (u, p) => (await import("./services/regles/stockage")).reglesCommunaute(u, p),
  retirerRegle: async (u, i) => {
    const { regleDe, reglesCommunaute, retirerRegle } = await import("./services/regles/stockage");
    const r = await regleDe(u, i);
    if (!r || r.projectId == null || !(await reglesCommunaute(u, r.projectId)).some((x) => x.id === i)) return false;
    return retirerRegle(u, i);
  },
  remettreAToi: async (i) => (await import("./services/communaute/envoi-deps")).depsEnvoi.majSiStatut(i, ["reponse_en_attente"], { statut: "a_toi" }),
  now: () => new Date(),
};

export function registerCommunauteRoutes(app: Express, deps: DepsRoutesCommunaute = depsRoutesCommunaute): void {
  app.get("/api/communaute/actif", isAuthenticated, (req: any, res) => {
    res.json({ actif: deps.actif(req.userId) });
  });

  app.use(["/api/communaute/messages", "/api/communaute/reglages", "/api/communaute/regles"], isAuthenticated, (req: any, res, next) => {
    if (!deps.actif(req.userId)) return res.status(404).json({ message: "not_found" });
    next();
  });

  const prudent = (f: (req: any, res: any) => Promise<unknown>) => async (req: any, res: any) => {
    try { await f(req, res); } catch (e: any) { console.error("[communaute]", e?.message ?? e); if (!res.headersSent) res.status(500).json({ message: "communaute_failed" }); }
  };
  const repondre = (res: any, r: Resultat, extra: Record<string, unknown> = {}) =>
    r.ok ? res.json({ ok: true, ...extra }) : res.status(STATUT_HTTP[r.erreur] ?? 400).json({ ok: false, erreur: r.erreur });

  app.get("/api/communaute/messages", prudent(async (req, res) => {
    const onglet: Onglet = ONGLETS.includes(req.query.onglet) ? req.query.onglet : "a_toi";
    const compteId = id(req.query.compte);
    const maintenant = deps.now();
    const comptes = await deps.comptes(req.userId);
    const metricool = deps.viaMetricool?.(req.userId) ?? false;
    const vueComptes = [];
    for (const c of comptes) {
      const reglage = await deps.reglage(req.userId, c);
      const projectId = reglage.projectId ?? c.projectId;
      const projet = projectId != null ? await deps.projet(req.userId, projectId) : null;
      vueComptes.push({
        id: c.id, nom: c.nom, projectId, projetNom: projet?.name ?? null,
        reglage: { repondSeule: reglage.repondSeule, pauseJusqua: reglage.pauseJusqua?.toISOString() ?? null, rodageJusqua: reglage.rodageJusqua?.toISOString() ?? null },
        permissions: metricool
          ? { commentaires: true, messages: c.id > 0 }
          : { commentaires: c.permissions.includes(PERM_COMMENTAIRES), messages: messagesPriveesActifs() && c.permissions.includes(PERM_MESSAGES) },
      });
      if (onglet === "journal" && (compteId == null || compteId === c.id)) await deps.majReglage(c.id, { revueVueLe: maintenant });
    }
    const messages = await deps.messages(req.userId, onglet, compteId);
    const ids = Array.from(new Set(messages.map((m) => m.contentId).filter((x): x is number => x != null)));
    const legendes = ids.length ? await deps.legendes(req.userId, ids) : new Map<number, string>();
    // Une fiche supprimée ou archivée depuis n'est plus un lien : « Ajouter aux prospects » revient.
    const vivantes = messages.some((m) => m.leadId != null) ? new Set((await deps.prospects(req.userId)).map((f) => f.id)) : new Set<number>();
    res.json({
      comptes: vueComptes,
      messages: messages.map((m) => vueMessage({ ...m, leadId: m.leadId != null && vivantes.has(m.leadId) ? m.leadId : null }, legendes)),
    });
  }));

  app.post("/api/communaute/messages/:id/envoyer", prudent(async (req, res) => {
    const i = id(req.params.id);
    const texte = typeof req.body?.texte === "string" ? req.body.texte.trim() : "";
    if (i == null) return res.status(404).json({ message: "not_found" });
    if (!texte || texte.length > 2000) return res.status(400).json({ message: "texte" });
    const avant = await deps.message(req.userId, i);
    const r = await deps.envoyer(req.userId, i, texte);
    if (!r.ok) return repondre(res, r);
    const proposee = (avant?.brouillon ?? "").trim();
    const projectId = avant?.projectId ?? null;
    const proposition = avant && proposee && proposee !== texte && projectId != null
      ? await deps.proposerRegle(req.userId, projectId, i, proposee, texte)
      : null;
    res.json({ ok: true, proposition });
  }));

  const action = (chemin: string, f: (u: string, i: number) => Promise<Resultat>) =>
    app.post(`/api/communaute/messages/:id/${chemin}`, prudent(async (req, res) => {
      const i = id(req.params.id);
      if (i == null) return res.status(404).json({ message: "not_found" });
      repondre(res, await f(req.userId, i));
    }));
  action("ignorer", (u, i) => deps.ignorer(u, i));
  action("annuler", (u, i) => deps.annuler(u, i));
  action("supprimer-reponse", (u, i) => deps.supprimerReponse(u, i));
  action("reafficher", (u, i) => deps.reafficher(u, i));

  app.post("/api/communaute/messages/:id/reclasser", prudent(async (req, res) => {
    const i = id(req.params.id);
    const categorie = req.body?.categorie;
    if (categorie !== "simple" && categorie !== "a_toi") return res.status(400).json({ message: "categorie" });
    const m = i != null ? await deps.message(req.userId, i) : null;
    if (!m) return res.status(404).json({ message: "not_found" });
    await deps.majMessage(m.id, { categorieCorrigee: categorie });
    if (categorie === "a_toi") {
      await deps.remettreAToi(m.id);
      await deps.prolongerRodage(m.socialAccountId, deps.now());
    }
    res.json({ ok: true });
  }));

  app.post("/api/communaute/messages/:id/prospect", prudent(async (req, res) => {
    const i = id(req.params.id);
    const m = i != null ? await deps.message(req.userId, i) : null;
    if (!m) return res.status(404).json({ message: "not_found" });
    const fiches = await deps.prospects(req.userId);
    const existant = fiches.some((f) => f.id === m.leadId) ? m.leadId : prospectExistant(m, fiches);
    const leadId = existant ?? (await deps.creerLead(fichePourMessage(req.userId, m))).id;
    if (leadId !== m.leadId) await deps.majMessage(m.id, { leadId });
    res.json({ ok: true, leadId, existait: existant != null });
  }));

  app.get("/api/communaute/regles", prudent(async (req, res) => {
    const p = id(req.query.projet);
    if (p == null || !(await deps.projet(req.userId, p))) return res.status(404).json({ message: "not_found" });
    res.json({ regles: await deps.reglesCommunaute(req.userId, p) });
  }));

  app.delete("/api/communaute/regles/:id", prudent(async (req, res) => {
    const i = id(req.params.id);
    if (i == null || !(await deps.retirerRegle(req.userId, i))) return res.status(404).json({ message: "not_found" });
    res.json({ ok: true });
  }));

  app.patch("/api/communaute/reglages/:compteId", prudent(async (req, res) => {
    const compteId = id(req.params.compteId);
    const compte = (await deps.comptes(req.userId)).find((c) => c.id === compteId);
    if (!compte) return res.status(404).json({ message: "not_found" });
    const reglage = await deps.reglage(req.userId, compte);
    const patch: Partial<ReglageCommunaute> = {};
    if (req.body?.projectId !== undefined) {
      if (req.body.projectId === null) patch.projectId = null;
      else {
        const p = id(req.body.projectId);
        if (p == null || !(await deps.projet(req.userId, p))) return res.status(404).json({ message: "projet" });
        patch.projectId = p;
      }
    }
    const projetFinal = patch.projectId !== undefined ? patch.projectId : (reglage.projectId ?? compte.projectId);
    if (typeof req.body?.repondSeule === "boolean") {
      if (req.body.repondSeule && projetFinal == null) return res.status(400).json({ message: "sans_projet" });
      patch.repondSeule = req.body.repondSeule;
    }
    if (typeof req.body?.pause24h === "boolean") {
      patch.pauseJusqua = req.body.pause24h ? new Date(deps.now().getTime() + 24 * 3600_000) : null;
    }
    if (Object.keys(patch).length) await deps.majReglage(compte.id, patch);
    res.json({ ok: true });
  }));
}
