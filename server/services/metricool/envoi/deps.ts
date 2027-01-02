// Les vraies dépendances de l'envoi à Metricool (base, jeton, top du jour).
import { and, eq, gte, inArray, isNull, isNotNull, ne, notInArray, or, sql } from "drizzle-orm";
import { db } from "../../../db";
import { content, reelsEdito, tasks } from "@shared/schema";
import { storage } from "../../../storage";
import { etatPost, genreDuMedia } from "@shared/atelier";
import { lireConnexionMetricool } from "../store";
import type { ConnexionMarquesMc } from "../client";
import { reseauxDesMarques } from "./api";
import { PREFIXE_UUID_MC, type ComptesMarque } from "@shared/envoi-metricool";
import { nomReseau } from "@shared/formats-reseaux";
import { brouillonMetricoolPour, envoiMetricoolActifPour, utilisatricesEnvoiMetricool } from "./interrupteur";
import { passageRattrapage, type DepsRattrapage } from "./rattrapage";
import type { DepsAllumage } from "./allumage";
import { sqlProjetRelie } from "./interrupteur";
import { passage } from "../../../arret-propre";
import { editionActivePour } from "../../edition/interrupteur";
import { sqlBloqueParValidation } from "../../validation/garde-publication";
import { topDuJour } from "./musique-deps";
import { annonceMetricool, envoyerPost, problemesAvantEnvoi, publieAvantChangement as publieAvant, retirerPostPublie, retirerSaufEnLigne, routageMetricool, mettreAJourPost, type DepsEnvoi } from "./service";
import type { PasserelleMetricool } from "../../atelier/validation";

export const SOURCE_ALERTE_ENVOI = "metricool_envoi";
const BLOQUANTS = ["uploading", "posting", "processing", "posted"];
const PROFILS_MS = 10 * 60_000;
const profilsEnCache = new Map<string, { lu: number; parMarque: Map<string, string[]>; comptes: Map<string, ComptesMarque> }>();

/** Les marques Metricool (réseaux et types de comptes), lues au plus toutes les 10 minutes. */
async function marquesLues(cx: { jeton: string; mcUserId: string }) {
  const cle = `${cx.mcUserId}`;
  const c = profilsEnCache.get(cle);
  if (c && Date.now() - c.lu < PROFILS_MS) return c;
  const r = await reseauxDesMarques(cx.jeton, cx.mcUserId, depsEnvoi.f);
  if (!r.ok) return null;
  const lu = { lu: Date.now(), parMarque: r.parMarque, comptes: r.comptes };
  profilsEnCache.set(cle, lu);
  return lu;
}

const jourParis = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
export const heureProche = (): string | null => {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false })
    .format(new Date()).split(":").map(Number);
  const min = Math.ceil((h * 60 + m + 1) / 15) * 15;
  return min >= 8 * 60 && min <= 18 * 60 ? `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}` : null;
};
const nomDe = (platform: string | null | undefined) => nomReseau(platform) || "Réseau";

export const depsEnvoi: DepsEnvoi = {
  f: (...a) => fetch(...a),
  maintenant: () => new Date(),
  actif: (userId) => envoiMetricoolActifPour(userId),
  brouillon: (userId, plateforme) => brouillonMetricoolPour(userId, plateforme),
  connexion: (userId) => lireConnexionMetricool(userId),
  async profils(cx: ConnexionMarquesMc) {
    return (await marquesLues(cx))?.parMarque ?? null;
  },
  async comptes(cx) {
    return (await marquesLues(cx))?.comptes ?? null;
  },
  async fichiers(userId, post) {
    const ids = Array.isArray(post?.mediaIds) ? (post.mediaIds as unknown[]).map(Number).filter(Number.isInteger) : [];
    const lus = await Promise.all(ids.map((id) => storage.getMediaItemById(id, userId)));
    const f = lus.flatMap((m) => (m?.url ? [{ url: m.url, genre: genreDuMedia(m) as "image" | "video" }] : []));
    if (!f.length && post?.mediaUrl) f.push({ url: post.mediaUrl, genre: "image" });
    return f;
  },
  lirePost: (id, userId) => storage.getContentById(id, userId),
  async majPost(id, userId, patch) {
    const [p] = await db.update(content).set({ ...(patch as any), updatedAt: new Date() })
      .where(and(eq(content.id, id), eq(content.userId, userId))).returning();
    return p;
  },
  async verrouiller(id, userId, patch) {
    const [p] = await db.update(content).set({ ...(patch as any), updatedAt: new Date() })
      .where(and(eq(content.id, id), eq(content.userId, userId), isNull(content.publishedAt), isNull(content.supprimeLe),
        or(isNull(content.postStatus), notInArray(content.postStatus, BLOQUANTS))))
      .returning();
    return p ?? null;
  },
  async signaler(userId, post, message) {
    try {
      const [deja] = await db.select({ id: tasks.id }).from(tasks).where(and(
        eq(tasks.userId, userId), eq(tasks.contentId, post.id), eq(tasks.source, SOURCE_ALERTE_ENVOI), eq(tasks.completed, false), isNull(tasks.archivedAt),
      ));
      if (deja) {
        await db.update(tasks).set({ description: `${nomDe(post.platform)} : ${message}` } as any).where(eq(tasks.id, deja.id));
        return;
      }
      const heure = heureProche();
      await storage.createTask({
        userId, projectId: post.projectId ?? undefined, contentId: post.id,
        title: `Metricool : ${(post.title || "post").slice(0, 80)}`,
        description: `${nomDe(post.platform)} : ${message}`,
        type: "content", category: "planning", priority: 1, source: SOURCE_ALERTE_ENVOI,
        scheduledDate: jourParis(new Date()), estimatedDuration: 10, ...(heure ? { scheduledTime: heure } : {}),
      } as any);
    } catch (e: any) {
      console.error(`[metricool] alerte du post ${post?.id} non créée :`, e?.message ?? e);
    }
  },
  async apaiser(userId, post) {
    try {
      await db.update(tasks).set({ completed: true, completedAt: new Date() } as any).where(and(
        eq(tasks.userId, userId), eq(tasks.contentId, post.id), eq(tasks.source, SOURCE_ALERTE_ENVOI), eq(tasks.completed, false),
      ));
    } catch (e: any) {
      console.error(`[metricool] alerte du post ${post?.id} non fermée :`, e?.message ?? e);
    }
  },
  top: () => topDuJour(),
  async musiquesRecentes(userId, projectId, depuis) {
    const lignes = await db.select({ audio: sql<string | null>`${content.envoiMetricool}->'musique'->>'audioId'` }).from(content)
      .where(and(eq(content.userId, userId), projectId == null ? isNull(content.projectId) : eq(content.projectId, projectId),
        isNotNull(content.envoiMetricool), gte(content.scheduledFor, depuis)));
    // Les Reels de L'édito aussi : l'atelier et L'édito ne prennent pas la même musique.
    const reels = projectId == null || !editionActivePour(userId) ? [] : await db.select({ audio: sql<string | null>`${reelsEdito.envoiMetricool}->'musique'->>'audioId'` }).from(reelsEdito)
      .where(and(eq(reelsEdito.userId, userId), eq(reelsEdito.projectId, projectId), inArray(reelsEdito.etat, ["valide", "publie"]), gte(reelsEdito.prevuLe, depuis)));
    return new Set([...lignes, ...reels].map((l) => l.audio).filter((a): a is string => !!a));
  },
  // Relu en base à chaque fois : le client a pu valider (ou la relance le renvoyer) entre-temps.
  async attendClient(userId, post) {
    const [l] = await db.select({ id: content.id }).from(content)
      .where(and(eq(content.id, post.id), eq(content.userId, userId), sqlBloqueParValidation)).limit(1);
    return !!l;
  },
  async tenus(userId, saufId, refs, uuids) {
    const lignes = await db.select({ ref: content.metricoolRef, conteneur: content.providerContainerId, origine: content.origine }).from(content)
      .where(and(eq(content.userId, userId), ne(content.id, saufId),
        or(inArray(content.metricoolRef, refs), inArray(content.providerContainerId, uuids.map((u) => `${PREFIXE_UUID_MC}${u}`)))));
    return lignes.map((l) => ({
      ref: l.ref, uuid: l.conteneur?.startsWith(PREFIXE_UUID_MC) ? l.conteneur.slice(PREFIXE_UUID_MC.length) : null,
      externe: (l.origine ?? "").startsWith("metricool"),
    }));
  },
};

/** Ce que la validation de l'atelier utilise. */
export const passerelleMetricool: PasserelleMetricool = {
  routage: (userId, post) => routageMetricool(depsEnvoi, userId, post),
  problemes: (userId, post) => problemesAvantEnvoi(depsEnvoi, userId, post),
  envoyer: (userId, post, r, valider) => envoyerPost(depsEnvoi, userId, post, r, valider),
  retirer: (userId, post) => retirerSaufEnLigne(depsEnvoi, userId, post),
  retirerPostPublie: (userId, post) => retirerPostPublie(depsEnvoi, userId, post),
};

/** Le projet publie-t-il par Metricool ? (interrupteur + projet relié à une marque) */
export async function projetParMetricool(userId: string, projectId: number | null | undefined): Promise<boolean> {
  if (projectId == null || !envoiMetricoolActifPour(userId)) return false;
  const cx = await lireConnexionMetricool(userId).catch(() => null);
  return !!cx?.marques.some((m) => m.projectId === projectId);
}

/** Les réseaux connectés aux marques Metricool du projet ; null : aucune marque, ou illisible. */
export async function reseauxDeLaMarque(userId: string, projectId: number | null | undefined): Promise<string[] | null> {
  if (projectId == null || !envoiMetricoolActifPour(userId)) return null;
  const cx = await lireConnexionMetricool(userId).catch(() => null);
  const marques = (cx?.marques ?? []).filter((m) => m.projectId === projectId);
  if (!cx || !marques.length) return null;
  const profils = await depsEnvoi.profils(cx).catch(() => null);
  return profils ? Array.from(new Set(marques.flatMap((m) => profils.get(m.blogId) ?? []))) : null;
}

/** Ce que la fenêtre du calendrier annonce de ce post ; null : Naya le publie elle-même. */
export const annoncePost = (userId: string, post: any) => annonceMetricool(depsEnvoi, userId, post);

/** Avant d'écrire un changement du calendrier : true si Metricool l'a déjà publié (il est noté publié, rien ne change). */
export async function publieAvantChangement(userId: string, post: any, changements: Record<string, unknown>): Promise<boolean> {
  try {
    return await publieAvant(depsEnvoi, userId, post, changements);
  } catch (e: any) {
    console.error(`[metricool] post ${post?.id} avant un changement :`, e?.message ?? e);
    return false;
  }
}

/** Après un geste hors de l'atelier (corbeille, calendrier) : retrait ou mise à jour, sans jamais casser le geste. */
export async function suivreChangement(userId: string, id: number): Promise<void> {
  try {
    const post = await storage.getContentById(id, userId);
    if (!post) return;
    const etat = etatPost(post as any);
    if ((post as any).supprimeLe || etat === "brouillon" || etat === "a_rediger") await retirerSaufEnLigne(depsEnvoi, userId, post);
    else if (etat === "valide") await mettreAJourPost(depsEnvoi, userId, post);
  } catch (e: any) {
    console.error(`[metricool] suivi du post ${id} après un changement :`, e?.message ?? e);
  }
}

// ─── Le rattrapage, toutes les 2 minutes ─────────────────────────────────────────

export const depsRattrapage: DepsRattrapage = {
  maintenant: () => new Date(),
  postsASuivre: (userId) => db.select().from(content).where(and(
    eq(content.userId, userId), sql`coalesce(${content.origine}, '') not like 'metricool%'`,
    isNull(content.publishedAt), sql`coalesce(${content.postStatus}, '') <> 'posted'`,
    or(
      isNotNull(content.metricoolRef),
      and(eq(content.postStatus, "uploading"), isNotNull(content.envoiMetricool)),
      // Validés, en attente du client (lot 8) : envoyés dès qu'il les a validés.
      and(eq(content.postStatus, "pending"), sql`${content.envoiMetricool}->>'attendClient' = 'true'`),
    ),
  )),
  retirer: (userId, post) => retirerSaufEnLigne(depsEnvoi, userId, post),
  mettreAJour: (userId, post) => mettreAJourPost(depsEnvoi, userId, post),
  majPost: (id, userId, patch) => depsEnvoi.majPost(id, userId, patch),
  signaler: (userId, post, message) => depsEnvoi.signaler(userId, post, message),
  attendClient: (userId, post) => depsEnvoi.attendClient(userId, post),
  // Chargé à l'appel : l'atelier importe déjà ce module (passerelle de la validation).
  async aLaMain(userId, post) {
    const [{ depsValidation }, { publierALaMain }] = await Promise.all([import("../../atelier/deps"), import("../../atelier/validation")]);
    await publierALaMain(depsValidation, userId, post, ["story_du_jour"]);
  },
  async envoyer(userId, post) {
    const r = await routageMetricool(depsEnvoi, userId, post);
    const refus = r.par === "refus" ? r.message : r.par === "actuel" ? "Ce projet ne publie plus par Metricool : publie-le toi-même." : null;
    const problemes = r.par === "metricool" ? await problemesAvantEnvoi(depsEnvoi, userId, post) : [];
    const message = refus ?? (problemes.length ? problemes.join(" ") : null);
    if (message) {
      await depsEnvoi.majPost(post.id, userId, { postStatus: "failed", lastError: message, envoiMetricool: { ...post.envoiMetricool, attendClient: false } });
      await depsEnvoi.signaler(userId, post, message);
      return { envoi: "echec", message };
    }
    return envoyerPost(depsEnvoi, userId, post, r as Extract<typeof r, { par: "metricool" }>);
  },
};

/** Le rattrapage de l'envoi, pour chaque utilisatrice de l'interrupteur (jamais deux passages à la fois). */
export function scheduleEnvoiMetricool(): void {
  let enCours = false;
  setInterval(passage("metricool/envoi", async () => {
    if (enCours) return;
    enCours = true;
    try {
      for (const userId of utilisatricesEnvoiMetricool()) {
        const b = await passageRattrapage(depsRattrapage, userId);
        if (b.retires || b.misAJour || b.interrompus || b.envoyes || b.aLaMain) console.log(`[metricool/envoi] rattrapage user=${userId} : ${JSON.stringify(b)}`);
      }
    } finally {
      enCours = false;
    }
  }), 2 * 60_000);
  console.log("[metricool/envoi] rattrapage de l'envoi planifié (toutes les 2 min ; METRICOOL_ENVOI_USERS)");
}

// ─── Le premier allumage, et la liste des posts validés pas encore envoyés ───────

export const depsAllumage: DepsAllumage = {
  maintenant: () => new Date(),
  postsValides: (userId) => db.select().from(content).where(and(
    eq(content.userId, userId), isNull(content.supprimeLe), isNull(content.publishedAt), isNull(content.metricoolRef),
    sql`coalesce(${content.origine}, '') not like 'metricool%'`,
    or(eq(content.contentStatus, "ready"), eq(content.autoPost, true)),
    sqlProjetRelie(),
  )).orderBy(content.scheduledFor),
  async dejaDansMetricool(userId) {
    // Un post écrit dans Metricool qui le remplace (rapprochement fait), ou peut-être (à confirmer).
    const r: any = await db.execute(sql`
      select n.id as id, bool_or(e.remplace_content_id = n.id) as remplace
      from content n
      join content e on e.user_id = n.user_id and e.project_id = n.project_id
        and coalesce(e.origine, '') like 'metricool%' and e.supprime_le is null
      where n.user_id = ${userId} and n.supprime_le is null and n.metricool_ref is null
        and (e.remplace_content_id = n.id
          or ((e.rapprochement is null or e.rapprochement in ('a_confirmer', 'en_jugement', 'en_choix'))
            and split_part(e.metricool_ref, ':', 2) = lower(n.platform)
            and abs(extract(epoch from (e.scheduled_for - n.scheduled_for))) <= 172800))
      group by n.id`);
    const lignes: any[] = Array.isArray(r) ? r : r?.rows ?? [];
    return new Map(lignes.map((l) => [Number(l.id), l.remplace === true || l.remplace === "t" ? "remplace" as const : "doute" as const]));
  },
  // La liste se lit interrupteur éteint (à montrer avant d'allumer) ; l'envoi, lui, le vérifie.
  routage: (userId, post) => routageMetricool({ ...depsEnvoi, actif: () => true }, userId, post),
  problemes: (userId, post) => problemesAvantEnvoi(depsEnvoi, userId, post),
  // Jamais d'envoi interrupteur éteint, même si la route l'oubliait.
  envoyer: async (userId, post, r) => (envoiMetricoolActifPour(userId)
    ? envoyerPost(depsEnvoi, userId, post, r)
    : { envoi: "echec" as const, message: "L'envoi par Metricool n'est pas allumé." }),
};

// Les projets qui publient par Metricool, pour l'atelier (relus au plus toutes les 30 s).
const projetsEnCache = new Map<string, { lu: number; ids: Set<number> }>();
export async function projetsParMetricool(userId: string): Promise<Set<number>> {
  if (!envoiMetricoolActifPour(userId)) return new Set();
  const c = projetsEnCache.get(userId);
  if (c && Date.now() - c.lu < 30_000) return c.ids;
  const cx = await lireConnexionMetricool(userId).catch(() => null);
  const ids = new Set((cx?.marques ?? []).map((m) => m.projectId).filter((p): p is number => p != null));
  projetsEnCache.set(userId, { lu: Date.now(), ids });
  return ids;
}
