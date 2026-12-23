// L'édito : la base. Une édition par projet et par jour ; ses sujets servent ensuite de mémoire.
import { and, asc, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "../../db";
import { editions, editionsReglages, sujetsEdition, type Edition, type EditionReglages, type SujetEdition } from "@shared/schema";
import type { EtatSujet, Magazine } from "@shared/edition";
import type { Choix } from "./choisir";
import type { SujetMemoire } from "./memoire";
import type { Collecte } from "./passage";
import { sain, sansCasse } from "./texte-sain";

/** Le projet de L'édito est celui de sa ligne de réglages. Le plus ancien, s'il y en avait deux. */
export async function reglagesDe(userId: string): Promise<EditionReglages | null> {
  const [r] = await db.select().from(editionsReglages).where(eq(editionsReglages.userId, userId)).orderBy(asc(editionsReglages.id)).limit(1);
  return r ?? null;
}

export async function editionDuJour(userId: string, projectId: number, jour: string): Promise<Edition | null> {
  const [e] = await db.select().from(editions).where(and(eq(editions.userId, userId), eq(editions.projectId, projectId), eq(editions.jour, jour)));
  return e ?? null;
}

export async function editionOuCreer(userId: string, projectId: number, jour: string): Promise<Edition> {
  const deja = await editionDuJour(userId, projectId, jour);
  if (deja) return deja;
  await db.insert(editions).values({ userId, projectId, jour }).onConflictDoNothing();
  return (await editionDuJour(userId, projectId, jour))!;
}

export async function memoireDe(userId: string, projectId: number): Promise<SujetMemoire[]> {
  const l = await db.select({
    jour: sujetsEdition.jour, etat: sujetsEdition.etat, marque: sujetsEdition.marque, campagne: sujetsEdition.campagne, mecanisme: sujetsEdition.mecanisme,
    these: sujetsEdition.these, stade: sujetsEdition.stade, relance: sujetsEdition.dateRelance, raison: sujetsEdition.raisonEcart,
    titre: sql<string | null>`${sujetsEdition.article}->>'titre'`,
  }).from(sujetsEdition).where(and(eq(sujetsEdition.userId, userId), eq(sujetsEdition.projectId, projectId))).orderBy(desc(sujetsEdition.jour), asc(sujetsEdition.rang));
  return l.map((x) => ({ ...x, etat: x.etat as EtatSujet }));
}

export async function unesPrecedentes(userId: string, projectId: number, jour: string): Promise<Set<string>> {
  const [e] = await db.select({ unes: sql<string[] | null>`${editions.collecte}->'unes'` }).from(editions)
    .where(and(eq(editions.userId, userId), eq(editions.projectId, projectId), lt(editions.jour, jour), sql`${editions.collecte} is not null`))
    .orderBy(desc(editions.jour)).limit(1);
  return new Set(e?.unes ?? []);
}

export async function ajouterCout(editionId: number, eur: number): Promise<void> {
  if (eur > 0) await db.update(editions).set({ coutEur: sql`${editions.coutEur} + ${eur}` }).where(eq(editions.id, editionId));
}

export async function enregistrerCollecte(editionId: number, collecte: Collecte): Promise<void> {
  await db.update(editions).set({ collecte: sain(collecte), etape: "choix", essais: 0, raison: null, updatedAt: new Date() })
    .where(and(eq(editions.id, editionId), eq(editions.etape, "collecte")));
}

/** Les sujets et la fin de l'édition ensemble : jamais une édition prête sans ses sujets, ni deux fois les mêmes. */
export async function enregistrerChoix(e: Edition, c: Choix): Promise<void> {
  await db.transaction(async (tx) => {
    const maintenant = new Date();
    const [prise] = await tx.update(editions).set({ etape: "prete", essais: 0, raison: c.raison && sansCasse(c.raison), preteLe: maintenant, updatedAt: maintenant })
      .where(and(eq(editions.id, e.id), eq(editions.etape, "choix"))).returning({ id: editions.id });
    if (!prise) return;
    const lignes = [...sain(c.sujets).map((s) => ({ s, etat: "a_relire" })), ...sain(c.remplacants).map((s) => ({ s, etat: "remplacant" }))];
    if (lignes.length) await tx.insert(sujetsEdition).values(lignes.map(({ s, etat }, i) => ({ ...s, etat, rang: i + 1, userId: e.userId, projectId: e.projectId, editionId: e.id, jour: e.jour })));
  });
}

/** `etape` : celle qui a raté. Si un autre passage l'a terminée entre-temps, il n'y a plus rien à noter. */
export async function noterEchec(editionId: number, etape: string, essais: number, raison: string | null): Promise<void> {
  await db.update(editions).set({ essais, raison, updatedAt: new Date() }).where(and(eq(editions.id, editionId), eq(editions.etape, etape)));
}

// ─── L'écran ─────────────────────────────────────────────────────────────────

export const sujetsDe = (editionId: number): Promise<SujetEdition[]> =>
  db.select().from(sujetsEdition).where(eq(sujetsEdition.editionId, editionId)).orderBy(asc(sujetsEdition.rang), asc(sujetsEdition.id));

export async function joursPrecedents(userId: string, projectId: number, limite = 30): Promise<string[]> {
  return (await db.select({ jour: editions.jour }).from(editions).where(and(eq(editions.userId, userId), eq(editions.projectId, projectId))).orderBy(desc(editions.jour)).limit(limite)).map((x) => x.jour);
}

/** Lit et réécrit la liste sous verrou : deux réglages en même temps ne s'effacent pas l'un l'autre. */
export async function changerMagazines(userId: string, calculer: (sources: Magazine[]) => Magazine[] | null): Promise<"introuvable" | "refuse" | "fait"> {
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(editionsReglages).where(eq(editionsReglages.userId, userId)).orderBy(asc(editionsReglages.id)).limit(1).for("update");
    if (!r) return "introuvable";
    const sources = calculer(r.sources);
    if (!sources) return "refuse";
    await tx.update(editionsReglages).set({ sources: sain(sources), updatedAt: new Date() }).where(eq(editionsReglages.id, r.id));
    return "fait";
  });
}

/**
 * Change l'état d'un sujet proposé et refait le classement de son édition, d'un seul bloc :
 * `calculer` reçoit les sujets verrouillés de l'édition et rend ceux qui changent, ou null pour ne
 * rien faire. Deux clics en même temps ne peuvent donc pas faire monter le même remplaçant deux fois.
 */
export async function changerSujets(
  userId: string, sujetId: number,
  calculer: (sujets: SujetEdition[]) => { id: number; etat: EtatSujet; raisonEcart?: string | null }[] | null,
): Promise<"introuvable" | "refuse" | "fait"> {
  return db.transaction(async (tx) => {
    const [s] = await tx.select({ editionId: sujetsEdition.editionId }).from(sujetsEdition).where(and(eq(sujetsEdition.id, sujetId), eq(sujetsEdition.userId, userId)));
    if (!s?.editionId) return "introuvable";
    const [e] = await tx.select({ id: editions.id }).from(editions).where(eq(editions.id, s.editionId)).for("update");
    if (!e) return "introuvable";
    const sujets = await tx.select().from(sujetsEdition).where(eq(sujetsEdition.editionId, e.id)).orderBy(asc(sujetsEdition.rang), asc(sujetsEdition.id));
    const changements = calculer(sujets);
    if (!changements) return "refuse";
    for (const { id, ...patch } of changements) {
      await tx.update(sujetsEdition).set({ ...patch, updatedAt: new Date() }).where(and(eq(sujetsEdition.id, id), inArray(sujetsEdition.id, sujets.map((x) => x.id))));
    }
    return "fait";
  });
}
