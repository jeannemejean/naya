/** Chantier D : choisir le Reel de la semaine qui deviendra un article (PUR). */
import type { StatPostMc } from "../metricool/client";

export const FENETRE_MIN_JOURS = 3;
export const FENETRE_MAX_JOURS = 14;
export const ARCHIVE_JOURS = 14;
const JOUR = 86400000;

export type ReelCandidat = {
  id: number; publieLe: string; script: string | null; platformPostId: string | null; legende: string; dejaDecline: boolean;
};

const jourParis = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));
const debut = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 40);

/** La ligne de chiffres Metricool d'un Reel : par identifiant dans l'url, sinon même jour et même début de légende. */
export function apparier(reel: ReelCandidat, stats: StatPostMc[]): StatPostMc | null {
  if (reel.platformPostId) {
    const parId = stats.find((s) => s.url && s.url.includes(reel.platformPostId!));
    if (parId) return parId;
  }
  const jour = jourParis(reel.publieLe);
  const leg = debut(reel.legende);
  // Une légende trop courte (emoji, « Oui ») rapprocherait n'importe quel Reel du même jour.
  if (leg.length < 15) return null;
  return stats.find((s) => jourParis(s.publieLe) === jour && debut(s.texte).startsWith(leg)) ?? null;
}

/** Ce qu'un Reel vaut pour la cible : enregistrements et partages, ramenés aux vues. */
export function scoreReel(s: StatPostMc): number | null {
  if (!s.vues) return null;
  if (s.enregistrements == null && s.partages == null) return null;
  return ((s.enregistrements ?? 0) + (s.partages ?? 0)) / s.vues;
}

export function choisirReel(reels: ReelCandidat[], stats: StatPostMc[], maintenant: Date): ReelCandidat | null {
  const eligibles = reels.filter((r) => {
    const age = (maintenant.getTime() - new Date(r.publieLe).getTime()) / JOUR;
    return age >= FENETRE_MIN_JOURS && age < FENETRE_MAX_JOURS + 1 && !!r.script?.trim() && !r.dejaDecline;
  });
  const notes = eligibles.map((r) => {
    const s = apparier(r, stats);
    return { r, score: s ? scoreReel(s) : null };
  });
  notes.sort((a, b) => {
    if (a.score != null && b.score != null) return b.score - a.score;
    if (a.score != null) return -1;
    if (b.score != null) return 1;
    return b.r.publieLe.localeCompare(a.r.publieLe);
  });
  return notes[0]?.r ?? null;
}

export function aArchiver(creeLe: string, maintenant: Date): boolean {
  return (maintenant.getTime() - new Date(creeLe).getTime()) / JOUR > ARCHIVE_JOURS;
}
