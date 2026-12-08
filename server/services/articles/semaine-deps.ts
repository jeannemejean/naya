/** Chantier D : branchements réels de l'article de la semaine (base, Metricool, IA). */
import { and, eq, gte, inArray, isNotNull, notInArray, sql } from "drizzle-orm";
import { db } from "../../db";
import { content, projects } from "@shared/schema";
import { articlesActifPour } from "./interrupteur";
import { FENETRE_MAX_JOURS } from "./choisir";
import type { DepsArticles } from "./semaine";

const JOUR = 86400000;
const estArticle = and(eq(content.platform, "substack"), eq(content.postFormat, "article"));

export const depsArticles: DepsArticles = {
  actif: (userId) => articlesActifPour(userId),

  async projetsPerso(userId) {
    const l = await db.select({ id: projects.id, type: projects.type }).from(projects).where(eq(projects.userId, userId));
    return l.filter((p) => /personal|perso/i.test(p.type ?? "")).map((p) => p.id);
  },

  async articlesOuverts(userId) {
    const l = await db.select({ id: content.id, creeLe: content.createdAt }).from(content).where(and(
      eq(content.userId, userId), estArticle,
      notInArray(sql`coalesce(${content.contentStatus}, '')`, ["ready", "published", "archived"]),
      sql`${content.publishedAt} is null`,
    ));
    return l.map((x) => ({ id: x.id, creeLe: new Date((x.creeLe ?? new Date()) as Date).toISOString() }));
  },

  async articleCetteSemaine(userId, lundi) {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(content)
      .where(and(eq(content.userId, userId), estArticle, gte(content.createdAt, new Date(`${lundi}T00:00:00Z`))));
    return (r?.n ?? 0) > 0;
  },

  async reels(userId, projectId) {
    const depuis = new Date(Date.now() - (FENETRE_MAX_JOURS + 1) * JOUR);
    const l = await db.select({
      id: content.id, publieLe: content.publishedAt, script: content.script, platformPostId: content.platformPostId, legende: content.body,
    }).from(content).where(and(
      eq(content.userId, userId), eq(content.projectId, projectId), eq(content.platform, "instagram"),
      inArray(content.postFormat, ["reel", "short", "feed_video"]), isNotNull(content.publishedAt), gte(content.publishedAt, depuis),
    ));
    if (!l.length) return [];
    const declines = await db.select({ s: content.sourceId }).from(content)
      .where(and(eq(content.userId, userId), estArticle, inArray(content.sourceId, l.map((x) => x.id))));
    const deja = new Set(declines.map((x) => x.s));
    return l.map((x) => ({
      id: x.id, publieLe: new Date(x.publieLe as Date).toISOString(), script: x.script, platformPostId: x.platformPostId,
      legende: x.legende ?? "", dejaDecline: deja.has(x.id),
    }));
  },

  async stats(userId, projectId, maintenant) {
    const { reelsDuProjet } = await import("../metricool/releve");
    return (await reelsDuProjet(userId, projectId, maintenant)) ?? [];
  },

  async ecrire(userId, projectId, prompt) {
    const { callClaudeWithContext, CLAUDE_MODELS } = await import("../claude");
    return callClaudeWithContext({
      userId, projectId, userMessage: prompt, model: CLAUDE_MODELS.smart, max_tokens: 8000, temperature: 0.6, destinataire: "audience",
    } as any);
  },

  async creerArticle(ligne) {
    const [l] = await db.insert(content).values({ pillar: "article", goal: "autorite", ...ligne } as any).returning({ id: content.id });
    return { id: l.id };
  },

  async archiver(userId, id) {
    await db.update(content).set({ contentStatus: "archived", status: "archived", updatedAt: new Date() } as any)
      .where(and(eq(content.id, id), eq(content.userId, userId)));
  },

  aujourdhui: (maintenant) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(maintenant),

  async prochainJourOuvre(userId, apres) {
    const [{ storage }, { ouvreDe }] = await Promise.all([import("../../storage"), import("../cerveau/couche")]);
    const ouvre = ouvreDe(((await storage.getUserPreferences(userId)) as any)?.workDays ?? null);
    let d = new Date(`${apres}T12:00:00Z`);
    for (let i = 0; i < 14; i++) {
      d = new Date(d.getTime() + JOUR);
      const iso = d.toISOString().slice(0, 10);
      if (ouvre(iso)) return iso;
    }
    return new Date(new Date(`${apres}T12:00:00Z`).getTime() + JOUR).toISOString().slice(0, 10);
  },
};
