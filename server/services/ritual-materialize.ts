// Matérialise les rituels d'un utilisateur en tâches concrètes pour une date donnée.
// Appelée AVANT toute génération IA : le créneau du rituel est ainsi déjà occupé.
import { storage } from "../storage";
import { ritualOccursOn, buildRitualTask, estRituelDeCreation } from "./rituals";
import { rattacheurDuPassage } from "./fil/rattachement";
import { enVacances } from "./vacances/jours";
import { prepareEnSemaine } from "./weekend/projet";

/**
 * Crée la tâche du jour pour chaque rituel actif tombant à cette date.
 * Idempotente : ne crée rien si une tâche existe déjà pour (ritualId, date).
 * Renvoie le nombre de tâches créées.
 */
const decalerJour = (ds: string, n: number) => {
  const d = new Date(`${ds}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export async function materializeRituals(userId: string, date: string): Promise<number> {
  if (await enVacances(userId, date)) return 0; // vacances : pas de créneau régulier ce jour-là
  const actifs = await storage.getActiveRituals(userId);
  // Un projet en pause, ou qui se fait le week-end : ses créneaux réguliers s'arrêtent avec lui.
  const arretes = new Set(actifs.some((r) => r.projectId != null)
    ? (await (async () => storage.getProjects(userId))().catch(() => [])).filter((p) => !prepareEnSemaine(p)).map((p) => p.id) : []);
  const rituals = actifs.filter((r) => r.projectId == null || !arretes.has(r.projectId));
  let created = 0;
  // Fil conducteur (spec §8, point 6) : un rituel de CRÉATION (titre reconnu par
  // estRituelDeCreation, ex. « Encore Merci : 3 recettes de la semaine ») est rattaché à l'objectif
  // de visibilité de SON projet (règle « contenu »). Les autres rituels restent sans objectif.
  // Hors interrupteur, le rattacheur rend `{}` : la tâche est créée exactement comme avant. Un
  // rituel transverse (sans projet) n'est pas rattaché : on ne devine pas l'objectif sur toute la carte.
  const rattacher = rattacheurDuPassage(userId);

  for (const ritual of rituals) {
    if (!ritualOccursOn(ritual.days, date, { intervalWeeks: ritual.intervalWeeks, anchorDate: ritual.anchorDate })) continue;

    const existing = await storage.getRitualTaskForDate(ritual.id, date);
    if (existing) continue;

    // Créneau qui suit un autre (le montage après la séance) : pas de montage sans séance.
    if (ritual.apresRitualId != null) {
      const avant = await storage.getDerniereTacheRituel(ritual.apresRitualId, decalerJour(date, -7), date);
      if (avant && !avant.completed) continue;
    }

    const draft = buildRitualTask(ritual, date);
    try {
      const rattachement = ritual.projectId != null && estRituelDeCreation(ritual.title)
        ? await rattacher({ projectId: ritual.projectId, type: "content" })
        : {};
      await storage.createTask({
        userId,
        projectId: ritual.projectId,
        ritualId: ritual.id,
        type: "admin",
        category: "planning",
        taskEnergyType: "execution",
        priority: 1,
        ...draft,
        ...rattachement,
      });
      created++;
    } catch (e: any) {
      // Un rituel en échec ne doit jamais bloquer les autres ni la génération.
      console.error(`[Rituals] materialize ${ritual.id} on ${date}:`, e?.message);
    }
  }

  return created;
}
