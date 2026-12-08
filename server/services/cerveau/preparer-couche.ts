/**
 * Cerveau, lot 2 : Naya prépare la couche prospection d'un objectif à partir de son plan validé,
 * des campagnes de prospection du projet et de ses dossiers de recherche. La réponse de l'IA est
 * toujours normalisée (normaliserCouche) : rien d'inventé ne passe.
 */
import { and, eq, ilike } from "drizzle-orm";
import { db } from "../../db";
import { memoryEntries, prospectionCampaigns, tasks, type PlanObjectif } from "@shared/schema";
import { callClaudeWithContext, CLAUDE_MODELS } from "../claude";
import { friseDuPlan } from "../methodes/preparer";
import { normaliserCouche, type Couche } from "./couche";

export type ContexteCouche = {
  objectif: string; echeance: string; aujourdhui: string;
  phases: { numero: number; debut: string; fin: string; etapes: string[] }[];
  levierProspection: { nom: string; cadence: { min: number; max: number } | null } | null;
  campagnes: { id: number; nom: string; cible: string | null; offre: string | null; angle: string | null; marche: string | null; langue: string | null }[];
  dossiers: string[];
  pistesExplorees: string[];
  coucheActuelle: Couche | null;
};

export interface DepsCouche {
  objectif(userId: string, goalId: number): Promise<{ title: string; projectId: number } | null>;
  planValide(userId: string, goalId: number): Promise<PlanObjectif | undefined>;
  campagnes(userId: string, projectId: number): Promise<ContexteCouche["campagnes"]>;
  dossiers(userId: string, projectId: number): Promise<string[]>;
  pistesExplorees(userId: string, goalId: number): Promise<string[]>;
  workDays(userId: string): Promise<string | null>;
  ia(userId: string, projectId: number, consigne: string): Promise<string>;
}

const JOURS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
/** PURE. Les jours travaillés de l'utilisatrice (« mon,tue,… ») ; lundi-vendredi par défaut. */
export function ouvreDe(workDays: string | null | undefined): (iso: string) => boolean {
  const jours = new Set((workDays || "mon,tue,wed,thu,fri").toLowerCase().split(/[,\s]+/).filter(Boolean));
  return (iso) => jours.has(JOURS[new Date(iso + "T12:00:00Z").getUTCDay()]);
}

/** PURE. La consigne donnée à l'IA (en anglais, comme les autres consignes de génération). */
export function promptCouche(c: ContexteCouche): string {
  const l: string[] = [
    `GOAL: "${c.objectif}" — deadline ${c.echeance} (today is ${c.aujourdhui}).`,
    "VALIDATED BACKWARD PLAN (phases):",
    ...c.phases.map((p) => `- Phase ${p.numero} (${p.debut} → ${p.fin}): ${p.etapes.join(" · ")}`),
    c.levierProspection
      ? `PROSPECTING LEVER: ${c.levierProspection.nom}${c.levierProspection.cadence ? ` — ${c.levierProspection.cadence.min} to ${c.levierProspection.cadence.max} contacts per week` : ""}.`
      : "PROSPECTING LEVER: none declared; keep waves modest.",
    "EXISTING PROSPECTING CAMPAIGNS (attach these first, never recreate them):",
    ...(c.campagnes.length ? c.campagnes.map((x) => `- id ${x.id}: "${x.nom}"${x.cible ? ` — target: ${x.cible}` : ""}${x.offre ? ` — offer: ${x.offre}` : ""}${x.angle ? ` — angle: ${x.angle}` : ""}${x.marche ? ` — market: ${x.marche}` : ""}${x.langue ? ` — language: ${x.langue}` : ""}`) : ["- none"]),
    `RESEARCH DOSSIERS AVAILABLE: ${c.dossiers.length ? c.dossiers.map((d) => `"${d}"`).join(", ") : "none"}.`,
    `LEADS ALREADY RESEARCHED BY THE USER (may now become real campaigns): ${c.pistesExplorees.length ? c.pistesExplorees.join(", ") : "none"}.`,
  ];
  if (c.coucheActuelle?.campagnes.length) {
    l.push("CURRENT PROSPECTING LAYER (improve it, keep what still makes sense):",
      ...c.coucheActuelle.campagnes.map((x) => `- ${x.origine} "${x.nom}" (key ${x.cle}): waves ${x.vagues.map((v) => v.date).join(", ") || "none"}`));
  }
  l.push(
    "",
    "Propose the PROSPECTING LAYER that best serves this goal before its deadline:",
    "- Attach existing campaigns first (origine \"existante\" with their prospectionCampaignId).",
    "- Add new campaigns only when a target, theme or market is missing (origine \"nouvelle\").",
    "- Spread waves over the plan's phases, never before 7 days from today, never after the deadline, at most one wave per campaign per week.",
    "- Time conversations to when the target prepares its season, when a dossier says so.",
    "- Propose at most 2 new leads the user has not thought of (origine \"piste\"), without waves: they start with research.",
    "- Each campaign has a \"raison\": one sentence (max 160 characters) saying how it serves the goal; never generic.",
    "- Never use \"French voice\" or \"French point of view\" as an angle.",
    "- \"langue\": \"en\" only for a market where posts should be in English; otherwise \"fr\".",
    "",
    "Return ONLY this JSON:",
    '{ "campagnes": [ { "cle": "short-key", "origine": "existante|nouvelle|piste", "prospectionCampaignId": 6, "nom": "…", "cible": "…", "offre": "…", "angle": "…", "marche": "GB", "langue": "en", "raison": "…", "vagues": [ { "date": "YYYY-MM-DD", "nombre": 15 } ] } ] }',
  );
  return l.join("\n");
}

function lireJson(texte: string): unknown {
  const t = (texte ?? "").trim().replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/, "").trim();
  const debut = t.indexOf("{"), fin = t.lastIndexOf("}");
  return JSON.parse(debut >= 0 && fin > debut ? t.slice(debut, fin + 1) : t);
}

export async function preparerCouche(userId: string, goalId: number, maintenant: Date, deps: DepsCouche = depsCouche): Promise<Couche | { erreur: "sans_plan" | "ia" }> {
  const [objectif, plan] = await Promise.all([deps.objectif(userId, goalId), deps.planValide(userId, goalId)]);
  if (!objectif || !plan) return { erreur: "sans_plan" };
  const { planPrepareDe } = await import("../fil/plan-placement");
  const aujourdhui = maintenant.toISOString().slice(0, 10);
  const frise = friseDuPlan({ ...planPrepareDe(plan), aujourdhui });
  const levier = frise.phases.flatMap((p) => p.leviers).find((x) => x.module === "prospection") ?? null;
  const [campagnes, dossiers, pistesExplorees, workDays] = await Promise.all([
    deps.campagnes(userId, objectif.projectId), deps.dossiers(userId, objectif.projectId),
    deps.pistesExplorees(userId, goalId), deps.workDays(userId),
  ]);
  const contexte: ContexteCouche = {
    objectif: objectif.title, echeance: String(plan.echeance).slice(0, 10), aujourdhui,
    phases: frise.phases.map((p) => ({ numero: p.numero, debut: p.debut, fin: p.fin, etapes: p.etapes.map((e) => e.titre) })),
    levierProspection: levier ? { nom: levier.nom, cadence: levier.cadence && levier.cadence.par === "semaine" ? { min: levier.cadence.min, max: levier.cadence.max } : null } : null,
    campagnes, dossiers, pistesExplorees, coucheActuelle: (plan.couche as Couche | null) ?? null,
  };
  let brut: unknown;
  try {
    brut = lireJson(await deps.ia(userId, objectif.projectId, promptCouche(contexte)));
  } catch {
    return { erreur: "ia" };
  }
  return normaliserCouche(brut, {
    aujourdhui, echeance: contexte.echeance, joursTravailles: ouvreDe(workDays),
    campagnesExistantes: campagnes.map((c) => ({ id: c.id, nom: c.nom })), volume: contexte.levierProspection?.cadence ?? null,
  });
}

export const depsCouche: DepsCouche = {
  async objectif(userId, goalId) {
    const { objectifDe } = await import("../fil/etapes");
    const o = await objectifDe(userId, goalId);
    return o ? { title: o.objectif.title, projectId: o.objectif.projectId } : null;
  },
  async planValide(userId, goalId) {
    const { depsPlan } = await import("../fil/plan-deps");
    return depsPlan.planValide(userId, goalId);
  },
  async campagnes(userId, projectId) {
    const l = await db.select().from(prospectionCampaigns).where(and(
      eq(prospectionCampaigns.userId, userId), eq(prospectionCampaigns.projectId, projectId), eq(prospectionCampaigns.status, "active")));
    return l.map((c) => ({ id: c.id, nom: c.name, cible: c.targetSector ?? null, offre: c.offer ?? null, angle: c.messageAngle ?? null, marche: c.marche ?? null, langue: c.langue ?? null }));
  },
  async dossiers(userId, projectId) {
    const l = await db.select({ content: memoryEntries.content }).from(memoryEntries).where(and(
      eq(memoryEntries.userId, userId), eq(memoryEntries.projectId, projectId), eq(memoryEntries.fil, "savoir")));
    return Array.from(new Set(l.map((x) => x.content.split(" — ")[0].trim()).filter((t) => t && t.length <= 120))).slice(0, 20);
  },
  async pistesExplorees(userId, goalId) {
    const l = await db.select({ title: tasks.title }).from(tasks).where(and(
      eq(tasks.userId, userId), eq(tasks.goalId, goalId), eq(tasks.completed, true), ilike(tasks.title, "Recherche : %")));
    return l.map((t) => t.title.replace(/^Recherche : /, ""));
  },
  async workDays(userId) {
    const { storage } = await import("../../storage");
    return ((await storage.getUserPreferences(userId)) as any)?.workDays ?? null;
  },
  async ia(userId, projectId, consigne) {
    return callClaudeWithContext({ userId, projectId, userMessage: consigne, model: CLAUDE_MODELS.smart, max_tokens: 3000, temperature: 0.4 });
  },
};
