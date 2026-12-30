// Dépendances réelles du week-end : table `weekends`, tâches de la vie perso, agenda, vacances, posts.
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import { db } from "../../db";
import { tasks, weekends } from "@shared/schema";
import { etatPost } from "@shared/atelier";
import { estExterne } from "@shared/posts-externes";
import { etatVersion } from "@shared/versions-post";
import { ajouterJours, SOURCE_VIE_PERSO } from "@shared/vie-perso";
import type { Weekend } from "@shared/weekend";
import { storage } from "../../storage";
import { parisDayBoundsUTC } from "../../utils/timezone";
import { jourHeureParis } from "../atelier/validation";
import { projetsParMetricool } from "../metricool/envoi/deps";
import { cochee, decochee, memoireDeCoche, parisMaintenant } from "../taches/jour-fait";
import { enVacances } from "../vacances/jours";
import { depsViePerso, memeOrigine } from "../vie-perso/deps";
import { projetCuisine } from "./interrupteur";
import type { DepsWeekend, TacheWeekend } from "./types";

const enWeekend = (l: typeof weekends.$inferSelect): Weekend => ({
  samedi: l.samedi, statut: l.statut, choix: l.choix, jour: l.jour, heure: l.heure, dureeMin: l.dureeMin,
  detail: l.detail, reponse: l.reponse, raison: l.raison,
});
const cetteLigne = (userId: string, samedi: string) => and(eq(weekends.userId, userId), eq(weekends.samedi, samedi));

/**
 * Ce post validé ne sortira pas sans elle : à publier à la main, à finir sur le téléphone, article à
 * copier, ou parti en brouillon dans Metricool. Même lecture que l'atelier (`etatVersion`).
 */
export function attendSaMain(p: Record<string, any>, parMetricool: ReadonlySet<number>): boolean {
  if (estExterne(p)) return false;
  if (p.finirSurTelephone === true || p.postFormat === "article") return etatPost(p as any) === "valide";
  return ["a_publier", "brouillon_metricool"].includes(etatVersion(p, parMetricool.has(p.projectId)));
}

export const depsWeekend: DepsWeekend = {
  async lire(userId, samedi) {
    const [l] = await db.select().from(weekends).where(cetteLigne(userId, samedi));
    return l ? enWeekend(l) : null;
  },
  async passes(userId, avant, n) {
    // Décidés seulement, filtrés ici pour que la borne compte des lignes utiles : un week-end ouvert sans
    // suite, ou refusé, masquerait sinon le rappel et le « trop gros » du dernier décidé.
    const r = await db.select().from(weekends)
      .where(and(eq(weekends.userId, userId), lt(weekends.samedi, avant), eq(weekends.statut, "decide")))
      .orderBy(desc(weekends.samedi)).limit(n);
    return r.map(enWeekend);
  },
  async creerSiAbsent(userId, samedi) {
    await db.insert(weekends).values({ userId, samedi }).onConflictDoNothing();
    const [l] = await db.select().from(weekends).where(cetteLigne(userId, samedi));
    return enWeekend(l);
  },
  async ecrire(userId, samedi, depuis, modif, si = {}) {
    const { samedi: _samedi, detail, ...champs } = modif;
    const set: Record<string, unknown> = { ...champs, updatedAt: new Date() };
    if (detail) {
      const vides = Object.entries(detail).filter(([, v]) => v === undefined).map(([k]) => k);
      const base = vides.length
        ? sql`(${weekends.detail} - array[${sql.join(vides.map((k) => sql`${k}`), sql.raw(", "))}]::text[])`
        : sql`${weekends.detail}`;
      set.detail = sql`${base} || ${JSON.stringify(detail)}::jsonb`;
    }
    const r = await db.update(weekends).set(set as any)
      .where(and(
        cetteLigne(userId, samedi), inArray(weekends.statut, depuis),
        si.reponse === null ? isNull(weekends.reponse) : si.reponse ? eq(weekends.reponse, si.reponse) : undefined,
        si.decision ? sql`${weekends.detail} ->> 'decision' = ${si.decision}` : undefined,
      )).returning({ id: weekends.id });
    return r.length > 0;
  },
  async taches(userId, samedi, decision) {
    const r = await db.select({
      id: tasks.id, title: tasks.title, scheduledDate: tasks.scheduledDate, scheduledTime: tasks.scheduledTime, estimatedDuration: tasks.estimatedDuration,
      completed: tasks.completed, archivedAt: tasks.archivedAt, actionData: tasks.actionData,
    }).from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.source, SOURCE_VIE_PERSO), memeOrigine({ weekend: samedi, decision })));
    return r.map((t): TacheWeekend => ({
      id: t.id, cle: (t.actionData as any).vieperso.cle, jour: t.scheduledDate ?? "", heure: t.scheduledTime ?? "",
      duree: t.estimatedDuration ?? 30, completed: t.completed, archivee: t.archivedAt != null, titre: t.title,
    }));
  },
  creerTaches: (userId, samedi, decision, t, projectId) => depsViePerso.creerTaches(userId, { weekend: samedi, decision }, t, projectId),
  retirerTaches: (userId, samedi, decision, cles) => depsViePerso.supprimerTachesNonFaites(userId, { weekend: samedi, decision }, cles),
  async cocher(userId, tacheId, fait) {
    const [t] = await db.select().from(tasks).where(and(eq(tasks.id, tacheId), eq(tasks.userId, userId)));
    if (!t || t.completed === fait) return;
    // Écrit seulement si elle est encore dans l'autre état : deux appuis, ou une coche du Planning au
    // même instant, ne s'inversent jamais. La place prévue est retenue, puis rendue en décochant.
    await db.update(tasks).set((fait ? { ...cochee(), ...memoireDeCoche(t) } : decochee(t)) as any)
      .where(and(eq(tasks.id, tacheId), eq(tasks.userId, userId), eq(tasks.completed, !fait)));
  },
  async basculerCourse(userId, samedi, index, coche) {
    // Une seule requête (jamais lire puis réécrire le tableau) : deux articles cochés vite restent cochés.
    const sans = sql`coalesce((select jsonb_agg(e order by e) from jsonb_array_elements(coalesce(${weekends.detail} -> 'coches', '[]'::jsonb)) e where e <> to_jsonb(${index}::int)), '[]'::jsonb)`;
    const coches = coche ? sql`${sans} || to_jsonb(${index}::int)` : sans;
    const r = await db.update(weekends).set({ detail: sql`jsonb_set(${weekends.detail}, '{coches}', ${coches})` as any, updatedAt: new Date() })
      .where(and(cetteLigne(userId, samedi), eq(weekends.statut, "decide"))).returning({ id: weekends.id });
    return r.length > 0;
  },
  async occupes(userId, de, a) {
    const occ = await depsViePerso.occupes(userId, de, a);
    // Un jour de vacances, Naya ne place rien : les courses non plus.
    for (let jour = de; jour <= a; jour = ajouterJours(jour, 1)) if (await enVacances(userId, jour)) occ.set(jour, [{ start: 0, end: 24 * 60 }]);
    return occ;
  },
  async coursesDeRepas(userId, de, a) {
    const [t] = await db.select({ jour: tasks.scheduledDate, heure: tasks.scheduledTime }).from(tasks).where(and(
      eq(tasks.userId, userId), eq(tasks.source, SOURCE_VIE_PERSO), eq(tasks.completed, false), isNull(tasks.archivedAt),
      sql`${tasks.actionData} -> 'vieperso' -> 'origine' ->> 'plan' is not null`, sql`${tasks.actionData} -> 'vieperso' ->> 'cle' = 'courses'`,
      gte(tasks.scheduledDate, de), lte(tasks.scheduledDate, a),
    )).orderBy(asc(tasks.scheduledDate), asc(tasks.scheduledTime)).limit(1);
    return t?.jour && t.heure ? { jour: t.jour, heure: t.heure } : null;
  },
  async joursLibres(userId, samedi) {
    const jours = [samedi, ajouterJours(samedi, 1)];
    const pris = await Promise.all(jours.map((j) => enVacances(userId, j)));
    return jours.filter((_, k) => !pris[k]);
  },
  async aPublierALaMain(userId, samedi) {
    const [posts, parMetricool] = await Promise.all([
      storage.getPostsEntre(userId, parisDayBoundsUTC(samedi).start, parisDayBoundsUTC(ajouterJours(samedi, 1)).end),
      projetsParMetricool(userId),
    ]);
    return posts.filter((p) => p.scheduledFor && attendSaMain(p, parMetricool)).map((p) => jourHeureParis(new Date(p.scheduledFor!)));
  },
  profil: depsViePerso.profil,
  projetCuisine: (userId) => projetCuisine(userId),
  maintenant() {
    const { jour, minutes } = parisMaintenant(new Date());
    return { jour, min: minutes };
  },
};
