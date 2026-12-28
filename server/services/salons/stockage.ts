// Les tables du suivi des salons. Toujours bornées à l'utilisatrice.
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { mediaLibrary, salonRencontres, salons, type Salon } from "@shared/schema";
import type { RoleSalon, Suite } from "@shared/salons";
import { db } from "../../db";
import type { FicheComplete } from "./vue";
import type { SalonLu } from "./lecture";
import type { Rencontre } from "./rencontres";

const enFiche = (s: Salon): FicheComplete => ({
  id: s.id, nom: s.nom, genre: s.genre, lieu: s.lieu, debut: s.debut, fin: s.fin, jours: s.jours, statut: s.statut, campagnes: s.campagnes,
  suite: s.suite ?? null, signal: s.signal ?? null, changement: s.changement ?? null, notes: s.notes, photos: s.photos,
});

export async function lireFiches(userId: string): Promise<FicheComplete[]> {
  return (await db.select().from(salons).where(eq(salons.userId, userId)).orderBy(asc(salons.debut), asc(salons.id))).map(enFiche);
}
export async function lireFiche(userId: string, id: number): Promise<FicheComplete | undefined> {
  const [s] = await db.select().from(salons).where(and(eq(salons.id, id), eq(salons.userId, userId)));
  return s && enFiche(s);
}
export async function creerFiche(userId: string, s: SalonLu, campagnes: FicheComplete["campagnes"]): Promise<void> {
  await db.insert(salons).values({ userId, nom: s.nom, genre: s.genre, lieu: s.lieu, debut: s.debut, fin: s.fin, jours: s.jours, campagnes });
}
export async function majFiche(userId: string, id: number, patch: Partial<Omit<typeof salons.$inferInsert, "id" | "userId">>): Promise<void> {
  await db.update(salons).set({ ...patch, updatedAt: new Date() }).where(and(eq(salons.id, id), eq(salons.userId, userId)));
}

/** La suite préparée : seulement sur une fiche encore proposée, aux mêmes jours. */
export async function ecrireSuite(userId: string, f: { id: number; jours: string[] }, suite: Suite): Promise<void> {
  await db.update(salons).set({ suite, updatedAt: new Date() })
    .where(and(eq(salons.id, f.id), eq(salons.userId, userId), eq(salons.statut, "propose"), sql`${salons.jours} = ${JSON.stringify(f.jours)}::jsonb`));
}

export async function lireRencontres(userId: string, salonIds: number[]): Promise<(Rencontre & { salonId: number })[]> {
  if (!salonIds.length) return [];
  const l = await db.select().from(salonRencontres).where(and(eq(salonRencontres.userId, userId), inArray(salonRencontres.salonId, salonIds))).orderBy(asc(salonRencontres.id));
  return l.map((r) => ({ id: r.id, salonId: r.salonId, leadId: r.leadId, nom: r.nom, vue: r.vue, notes: r.notes, photos: r.photos, canal: r.canal ?? null, message: r.message ?? null, envoyeLe: r.envoyeLe }));
}
export async function ecrireRencontre(userId: string, salonId: number, { id, ...r }: Partial<Rencontre>): Promise<number> {
  const updatedAt = new Date();
  if (id != null) {
    await db.update(salonRencontres).set({ ...r, updatedAt }).where(and(eq(salonRencontres.id, id), eq(salonRencontres.userId, userId), eq(salonRencontres.salonId, salonId)));
    return id;
  }
  // Deux appuis rapides sur la même marque : une seule rencontre (index unique).
  const [l] = await db.insert(salonRencontres).values({ ...r, nom: r.nom ?? "", userId, salonId })
    .onConflictDoUpdate({ target: [salonRencontres.salonId, salonRencontres.leadId], set: { vue: r.vue ?? true, updatedAt } })
    .returning({ id: salonRencontres.id });
  return l.id;
}

export async function marquerEnvoyee(userId: string, salonId: number, id: number, le: Date): Promise<boolean> {
  const l = await db.update(salonRencontres).set({ envoyeLe: le, updatedAt: le })
    .where(and(eq(salonRencontres.id, id), eq(salonRencontres.userId, userId), eq(salonRencontres.salonId, salonId), isNull(salonRencontres.envoyeLe))).returning({ id: salonRencontres.id });
  return l.length > 0;
}

export async function mediasDe(userId: string, ids: number[]): Promise<Map<number, string>> {
  if (!ids.length) return new Map();
  const l = await db.select({ id: mediaLibrary.id, url: mediaLibrary.url }).from(mediaLibrary).where(and(eq(mediaLibrary.userId, userId), inArray(mediaLibrary.id, ids)));
  return new Map(l.map((m) => [m.id, m.url]));
}

export const roleLu = (v: string | null | undefined): RoleSalon => (v === "jour" || v === "apres" ? v : "annonce");
