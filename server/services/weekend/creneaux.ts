// Créneaux du week-end (spec 2026-12-29). Module pur. L'heure choisie n'est jamais déplacée en
// silence (contrairement à `placer` de la vie perso) : on la garde, ou on propose et elle décide.
import { ajouterJours, type ProfilViePerso } from "@shared/vie-perso";
import type { Choix, Idee, Instant } from "@shared/weekend";
import { enHeure, enMin, fenetreDuJour, libre, premierCreneau, type Occupes } from "../vie-perso/placement";

export const DUREE_COURSES = 45;
const FIN_DE_JOURNEE = 23 * 60 + 59;
const DUREES: Record<Exclude<Choix, "cuisiner">, number> = { monde: 120, bouger: 60, autre: 15, rien: 0 };

/** En minutes. Sans idée à cuisiner (IA absente) : une durée forfaitaire, courte après « trop gros ». */
export function dureeCreneau(choix: Choix, idee: Idee | undefined, o: { sansIa: boolean; dureeMax: number | null }): number {
  if (choix !== "cuisiner") return DUREES[choix];
  if (o.sansIa || !idee) return o.dureeMax === 30 ? 30 : 90;
  return idee.dureeMin + 30;
}

export function verifierHeure(
  c: { jour: string; heure: string; duree: number }, occ: Occupes, p: ProfilViePerso, maintenant: Instant,
): { ok: true } | { ok: false; raison: "prise" | "passee"; proposition: { jour: string; heure: string } | null } {
  const s = enMin(c.heure);
  const plages = occ.get(c.jour) ?? [];
  const passee = c.jour < maintenant.jour || (c.jour === maintenant.jour && s < maintenant.min);
  if (!passee && s + c.duree <= FIN_DE_JOURNEE && libre(plages, s, s + c.duree)) return { ok: true };

  // Proposition : le prochain moment libre du même jour, après l'heure demandée, dans ses plages.
  let proposition: { jour: string; heure: string } | null = null;
  if (c.jour >= maintenant.jour) {
    const f = fenetreDuJour(c.jour, p);
    const debut = Math.max(s, f.start, c.jour === maintenant.jour ? maintenant.min : 0);
    const x = premierCreneau(plages, debut, Math.min(f.end, FIN_DE_JOURNEE), c.duree);
    if (x != null) proposition = { jour: c.jour, heure: enHeure(x) };
  }
  return { ok: false, raison: passee ? "passee" : "prise", proposition };
}

/** Les courses : la veille dans ses plages, sinon le jour même, finies avant le créneau principal. */
export function placerCourses(
  principal: { jour: string; heure: string }, occ: Occupes, p: ProfilViePerso, maintenant: Instant,
): { jour: string; heure: string } | null {
  for (const jour of [ajouterJours(principal.jour, -1), principal.jour]) {
    if (jour < maintenant.jour) continue;
    const f = fenetreDuJour(jour, p);
    const debut = jour === maintenant.jour ? Math.max(f.start, maintenant.min) : f.start;
    const fin = jour === principal.jour ? Math.min(f.end, enMin(principal.heure)) : f.end;
    const x = premierCreneau(occ.get(jour) ?? [], debut, fin, DUREE_COURSES);
    if (x != null) return { jour, heure: enHeure(x) };
  }
  return null;
}
