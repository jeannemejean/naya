// Dépendances réelles du rangement du matin (rangement.ts).
import { storage } from "../../storage";
import { joursTravailles } from "../campagne/placement";
import type { DepsRangement } from "./rangement";
import { depsReprise } from "../reprise/deps";
import { journeeDuJour } from "../journee-du-jour";
import { horairesDe } from "@shared/journee";

const plus = (j: string, n: number) => new Date(Date.parse(`${j}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export const depsRangement: DepsRangement = {
  profil: async (userId) => ((await storage.getUserPreferences(userId)) as any)?.profilJournee ?? null,
  prefs: async (userId, jour) => {
    const p: any = await storage.getUserPreferences(userId);
    const { dejeunerDebut, dejeunerFin, ...complete } = horairesDe(p);
    const { debut, fin } = jour ? await journeeDuJour(userId, jour, p) : complete;
    return {
      debut, fin, dejeunerDebut, dejeunerFin,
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
