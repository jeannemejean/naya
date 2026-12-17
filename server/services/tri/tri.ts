// Les tâches qui traînent depuis plus de deux semaines (spec 2026-12-17). Naya les relit toutes
// ensemble et propose, en une seule fois, lesquelles garder, regrouper ou ranger. Elle valide ;
// rien n'est supprimé, et chaque geste s'annule dans « Ce que j'ai repris ».
//
// La réponse du modèle n'est jamais crue telle quelle : `normaliserTri` garantit une décision par
// tâche, ignore les ids et les objectifs inventés, et garde tout ce qui n'est pas justifié.
// Ni la base ni le modèle ici : tout est injecté (tri-deps.ts).
import { randomUUID } from "crypto";
import { z } from "zod";
import { lundiDe } from "@shared/atelier";
import type { InsertRepriseTache, Task } from "@shared/schema";
import type { LigneTri } from "@shared/tri-taches";
import { parisTodayString } from "../../utils/timezone";
import { objetsDe } from "../ai/json-modele";
import { classer } from "../reprise/tri";

export const JOURS_TRAINE = 14;
/** En dessous, la liste du vendredi suffit. */
export const MINIMUM = 3;
/** Au-delà, les plus récentes attendent le tri suivant. */
export const MAXIMUM = 40;
/** Une proposition reste une semaine ; refusée, elle ne revient pas avant. */
export const JOURS_ENTRE_PROPOSITIONS = 7;
const DUREE_MAX_REGROUPEE = 120;
const JOUR_MS = 86_400_000;

export type TacheTri = Pick<Task, "id" | "userId" | "title" | "description" | "projectId" | "goalId" | "source" | "type" | "taskType"
  | "ritualId" | "contentId" | "schedulingMode" | "completed" | "archivedAt" | "scheduledDate" | "scheduledTime" | "scheduledEndTime"
  | "estimatedDuration" | "priority" | "createdAt" | "actionData" | "learnedAdjustmentCount" | "critique" | "milestoneId">;
export interface ObjectifTri { id: number; titre: string; projetId: number; echeance: string | null; etapes: string[] }

const ad = (t: Pick<TacheTri, "actionData">) =>
  (t.actionData && typeof t.actionData === "object" && !Array.isArray(t.actionData) ? (t.actionData as Record<string, any>) : {});
const ecart = (de: string, a: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / JOUR_MS);
const age = (t: Pick<TacheTri, "createdAt">, aujourdhui: string) => (t.createdAt ? ecart(parisTodayString(new Date(t.createdAt)), aujourdhui) : 0);
const texte = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** PUR. Les tâches à relire, la plus ancienne d'abord : seulement celles qu'aucune autre règle ne suit. */
export function tachesQuiTrainent(taches: TacheTri[], aujourdhui: string): TacheTri[] {
  return taches
    .filter((t) => !t.completed && !t.archivedAt && !t.critique && t.schedulingMode !== "fixed" && t.source !== "fil_cloture"
      && classer(t).genre === "libre" && age(t, aujourdhui) > JOURS_TRAINE)
    .filter((t) => { const g = ad(t).tri?.gardeeLe; return typeof g !== "string" || ecart(g, aujourdhui) >= JOURS_TRAINE; })
    .sort((a, b) => new Date(a.createdAt!).getTime() - new Date(b.createdAt!).getTime() || a.id - b.id)
    .slice(0, MAXIMUM);
}

// ─── L'avis du modèle ────────────────────────────────────────────────────────────────

const REPONSE = z.object({
  id: z.number().int(),
  decision: z.enum(["garder", "regrouper", "ranger"]),
  objectif: z.number().int().nullish(),
  avec: z.array(z.number().int()).nullish(),
  titre: z.string().nullish(),
  description: z.string().nullish(),
  duree: z.number().nullish(),
  raison: z.string().nullish(),
});
export type ReponseTri = z.infer<typeof REPONSE>;

/** Les décisions lisibles de la réponse, ou null si aucune ne l'est. */
export function lireReponseTri(brut: string | null): ReponseTri[] | null {
  const l = objetsDe(brut, "taches").flatMap((o) => { const r = REPONSE.safeParse(o); return r.success ? [r.data] : []; });
  return l.length ? l : null;
}

/** PUR. Une ligne par tâche relue, sauf celles qui en rejoignent une autre. */
export function normaliserTri(taches: TacheTri[], objectifs: Pick<ObjectifTri, "id" | "titre" | "projetId">[], reponse: ReponseTri[]): LigneTri[] {
  const parId = new Map(taches.map((t) => [t.id, t]));
  const lignes = new Map<number, LigneTri>();
  const absorbees = new Set<number>();
  const base = (t: TacheTri): LigneTri => ({ decision: "garder", id: t.id, titre: t.title, avec: [], nouveauTitre: null, description: null, duree: null, objectif: null, raison: "" });

  for (const r of reponse) {
    const t = parId.get(r.id);
    if (!t || lignes.has(t.id) || absorbees.has(t.id)) continue;
    const ligne = { ...base(t), raison: texte(r.raison, 240) };
    const o = objectifs.find((x) => x.id === r.objectif);
    if (o && t.goalId == null && (t.projectId == null || t.projectId === o.projetId)) ligne.objectif = { id: o.id, titre: o.titre };
    if (r.decision === "ranger" && ligne.raison) { ligne.decision = "ranger"; ligne.objectif = null; }
    if (r.decision === "regrouper") {
      const avec = Array.from(new Set(r.avec ?? [])).flatMap((id) => {
        const a = parId.get(id);
        return a && id !== t.id && a.projectId === t.projectId && !lignes.has(id) && !absorbees.has(id) ? [a] : [];
      });
      if (avec.length) {
        const somme = [t, ...avec].reduce((s, x) => s + (x.estimatedDuration ?? 30), 0);
        const duree = typeof r.duree === "number" && r.duree > 0 ? Math.round(r.duree) : somme;
        Object.assign(ligne, {
          decision: "regrouper", avec: avec.map((a) => ({ id: a.id, titre: a.title })), nouveauTitre: texte(r.titre, 200) || t.title,
          description: texte(r.description, 1000) || null, duree: Math.min(DUREE_MAX_REGROUPEE, Math.max(10, duree)),
        });
        for (const a of avec) absorbees.add(a.id);
      }
    }
    lignes.set(t.id, ligne);
  }
  return taches.filter((t) => !absorbees.has(t.id)).map((t) => lignes.get(t.id) ?? base(t));
}

export const SYSTEME_TRI = [
  "Tu relis les tâches qui traînent depuis plus de deux semaines. Elles encombrent ses journées et prennent la place de ce qui compte. Tu prépares le tri à sa place ; elle n'aura qu'à dire oui.",
  "Pour chaque tâche, une décision :",
  "- garder : elle sert encore. Si elle fait vraiment avancer un de ses objectifs, donne le numéro de cet objectif ; sinon n'en donne pas ;",
  "- regrouper : elle fait le même travail que d'autres tâches de la liste, sur le même projet. Donne les numéros des autres dans « avec », et le titre de la tâche unique qui les remplace : un geste précis, un livrable ;",
  "- ranger : son moment est passé, c'est déjà fait ailleurs, ou elle ne sert plus aucun de ses objectifs.",
  "Sois franche. Une tâche reportée semaine après semaine, sans objectif derrière elle, est presque toujours à ranger. Mais ne range jamais une tâche promise à un client, une obligation (facture, impôts, contrat), ni la seule tâche qui fait avancer un objectif : dans le doute, garde.",
  "raison : une phrase courte, en la tutoyant, qui donne le fait précis (« Le salon était le 12 novembre. », « Tu l'as déjà réglé avec le devis du 3 décembre. »). Obligatoire pour ranger et regrouper. Jamais de généralité, jamais un fait que tu n'as pas lu.",
  "Les titres et les raisons sont dans la langue de ses tâches.",
  "Réponds uniquement par un JSON valide : {\"taches\":[{\"id\":12,\"decision\":\"garder|regrouper|ranger\",\"objectif\":null,\"avec\":[],\"titre\":null,\"description\":null,\"duree\":null,\"raison\":\"…\"}]}. Une entrée par tâche, sauf celles que tu mets dans « avec ».",
].join("\n");

export interface EntreeTri { aujourdhui: string; taches: TacheTri[]; objectifs: ObjectifTri[]; projets: Map<number, string>; faites: string[] }

export function promptTri(e: EntreeTri): string {
  const projet = (id: number | null) => (id != null && e.projets.get(id)) || "sans projet";
  const objectif = (id: number | null) => e.objectifs.find((o) => o.id === id)?.titre;
  return [
    `Aujourd'hui : ${e.aujourdhui}.`,
    "",
    "## Ses objectifs actifs (avec leur numéro)",
    ...(e.objectifs.length ? e.objectifs.map((o) => `[${o.id}] « ${o.titre} » (${projet(o.projetId)}${o.echeance ? `, pour le ${o.echeance}` : ""})${o.etapes.length ? ` ; étape en cours : ${o.etapes.join(", ")}` : ""}`) : ["(aucun)"]),
    "",
    "## Les tâches qui traînent",
    ...e.taches.map((t) => {
      const o = objectif(t.goalId);
      const meta = [
        `depuis ${age(t, e.aujourdhui)} jours`, `${t.estimatedDuration ?? 30} min`, projet(t.projectId),
        t.learnedAdjustmentCount ? `reportée ${t.learnedAdjustmentCount} fois` : null, o ? `sert déjà « ${o} »` : null,
      ].filter(Boolean).join(" · ");
      const d = texte(t.description, 220);
      return `#${t.id} ${t.title} (${meta})${d ? `\n   ${d}` : ""}`;
    }),
    "",
    "## Ce qu'elle a fait ces deux dernières semaines",
    ...(e.faites.length ? e.faites.map((f) => `- ${f}`) : ["(rien de coché)"]),
  ].join("\n");
}

// ─── Au matin ────────────────────────────────────────────────────────────────────────

export interface DepsTri {
  actif(userId: string): boolean;
  /** Toutes ses tâches non faites, non archivées. À la validation : celles de ces ids, quel que soit leur état. */
  taches(userId: string, ids?: number[]): Promise<TacheTri[]>;
  /** Objectifs actifs sur lesquels on peut travailler (jamais ceux dont les étapes restantes sont verrouillées). */
  objectifs(userId: string): Promise<ObjectifTri[]>;
  projets(userId: string): Promise<Map<number, string>>;
  faites(userId: string): Promise<string[]>;
  /** Les propositions de tri créées depuis cet instant, la plus récente d'abord. */
  propositionsRecentes(userId: string, depuis: Date): Promise<{ statut: string | null }[]>;
  demander(userId: string, e: EntreeTri): Promise<ReponseTri[] | null>;
  proposer(userId: string, args: { lignes: LigneTri[] }, maintenant: Date): Promise<unknown>;
  modifier(id: number, patch: Record<string, unknown>): Promise<void>;
  /** L'objectif et son étape en cours (jamais une étape verrouillée). */
  rattacher(userId: string, projectId: number | null, goalId: number): Promise<{ goalId: number | null; milestoneId: number | null }>;
  journaliser(lignes: InsertRepriseTache[]): Promise<void>;
  retasser(userId: string, depuis: string): Promise<void>;
}

/** Gardée : ni relue avant deux semaines, ni reposée dans la liste du vendredi de cette semaine. */
const gardee = (t: TacheTri, aujourdhui: string) => {
  const a = ad(t);
  return { ...a, tri: { ...a.tri, gardeeLe: aujourdhui }, cloture: { ...a.cloture, tranchee: lundiDe(aujourdhui) } };
};

/** Par petits paquets : la base est loin, l'un après l'autre prendrait dix secondes. */
async function parPaquets<T>(l: T[], f: (x: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < l.length; i += 6) await Promise.all(l.slice(i, i + 6).map(f));
}

export async function proposerTri(userId: string, maintenant: Date, deps: DepsTri): Promise<{ proposee: boolean }> {
  if (!deps.actif(userId)) return { proposee: false };
  const [derniere] = await deps.propositionsRecentes(userId, new Date(maintenant.getTime() - JOURS_ENTRE_PROPOSITIONS * JOUR_MS));
  if (derniere && derniere.statut !== "validee") return { proposee: false };
  const aujourdhui = parisTodayString(maintenant);
  const taches = tachesQuiTrainent(await deps.taches(userId), aujourdhui);
  if (taches.length < MINIMUM) return { proposee: false };
  const [objectifs, projets, faites] = await Promise.all([deps.objectifs(userId), deps.projets(userId), deps.faites(userId)]);
  const reponse = await deps.demander(userId, { aujourdhui, taches, objectifs, projets, faites });
  if (!reponse) return { proposee: false };
  const lignes = normaliserTri(taches, objectifs, reponse);
  if (!lignes.some((l) => l.decision !== "garder" || l.objectif)) {
    // Rien à changer : on ne la dérange pas, et le modèle n'est pas rappelé demain pour les mêmes.
    await parPaquets(taches, (t) => deps.modifier(t.id, { actionData: gardee(t, aujourdhui) }));
    return { proposee: false };
  }
  await deps.proposer(userId, { lignes }, maintenant);
  return { proposee: true };
}

// ─── Sa validation ───────────────────────────────────────────────────────────────────

export interface BilanTri { rangees: number; regroupees: number; gardees: number; laissees: number }

/** `retenues` : les indices des lignes appliquées ; les autres sont gardées telles quelles. */
export async function executerTri(userId: string, lignes: LigneTri[], retenues: number[] | undefined, maintenant: Date, deps: DepsTri): Promise<BilanTri> {
  const aujourdhui = parisTodayString(maintenant);
  const actuelles = new Map((await deps.taches(userId, lignes.flatMap((l) => [l.id, ...l.avec.map((a) => a.id)]))).map((t) => [t.id, t]));
  // Relue à la validation : faite, rangée ou réécrite entre-temps, elle n'est plus à nous.
  const intacte = (x: { id: number; titre: string }) => {
    const t = actuelles.get(x.id);
    return t && !t.completed && !t.archivedAt && t.title === x.titre ? t : null;
  };
  const bilan: BilanTri = { rangees: 0, regroupees: 0, gardees: 0, laissees: 0 };
  const lot = `tri-${randomUUID()}`;
  const journal: InsertRepriseTache[] = [];
  const etat = (t: TacheTri) => ({
    title: t.title, description: t.description ?? null, estimatedDuration: t.estimatedDuration ?? null,
    scheduledDate: t.scheduledDate ?? null, scheduledTime: t.scheduledTime ?? null, scheduledEndTime: t.scheduledEndTime ?? null,
  });

  await parPaquets(lignes.map((l, i) => ({ l, retenue: !retenues || retenues.includes(i) })), async ({ l, retenue }) => {
    const t = intacte(l);
    const avec = l.avec.flatMap((a) => intacte(a) ?? []);
    if (!t) {
      bilan.laissees++;
      for (const a of avec) await deps.modifier(a.id, { actionData: gardee(a, aujourdhui) });
      return;
    }
    if (retenue && l.decision === "ranger") {
      // Marquée aussi : si elle la restaure, Naya ne la repropose pas le lendemain.
      await deps.modifier(t.id, { archivedAt: new Date(maintenant), actionData: gardee(t, aujourdhui) });
      journal.push({ userId, lot, taskId: t.id, action: "abandonner", raison: l.raison, avant: etat(t), apres: { ...etat(t), archive: true } });
      bilan.rangees++;
      return;
    }
    const lien = retenue && l.objectif && t.goalId == null ? await deps.rattacher(userId, t.projectId ?? null, l.objectif.id) : {};
    if (retenue && l.decision === "regrouper" && avec.length) {
      const contenu = { title: l.nouveauTitre ?? t.title, description: l.description ?? t.description ?? null, estimatedDuration: l.duree ?? t.estimatedDuration ?? 30 };
      await deps.modifier(t.id, { ...contenu, ...lien, actionData: gardee(t, aujourdhui) });
      for (const a of avec) await deps.modifier(a.id, { archivedAt: new Date(maintenant), actionData: gardee(a, aujourdhui) });
      journal.push({ userId, lot, taskId: t.id, action: "fusionner", raison: l.raison, avant: etat(t), apres: { ...etat(t), ...contenu, absorbees: avec.map((a) => a.id) } });
      bilan.regroupees++;
      return;
    }
    await deps.modifier(t.id, { ...lien, actionData: gardee(t, aujourdhui) });
    for (const a of avec) await deps.modifier(a.id, { actionData: gardee(a, aujourdhui) });
    bilan.gardees++;
  });

  journal.sort((a, b) => lignes.findIndex((l) => l.id === a.taskId) - lignes.findIndex((l) => l.id === b.taskId));
  if (journal.length) await deps.journaliser(journal);
  await deps.retasser(userId, aujourdhui);
  return bilan;
}
