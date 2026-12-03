// Dépendances réelles du rangement du matin (rangement.ts).
import { storage } from "../../storage";
import { joursTravailles } from "../campagne/placement";
import type { DepsRangement } from "./rangement";
import { depsReprise } from "../reprise/deps";

const enMin = (h: string | null | undefined, defaut: string) => {
  const v = h && /^\d{2}:\d{2}$/.test(h) ? h : defaut;
  return Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
};
const plus = (j: string, n: number) => new Date(Date.parse(`${j}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export const depsRangement: DepsRangement = {
  profil: async (userId) => ((await storage.getUserPreferences(userId)) as any)?.profilJournee ?? null,
  prefs: async (userId) => {
    const p: any = await storage.getUserPreferences(userId);
    return {
      debut: enMin(p?.workDayStart, "09:00"), fin: enMin(p?.workDayEnd, "18:00"),
      dejeunerDebut: enMin(p?.lunchBreakStart, "12:00"), dejeunerFin: enMin(p?.lunchBreakEnd, "13:00"),
      dejeuner: p?.lunchBreakEnabled !== false, respiration: Math.max(0, p?.bufferMin ?? 10),
    };
  },
  joursOuvres: async (userId, depuis, n) => {
    const { isWorkDay } = await joursTravailles(storage as any, userId, depuis, plus(depuis, 31));
    const jours: string[] = [];
    for (let i = 0; i < 31 && jours.length < n; i++) if (isWorkDay(plus(depuis, i))) jours.push(plus(depuis, i));
    return jours;
  },
  agenda: async (userId, jour) => {
    try {
      const { getCalendarBlockedRanges } = await import("../google-calendar");
      return await getCalendarBlockedRanges(userId, jour);
    } catch { return []; }
  },
  taches: async (userId, de, a) => ((await storage.getTasksInRange(userId, de, a)) as any[]).filter((t) => !t.archivedAt),
  deplacer: async (id, patch) => { await storage.updateTask(id, patch as any); },
  journal: (lignes) => storage.ajouterReprises(lignes),
  fixOverlappingTasks: (userId, depuis) => storage.fixOverlappingTasks(userId, depuis),
  dependances: async (userId) => (await (await depsReprise()).aretesDependances?.(userId)) ?? [],
};
