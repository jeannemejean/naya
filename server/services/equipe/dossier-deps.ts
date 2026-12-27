// Lectures de l'équipe : l'état des projets (ce qu'on sait, ce qui manque) et le dossier du projet
// (ce qui vient de se passer). Requêtes groupées et parallèles : une lecture coûte ~250 ms en prod.
// Chaque source est lue à part : une panne n'efface que sa ligne.
import { and, asc, count, desc, eq, gte, inArray, isNull, like, lte, or } from "drizzle-orm";
import { db } from "../../db";
import {
  brandDna, campaigns, content, leads, livrables, memoryEntries, projectGoals, projectProofs, projects, taskFeedback, tasks,
} from "@shared/schema";
import { CHAMP_ADN, type CleAdn, type EtatProjet } from "./informations";
import { intituleDe, type Dossier } from "./dossier";
import { PREFIXE_REPONSE, texteDeReponse } from "./reponses";
import { objectifsPortes } from "../strategie/garde";

const JOUR = 86_400_000;
const FENETRE = 14 * JOUR;

async function prudent<T>(nom: string, f: () => Promise<T>, defaut: T): Promise<T> {
  try { return await f(); } catch (e: any) { console.error(`[equipe] ${nom} :`, e?.message ?? e); return defaut; }
}
const jourCourt = (d: Date | string | null) =>
  d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" }) : "";

type LigneReponse = { projectId: number | null; type: string; contenu: string; le: Date };
async function reponsesDe(userId: string, projetIds: number[]): Promise<LigneReponse[]> {
  if (!projetIds.length) return [];
  const l = await db.select({ projectId: memoryEntries.projectId, type: memoryEntries.entryType, contenu: memoryEntries.content, le: memoryEntries.createdAt })
    .from(memoryEntries).where(and(
      eq(memoryEntries.userId, userId), inArray(memoryEntries.projectId, projetIds),
      like(memoryEntries.entryType, `${PREFIXE_REPONSE}%`), isNull(memoryEntries.supersededAt),
    )).orderBy(desc(memoryEntries.createdAt));
  return l.map((r) => ({ ...r, le: r.le ?? new Date(0) }));
}

/** Ce que Naya sait de chaque projet. `projetId` : un seul ; sinon tous les projets actifs. */
export async function chargerEtats(userId: string, projetId?: number): Promise<EtatProjet[]> {
  const ps = await db.select().from(projects).where(and(
    eq(projects.userId, userId), ...(projetId != null ? [eq(projects.id, projetId)] : [or(eq(projects.projectStatus, "active"), isNull(projects.projectStatus))!]),
  )).orderBy(desc(projects.isPrimary), asc(projects.createdAt)).limit(30);
  if (!ps.length) return [];
  const ids = ps.map((p) => p.id);
  // Un manque annoncé à tort ferait redemander ce qu'elle a déjà dit : ici, une panne remonte.
  const [adns, objectifs, preuves, reponses, tous, portes] = await Promise.all([
    db.select().from(brandDna).where(and(eq(brandDna.userId, userId), or(isNull(brandDna.projectId), inArray(brandDna.projectId, ids)))),
    db.select().from(projectGoals).where(and(inArray(projectGoals.projectId, ids), eq(projectGoals.status, "active"))).orderBy(asc(projectGoals.createdAt)),
    db.select({ projectId: projectProofs.projectId, n: count() }).from(projectProofs).where(and(eq(projectProofs.userId, userId), inArray(projectProofs.projectId, ids))).groupBy(projectProofs.projectId),
    reponsesDe(userId, ids),
    db.select({ n: count() }).from(projects).where(eq(projects.userId, userId)),
    objectifsPortes(userId),
  ]);
  const global = adns.find((a) => a.projectId == null);
  const seul = Number(tous[0]?.n ?? 0) === 1;
  return ps.map((p) => {
    const adn: any = adns.find((a) => a.projectId === p.id) ?? (p.isPrimary || seul ? global : undefined) ?? {};
    const champs = Object.fromEntries((Object.entries(CHAMP_ADN) as [CleAdn, string][]).map(([cle, champ]) => {
      const v = adn[champ];
      return [cle, v == null ? null : typeof v === "string" ? v : Array.isArray(v) && !v.length ? null : JSON.stringify(v)];
    })) as EtatProjet["adn"];
    return {
      id: p.id, nom: p.name, priorite: p.priorityLevel ?? null, statut: p.projectStatus ?? null, intention: p.monetizationIntent ?? null,
      note: p.statusNote ?? null, noteLe: p.updatedAt ?? null, adn: champs,
      preuves: Number(preuves.find((x) => x.projectId === p.id)?.n ?? 0),
      objectifs: objectifs.filter((g) => g.projectId === p.id).map((g) => ({
        id: g.id, titre: g.title, type: g.goalType, mode: g.successMode, cible: g.targetValue ?? null, actuel: g.currentValue ?? null, echeance: g.dueDate ?? null,
        ...(portes.has(g.id) ? { strategie: true } : {}),
      })),
      reponses: new Map(reponses.filter((r) => r.projectId === p.id).map((r) => [r.type.slice(PREFIXE_REPONSE.length), { texte: texteDeReponse(r.contenu), le: r.le }])),
    };
  });
}

/** Ses réponses sur ce projet, la plus récente d'abord. */
export async function chargerReponses(userId: string, projetId: number): Promise<Dossier["reponses"]> {
  return (await reponsesDe(userId, [projetId])).map((r) => {
    const cle = r.type.slice(PREFIXE_REPONSE.length);
    const tete = r.contenu.split("\n")[0].replace(/\s*\([^()]*\)\s*:$/, "").trim();
    return { cle, intitule: tete || intituleDe(cle), texte: texteDeReponse(r.contenu), le: jourCourt(r.le) };
  });
}

const ETAPES: Record<string, string> = { in_discussion: "discussion en cours", proposal_sent: "proposition envoyée" };

/** Ce qui vient de se passer sur ce projet (14 jours). */
export async function chargerDossier(userId: string, projetId: number, maintenant: Date): Promise<Dossier> {
  const depuis = new Date(maintenant.getTime() - FENETRE);
  const [faites, bloquees, refus, camps, nContacts, attendent, parues, prevues, reponses] = await Promise.all([
    prudent("tâches faites", async () => {
      const l = await db.select({ id: tasks.id, titre: tasks.title, le: tasks.completedAt }).from(tasks).where(and(
        eq(tasks.userId, userId), eq(tasks.projectId, projetId), eq(tasks.completed, true), gte(tasks.completedAt, depuis),
      )).orderBy(desc(tasks.completedAt)).limit(12);
      const rendus = l.length ? await db.select({ taskId: livrables.taskId, texte: livrables.content }).from(livrables)
        .where(and(eq(livrables.userId, userId), inArray(livrables.taskId, l.map((t) => t.id)))).orderBy(desc(livrables.createdAt)) : [];
      return l.map((t) => ({ titre: t.titre, le: jourCourt(t.le), resultat: rendus.find((r) => r.taskId === t.id && r.texte?.trim())?.texte ?? null }))
        // Celles qui ont donné quelque chose d'abord : c'est ce qui nourrit la suite.
        .sort((a, b) => Number(!!b.resultat) - Number(!!a.resultat));
    }, [] as Dossier["faites"]),
    prudent("tâches repoussées", async () => (await db.select({ titre: tasks.title, reports: tasks.learnedAdjustmentCount }).from(tasks).where(and(
      eq(tasks.userId, userId), eq(tasks.projectId, projetId), eq(tasks.completed, false), isNull(tasks.archivedAt), gte(tasks.learnedAdjustmentCount, 3),
    )).orderBy(desc(tasks.learnedAdjustmentCount)).limit(4)).map((t) => ({ titre: t.titre, reports: t.reports ?? 0 })), [] as Dossier["bloquees"]),
    prudent("refus", async () => (await db.select({ titre: taskFeedback.taskTitle, raison: taskFeedback.freeText }).from(taskFeedback).where(and(
      eq(taskFeedback.userId, userId), eq(taskFeedback.projectId, projetId), inArray(taskFeedback.feedbackType, ["deleted", "dismissed", "refused"]),
      gte(taskFeedback.createdAt, new Date(maintenant.getTime() - 30 * JOUR)),
    )).orderBy(desc(taskFeedback.createdAt)).limit(5)).map((r) => ({ titre: r.titre, raison: r.raison ?? "" })), [] as Dossier["refusees"]),
    prudent("campagnes", async () => (await db.select({ nom: campaigns.name, objectif: campaigns.objective, fin: campaigns.endDate }).from(campaigns).where(and(
      eq(campaigns.userId, userId), eq(campaigns.projectId, projetId), eq(campaigns.status, "active"),
    )).limit(3)), [] as Dossier["campagnes"]),
    prudent("prospection", async () => Number((await db.select({ n: count() }).from(leads).where(and(
      eq(leads.userId, userId), eq(leads.projectId, projetId), inArray(leads.stage, ["connection_sent", "connected", "followup1_sent", "followup2_sent", "in_discussion", "proposal_sent"]),
    )))[0]?.n ?? 0), 0),
    prudent("discussions", async () => (await db.select({ nom: leads.name, etape: leads.stage }).from(leads).where(and(
      eq(leads.userId, userId), eq(leads.projectId, projetId), inArray(leads.stage, Object.keys(ETAPES)),
    )).orderBy(desc(leads.lastContactDate)).limit(5)).map((l) => ({ nom: l.nom, etape: ETAPES[l.etape ?? ""] ?? "en cours" })), [] as Dossier["prospection"]["attendent"]),
    prudent("publications parues", async () => Number((await db.select({ n: count() }).from(content).where(and(
      eq(content.userId, userId), eq(content.projectId, projetId), isNull(content.supprimeLe), gte(content.publishedAt, depuis),
    )))[0]?.n ?? 0), 0),
    prudent("publications prévues", async () => Number((await db.select({ n: count() }).from(content).where(and(
      eq(content.userId, userId), eq(content.projectId, projetId), isNull(content.supprimeLe), isNull(content.publishedAt),
      gte(content.scheduledFor, maintenant), lte(content.scheduledFor, new Date(maintenant.getTime() + FENETRE)),
    )))[0]?.n ?? 0), 0),
    prudent("réponses", () => chargerReponses(userId, projetId), [] as Dossier["reponses"]),
  ]);
  return { faites, bloquees, refusees: refus, campagnes: camps, prospection: { enCours: nContacts, attendent }, publications: { parues, prevues }, reponses };
}
