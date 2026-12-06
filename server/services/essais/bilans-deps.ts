// Bilans d'essai : branchement réel (le planificateur du matin les passe chaque jour).
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { content, essais } from "@shared/schema";
import { postsNaya } from "../atelier/ce-qui-marche-deps";
import { rapprocher } from "../atelier/ce-qui-marche";
import type { DepsBilans } from "./bilans";

export const depsBilans: DepsBilans = {
  async enCours(userId) {
    const l = await db.select({ id: essais.id, projectId: essais.projectId, lundiDebut: essais.lundiDebut, semaines: essais.semaines })
      .from(essais).where(and(eq(essais.userId, userId), eq(essais.statut, "en_cours")));
    return l.map((e) => ({ ...e, lundiDebut: e.lundiDebut ? String(e.lundiDebut) : null }));
  },
  async postsDe(userId, essaiId) {
    const l = await db.select({ publishedAt: content.publishedAt, scheduledFor: content.scheduledFor }).from(content)
      .where(and(eq(content.userId, userId), eq(content.essaiId, essaiId)));
    return l.filter((p) => p.scheduledFor).map((p) => ({
      publishedAt: p.publishedAt ? new Date(p.publishedAt).toISOString() : null, scheduledFor: new Date(p.scheduledFor!).toISOString(),
    }));
  },
  async mesuresProjet(userId, projectId) {
    const { statsDuProjet } = await import("../metricool/releve");
    const stats = await statsDuProjet(userId, projectId);
    if (stats === "illisible") throw new Error("Metricool illisible");
    if (stats === "non_connecte") return [];
    return rapprocher(stats, await postsNaya(userId, projectId));
  },
  async passerEnBilan(userId, essaiId, bilan) {
    const { majEssai } = await import("./stockage");
    return majEssai(userId, essaiId, "en_cours", { statut: "bilan", bilan });
  },
};
