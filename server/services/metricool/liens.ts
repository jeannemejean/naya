// Chaque marque Metricool reliée à son projet Naya (2 déc. 2026) : ce que la marque publie hors
// de Naya (régularité, chiffres) sert alors au bon projet. PUR.
import type { MarqueMc } from "./client";

interface ProjetNom { id: number; name: string }

const mots = (s: string) => new Set(
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((m) => m.length >= 3),
);

/** Le projet dont le nom rejoint celui de la marque ; null si aucun, ou si plusieurs se valent. */
export function suggererProjet(nomMarque: string, projets: ProjetNom[]): number | null {
  const m = mots(nomMarque);
  if (!m.size) return null;
  const scores = projets.map((p) => ({ id: p.id, n: Array.from(mots(p.name)).filter((x) => m.has(x)).length }))
    .filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  if (!scores.length || (scores[1] && scores[1].n === scores[0].n)) return null;
  return scores[0].id;
}

/** Marques cochées : le projet déjà choisi est gardé ; une nouvelle marque reçoit la suggestion. */
export function garderLiens(nouvelles: MarqueMc[], anciennes: MarqueMc[], projets: ProjetNom[]): MarqueMc[] {
  return nouvelles.map((m) => {
    const avant = anciennes.find((a) => a.blogId === m.blogId);
    // undefined : jamais décidé ; null : délié exprès (gardé tel quel).
    if (avant && avant.projectId !== undefined) return { ...m, projectId: avant.projectId };
    const suggere = suggererProjet(m.nom, projets);
    return suggere != null ? { ...m, projectId: suggere } : { ...m };
  });
}

/** `liens` : blogId → projet (null = délier). Marque inconnue ou projet étranger : ignoré. */
export function appliquerLiens(marques: MarqueMc[], liens: Record<string, number | null>, projets: ProjetNom[]): MarqueMc[] {
  const ids = new Set(projets.map((p) => p.id));
  return marques.map((m) => {
    if (!(m.blogId in liens)) return m;
    const v = liens[m.blogId];
    if (v === null) return { ...m, projectId: null };
    return typeof v === "number" && ids.has(v) ? { ...m, projectId: v } : m;
  });
}
