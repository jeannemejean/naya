// Connecteur Naya (spec 2026-12-09) : branchements réels (base, règles, propositions).
import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "../../db";
import { connecteurClients, connecteurJetons, content, echangesReel, livrables, projects } from "@shared/schema";
import { FORMATS_A_SCRIPT } from "@shared/articles";
import { creerCarteReel } from "../reels/ajout-deps";
import { creerCarteContenu } from "../contenus/ajout-deps";
import { reglesActives } from "../regles/stockage";
import type { DepsJetons, LigneJeton, TypeJeton } from "./jetons";
import type { DepsOutils, ReelVue } from "./outils";
import type { DepsTout } from "./tout";

/** Interrupteur : CONNECTEUR_USERS (ids séparés par des virgules). Vide : personne. */
export function connecteurActifPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.CONNECTEUR_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean).includes(userId);
}

const versLigne = (l: typeof connecteurJetons.$inferSelect): LigneJeton => ({ ...l, type: l.type as TypeJeton });

export const depsJetons: DepsJetons = {
  async lireClient(clientId) {
    const [c] = await db.select().from(connecteurClients).where(eq(connecteurClients.clientId, clientId));
    return c ? { clientId: c.clientId, nom: c.nom, redirectUris: c.redirectUris, secretHache: c.secretHache } : null;
  },
  async creerClient(c) { await db.insert(connecteurClients).values(c); },
  async creerJeton(j) { await db.insert(connecteurJetons).values(j); },
  async lireJeton(hache) {
    const [j] = await db.select().from(connecteurJetons).where(eq(connecteurJetons.hache, hache));
    return j ? versLigne(j) : null;
  },
  async consommer(id, quand) {
    const l = await db.update(connecteurJetons).set({ utiliseLe: quand })
      .where(and(eq(connecteurJetons.id, id), isNull(connecteurJetons.utiliseLe), isNull(connecteurJetons.revoqueLe)))
      .returning({ id: connecteurJetons.id });
    return l.length === 1;
  },
  async revoquerJeton(id, quand) {
    await db.update(connecteurJetons).set({ revoqueLe: quand }).where(and(eq(connecteurJetons.id, id), isNull(connecteurJetons.revoqueLe)));
  },
  async revoquerPaire(userId, clientId, quand) {
    await db.update(connecteurJetons).set({ revoqueLe: quand })
      .where(and(eq(connecteurJetons.userId, userId), eq(connecteurJetons.clientId, clientId), isNull(connecteurJetons.revoqueLe)));
  },
};

/** Applications connectées : un client avec un jeton de renouvellement vivant. */
export async function applicationsConnectees(userId: string, maintenant: Date) {
  const l = await db.select({
    clientId: connecteurJetons.clientId, nom: connecteurClients.nom,
    depuis: sql<Date>`min(${connecteurJetons.createdAt})`, dernier: sql<Date>`max(${connecteurJetons.createdAt})`,
  }).from(connecteurJetons)
    .innerJoin(connecteurClients, eq(connecteurClients.clientId, connecteurJetons.clientId))
    .where(and(eq(connecteurJetons.userId, userId), eq(connecteurJetons.type, "renouvellement"), isNull(connecteurJetons.revoqueLe),
      isNull(connecteurJetons.utiliseLe), gte(connecteurJetons.expireA, maintenant)))
    .groupBy(connecteurJetons.clientId, connecteurClients.nom);
  return l.map((x) => ({ clientId: x.clientId, nom: x.nom ?? "Application", depuis: new Date(x.depuis).toISOString(), dernier: new Date(x.dernier).toISOString() }));
}

export async function deconnecter(userId: string, clientId: string, maintenant: Date) {
  await depsJetons.revoquerPaire(userId, clientId, maintenant);
}

const jourParis = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d) : null);
const versReel = (l: any): ReelVue & { postFormat: string | null } => ({
  id: l.id, titre: l.title, jour: jourParis(l.scheduledFor ? new Date(l.scheduledFor) : null), script: l.script ?? null,
  consigne: l.consigne ?? null, legende: l.body || null, publie: !!l.publishedAt, postFormat: l.postFormat ?? null,
});

export const depsOutils: DepsOutils = {
  async projetPerso(userId) {
    const l = await db.select({ id: projects.id, nom: projects.name, type: projects.type }).from(projects)
      .where(eq(projects.userId, userId)).orderBy(asc(projects.id));
    const p = l.find((x) => /personal|perso/i.test(x.type ?? ""));
    return p ? { id: p.id, nom: p.nom } : null;
  },
  async projets(userId) {
    const l = await db.select({ id: projects.id, nom: projects.name }).from(projects).where(eq(projects.userId, userId)).orderBy(asc(projects.id));
    return l.map((p) => ({ id: p.id, nom: p.nom ?? `Projet ${p.id}` }));
  },
  async regles(userId, projectId) {
    return (await reglesActives(userId, projectId)).map((r) => ({ texte: r.texte, sens: r.sens }));
  },
  async reels(userId, projectId, de, a) {
    const l = await db.select().from(content).where(and(
      eq(content.userId, userId), eq(content.projectId, projectId), isNull(content.supprimeLe),
      inArray(content.postFormat, [...FORMATS_A_SCRIPT]),
      or(and(gte(content.scheduledFor, de), lte(content.scheduledFor, a)), and(gte(content.publishedAt, de), lte(content.publishedAt, a))),
    )).orderBy(asc(content.scheduledFor)).limit(60);
    return l.map(versReel);
  },
  async reel(userId, id) {
    const [l] = await db.select().from(content).where(and(eq(content.id, id), eq(content.userId, userId), isNull(content.supprimeLe)));
    return l ? versReel(l) : null;
  },
  async echangesRecents(userId, n) {
    const l = await db.select({ corrections: echangesReel.corrections, refus: echangesReel.refus }).from(echangesReel)
      .where(eq(echangesReel.userId, userId)).orderBy(desc(echangesReel.createdAt)).limit(n);
    return l.map((x) => ({ corrections: x.corrections ?? [], refus: x.refus ?? [] }));
  },
  async ecrireScript(userId, id, script) {
    await db.update(content).set({ script, updatedAt: new Date() } as any).where(and(eq(content.id, id), eq(content.userId, userId)));
  },
  async creerReel(userId, projectId, l) {
    return { id: await creerCarteReel(userId, projectId, l, "connecteur") };
  },
  async creerContenu(userId, projectId, c) {
    return { id: await creerCarteContenu(userId, projectId, c, "connecteur") };
  },
  async ajouterEchange(l) { await db.insert(echangesReel).values(l); },
  async proposerRegle(userId, a) {
    const { proposerHorsConversation } = await import("../agent/propositions");
    const r = await proposerHorsConversation(userId, "retenir_regle", a, new Date());
    return "erreur" in r ? { erreur: r.erreur } : { ok: true };
  },
};

export async function echangesDuReel(userId: string, contentId: number) {
  return db.select().from(echangesReel).where(and(eq(echangesReel.userId, userId), eq(echangesReel.contentId, contentId)))
    .orderBy(desc(echangesReel.createdAt)).limit(5);
}

const secretSession = () => {
  const s = process.env.SESSION_SECRET || process.env.JWT_SECRET;
  if (!s) throw new Error("secret absent");
  return s;
};

export const depsTout: DepsTout = {
  async demander(userId, message, depuis) {
    const { tourCompanion } = await import("../../routes-agent");
    return tourCompanion(userId, { message, context: { canal: "connecteur", depuis } });
  },
  async projets(userId) {
    const l = await db.select({ id: projects.id, nom: projects.name }).from(projects).where(eq(projects.userId, userId)).orderBy(asc(projects.id));
    return l.map((p) => ({ id: p.id, nom: p.nom ?? `Projet ${p.id}` }));
  },
  async tache(userId, id) {
    const { storage } = await import("../../storage");
    const t: any = await storage.getTask(id);
    return t && t.userId === userId ? { id: t.id, titre: t.title, projectId: t.projectId ?? null } : null;
  },
  async preparerEnvoi(userId, kind, nom, type) {
    const r2 = await import("../r2-storage");
    if (kind === "fichier") {
      const o = await r2.createPrivateUploadUrl({ userId, filename: nom, contentType: type });
      return { uploadUrl: o.uploadUrl, url: o.key };
    }
    const o = await r2.createUploadUrl({ userId, filename: nom, contentType: type });
    return { uploadUrl: o.uploadUrl, url: o.publicUrl };
  },
  async objetPresent(kind, url) {
    const r2 = await import("../r2-storage");
    const cle = kind === "fichier" ? url : r2.keyFromPublicUrl(url);
    return !!cle && r2.objetExiste(kind === "fichier", cle);
  },
  async livrableExiste(userId, url) {
    const l = await db.select({ id: livrables.id }).from(livrables).where(and(eq(livrables.userId, userId), eq(livrables.url, url))).limit(1);
    return l.length > 0;
  },
  async creerLivrable(l) {
    const { storage } = await import("../../storage");
    const { creerLivrable } = await import("../livrables/service");
    const { livrablesDeps } = await import("../livrables/deps");
    // Comme le dépôt de l'app : sans tâche ni projet, la marque active ; un projet étranger est ignoré.
    let projectId = l.projectId;
    if (projectId == null) projectId = ((await storage.getUserPreferences(l.userId).catch(() => null)) as any)?.activeProjectId ?? null;
    if (projectId != null && !(await storage.getProject(projectId, l.userId))) projectId = null;
    const r = await creerLivrable(livrablesDeps, { ...l, projectId });
    return { id: r.id };
  },
  secret: secretSession,
  base: () => (process.env.CONNECTEUR_BASE_URL || "https://www.hellonaya.app").replace(/\/+$/, ""),
};
