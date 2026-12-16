// Étape 5 du chef d'orchestre : la revue du dimanche soir et le bilan calculé à la demande.
// Branché sur la base ; la logique pure est dans revue-semaine.ts.
import { storage } from "../../storage";
import { parisTodayString, wallClockToInstant } from "../../utils/timezone";
import { passageUnique } from "../passage-unique";
import { DAY_ABBRS, parseWorkDays } from "../campagne/placement";
import { filActifPour } from "../fil/interrupteur";
import { passage } from "../../arret-propre";
import { bilanSemaine, estMomentDeLaRevue, HEURE_REVUE, semaineARevoir, type BilanSemaine } from "./revue-semaine";

const plus = (jour: string, n: number) => {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const min = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + (m || 0); };

/** Le bilan de la semaine qui commence le lundi `semaine` (calculé, jamais stocké). */
export async function calculerBilanSemaine(userId: string, semaine: string, maintenant = new Date()): Promise<BilanSemaine> {
  const prefs: any = await storage.getUserPreferences(userId).catch(() => null);
  const travailles = parseWorkDays(prefs?.workDays);
  const jours = Array.from({ length: 7 }, (_, i) => plus(semaine, i))
    .filter((j) => travailles.has(DAY_ABBRS[new Date(`${j}T12:00:00Z`).getUTCDay()]));
  const dejeuner = prefs?.lunchBreakEnabled !== false
    ? Math.max(0, min(prefs?.lunchBreakEnd || "13:00") - min(prefs?.lunchBreakStart || "12:00")) : 0;
  const capaciteMin = Math.max(60, min(prefs?.workDayEnd || "18:00") - min(prefs?.workDayStart || "09:00") - dejeuner);
  const taches = await storage.getTasksInRange(userId, semaine, plus(semaine, 6));
  return bilanSemaine(taches as any[], { jours, capaciteMin, aujourdhui: parisTodayString(maintenant), semaine });
}

/**
 * La revue : jalons d'AO, re-tassage depuis lundi, puis le bilan journalisé. Le tri du vivier
 * (reprise) et les ateliers n'y sont pas : la reprise de 17 h UTC tourne aussi le dimanche, et le
 * passage du lundi matin pose les ateliers. Deux reprises en parallèle prendraient deux décisions
 * IA sur les mêmes tâches. Tout ce qui reste est idempotent : relancée (redémarrage), la revue ne
 * refait rien de travers.
 */
export async function revueDeLaSemaine(userId: string, maintenant = new Date()): Promise<BilanSemaine> {
  const lundi = semaineARevoir(parisTodayString(maintenant));
  const etape = async (nom: string, f: () => Promise<unknown>) => {
    try { await f(); } catch (e: any) { console.error(`[orchestre] revue de la semaine, ${nom} user=${userId} :`, e?.message); }
  };
  await etape("jalons AO", async () => {
    const [{ synchroniserJalonsAO }, { depsJalonsAO }] = await Promise.all([import("./jalons-ao"), import("./jalons-ao-deps")]);
    await synchroniserJalonsAO(userId, maintenant, depsJalonsAO);
  });
  await etape("re-tassage", () => storage.fixOverlappingTasks(userId, lundi));
  const bilan = await calculerBilanSemaine(userId, lundi, maintenant);
  console.log(`[orchestre] revue de la semaine du ${lundi} user=${userId} : ${bilan.occupeMin}/${bilan.capaciteMin} min, ${bilan.risques.length} risque(s)`, JSON.stringify(bilan.parFlux));
  return bilan;
}

/** Toutes les 15 min : le dimanche à partir de 20 h (Paris), une revue par utilisatrice du fil et par
 *  semaine, tous serveurs confondus ; une revue en échec est retentée au tour suivant. */
export function scheduleRevueSemaine(): void {
  const tour = passage("orchestre", async () => {
    const maintenant = new Date();
    if (!estMomentDeLaRevue(maintenant)) return;
    const moment = wallClockToInstant("Europe/Paris", parisTodayString(maintenant), `${HEURE_REVUE}:00`);
    const ids = await storage.getActiveUserIds().catch(() => [] as string[]);
    for (const userId of ids) {
      if (!filActifPour(userId)) continue;
      await passageUnique(`revue_semaine:${userId}`, moment, () => revueDeLaSemaine(userId, maintenant)).catch((e: any) => console.error(`[orchestre] revue de la semaine user=${userId} :`, e?.message));
    }
  });
  setInterval(tour, 15 * 60_000);
  void tour();
}
