// Communauté (chantier 4) : implémentation réelle des dépendances du relevé (Drizzle). Tout filtre
// sur userId ou sur un compte déjà résolu pour l'utilisatrice.
import { and, desc, eq, gte, inArray, isNotNull, lt, notInArray, sql } from "drizzle-orm";
import {
  brandDna, content, leads, messagesCommunaute, reglagesCommunaute, socialAccounts,
  type InsertMessageCommunaute, type MessageCommunaute, type ReglageCommunaute,
} from "@shared/schema";
import { db } from "../../db";
import { reglesCommunaute } from "../regles/stockage";
import { decryptToken } from "../token-crypto";
import { igDuReleve, type CompteCommunaute, type DepsReleve } from "./releve";
import { depsTri, trierLot } from "./tri-ia";

const EXEMPLES_MAX = 20;
const DERNIERES_REPONSES = 10;

/** Les comptes Instagram actifs et non expirés de l'utilisatrice. */
export async function comptesInstagram(userId: string): Promise<CompteCommunaute[]> {
  const lignes = await db.select().from(socialAccounts)
    .where(and(eq(socialAccounts.userId, userId), eq(socialAccounts.platform, "instagram"), eq(socialAccounts.isActive, true)));
  const maintenant = new Date();
  const comptes: CompteCommunaute[] = [];
  for (const l of lignes) {
    if (l.expiresAt && l.expiresAt <= maintenant) continue;
    // Les jetons sont chiffrés en base : déchiffrés ici, jamais journalisés. Illisible : compte écarté.
    let jeton: string | null = null;
    try { jeton = decryptToken(l.accessToken); } catch { console.log(`[communaute] jeton illisible (compte ${l.id}) : écarté`); }
    if (!jeton) continue;
    comptes.push({
      id: l.id, userId: l.userId, projectId: l.projectId ?? null, accountId: l.accountId, accountName: l.accountName,
      accessToken: jeton, permissions: Array.isArray(l.permissions) ? (l.permissions as string[]) : [],
    });
  }
  return comptes;
}

export async function reglageDe(compte: { id: number; userId: string; projectId: number | null }): Promise<ReglageCommunaute> {
  await db.insert(reglagesCommunaute).values({ socialAccountId: compte.id, userId: compte.userId, projectId: compte.projectId }).onConflictDoNothing();
  const [r] = await db.select().from(reglagesCommunaute)
    .where(and(eq(reglagesCommunaute.socialAccountId, compte.id), eq(reglagesCommunaute.userId, compte.userId)));
  return r;
}

export async function majReglage(compteId: number, patch: Partial<ReglageCommunaute>): Promise<void> {
  await db.update(reglagesCommunaute).set({ ...patch, updatedAt: new Date() }).where(eq(reglagesCommunaute.socialAccountId, compteId));
}

export async function majMessage(id: number, patch: Partial<MessageCommunaute>): Promise<void> {
  await db.update(messagesCommunaute).set({ ...patch, updatedAt: new Date() }).where(eq(messagesCommunaute.id, id));
}

export const depsReleve: DepsReleve = {
  ig: igDuReleve,
  trier: (userId, projectId, contexte, lot) => trierLot(depsTri, userId, projectId, contexte, lot),
  reglage: reglageDe,
  majReglage,
  async inserer(lignes: InsertMessageCommunaute[]) {
    if (!lignes.length) return [];
    return db.insert(messagesCommunaute).values(lignes)
      .onConflictDoNothing({ target: [messagesCommunaute.socialAccountId, messagesCommunaute.externalId] }).returning();
  },
  majMessage,
  async marquerRepondus(compteId, externalIds) {
    if (!externalIds.length) return;
    await db.update(messagesCommunaute).set({ statut: "repondu_toi", updatedAt: new Date() }).where(and(
      eq(messagesCommunaute.socialAccountId, compteId), eq(messagesCommunaute.statut, "reponse_en_attente"),
      inArray(messagesCommunaute.externalId, externalIds),
    ));
  },
  async marquerTraites(compteId, externalIds) {
    if (!externalIds.length) return;
    await db.update(messagesCommunaute).set({ statut: "repondu_toi", updatedAt: new Date() }).where(and(
      eq(messagesCommunaute.socialAccountId, compteId), inArray(messagesCommunaute.statut, ["a_toi", "a_verifier", "fenetre_fermee"]),
      inArray(messagesCommunaute.externalId, externalIds),
    ));
  },
  async envoyesDepuisNaya(compteId) {
    const lignes = await db.select({ id: messagesCommunaute.reponseExternalId, texte: messagesCommunaute.texteEnvoye }).from(messagesCommunaute)
      .where(and(eq(messagesCommunaute.socialAccountId, compteId), isNotNull(messagesCommunaute.texteEnvoye)));
    return {
      ids: new Set(lignes.flatMap((l) => (l.id ? [l.id] : []))),
      textes: new Set(lignes.flatMap((l) => (l.texte ? [l.texte.trim()] : []))),
    };
  },
  restesNouveaux: (compteId) => db.select().from(messagesCommunaute)
    .where(and(eq(messagesCommunaute.socialAccountId, compteId), eq(messagesCommunaute.statut, "nouveau"))),
  async auteurConnu(compteId, auteurId, saufIds) {
    const [l] = await db.select({ id: messagesCommunaute.id }).from(messagesCommunaute).where(and(
      eq(messagesCommunaute.socialAccountId, compteId), eq(messagesCommunaute.auteurId, auteurId),
      saufIds.length ? notInArray(messagesCommunaute.id, saufIds) : sql`true`,
    )).limit(1);
    return !!l;
  },
  async texteDe(compteId, externalId) {
    const [l] = await db.select({ texte: messagesCommunaute.texte }).from(messagesCommunaute)
      .where(and(eq(messagesCommunaute.socialAccountId, compteId), eq(messagesCommunaute.externalId, externalId)));
    return l?.texte ?? null;
  },
  async contexteTri(compte, projectId) {
    const [dna] = projectId == null ? [] : await db.select({ mots: brandDna.brandVoiceKeywords, anti: brandDna.brandVoiceAntiKeywords })
      .from(brandDna).where(and(eq(brandDna.userId, compte.userId), eq(brandDna.projectId, projectId))).limit(1);
    const voix = [
      dna?.mots?.length ? `Mots de la voix : ${dna.mots.join(", ")}` : "",
      dna?.anti?.length ? `À éviter : ${dna.anti.join(", ")}` : "",
    ].filter(Boolean).join(". ");
    const regles = projectId == null ? [] : await reglesCommunaute(compte.userId, projectId);
    const corriges = await db.select({ texte: messagesCommunaute.texte, categorie: messagesCommunaute.categorieCorrigee })
      .from(messagesCommunaute).where(and(
        eq(messagesCommunaute.userId, compte.userId), eq(messagesCommunaute.socialAccountId, compte.id), isNotNull(messagesCommunaute.categorieCorrigee),
      )).orderBy(desc(messagesCommunaute.updatedAt)).limit(EXEMPLES_MAX);
    const envoyees = await db.select({ texte: messagesCommunaute.texteEnvoye }).from(messagesCommunaute).where(and(
      eq(messagesCommunaute.userId, compte.userId), eq(messagesCommunaute.socialAccountId, compte.id), isNotNull(messagesCommunaute.texteEnvoye),
    )).orderBy(desc(messagesCommunaute.updatedAt)).limit(DERNIERES_REPONSES);
    return {
      compte: compte.accountName, voix, regles,
      exemples: corriges.map((c) => ({ texte: c.texte, categorie: c.categorie === "simple" ? "simple" as const : "a_toi" as const })),
      dernieresReponses: envoyees.map((e) => e.texte ?? "").reverse(),
    };
  },
  async idsEtHandlesPropres(userId) {
    const lignes = await db.select({ id: socialAccounts.accountId, nom: socialAccounts.accountName })
      .from(socialAccounts).where(and(eq(socialAccounts.userId, userId), eq(socialAccounts.platform, "instagram")));
    return { ids: new Set(lignes.map((l) => l.id)), handles: new Set(lignes.map((l) => l.nom.replace(/^@/, "").toLowerCase())) };
  },
  async handlesProspects(userId) {
    const lignes = await db.select({ url: leads.instagramUrl }).from(leads).where(and(eq(leads.userId, userId), isNotNull(leads.instagramUrl)));
    const handles = new Set<string>();
    for (const l of lignes) {
      const m = /instagram\.com\/([^/?#]+)/i.exec(l.url ?? "");
      if (m) handles.add(m[1].toLowerCase());
    }
    return handles;
  },
  async reponsesAutoDuJour(compteId, jour) {
    // Réponses auto programmées ou envoyées dont l'heure d'envoi tombe ce jour-là (Paris).
    const [l] = await db.select({ n: sql<number>`count(*)::int` }).from(messagesCommunaute).where(and(
      eq(messagesCommunaute.socialAccountId, compteId),
      inArray(messagesCommunaute.statut, ["reponse_en_attente", "envoi_en_cours", "repondu_naya", "a_verifier"]),
      isNotNull(messagesCommunaute.envoyerApres),
      sql`to_char(${messagesCommunaute.envoyerApres} AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD') = ${jour}`,
    ));
    return l?.n ?? 0;
  },
  async postsNaya(userId) {
    const depuis = new Date(Date.now() - 40 * 24 * 3600_000);
    const lignes = await db.select({ id: content.id, ext: content.platformPostId }).from(content).where(and(
      eq(content.userId, userId), isNotNull(content.platformPostId), gte(content.scheduledFor, depuis),
    ));
    return new Map(lignes.map((l) => [l.ext as string, l.id]));
  },
  now: () => new Date(),
};

/** Dépendances du relevé d'une utilisatrice : sous COMMUNAUTE_METRICOOL_USERS, lecture par Metricool. */
export function depsRelevePour(sources: import("./source").SourcesMetricool | null): DepsReleve {
  return sources ? { ...depsReleve, sourcePour: (c) => sources.lecteurPour(c) } : depsReleve;
}

/**
 * Les comptes de la Communauté : Instagram connectés, plus (sous COMMUNAUTE_METRICOOL_USERS) les
 * pages LinkedIn d'entreprise découvertes par Metricool, identifiées par −blogId dans les réglages.
 */
export async function comptesCommunaute(userId: string): Promise<CompteCommunaute[]> {
  const ig = await comptesInstagram(userId);
  const { metricoolCommunautePour } = await import("./source");
  if (!metricoolCommunautePour(userId)) return ig;
  const lignes = await db.select().from(reglagesCommunaute)
    .where(and(eq(reglagesCommunaute.userId, userId), lt(reglagesCommunaute.socialAccountId, 0)));
  if (!lignes.length) return ig;
  const { lireConnexionMetricool } = await import("../metricool/store");
  const cx = await lireConnexionMetricool(userId);
  const pages: CompteCommunaute[] = [];
  for (const r of lignes) {
    const m = cx?.marques.find((x) => -Number(x.blogId) === r.socialAccountId);
    if (!m) continue;
    pages.push({
      id: r.socialAccountId, userId, projectId: r.projectId ?? m.projectId ?? null, accountId: `linkedin:${m.blogId}`,
      accountName: `${m.nom} · LinkedIn`, accessToken: "", permissions: [], nomsPropres: [m.nom],
    });
  }
  return [...ig, ...pages];
}
