// Posts programmés hors de Naya : le câblage réel du tour de suivi (Drizzle, storage, Metricool,
// callClaude). Aucune décision ici : le planificateur décide, ces fonctions lisent et écrivent.
// Chaque écriture sur une ligne est bornée à l'utilisatrice (et aux lignes Metricool quand il
// s'agit d'elles).
import { and, eq, gte, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { content, reelsEssaiJour, socialAccounts } from "@shared/schema";
import { PREFIXE_UUID_MC } from "@shared/envoi-metricool";
import { referencesReels } from "../../edition/reels/references";
import { depsEnvoi } from "../envoi/deps";
import { postsPlanifiesMetricool } from "../client";
import { lireConnexionMetricool } from "../store";
import { callClaude } from "../../claude";
import { route } from "../../ai/router";
import { reglesContenuActivesPour } from "../../fil/interrupteur";
import { proposerHorsConversation } from "../../agent/propositions";
import { proposerRegleDuRemplacement } from "./apprendre";
import { suiviMetricoolActifPour, utilisatricesSuiviMetricool } from "./interrupteur";
import { depsRemplacementDe, type DepsSuivi } from "./planificateur";
import type { DepsAtelierExterne } from "./atelier";
import type { LigneLue } from "./synchro";
import type { PostNaya } from "./rapprochement";

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);
/** Une ligne écrite hors de Naya (lue de Metricool) — jamais un post que Naya y a envoyé. */
const externe = () => sql`coalesce(${content.origine}, '') like 'metricool%'`;
/** Un post que Naya a envoyé à Metricool. */
const envoyeParNaya = () => and(isNotNull(content.metricoolRef), sql`coalesce(${content.origine}, '') not like 'metricool%'`);

/** Type de compte d'un post Naya, lu sur son compte social (page LinkedIn = organisation). */
function compteTypeDe(platformCompte: string | null): PostNaya["compteType"] {
  const p = (platformCompte ?? "").toLowerCase();
  if (p.startsWith("linkedin_page")) return "organisation";
  if (p.startsWith("linkedin")) return "personne";
  return null;
}

export const depsSuivi: DepsSuivi = {
  utilisateurs: () => utilisatricesSuiviMetricool(),
  actif: (u) => suiviMetricoolActifPour(u),
  connexion: (u) => lireConnexionMetricool(u),
  lire: (cx, debut, fin) => postsPlanifiesMetricool(cx, debut, fin),

  async lignesExternes(userId, projectId, debut, fin, refs) {
    const lignes = await db.select({
      id: content.id, metricoolRef: content.metricoolRef, body: content.body, scheduledFor: content.scheduledFor,
      postStatus: content.postStatus, sourceId: content.sourceId, remplaceContentId: content.remplaceContentId,
      rapprochement: content.rapprochement, supprimeLe: content.supprimeLe,
    }).from(content).where(and(
      eq(content.userId, userId), eq(content.projectId, projectId), isNotNull(content.metricoolRef), externe(),
      refs.length > 0
        ? or(and(gte(content.scheduledFor, debut), lte(content.scheduledFor, fin)), inArray(content.metricoolRef, refs))
        : and(gte(content.scheduledFor, debut), lte(content.scheduledFor, fin)),
    ));
    const sortie: LigneLue[] = [];
    for (const l of lignes) {
      if (!l.metricoolRef) continue;
      sortie.push({
        id: l.id, metricoolRef: l.metricoolRef, texte: l.body, scheduledFor: iso(l.scheduledFor),
        postStatus: l.postStatus ?? "pending", sourceId: l.sourceId, remplaceContentId: l.remplaceContentId,
        rapprochement: l.rapprochement, supprimeLe: iso(l.supprimeLe),
      });
    }
    return sortie;
  },

  async etatNaya(userId, ids) {
    const etat = new Map<number, { supprimeLe: string | null; scheduledFor: string }>();
    if (ids.length === 0) return etat;
    const lignes = await db.select({ id: content.id, supprimeLe: content.supprimeLe, scheduledFor: content.scheduledFor })
      .from(content).where(and(eq(content.userId, userId), inArray(content.id, ids)));
    // Sans date, un post n'est ni restauré ni remis à la corbeille (absent de la carte).
    for (const l of lignes) if (l.scheduledFor) etat.set(l.id, { supprimeLe: iso(l.supprimeLe), scheduledFor: l.scheduledFor.toISOString() });
    return etat;
  },

  async inserer(ligne) {
    // Index unique (user_id, metricool_ref) : un autre tour l'a déjà posée → rien, null.
    const [l] = await db.insert(content).values(ligne).onConflictDoNothing().returning({ id: content.id });
    return l?.id ?? null;
  },

  async idDeRef(userId, ref) {
    const [l] = await db.select({ id: content.id }).from(content)
      .where(and(eq(content.userId, userId), eq(content.metricoolRef, ref), externe())).limit(1);
    return l?.id ?? null;
  },

  async mettreAJour(userId, id, maj) {
    await db.update(content).set({ ...maj, updatedAt: new Date() })
      .where(and(eq(content.id, id), eq(content.userId, userId), isNotNull(content.metricoolRef), externe()));
  },

  corbeille: (id, userId) => storage.mettreALaCorbeille(id, userId),
  restaurer: (id, userId) => storage.restaurerContenu(id, userId),

  async ecrireEssais(userId, projectId, premier, dernier, essais) {
    await db.transaction(async (tx) => {
      await tx.delete(reelsEssaiJour).where(and(eq(reelsEssaiJour.userId, userId), eq(reelsEssaiJour.projectId, projectId),
        gte(reelsEssaiJour.jour, premier), lte(reelsEssaiJour.jour, dernier)));
      const lignes = essais.filter((e) => e.nombre > 0).map((e) => ({ userId, projectId, jour: e.jour, nombre: e.nombre, majLe: new Date() }));
      if (lignes.length > 0) await tx.insert(reelsEssaiJour).values(lignes);
    });
  },

  async postsNaya(userId, projectId, debut, fin) {
    const lignes = await db.select({
      id: content.id, projectId: content.projectId, platform: content.platform, scheduledFor: content.scheduledFor,
      postStatus: content.postStatus, publishedAt: content.publishedAt, supprimeLe: content.supprimeLe, origine: content.origine,
      body: content.body, consigne: content.consigne, title: content.title, platformCompte: socialAccounts.platform,
      metricoolRef: content.metricoolRef,
    }).from(content)
      .leftJoin(socialAccounts, eq(socialAccounts.id, content.socialAccountId))
      .where(and(eq(content.userId, userId), eq(content.projectId, projectId), isNull(content.supprimeLe),
        gte(content.scheduledFor, debut), lte(content.scheduledFor, fin)));
    return lignes.filter((l) => l.scheduledFor).map((l) => ({
      id: l.id, projectId: l.projectId, platform: l.platform, scheduledFor: l.scheduledFor!.toISOString(),
      postStatus: l.postStatus, publishedAt: iso(l.publishedAt), supprimeLe: iso(l.supprimeLe), origine: l.origine,
      texte: l.body?.trim() || l.consigne?.trim() || l.title, compteType: compteTypeDe(l.platformCompte),
      envoyeParNaya: !!l.metricoolRef && !(l.origine ?? "").startsWith("metricool"),
    }));
  },

  async reclamer(idExterne, userId) {
    // Atomique : seule la ligne encore jamais rapprochée passe ; un autre tour (autre processus) obtient faux.
    const [l] = await db.update(content).set({ rapprochement: "en_jugement", updatedAt: new Date() })
      .where(and(eq(content.id, idExterne), eq(content.userId, userId), isNotNull(content.metricoolRef), externe(), isNull(content.rapprochement)))
      .returning({ id: content.id });
    return l != null;
  },

  async poser(userId, idExterne, patch) {
    await db.update(content).set({ ...patch, updatedAt: new Date() })
      .where(and(eq(content.id, idExterne), eq(content.userId, userId), isNotNull(content.metricoolRef), externe()));
  },

  async message(userId, texte, lien) {
    await storage.createPendingMessage({ userId, message: texte, triggerType: "metricool", lien });
  },

  ia: (prompt, userId, projectId) => callClaude({
    model: route("classification").model, taskKind: "classification", userId, projectId,
    messages: [{ role: "user", content: prompt }], max_tokens: 200, temperature: 0,
  }),

  apprendre: (userId, projetId, naya, jeanne) => proposerRegleDuRemplacement(userId, projetId, naya, jeanne, {
    actif: (u) => reglesContenuActivesPour(u),
    ia: (prompt) => callClaude({
      model: route("strategic_reasoning").model, taskKind: "strategic_reasoning", userId, projectId: projetId,
      messages: [{ role: "user", content: prompt }], max_tokens: 400,
    }),
    proposer: proposerHorsConversation,
  }),

  async envoyes(userId, projectId) {
    const lignes = await db.select({
      id: content.id, metricoolRef: content.metricoolRef, providerContainerId: content.providerContainerId,
      scheduledFor: content.scheduledFor, postStatus: content.postStatus, envoi: content.envoiMetricool,
    }).from(content).where(and(eq(content.userId, userId), eq(content.projectId, projectId), envoyeParNaya(),
      isNull(content.publishedAt), sql`coalesce(${content.postStatus}, '') <> 'posted'`));
    return lignes.map((l) => ({
      id: l.id, metricoolRef: l.metricoolRef!, scheduledFor: iso(l.scheduledFor), postStatus: l.postStatus,
      uuid: l.providerContainerId?.startsWith(PREFIXE_UUID_MC) ? l.providerContainerId.slice(PREFIXE_UUID_MC.length) : null,
      envoyeLe: typeof l.envoi?.envoyeLe === "string" ? l.envoi.envoyeLe : null,
    }));
  },

  reelsEdito: referencesReels,

  async majEnvoye(userId, id, patch) {
    // Jamais un post en cours d'envoi : l'envoi pose lui-même sa référence et son état.
    await db.update(content).set({ ...(patch as any), updatedAt: new Date() })
      .where(and(eq(content.id, id), eq(content.userId, userId), envoyeParNaya(), sql`coalesce(${content.postStatus}, '') <> 'uploading'`));
  },

  async signalerEnvoye(userId, id, message) {
    const post = await storage.getContentById(id, userId);
    if (post) await depsEnvoi.signaler(userId, post, message);
  },
};

/** L'atelier : le même câblage que le tour (posts Naya, geste du remplacement, apprentissage), plus deux lectures. */
export const depsAtelierExterne: DepsAtelierExterne = {
  postsNaya: depsSuivi.postsNaya,
  remplacement: (userId) => depsRemplacementDe(depsSuivi, userId),
  apprendre: depsSuivi.apprendre,

  async ligne(userId, id) {
    const [l] = await db.select({
      id: content.id, projectId: content.projectId, origine: content.origine, metricoolRef: content.metricoolRef,
      scheduledFor: content.scheduledFor, body: content.body, rapprochement: content.rapprochement,
    }).from(content).where(and(eq(content.id, id), eq(content.userId, userId), isNotNull(content.metricoolRef), externe(), isNull(content.supprimeLe))).limit(1);
    if (!l) return null;
    return { id: l.id, projectId: l.projectId, origine: l.origine, metricoolRef: l.metricoolRef, scheduledFor: iso(l.scheduledFor), texte: l.body ?? "", rapprochement: l.rapprochement };
  },

  async reclamerChoix(userId, id) {
    // Atomique : seule une ligne « à confirmer » passe « en_choix » ; un second choix (ou un tour) obtient null.
    const [l] = await db.update(content).set({ rapprochement: "en_choix", updatedAt: new Date() })
      .where(and(eq(content.id, id), eq(content.userId, userId), isNotNull(content.metricoolRef), eq(content.origine, "metricool"),
        isNull(content.supprimeLe), eq(content.rapprochement, "a_confirmer")))
      .returning({
        id: content.id, projectId: content.projectId, origine: content.origine, metricoolRef: content.metricoolRef,
        scheduledFor: content.scheduledFor, body: content.body, rapprochement: content.rapprochement,
      });
    if (!l) return null;
    return { id: l.id, projectId: l.projectId, origine: l.origine, metricoolRef: l.metricoolRef, scheduledFor: iso(l.scheduledFor), texte: l.body ?? "", rapprochement: l.rapprochement };
  },

  async aucun(userId, id) {
    // Atomique : « à confirmer » → « aucun », sinon rien (déjà traité).
    const [l] = await db.update(content).set({ rapprochement: "aucun", updatedAt: new Date() })
      .where(and(eq(content.id, id), eq(content.userId, userId), isNotNull(content.metricoolRef), externe(), eq(content.rapprochement, "a_confirmer")))
      .returning({ id: content.id });
    return l != null;
  },

  async essais(userId, premier, dernier, projectId) {
    return db.select({ jour: reelsEssaiJour.jour, nombre: reelsEssaiJour.nombre, projectId: reelsEssaiJour.projectId }).from(reelsEssaiJour)
      .where(and(eq(reelsEssaiJour.userId, userId), gte(reelsEssaiJour.jour, premier), lte(reelsEssaiJour.jour, dernier),
        projectId !== undefined ? eq(reelsEssaiJour.projectId, projectId) : undefined));
  },
};
