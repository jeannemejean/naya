// La recherche de l'écran (⌘K, « Rechercher ») : tout ce qui est à elle, sans se soucier des accents,
// et chaque résultat sait où il s'ouvre. Par mots seulement : aucun appel à l'IA, elle tape en direct.
// L'ancienne fouillait les quelques tâches et les 50 posts déjà chargés, à l'accent près, et menait à
// l'accueil (16 déc. 2026).
import { and, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "../db";
import { content, inboxConversations, inboxMessages, leads, livrables, projects, prospectionCampaigns, quickCaptureEntries, tasks, type Task } from "@shared/schema";
import { lundiDe } from "@shared/atelier";
import { parisTodayString } from "../utils/timezone";
import { calculerScore, extraireAutour, extraireMots, motifIlike, normaliser } from "./agent/recherche";

export type TypeResultat = "tache" | "contenu" | "prospect" | "campagne" | "projet" | "reponse" | "livrable" | "note";
export interface ResultatRecherche {
  type: TypeResultat; id: number; titre: string; extrait: string; projet: string | null;
  /** Jour prévu (tâche, post) ou jour d'écriture (note, réponse). */
  jour: string | null; heure?: string | null; fait?: boolean;
  /** Où il s'ouvre. Une tâche s'ouvre sur place, dans sa fiche ; sans l'un ni l'autre, son texte se déplie. */
  url: string | null; tache?: Task; texte?: string;
  score: number;
}

const PAR_SOURCE = 12;
const TEXTE_MAX = 4000;
export const PAR_TYPE = 6;

/** Les mots cherchés. « AO », « RH » : deux lettres suffisent quand il n'y a rien d'autre. */
export function motsDeRecherche(q: string): string[] {
  const mots = extraireMots(q);
  if (mots.length > 0) return mots;
  return Array.from(new Set(normaliser(q).split(/[^\p{L}\p{N}]+/u).filter((m) => m.length === 2))).slice(0, 3);
}

/**
 * Tous les mots d'abord : « relancer galerie » ne doit pas noyer la bonne tâche sous toutes les
 * relances. Si rien ne les a tous, ce qui en a le plus. Un mot dans le titre compte plus.
 */
export function classer(l: ResultatRecherche[], mots: string[]): ResultatRecherche[] {
  const mieux = Math.max(0, ...l.map((r) => r.score));
  const vus = new Map<TypeResultat, number>();
  return l.filter((r) => r.score >= mieux - 1e-9)
    .map((r) => ({ ...r, score: r.score + calculerScore(r.titre, mots) }))
    .sort((a, b) => b.score - a.score || Number(!!a.fait) - Number(!!b.fait) || (b.jour ?? "").localeCompare(a.jour ?? ""))
    .filter((r) => { const n = (vus.get(r.type) ?? 0) + 1; vus.set(r.type, n); return n <= PAR_TYPE; });
}

/** Un post s'ouvre dans l'atelier de sa semaine ; sans date, dans le bac ; publié sans date prévue, au calendrier. */
export function urlDuPost(id: number, jour: string | null, publie = false): string {
  if (jour) return `/atelier?semaine=${lundiDe(jour)}&post=${id}`;
  return publie ? "/content-calendar" : "/atelier?sansDate=1";
}
export const urlDuProspect = (id: number, campagne: number | null) => (campagne ? `/outreach/campaigns/${campagne}?ids=${id}` : "/outreach");

const joindre = (...cols: PgColumn[]): SQL => sql`(${sql.join(cols.map((c) => sql`coalesce(${c}, '')`), sql` || ' ' || `)})`;
const jourDe = (d: Date | string | null | undefined) => (d ? parisTodayString(new Date(d)) : null);

export async function rechercheGlobale(userId: string, q: string): Promise<ResultatRecherche[]> {
  const mots = motsDeRecherche(q);
  if (mots.length === 0) return [];
  const contient = (texte: SQL) => sql`unaccent(${texte}) ilike any(array[${sql.join(mots.map((m) => sql`unaccent(${motifIlike(m)})`), sql`, `)}])`;
  const combien = (texte: SQL) => sql`(${sql.join(mots.map((m) => sql`(unaccent(${texte}) ilike unaccent(${motifIlike(m)}))::int`), sql` + `)}) desc`;
  const de = (texte: string) => ({ score: calculerScore(texte, mots) || 1 / mots.length, extrait: extraireAutour(texte, mots) });

  const tTache = joindre(tasks.title, tasks.description);
  const tPost = joindre(content.title, content.body);
  const tLead = joindre(leads.name, leads.company, leads.role, leads.email, leads.sector);
  const tCamp = joindre(prospectionCampaigns.name, prospectionCampaigns.targetSector);
  const tProjet = joindre(projects.name, projects.description);
  const tNote = joindre(quickCaptureEntries.content);
  const tLivrable = joindre(livrables.taskTitle, livrables.fileName, livrables.content);
  const tMessage = joindre(inboxMessages.subject, inboxMessages.body);

  const [lt, lc, ll, lk, lp, ln, lv, lm] = await Promise.all([
    db.select({ tache: tasks, projet: projects.name }).from(tasks).leftJoin(projects, eq(projects.id, tasks.projectId))
      .where(and(eq(tasks.userId, userId), isNull(tasks.archivedAt), contient(tTache)))
      .orderBy(combien(tTache), sql`${tasks.completed} asc nulls first`, sql`${tasks.scheduledDate} desc nulls last`).limit(PAR_SOURCE),
    db.select({ id: content.id, titre: content.title, corps: content.body, quand: content.scheduledFor, publie: content.publishedAt, projet: projects.name })
      .from(content).leftJoin(projects, eq(projects.id, content.projectId))
      .where(and(eq(content.userId, userId), isNull(content.supprimeLe), contient(tPost)))
      .orderBy(combien(tPost), sql`coalesce(${content.scheduledFor}, ${content.createdAt}) desc nulls last`).limit(PAR_SOURCE),
    db.select({ id: leads.id, nom: leads.name, entreprise: leads.company, role: leads.role, email: leads.email, secteur: leads.sector, campagne: leads.prospectionCampaignId, nomCampagne: prospectionCampaigns.name })
      .from(leads).leftJoin(prospectionCampaigns, eq(prospectionCampaigns.id, leads.prospectionCampaignId))
      .where(and(eq(leads.userId, userId), isNull(leads.archivedAt), contient(tLead))).orderBy(combien(tLead), desc(leads.id)).limit(PAR_SOURCE),
    db.select({ id: prospectionCampaigns.id, nom: prospectionCampaigns.name, secteur: prospectionCampaigns.targetSector, projet: projects.name })
      .from(prospectionCampaigns).leftJoin(projects, eq(projects.id, prospectionCampaigns.projectId))
      .where(and(eq(prospectionCampaigns.userId, userId), contient(tCamp))).orderBy(combien(tCamp), desc(prospectionCampaigns.id)).limit(PAR_SOURCE),
    db.select({ id: projects.id, nom: projects.name, description: projects.description }).from(projects)
      .where(and(eq(projects.userId, userId), contient(tProjet))).orderBy(combien(tProjet), desc(projects.id)).limit(PAR_SOURCE),
    db.select({ id: quickCaptureEntries.id, texte: quickCaptureEntries.content, le: quickCaptureEntries.createdAt, projet: projects.name, tache: tasks })
      .from(quickCaptureEntries).leftJoin(projects, eq(projects.id, quickCaptureEntries.projectId))
      .leftJoin(tasks, and(eq(tasks.id, quickCaptureEntries.convertedToTaskId), eq(tasks.userId, userId)))
      .where(and(eq(quickCaptureEntries.userId, userId), contient(tNote))).orderBy(combien(tNote), desc(quickCaptureEntries.createdAt)).limit(PAR_SOURCE),
    db.select({ id: livrables.id, titre: livrables.taskTitle, fichier: livrables.fileName, texte: livrables.content, le: livrables.createdAt, projectId: livrables.projectId, projet: projects.name, tache: tasks })
      .from(livrables).leftJoin(projects, eq(projects.id, livrables.projectId))
      .leftJoin(tasks, and(eq(tasks.id, livrables.taskId), eq(tasks.userId, userId)))
      .where(and(eq(livrables.userId, userId), contient(tLivrable))).orderBy(combien(tLivrable), sql`${livrables.createdAt} desc nulls last`).limit(PAR_SOURCE),
    db.select({ conversation: inboxConversations.id, objet: inboxMessages.subject, corps: inboxMessages.body, le: inboxMessages.sentAt, nom: leads.name })
      .from(inboxMessages).innerJoin(inboxConversations, eq(inboxConversations.id, inboxMessages.conversationId))
      .leftJoin(leads, eq(leads.id, inboxConversations.leadId))
      .where(and(eq(inboxConversations.userId, userId), contient(tMessage))).orderBy(combien(tMessage), desc(inboxMessages.sentAt)).limit(PAR_SOURCE),
  ]);

  const r: ResultatRecherche[] = [];
  const suite = (...x: (string | null | undefined)[]) => x.filter(Boolean).join(" ");
  for (const { tache: t, projet } of lt) {
    r.push({ type: "tache", id: t.id, titre: t.title, projet, jour: t.scheduledDate, heure: t.scheduledTime, fait: !!t.completed, url: null, tache: t,
      score: de(suite(t.title, t.description)).score, extrait: t.description ? extraireAutour(t.description, mots) : "" });
  }
  for (const c of lc) {
    r.push({ type: "contenu", id: c.id, titre: c.titre, projet: c.projet, jour: jourDe(c.publie ?? c.quand), fait: !!c.publie, url: urlDuPost(c.id, jourDe(c.quand), !!c.publie),
      score: de(suite(c.titre, c.corps)).score, extrait: c.corps ? extraireAutour(c.corps, mots) : "" });
  }
  for (const l of ll) {
    r.push({ type: "prospect", id: l.id, titre: l.nom, projet: l.nomCampagne, jour: null, url: urlDuProspect(l.id, l.campagne),
      score: de(suite(l.nom, l.entreprise, l.role, l.email, l.secteur)).score, extrait: [l.role, l.entreprise].filter(Boolean).join(", ") });
  }
  for (const k of lk) r.push({ type: "campagne", id: k.id, titre: k.nom, projet: k.projet, jour: null, url: `/outreach/campaigns/${k.id}`, score: de(suite(k.nom, k.secteur)).score, extrait: k.secteur ?? "" });
  for (const p of lp) r.push({ type: "projet", id: p.id, titre: p.nom, projet: null, jour: null, url: `/projects/${p.id}`, ...de(suite(p.nom, p.description)), extrait: p.description ? extraireAutour(p.description, mots) : "" });
  for (const n of ln) r.push({ type: "note", id: n.id, titre: extraireAutour(n.texte, mots), projet: n.projet, jour: jourDe(n.le), url: null, ...(n.tache ? { tache: n.tache } : { texte: n.texte.slice(0, TEXTE_MAX) }), score: de(n.texte).score, extrait: "" });
  for (const v of lv) {
    r.push({ type: "livrable", id: v.id, titre: v.titre ?? v.fichier ?? extraireAutour(v.texte ?? "", mots), projet: v.projet, jour: jourDe(v.le), url: v.tache ? null : v.projectId ? `/projects/${v.projectId}` : null,
      ...(v.tache ? { tache: v.tache } : v.projectId ? {} : { texte: (v.texte ?? "").slice(0, TEXTE_MAX) }), score: de(suite(v.titre, v.fichier, v.texte)).score, extrait: v.texte ? extraireAutour(v.texte, mots) : v.fichier ?? "" });
  }
  const conversations = new Set<number>();
  for (const m of lm) {
    if (conversations.has(m.conversation)) continue; // un échange, une ligne
    conversations.add(m.conversation);
    r.push({ type: "reponse", id: m.conversation, titre: m.nom ?? m.objet ?? "", projet: null, jour: jourDe(m.le), url: `/outreach?onglet=reponses&conversation=${m.conversation}`, ...de(suite(m.objet, m.corps)) });
  }
  return classer(r, mots);
}
