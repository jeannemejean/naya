// Les vraies dépendances de la cadence de présence (base, IA, atelier). Séparées de presence.ts
// pour que ses tests n'importent ni la base ni l'IA.
import { and, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "../../db";
import { content } from "@shared/schema";
import { storage } from "../../storage";
import { isAiBlocked } from "../usage";
import { callClaudeWithContext, CLAUDE_MODELS } from "../claude";
import { tendancesPourLeContenu } from "../profils-veille/tri";
import { sectionReglesPour } from "../regles/contexte";
import { depsQuotidien } from "../atelier/deps";
import { joursTravailles } from "../campagne/placement";
import { comptesDuPerimetre, porteeDe, porteeReseauxDe } from "../connexions/portee";
import { suiviMetricoolActifPour } from "../metricool/suivi/interrupteur";
import { chargerCarte } from "./carte";
import { choisirRattachement } from "./rattachement";
import { projetsDuWeekend } from "../weekend/hors-semaine";
import type { DepsPresence } from "./presence";

export const depsPresence: DepsPresence = {
  async adn(userId) {
    const d: any = await storage.getBrandDna(userId);
    if (!d) return null;
    // Les piliers : la liste simple, à défaut les noms des piliers détaillés.
    const simples = Array.isArray(d.contentPillars) ? d.contentPillars.filter((x: unknown) => typeof x === "string") : [];
    const detailles = Array.isArray(d.contentPillarsDetailed)
      ? d.contentPillarsDetailed.map((x: any) => (typeof x === "string" ? x : x?.name ?? x?.titre ?? x?.title)).filter((x: unknown) => typeof x === "string")
      : [];
    return {
      contentBandwidth: d.contentBandwidth ?? null,
      platformPriority: d.platformPriority ?? null,
      contentPillars: simples.length ? simples : detailles,
    };
  },
  async projetVisibilite(userId) {
    // Même règle que le rattachement d'une tâche de contenu sans projet : l'unique objectif de
    // visibilité (à défaut de constance) de toute la carte.
    const carte = await chargerCarte(userId, null);
    const { goalId } = choisirRattachement({ projectId: null, type: "content" }, carte);
    return carte.objectifs.find((o) => o.id === goalId)?.projetId ?? null;
  },
  duWeekend: async (userId, projectId) => (await projetsDuWeekend(userId)).has(projectId),
  // Import paresseux : rythme.ts importe presence.ts (postsParSemaine).
  rythme: async (userId, projectId) => (await import("../campagne/rythme")).plafondDeLaMarque(userId, projectId),
  placesSemaine: async (userId, projectId, aujourdhui) =>
    (await import("../campagne/budget/ecrire-semaine-deps")).placesDeLaSemaine(userId, projectId, aujourdhui),
  async postsExternes(userId, projectId, debut, fin) {
    // Suivi Metricool allumé : depuis J-1 les posts externes sont des lignes de `content` (postsEntre) ;
    // avant J-1 la synchro n'a rien rangé, la lecture en direct reste donc utile, sans doublon
    // (spec 2026-12-10, comptes). Même borne que la fenêtre de la synchro.
    let finLecture = fin;
    const suivi = suiviMetricoolActifPour(userId);
    if (suivi) {
      const { fenetreDe } = await import("../metricool/suivi/planificateur");
      const j1 = fenetreDe(new Date()).debut;
      if (debut.getTime() >= j1.getTime()) return [];
      finLecture = new Date(Math.min(fin.getTime(), j1.getTime() - 1));
    }
    const { postsMetricoolDuProjet } = await import("../metricool/releve");
    let lus = await postsMetricoolDuProjet(userId, projectId, debut, finLecture);
    if (suivi) {
      const refs = lus.filter((p) => p.id).map((p) => `${p.id}:${p.reseau}`);
      // Lignes supprimées comprises : la synchro les connaît, elles ne reviennent pas par ici.
      const connues = refs.length
        ? new Set((await db.select({ ref: content.metricoolRef }).from(content).where(and(eq(content.userId, userId), inArray(content.metricoolRef, refs)))).map((l) => l.ref))
        : new Set<string | null>();
      lus = lus.filter((p) => !p.id || !connues.has(`${p.id}:${p.reseau}`));
    }
    return lus.map((p) => ({
      platform: p.reseau, scheduledFor: p.prevuLe, publishedAt: p.publie ? p.prevuLe : null, postStatus: p.publie ? "posted" : "scheduled",
    }));
  },
  async comptesActifs(userId, projectId) {
    // Les réseaux de la marque : ses comptes, puis (projet perso) ceux des Réglages.
    const p = projectId != null ? porteeReseauxDe(await storage.getProject(projectId, userId) as any) : { portee: null, repli: false };
    return comptesDuPerimetre(await storage.getSocialAccounts(userId) as any[], p)
      .filter((c: any) => c.isActive !== false)
      .map((c: any) => ({ id: c.id, platform: c.platform }));
  },
  async postsEntre(userId, debut, fin, projectId) {
    const posts = await db.select().from(content).where(and(
      eq(content.userId, userId), isNull(content.supprimeLe),
      or(and(gte(content.scheduledFor, debut), lte(content.scheduledFor, fin)), and(gte(content.publishedAt, debut), lte(content.publishedAt, fin))),
    )).orderBy(content.scheduledFor);
    // Mode agence : seuls les posts du même périmètre (marque ou client) que le projet visé.
    const portee = projectId != null ? porteeDe(await storage.getProject(projectId, userId)) : null;
    const clients = new Set((await storage.getProjects(userId, 1000)).filter((p: any) => p.projectKind === "client").map((p) => p.id));
    const porteeDuPost = (p: { projectId: number | null }) => (p.projectId != null && clients.has(p.projectId) ? p.projectId : null);
    return posts.filter((p) => porteeDuPost(p) === portee);
  },
  async propositionsEnAttente(userId, debut, fin) {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(content).where(and(
      eq(content.userId, userId), eq(content.origine, "presence"), isNull(content.publishedAt), isNull(content.supprimeLe),
      sql`coalesce(${content.postStatus}, '') <> 'posted'`,
      or(gte(content.createdAt, debut), and(gte(content.scheduledFor, debut), lte(content.scheduledFor, fin))),
    ));
    return r?.n ?? 0;
  },
  async estTravaille(userId, debut, fin) {
    return (await joursTravailles(storage as any, userId, debut, fin)).isWorkDay;
  },
  iaBloquee: (userId) => isAiBlocked(userId),
  ia: async (userId, projectId, consigne, plateformes) => callClaudeWithContext({
    userId, projectId, userMessage: consigne, model: CLAUDE_MODELS.smart, max_tokens: 1500, temperature: 0.6,
    // Ce qui marche en ce moment dans le secteur (profils de veille), pour les plateformes visées.
    // Naya t'écoute (spec 2026-12-06) : les règles de la marque, ajoutées ici (destinataire laissé tel quel
    // pour ne pas changer la voix de ces posts).
    additionalSystemContext: [
      await tendancesPourLeContenu(userId, projectId, plateformes),
      await sectionReglesPour(userId, projectId ?? null),
    ].filter((x) => x && x.trim()).join("\n\n"),
  }),
  creerPost: (valeurs) => storage.createContent(valeurs as any) as any,
  placer: (userId, posts) => depsQuotidien.placer(userId, posts),
};
