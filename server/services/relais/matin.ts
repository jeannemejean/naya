/**
 * Chantier B : chaque matin, Naya choisit les posts de l'entreprise qui méritent un relais de la
 * personne (au plus 2 par semaine), pose la question et place la tâche ; elle archive sans bruit
 * les relais restés sans suite 5 jours ouvrés après la publication.
 */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../../db";
import { projectLinks, projects, relais, tasks } from "@shared/schema";
import { ENERGIE_DE_NATURE } from "@shared/profil-journee";
import { RELAIS_PAR_SEMAINE, aArchiver, choisirRelais, jourDeLaQuestion, type Candidat } from "./choisir";
import { lireEvaluation, promptEvaluation } from "./ia";
import { relaisActifPour } from "./interrupteur";
import type { PostSource } from "./metricool";
import { lundiIso } from "../cerveau/couche";

const EVALUES_MAX = 6;
const JOURS_VAGUE = 10;
const JOUR = 86400000;

export interface DepsRelais {
  actif(userId: string): boolean;
  paires(userId: string): Promise<{ personnel: number; entreprise: number }[]>;
  postsPublies(userId: string, entreprise: number, depuis: Date, maintenant: Date): Promise<PostSource[]>;
  relaisExistants(userId: string, cles: string[]): Promise<Set<string>>;
  relaisDeLaSemaine(userId: string, projectId: number, lundi: string): Promise<number>;
  contexte(userId: string, personnel: number): Promise<string>;
  evaluer(userId: string, personnel: number, consigne: string): Promise<string>;
  procheVague(userId: string, entreprise: number, aujourdhui: string): Promise<boolean>;
  statsIg(userId: string, entreprise: number, maintenant: Date): Promise<{ parUrl: Map<string, number>; mediane: number | null }>;
  ouvre(userId: string): Promise<(iso: string) => boolean>;
  inserer(ligne: Record<string, unknown>): Promise<{ id: number } | null>;
  creerTache(userId: string, donnees: Record<string, unknown>): Promise<{ ok: true; tache: { id: number } } | { ok: false; message?: string }>;
  majRelais(id: number, patch: Record<string, unknown>): Promise<void>;
  perimes(userId: string): Promise<{ id: number; publieLe: string; tacheId: number | null }[]>;
  /** Range la tâche d'un relais périmé, sans la cocher : personne n'a donné son avis. */
  archiverTache(userId: string, tacheId: number): Promise<void>;
  aujourdhui(maintenant: Date): string;
  /** Nom du projet de l'entreprise, pour le titre de la tâche (jamais « l'Agence » écrit en dur). */
  nomProjet?(userId: string, projectId: number): Promise<string | null>;
}

const jourDe = (iso: string) => iso.slice(0, 10);

// Un matin à la fois par utilisatrice : deux déclenchements simultanés ne dépassent pas le plafond de la semaine.
const enCours = new Map<string, Promise<unknown>>();

export async function relaisDuMatin(userId: string, maintenant: Date, deps: DepsRelais = depsRelais): Promise<{ crees: number; archives: number }> {
  const precedent = enCours.get(userId) ?? Promise.resolve();
  const courant = precedent.catch(() => {}).then(() => relaisSeul(userId, maintenant, deps));
  enCours.set(userId, courant);
  try {
    return await courant;
  } finally {
    if (enCours.get(userId) === courant) enCours.delete(userId);
  }
}

/** Le premier jour ouvré ≥ `iso` (au plus 14 jours plus loin). */
function premierJourOuvre(iso: string, ouvre: (iso: string) => boolean): string {
  let d = iso;
  for (let i = 0; i < 14 && !ouvre(d); i++) d = new Date(Date.parse(d + "T12:00:00Z") + JOUR).toISOString().slice(0, 10);
  return d;
}

async function relaisSeul(userId: string, maintenant: Date, deps: DepsRelais): Promise<{ crees: number; archives: number }> {
  const bilan = { crees: 0, archives: 0 };
  if (!deps.actif(userId)) return bilan;
  const aujourdhui = deps.aujourdhui(maintenant);
  const ouvre = await deps.ouvre(userId);

  for (const r of await deps.perimes(userId)) {
    if (!aArchiver(jourDe(r.publieLe), aujourdhui, ouvre)) continue;
    await deps.majRelais(r.id, { statut: "archive" });
    if (r.tacheId != null) await deps.archiverTache(userId, r.tacheId);
    bilan.archives++;
  }

  for (const { personnel, entreprise } of await deps.paires(userId)) {
    const posts = (await deps.postsPublies(userId, entreprise, new Date(maintenant.getTime() - 8 * JOUR), maintenant))
      .filter((p) => (p.linkedinUrn || p.instagramUrl) && !aArchiver(jourDe(p.publieLe), aujourdhui, ouvre));
    if (posts.length === 0) continue;
    const deja = await deps.relaisExistants(userId, posts.map((p) => p.cle));
    const nouveaux = posts.filter((p) => !deja.has(p.cle)).sort((a, b) => b.publieLe.localeCompare(a.publieLe)).slice(0, EVALUES_MAX);
    if (nouveaux.length === 0) continue;
    // Semaine déjà pleine : rien à choisir, donc rien à (ré)évaluer.
    const lundi = lundiIso(aujourdhui);
    const dejaCetteSemaine = await deps.relaisDeLaSemaine(userId, personnel, lundi);
    if (dejaCetteSemaine >= RELAIS_PAR_SEMAINE) continue;
    const [contexte, vague, stats] = await Promise.all([
      deps.contexte(userId, personnel),
      deps.procheVague(userId, entreprise, aujourdhui).catch(() => false),
      deps.statsIg(userId, entreprise, maintenant).catch(() => ({ parUrl: new Map<string, number>(), mediane: null })),
    ]);
    const evalues: (Candidat & { source: PostSource; question: string })[] = [];
    for (const p of nouveaux) {
      const reseau = p.linkedinUrn ? "linkedin" : "instagram";
      const ev = lireEvaluation(await deps.evaluer(userId, personnel, promptEvaluation({ texte: p.texte, forme: null, reseau }, contexte)).catch(() => ""));
      if (!ev) continue;
      evalues.push({
        cle: p.cle, instagramUrl: p.instagramUrl, linkedinUrn: p.linkedinUrn, publieLe: jourDe(p.publieLe), forme: null,
        scoreIa: ev.score, raison: ev.raison, procheVague: vague,
        interactionsIg: p.instagramUrl ? stats.parUrl.get(p.instagramUrl) ?? null : null, medianeIg: stats.mediane,
        source: p, question: ev.question,
      } as any);
    }
    const choisis = choisirRelais(evalues, dejaCetteSemaine) as typeof evalues;
    const nom = choisis.length ? await deps.nomProjet?.(userId, entreprise).catch(() => null) : null;
    for (const c of choisis) {
      const ligne = await deps.inserer({
        userId, projectId: personnel, sourceCle: c.cle, linkedinUrn: c.linkedinUrn, instagramUrl: c.instagramUrl,
        sourceTexte: c.source.texte, sourceMedia: c.source.media, publieLe: new Date(c.source.publieLe),
        semaine: lundi, score: Math.round(c.scoreIa), question: c.question, raison: c.raison, statut: "propose",
      });
      if (!ligne) continue;
      const jour = jourDeLaQuestion(c.publieLe, ouvre);
      const debut = c.source.texte.replace(/\s+/g, " ").trim().slice(0, 50);
      const t = await deps.creerTache(userId, {
        title: `Ton avis sur le post « ${debut}${c.source.texte.length > 50 ? "…" : ""} »${nom ? ` (${nom})` : ""}`,
        type: "planning", category: "planning", priority: 2, projectId: personnel,
        // Jamais un jour passé, jamais un jour non travaillé (le matin peut tourner un samedi).
        scheduledDate: jour < aujourdhui ? premierJourOuvre(aujourdhui, ouvre) : jour, estimatedDuration: 10, source: "relais",
        pourquoi: c.raison ?? "Ton avis peut faire circuler ce post.", taskEnergyType: ENERGIE_DE_NATURE.reflexion,
        actionData: { lien: `/relais/${ligne.id}`, relaisId: ligne.id },
      });
      if (t.ok) await deps.majRelais(ligne.id, { tacheId: t.tache.id });
      bilan.crees++;
    }
  }
  return bilan;
}

export const depsRelais: DepsRelais = {
  actif: (userId) => relaisActifPour(userId),
  async nomProjet(userId, projectId) {
    const [p] = await db.select({ nom: projects.name }).from(projects).where(and(eq(projects.id, projectId), eq(projects.userId, userId))).limit(1);
    return p?.nom ?? null;
  },
  async paires(userId) {
    const liens = await db.select({ a: projectLinks.fromProjectId, b: projectLinks.toProjectId }).from(projectLinks).where(eq(projectLinks.userId, userId));
    if (liens.length === 0) return [];
    const ids = Array.from(new Set(liens.flatMap((l) => [l.a, l.b])));
    const ps = await db.select({ id: projects.id, type: projects.type, seFaitLeWeekend: projects.seFaitLeWeekend }).from(projects).where(and(eq(projects.userId, userId), inArray(projects.id, ids)));
    const perso = new Set(ps.filter((p) => /personal|perso/i.test(p.type ?? "")).map((p) => p.id));
    const out: { personnel: number; entreprise: number }[] = [];
    for (const l of liens) {
      if (perso.has(l.a) && !perso.has(l.b)) out.push({ personnel: l.a, entreprise: l.b });
      else if (perso.has(l.b) && !perso.has(l.a)) out.push({ personnel: l.b, entreprise: l.a });
    }
    // La tâche va à la marque personnelle : si elle se fait le week-end, rien en semaine.
    const weekend = new Set(ps.filter((p) => p.seFaitLeWeekend).map((p) => p.id));
    return out.filter((x) => !weekend.has(x.personnel));
  },
  async postsPublies(userId, entreprise, depuis, maintenant) {
    const [{ lireConnexionMetricool }, { postsPubliesMetricool }] = await Promise.all([import("../metricool/store"), import("./metricool")]);
    const cx = await lireConnexionMetricool(userId);
    const m = cx?.marques.find((x) => x.projectId === entreprise);
    if (!cx || !m) return [];
    return postsPubliesMetricool({ jeton: cx.jeton, mcUserId: cx.mcUserId, blogId: m.blogId }, depuis, maintenant);
  },
  async relaisExistants(userId, cles) {
    if (cles.length === 0) return new Set();
    const l = await db.select({ c: relais.sourceCle }).from(relais).where(and(eq(relais.userId, userId), inArray(relais.sourceCle, cles)));
    return new Set(l.map((x) => x.c));
  },
  async relaisDeLaSemaine(userId, projectId, lundi) {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(relais)
      .where(and(eq(relais.userId, userId), eq(relais.projectId, projectId), eq(relais.semaine, lundi)));
    return r?.n ?? 0;
  },
  async contexte(userId, personnel) {
    const [p] = await db.select({ nom: projects.name, description: projects.description }).from(projects).where(and(eq(projects.id, personnel), eq(projects.userId, userId)));
    return [p?.nom, p?.description].filter(Boolean).join(" — ") || "Fondatrice de l'entreprise.";
  },
  async evaluer(userId, personnel, consigne) {
    const { callClaudeWithContext, CLAUDE_MODELS } = await import("../claude");
    return callClaudeWithContext({ userId, projectId: personnel, userMessage: consigne, model: CLAUDE_MODELS.smart, max_tokens: 600, temperature: 0.3 });
  },
  async procheVague(userId, entreprise, aujourdhui) {
    const { campagnesProspectionDuProjet } = await import("../cerveau/prospection-contenu-deps");
    const limite = new Date(Date.parse(aujourdhui + "T00:00:00Z") + JOURS_VAGUE * JOUR).toISOString().slice(0, 10);
    return (await campagnesProspectionDuProjet(userId, entreprise, aujourdhui)).some((c) => c.prochainesVagues.some((d) => d <= limite));
  },
  async statsIg(userId, entreprise, maintenant) {
    const { statsDuProjet } = await import("../metricool/releve");
    const s = await statsDuProjet(userId, entreprise, maintenant);
    const ig = Array.isArray(s) ? s.filter((x) => x.reseau.startsWith("instagram") && x.url && x.interactions != null) : [];
    const valeurs = ig.map((x) => x.interactions as number).sort((a, b) => a - b);
    return { parUrl: new Map(ig.map((x) => [x.url as string, x.interactions as number])), mediane: valeurs.length ? valeurs[Math.floor(valeurs.length / 2)] : null };
  },
  async ouvre(userId) {
    const { depsPlacementPlan } = await import("../fil/plan-placement-deps");
    return depsPlacementPlan.joursTravailles!(userId);
  },
  async inserer(ligne) {
    const [l] = await db.insert(relais).values(ligne as any).onConflictDoNothing().returning({ id: relais.id });
    return l ?? null;
  },
  async creerTache(userId, donnees) {
    const { creerTache } = await import("../taches/ecrire-tache");
    return creerTache(userId, donnees) as any;
  },
  async majRelais(id, patch) {
    await db.update(relais).set({ ...patch, updatedAt: new Date() } as any).where(eq(relais.id, id));
  },
  async perimes(userId) {
    const l = await db.select({ id: relais.id, publieLe: relais.publieLe, tacheId: relais.tacheId }).from(relais)
      .where(and(eq(relais.userId, userId), inArray(relais.statut, ["propose", "ecrit"])));
    return l.map((x) => ({ id: x.id, publieLe: new Date(x.publieLe as Date).toISOString(), tacheId: x.tacheId }));
  },
  async archiverTache(userId, tacheId) {
    await db.update(tasks).set({ archivedAt: new Date() })
      .where(and(eq(tasks.id, tacheId), eq(tasks.userId, userId), eq(tasks.completed, false), isNull(tasks.archivedAt)));
  },
  aujourdhui: (maintenant) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(maintenant),
};
