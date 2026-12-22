// Les stories publiées : le câblage réel du passage (base, Metricool, modèle). Aucune décision ici.
import { and, asc, eq, gte, isNull, lt } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { content, reprisesTaches, tasks } from "@shared/schema";
import { etatPost } from "@shared/atelier";
import { storiesMetricool } from "../metricool/client";
import { lireConnexionMetricool } from "../metricool/store";
import { utilisatricesSuiviMetricool } from "../metricool/suivi/interrupteur";
import { gardeDepense } from "../routines/garde";
import { enregistrerPost } from "../atelier/enregistrer";
import { depot, type LigneJournal } from "../agent/depot";
import { remettreLignes } from "../agent/journal";
import { route } from "../ai/router";
import { genererStructure } from "../ai/structure";
import { systemPromptPour } from "../claude";
import { buildNayaContext } from "../naya-context";
import { sectionReglesPour } from "../regles/contexte";
import { chargerImage } from "./images";
import { nouveauTitreTache, SCHEMA_STORIES, type StoryPrevue } from "./pur";
import type { DepsStories } from "./passage";

/** Les stories Instagram d'un projet. */
const storiesDe = (userId: string, projectId: number) =>
  and(eq(content.userId, userId), eq(content.projectId, projectId), eq(content.postFormat, "story"), eq(content.platform, "instagram"));

const enPrevue = (p: typeof content.$inferSelect, prevueLe: string): StoryPrevue => ({
  id: p.id, titre: p.title ?? "", texte: p.body ?? "", prevueLe, cochee: etatPost(p as any) === "publie",
});

export const depsStories: DepsStories = {
  utilisateurs: () => utilisatricesSuiviMetricool(),
  connexion: (u) => lireConnexionMetricool(u),
  garde: gardeDepense,
  lire: (cx, debut, fin) => storiesMetricool(cx, debut, fin),

  async prevues(userId, projectId, debut, fin) {
    // Encore datées de ces jours-là (corbeille comprise), et celles que la reprise de minuit a
    // retirées du calendrier ou reportées : leur date d'origine est dans son journal.
    const [datees, reprises] = await Promise.all([
      db.select().from(content).where(and(storiesDe(userId, projectId), gte(content.scheduledFor, debut), lt(content.scheduledFor, fin))),
      db.select({ post: content, avant: reprisesTaches.avant }).from(reprisesTaches)
        .innerJoin(content, eq(content.id, reprisesTaches.contentId))
        .where(and(eq(reprisesTaches.userId, userId), storiesDe(userId, projectId), gte(reprisesTaches.createdAt, debut), isNull(reprisesTaches.annuleeAt)))
        .orderBy(asc(reprisesTaches.id)),
    ]);
    const parId = new Map<number, StoryPrevue>();
    for (const { post, avant } of reprises) {
      const t = new Date(String((avant as any)?.scheduledFor ?? "")).getTime();
      if (t >= debut.getTime() && t < fin.getTime()) parId.set(post.id, enPrevue(post, new Date(t).toISOString()));
    }
    for (const p of datees) parId.set(p.id, enPrevue(p, p.scheduledFor!.toISOString()));
    return Array.from(parId.values()).sort((a, b) => a.prevueLe.localeCompare(b.prevueLe));
  },

  async suivantes(userId, projectId, debut, fin) {
    const lignes = await db.select().from(content)
      .where(and(storiesDe(userId, projectId), isNull(content.supprimeLe), gte(content.scheduledFor, debut), lt(content.scheduledFor, fin)))
      .orderBy(asc(content.scheduledFor));
    return lignes.filter((p) => etatPost(p as any) !== "publie");
  },

  image: (adresse, legende) => chargerImage(adresse, legende),

  async decider(userId, projectId, consigne, images) {
    // Le texte d'une story est public : contexte et voix d'une publication, comme la rédaction de l'atelier.
    const [contexte, regles] = await Promise.all([
      buildNayaContext(userId, projectId, "Les stories Instagram des prochains jours", { destinataire: "audience" }),
      sectionReglesPour(userId, projectId),
    ]);
    const system = systemPromptPour("audience", contexte, [
      "## Exception\nLe champ « raison » n'est pas publié : il s'adresse à elle, au « tu », simplement.", regles,
    ].filter((x) => x?.trim()).join("\n\n"));
    const { valeur } = await genererStructure({
      schema: SCHEMA_STORIES, system, prompt: consigne, images, model: route("strategic_reasoning").model, maxTokens: 4000,
      taskKind: "strategic_reasoning", etape: "stories publiées", userId, projectId,
    });
    return valeur.decisions;
  },

  relire: (userId, id) => storage.getContentById(id, userId) as any,
  enregistrer: (userId, post, patch) => enregistrerPost(userId, post, { ...patch }),

  async renommerTaches(userId, contentId, avant, apres) {
    const lignes: LigneJournal[] = [];
    for (const t of await storage.getTasksForContents(userId, [contentId])) {
      const titre = t.completed || t.archivedAt ? null : nouveauTitreTache(t.title, avant, apres);
      if (!titre) continue;
      await db.update(tasks).set({ title: titre }).where(and(eq(tasks.userId, userId), eq(tasks.id, t.id)));
      lignes.push({ table: "tasks", id: t.id, avant: { title: t.title }, apres: { title: titre } });
    }
    return lignes;
  },

  async journaliser(userId, resume, lignes) {
    await depot.ajouterAction(userId, "naya:stories", resume, lignes);
  },
  remettre: (userId, lignes) => remettreLignes(userId, lignes),
  async message(userId, texte, lien) {
    await storage.createPendingMessage({ userId, message: texte, triggerType: "stories", lien });
  },
};
