/**
 * Chantier B : ce que la page du relais fait — lire, répondre (Naya écrit depuis la réponse
 * orale), « pas d'avis », valider (repartage LinkedIn programmé à la meilleure heure + tâche des
 * stories à finir sur téléphone). Rien n'est publié sans validation.
 */
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import { relais, tasks, type Relais } from "@shared/schema";
import { contenuTelephone } from "@shared/finir-telephone";
import { matriceGenerique, type Matrice } from "@shared/meilleures-heures";
import { lireRelais, promptRelais } from "./ia";
import { meilleurCreneau } from "./creneau";
import { cochee } from "../taches/jour-fait";

export const REPONSE_MAX = 4000;
const CLOS = new Set(["valide", "sans_avis", "archive", "validation"]);

export interface DepsActions {
  lire(userId: string, id: number): Promise<Relais | undefined>;
  ecrire(userId: string, projectId: number, consigne: string): Promise<string>;
  maj(id: number, patch: Partial<Relais>): Promise<void>;
  cocherTache(userId: string, tacheId: number): Promise<void>;
  creerPost(donnees: Record<string, any>): Promise<{ id: number }>;
  creerTache(userId: string, donnees: Record<string, unknown>): Promise<{ ok: true; tache: { id: number } } | { ok: false; message?: string }>;
  prefs(userId: string): Promise<{ workDays: string | null; workDayStart: string | null; workDayEnd: string | null }>;
  matrice(userId: string, projectId: number): Promise<Matrice>;
  sourcePubliee(userId: string, r: Relais): Promise<boolean>;
  /** Réserve le relais pour UNE validation (propose|ecrit → validation) ; faux si déjà pris. */
  reserver(userId: string, id: number): Promise<boolean>;
  /** Nom de l'entreprise dont on relaie le post (le projet lié au projet personnel), s'il est connu. */
  nomEntreprise?(userId: string, projetPersonnel: number): Promise<string | null>;
}

export type VueRelais = {
  id: number; statut: string; question: string; reponse: string | null; texteLinkedin: string | null; textesStories: string[];
  raison: string | null; source: { texte: string; media: string | null; publieLe: string; instagramUrl: string | null };
  aLinkedin: boolean; aStories: boolean;
};

const vue = (r: Relais): VueRelais => ({
  id: r.id, statut: r.statut, question: r.question, reponse: r.reponse ?? null, texteLinkedin: r.texteLinkedin ?? null,
  textesStories: (r.textesStories as string[] | null) ?? [], raison: r.raison ?? null,
  source: { texte: r.sourceTexte, media: r.sourceMedia ?? null, publieLe: new Date(r.publieLe as any).toISOString(), instagramUrl: r.instagramUrl ?? null },
  aLinkedin: !!r.linkedinUrn, aStories: !!r.instagramUrl,
});

export async function vueRelais(userId: string, id: number, deps: DepsActions = depsActions): Promise<VueRelais | null> {
  const r = await deps.lire(userId, id);
  return r ? vue(r) : null;
}

export async function repondre(userId: string, id: number, texte: string, deps: DepsActions = depsActions): Promise<VueRelais | { erreur: "introuvable" | "clos" | "texte" | "ia" }> {
  const r = await deps.lire(userId, id);
  if (!r) return { erreur: "introuvable" };
  if (CLOS.has(r.statut)) return { erreur: "clos" };
  const reponse = (texte ?? "").trim();
  if (!reponse || reponse.length > REPONSE_MAX) return { erreur: "texte" };
  const ecrit = lireRelais(await deps.ecrire(userId, r.projectId, promptRelais({ texte: r.sourceTexte }, r.question, reponse)).catch(() => ""));
  if (!ecrit) return { erreur: "ia" };
  const patch = { reponse, texteLinkedin: ecrit.linkedin, textesStories: ecrit.stories, statut: "ecrit" };
  await deps.maj(r.id, patch as any);
  return vue({ ...r, ...patch } as Relais);
}

export async function sansAvis(userId: string, id: number, deps: DepsActions = depsActions): Promise<{ ok: true } | { erreur: "introuvable" | "clos" }> {
  const r = await deps.lire(userId, id);
  if (!r) return { erreur: "introuvable" };
  if (CLOS.has(r.statut)) return { erreur: "clos" };
  await deps.maj(r.id, { statut: "sans_avis" } as any);
  if (r.tacheId != null) await deps.cocherTache(userId, r.tacheId);
  return { ok: true };
}

export async function valider(
  userId: string, id: number, texteLinkedin: string, maintenant: Date, deps: DepsActions = depsActions,
): Promise<{ publieLe: string | null } | { erreur: "introuvable" | "clos" | "texte" | "source_absente" }> {
  const r = await deps.lire(userId, id);
  if (!r) return { erreur: "introuvable" };
  if (CLOS.has(r.statut)) return { erreur: "clos" };
  const texte = (texteLinkedin ?? "").trim();
  if (r.linkedinUrn && (!texte || texte.length > 3000)) return { erreur: "texte" };
  // Une seule validation à la fois (deux écrans, un second clic après une erreur) : jamais deux repartages.
  if (!(await deps.reserver(userId, r.id))) return { erreur: "clos" };
  let contentId: number | null = null;
  try {
    return await validerReserve(userId, r, texte, maintenant, deps, (id) => { contentId = id; });
  } catch (e) {
    // Rien de publié encore : le relais redevient écrit. Le post existe : il est validé, sans retour arrière.
    await deps.maj(r.id, (contentId == null ? { statut: r.statut } : { statut: "valide", contentId }) as any).catch(() => {});
    throw e;
  }
}

async function validerReserve(
  userId: string, r: Relais, texte: string, maintenant: Date, deps: DepsActions, surPost: (id: number) => void,
): Promise<{ publieLe: string | null } | { erreur: "source_absente" }> {
  if (!(await deps.sourcePubliee(userId, r))) {
    await deps.maj(r.id, { statut: r.statut } as any);
    return { erreur: "source_absente" };
  }
  let publieLe: Date | null = null;
  let contentId: number | null = null;
  // Le nom de SON entreprise, jamais « l'Agence » : chaque utilisatrice a la sienne.
  const marque = (await deps.nomEntreprise?.(userId, r.projectId).catch(() => null)) ?? "ton entreprise";
  if (r.linkedinUrn) {
    publieLe = meilleurCreneau(maintenant, await deps.prefs(userId), await deps.matrice(userId, r.projectId));
    const post = await deps.creerPost({
      userId, projectId: r.projectId, platform: "linkedin", postFormat: "text", contentType: "post",
      title: `Relais : ${r.sourceTexte.replace(/\s+/g, " ").trim().slice(0, 60)}`, body: texte,
      reshareParent: r.linkedinUrn, autoPost: true, postStatus: "pending", status: "scheduled", contentStatus: "ready",
      scheduledFor: publieLe, raison: `Relais d'un post (${marque}) : ${r.raison ?? "ton avis sur son post"}`,
    });
    contentId = post.id;
    surPost(post.id);
    await deps.maj(r.id, { contentId } as any);
  }
  let tacheStoriesId: number | null = null;
  const stories = (r.textesStories as string[] | null) ?? [];
  if (r.instagramUrl && stories.length) {
    const jour = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(publieLe ?? maintenant);
    const t = await deps.creerTache(userId, {
      title: `Stories : repartager le post avec ton avis (${marque})`, type: "content", category: "planning", priority: 2,
      projectId: r.projectId, scheduledDate: jour, estimatedDuration: 5, source: "relais",
      description: `Dans Instagram, repartage ce post en story : ${r.instagramUrl}\nPuis colle ces textes, un par story :\n\n${stories.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
      actionData: {
        relaisId: r.id,
        telephone: contenuTelephone({ post: { body: stories.join("\n\n"), platform: "instagram", postFormat: "story", finirSurTelephone: true }, medias: [], raisons: [] }),
      },
    });
    if (t.ok) tacheStoriesId = t.tache.id;
  }
  await deps.maj(r.id, { statut: "valide", texteLinkedin: texte || r.texteLinkedin, contentId, tacheStoriesId } as any);
  if (r.tacheId != null) await deps.cocherTache(userId, r.tacheId);
  return { publieLe: publieLe ? publieLe.toISOString() : null };
}

export const depsActions: DepsActions = {
  async lire(userId, id) {
    const [r] = await db.select().from(relais).where(and(eq(relais.id, id), eq(relais.userId, userId)));
    return r;
  },
  async ecrire(userId, projectId, consigne) {
    const { callClaudeWithContext, CLAUDE_MODELS } = await import("../claude");
    return callClaudeWithContext({ userId, projectId, userMessage: consigne, model: CLAUDE_MODELS.smart, max_tokens: 1500, destinataire: "audience" });
  },
  async maj(id, patch) {
    await db.update(relais).set({ ...patch, updatedAt: new Date() } as any).where(eq(relais.id, id));
  },
  async cocherTache(userId, tacheId) {
    await db.update(tasks).set(cochee() as any).where(and(eq(tasks.id, tacheId), eq(tasks.userId, userId)));
  },
  async creerPost(donnees) {
    const { storage } = await import("../../storage");
    const c: any = await storage.createContent(donnees as any);
    return { id: c.id };
  },
  async creerTache(userId, donnees) {
    const { creerTache } = await import("../taches/ecrire-tache");
    return creerTache(userId, donnees) as any;
  },
  async prefs(userId) {
    const { storage } = await import("../../storage");
    const p: any = await storage.getUserPreferences(userId);
    return { workDays: p?.workDays ?? null, workDayStart: p?.workDayStart ?? null, workDayEnd: p?.workDayEnd ?? null };
  },
  async matrice() {
    return matriceGenerique("linkedin");
  },
  async reserver(userId, id) {
    const l = await db.update(relais).set({ statut: "validation", updatedAt: new Date() })
      .where(and(eq(relais.id, id), eq(relais.userId, userId), inArray(relais.statut, ["propose", "ecrit"])))
      .returning({ id: relais.id });
    return l.length > 0;
  },
  async nomEntreprise(userId, projetPersonnel) {
    const { depsRelais } = await import("./matin");
    const paire = (await depsRelais.paires(userId)).find((p) => p.personnel === projetPersonnel);
    return paire ? (await depsRelais.nomProjet?.(userId, paire.entreprise)) ?? null : null;
  },
  async sourcePubliee(userId, r) {
    const { depsRelais } = await import("./matin");
    for (const p of await depsRelais.paires(userId)) {
      if (p.personnel !== r.projectId) continue;
      const depuis = new Date(new Date(r.publieLe as any).getTime() - 86400000);
      const posts = await depsRelais.postsPublies(userId, p.entreprise, depuis, new Date());
      if (posts.some((x) => x.cle === r.sourceCle)) return true;
    }
    return false;
  },
};
