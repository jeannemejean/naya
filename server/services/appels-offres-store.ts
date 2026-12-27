// Accès base des appels d'offres. Chaque lecture et écriture porte le userId : une ligne
// d'une autre utilisatrice n'existe pas pour celle qui demande.
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { db as dbParDefaut } from "../db";
import { appelsOffres, projects, type AppelOffres, type InsertAppelOffres } from "@shared/schema";
import type { StatutAO } from "@shared/appels-offres";
import { miseAJourModification, type ModificationBoamp } from "./veille-ao/modifications";

export interface ModifAppelOffres { statut?: StatutAO; notes?: string | null }

/** Une ligne venue de la veille (import Notion, futur collecteur) : source et source_id obligatoires. */
export type LigneVeilleAO = Omit<InsertAppelOffres, "id" | "userId" | "projectId" | "createdAt" | "updatedAt" | "source" | "sourceId">
  & { source: string; sourceId: string };

export interface OptionsUpsertVeille {
  /** Projet de rattachement ; absent (null/undefined) : celui déjà en base est gardé. */
  projectId?: number | null;
}

export interface DepsAppelsOffres {
  listerAppelsOffres(userId: string): Promise<AppelOffres[]>;
  lireAppelOffres(id: number, userId: string): Promise<AppelOffres | undefined>;
  modifierAppelOffres(id: number, userId: string, modif: ModifAppelOffres): Promise<AppelOffres | undefined>;
}

/**
 * Premier jet écrit par Naya. Le statut passe à « premier jet prêt » seulement depuis « repéré » :
 * un AO déjà en rédaction (ou plus loin) garde le sien.
 */
export async function enregistrerPremierJet(
  id: number, userId: string, texte: string, db: NodePgDatabase<any> = dbParDefaut,
): Promise<boolean> {
  const r = await db.update(appelsOffres).set({
    premierJet: texte,
    statut: sql`case when ${appelsOffres.statut} = 'repere' then 'premier_jet_pret' else ${appelsOffres.statut} end`,
    updatedAt: new Date(),
  }).where(and(
    eq(appelsOffres.id, id), eq(appelsOffres.userId, userId),
    // Écarté (ou déposé…) pendant la rédaction : le jet n'est pas écrit.
    inArray(appelsOffres.statut, ["repere", "premier_jet_pret", "en_redaction"]),
  )).returning({ id: appelsOffres.id });
  return r.length > 0;
}

/**
 * Upsert sur (user_id, source, source_id). Une ligne neuve prend tout ce qui vient de la veille ;
 * une ligne existante voit ses champs de veille rafraîchis, mais jamais son statut ni ses notes,
 * qui vivent dans Naya. Une seule transaction : tout ou rien.
 */
export async function upsertDepuisVeille(
  userId: string,
  lignes: LigneVeilleAO[],
  opts: OptionsUpsertVeille = {},
  db: NodePgDatabase<any> = dbParDefaut,
): Promise<{ ecrites: number }> {
  if (!userId) throw new Error("upsertDepuisVeille : userId requis");
  for (const l of lignes) {
    if (!l.source || !l.sourceId) throw new Error("upsertDepuisVeille : source et source_id requis sur chaque ligne");
  }
  const projectId = opts.projectId ?? null;
  await db.transaction(async (tx) => {
    // Avant d'écrire : le premier appel d'offres d'un projet allume son onglet ; ensuite, l'éteindre tient.
    const nouveau = projectId !== null && lignes.length > 0
      && !(await tx.select({ id: appelsOffres.id }).from(appelsOffres).where(and(eq(appelsOffres.userId, userId), eq(appelsOffres.projectId, projectId))).limit(1)).length;
    for (const l of lignes) {
      // Statut, notes et premier jet vivent dans Naya : jamais réécrits par la veille (ni un ré-import).
      // Historique des modifications et n° liés : écrits seulement par appliquerModification.
      const { statut: _statut, notes: _notes, premierJet: _premierJet, avisLies: _l, modifications: _m, ...veille } = l;
      await tx.insert(appelsOffres).values({ ...l, userId, projectId })
        .onConflictDoUpdate({
          target: [appelsOffres.userId, appelsOffres.source, appelsOffres.sourceId],
          set: { ...veille, projectId: projectId ?? sql`${appelsOffres.projectId}`, updatedAt: new Date() },
        });
    }
    if (nouveau) {
      await tx.update(projects).set({ appelsOffres: true }).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
    }
  });
  return { ecrites: lignes.length };
}

/** Ce que la veille doit connaître pour ne rien créer en double (toutes sources). */
export async function existantsPourVeille(userId: string, db: NodePgDatabase<any> = dbParDefaut) {
  return db.select({
    id: appelsOffres.id, source: appelsOffres.source, sourceId: appelsOffres.sourceId,
    reference: appelsOffres.reference, lienAvis: appelsOffres.lienAvis, objet: appelsOffres.objet,
    acheteur: appelsOffres.acheteur, dateLimite: appelsOffres.dateLimite,
    avisLies: appelsOffres.avisLies, dossier: appelsOffres.dossier, statut: appelsOffres.statut,
  }).from(appelsOffres).where(eq(appelsOffres.userId, userId));
}

/**
 * Rectificatifs (spec 2026-12-09) : applique une modification publiée à la ligne, sous verrou.
 * Jamais statut, notes, score ni premier jet. null si la ligne n'existe pas ou si c'est déjà fait.
 */
export async function appliquerModification(
  userId: string, id: number, m: ModificationBoamp, db: NodePgDatabase<any> = dbParDefaut,
) {
  return db.transaction(async (tx) => {
    const [l] = await tx.select({
      sourceId: appelsOffres.sourceId, avisLies: appelsOffres.avisLies, dateLimite: appelsOffres.dateLimite,
      modifications: appelsOffres.modifications, dossier: appelsOffres.dossier,
      statut: appelsOffres.statut, objet: appelsOffres.objet, projectId: appelsOffres.projectId,
    }).from(appelsOffres).where(and(eq(appelsOffres.id, id), eq(appelsOffres.userId, userId))).for("update");
    if (!l) return null;
    const maj = miseAJourModification(l, m);
    if (!maj) return null;
    await tx.update(appelsOffres).set({
      avisLies: maj.avisLies, modifications: maj.modifications, dateLimite: maj.dateLimite, dossier: maj.dossier, updatedAt: new Date(),
    }).where(and(eq(appelsOffres.id, id), eq(appelsOffres.userId, userId)));
    return { id, statut: l.statut, objet: l.objet, projectId: l.projectId, modif: maj.modif };
  });
}

/** Faits qu'un passage de veille peut rafraîchir. Jamais statut, notes ni qualification. */
export interface FaitsVeille {
  dateLimite?: Date;
  procedure?: string;
  departement?: string;
  montantEstimeHt?: string;
  lienDce?: string;
  /** Dossier eForms : rempli s'il manque, jamais remplacé. */
  dossier?: string;
}
const CHAMPS_FAITS = ["dateLimite", "procedure", "departement", "montantEstimeHt", "lienDce", "dossier"] as const;

/**
 * Met à jour les seuls faits fournis (non vides) d'une ligne de l'utilisatrice.
 * `seulementVides` : ne remplit que les champs encore vides en base (coalesce), sans jamais
 * remplacer une valeur existante (lignes importées de Notion, vérifiées par Jeanne).
 */
export async function rafraichirDepuisVeille(
  userId: string, id: number, faits: FaitsVeille, opts: { seulementVides?: boolean } = {}, db: NodePgDatabase<any> = dbParDefaut,
): Promise<boolean> {
  const set: Record<string, unknown> = {};
  for (const k of CHAMPS_FAITS) {
    const v = faits[k];
    if (v === undefined || v === null || v === "") continue;
    // sql.param avec la colonne : même encodage que drizzle (date en UTC, comme les insertions).
    if (k === "dateLimite" && !opts.seulementVides) {
      // Une ligne rectifiée garde la date du rectificatif : l'avis d'origine relu porte l'ancienne.
      set[k] = sql`case when cardinality(${appelsOffres.avisLies}) > 0 then ${appelsOffres.dateLimite} else ${sql.param(v, appelsOffres.dateLimite)} end`;
      continue;
    }
    set[k] = opts.seulementVides || k === "dossier" ? sql`coalesce(${appelsOffres[k]}, ${sql.param(v, appelsOffres[k])})` : v;
  }
  if (Object.keys(set).length === 0) return false;
  const r = await db.update(appelsOffres).set({ ...set, updatedAt: new Date() })
    .where(and(eq(appelsOffres.id, id), eq(appelsOffres.userId, userId))).returning({ id: appelsOffres.id });
  return r.length > 0;
}

export const appelsOffresStore: DepsAppelsOffres = {
  async listerAppelsOffres(userId) {
    return dbParDefaut.select().from(appelsOffres).where(eq(appelsOffres.userId, userId))
      .orderBy(sql`${appelsOffres.dateLimite} asc nulls last`, asc(appelsOffres.id));
  },
  async lireAppelOffres(id, userId) {
    const [ligne] = await dbParDefaut.select().from(appelsOffres)
      .where(and(eq(appelsOffres.id, id), eq(appelsOffres.userId, userId)));
    return ligne;
  },
  async modifierAppelOffres(id, userId, modif) {
    const [ligne] = await dbParDefaut.update(appelsOffres).set({ ...modif, updatedAt: new Date() })
      .where(and(eq(appelsOffres.id, id), eq(appelsOffres.userId, userId))).returning();
    return ligne;
  },
};
