// Branchement réel de la place réservée à un objectif (place-objectif.ts) : base et journal.
import { randomUUID } from "crypto";
import { and, eq, sql } from "drizzle-orm";
import { tasks } from "@shared/schema";
import { db } from "../../db";
import { storage } from "../../storage";

/** Tâches générées POUR ce jour, où qu'elles soient et quel que soit leur état (faites, rangées). */
export const tachesGenereesPour = (userId: string, jour: string): Promise<{ goalId: number | null }[]> =>
  db.select({ goalId: tasks.goalId }).from(tasks)
    .where(and(eq(tasks.userId, userId), sql`${tasks.actionData}->>'genereePour' = ${jour}`));

/** Tâches tenues par un « doit exister avant » : elles gardent leur place. */
export async function tachesLiees(userId: string): Promise<Set<number>> {
  const { depsReprise } = await import("../reprise/deps");
  const aretes = (await (await depsReprise()).aretesDependances?.(userId)) ?? [];
  return new Set(aretes.flatMap((a) => [a.taskId, a.dependsOnTaskId]));
}

/** Le jour travaillé qui suit (jours de repos posés compris), ou null. */
export async function jourSuivant(userId: string, jour: string): Promise<string | null> {
  const { depsRangement } = await import("../orchestre/rangement-deps");
  return (await depsRangement.joursOuvres(userId, jour, 2)).find((j) => j > jour) ?? null;
}

const jourLong = (j: string) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${j}T12:00:00Z`));

/** Ces tâches passent au jour suivant, avec une ligne annulable dans « Naya a repris ». */
export async function cederLaPlace(userId: string, cedees: any[], o: { jour: string; versJour: string; titre: string; objectif: string }): Promise<void> {
  const lot = `place-${randomUUID()}`;
  const lignes: Parameters<typeof storage.ajouterReprises>[0] = [];
  for (const t of cedees) {
    const actionData = { ...(t.actionData && typeof t.actionData === "object" && !Array.isArray(t.actionData) ? t.actionData : {}), cedeLaPlace: o.jour };
    await storage.updateTask(t.id, { scheduledDate: o.versJour, scheduledTime: null, scheduledEndTime: null, actionData } as any);
    const avant = { title: t.title, scheduledDate: t.scheduledDate, scheduledTime: t.scheduledTime ?? null, scheduledEndTime: t.scheduledEndTime ?? null };
    lignes.push({
      userId, lot, taskId: t.id, action: "cede_place",
      raison: `Passée au ${jourLong(o.versJour)} : la place va à « ${o.titre} », pour ton objectif « ${o.objectif} ».`,
      avant, apres: { ...avant, scheduledDate: o.versJour, scheduledTime: null, scheduledEndTime: null },
    });
  }
  if (lignes.length) await storage.ajouterReprises(lignes);
}
