// Chantier B : la meilleure heure de publication d'un relais validé — jour ouvré, dans les heures
// de travail, selon la grille du réseau, jamais dans le passé (au moins 15 minutes après).
import { heuresDuJour, type Matrice } from "@shared/meilleures-heures";
import { parisWallClockToInstant } from "../../utils/timezone";
import { ouvreDe } from "../cerveau/couche";

const JOUR = 86400000;
const MARGE_MS = 15 * 60000;
const heureDe = (hhmm: string | null | undefined, defaut: number) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? "");
  return m ? Number(m[1]) : defaut;
};

export function meilleurCreneau(
  maintenant: Date,
  prefs: { workDays: string | null; workDayStart: string | null; workDayEnd: string | null },
  matrice: Matrice,
): Date {
  const ouvre = ouvreDe(prefs.workDays);
  const debut = heureDe(prefs.workDayStart, 9), fin = heureDe(prefs.workDayEnd, 18);
  const aujourdhui = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(maintenant);
  for (let i = 0; i < 21; i++) {
    const jour = new Date(Date.parse(aujourdhui + "T12:00:00Z") + i * JOUR).toISOString().slice(0, 10);
    if (!ouvre(jour)) continue;
    const jourIso = (new Date(jour + "T12:00:00Z").getUTCDay() + 6) % 7;
    for (const h of heuresDuJour(matrice, jourIso, { debut, fin, ecart: 0 })) {
      const instant = parisWallClockToInstant(jour, `${String(h).padStart(2, "0")}:00`);
      if (instant.getTime() >= maintenant.getTime() + MARGE_MS) return instant;
    }
  }
  return new Date(maintenant.getTime() + JOUR);
}
