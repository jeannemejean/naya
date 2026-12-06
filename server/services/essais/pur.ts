// Atelier v2, « Tes envies » (spec 2026-12-06-atelier-board, objectif 6) : la vie d'un essai. PUR.
import { lundiDe } from "../campagne/budget/budget";
import { lundiAEcrire } from "../campagne/budget/ecrire-semaine";
import type { Mesure } from "../atelier/ce-qui-marche";

const JOUR = 86400000;
const plus = (j: string, n: number) => new Date(Date.parse(j + "T00:00:00Z") + n * JOUR).toISOString().slice(0, 10);
const jourParis = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));

/** Première semaine pas encore écrite : du jeudi au dimanche, la suivante l'est déjà. */
export function lundiDeDebut(aujourdhui: string): string {
  const ecrite = lundiAEcrire(aujourdhui);
  return ecrite ? plus(ecrite, 7) : plus(lundiDe(aujourdhui), 7);
}

export function essaiActifSemaine(e: { statut: string; lundiDebut: string | null; semaines: number }, lundi: string): boolean {
  return e.statut === "en_cours" && !!e.lundiDebut && lundi >= e.lundiDebut && lundi < plus(e.lundiDebut, 7 * e.semaines);
}

/** Bilan dû : tous les posts publiés depuis ≥ 7 jours, ou 7 jours après la fin prévue. */
export function bilanDu(
  e: { lundiDebut: string; semaines: number },
  posts: { publishedAt: string | null; scheduledFor: string }[],
  aujourdhui: string,
): boolean {
  if (aujourdhui >= plus(e.lundiDebut, 7 * e.semaines + 7)) return true;
  const publies = posts.filter((p) => p.publishedAt).map((p) => jourParis(p.publishedAt!)).sort();
  return publies.length >= e.semaines && aujourdhui >= plus(publies[publies.length - 1], 7);
}

export type BilanEssai = { publies: number; prevus: number; engagement: number | null; moyenne: number | null; verdict: "mieux" | "pareil" | "moins" | "sans_chiffres" };

const moyenne = (ms: Mesure[]) => (ms.length ? ms.reduce((a, m) => a + m.engagement, 0) / ms.length : null);

export function bilanEssai(mesuresEssai: Mesure[], mesuresProjet: Mesure[], publies: number, prevus: number): BilanEssai {
  const engagement = moyenne(mesuresEssai);
  const moy = moyenne(mesuresProjet);
  let verdict: BilanEssai["verdict"] = "sans_chiffres";
  if (engagement != null && moy != null && moy > 0) {
    const r = engagement / moy;
    verdict = r >= 1.2 ? "mieux" : r <= 0.8 ? "moins" : "pareil";
  }
  return { publies, prevus, engagement, moyenne: moy, verdict };
}

const MESURABLES = ["instagram", "tiktok"];

/** Le réseau de l'essai : mesurable d'abord (Instagram, TikTok), sinon le proposé, sinon le premier compte. */
export function reseauDeLEssai(comptes: string[], propose: string | null): { reseau: string; mesurable: boolean } | null {
  const c = comptes.map((x) => x.toLowerCase());
  if (c.length === 0) return null;
  const p = propose?.toLowerCase() ?? null;
  const reseau = (p && MESURABLES.includes(p) && c.includes(p) ? p : null)
    ?? MESURABLES.find((m) => c.includes(m))
    ?? (p && c.includes(p) ? p : null)
    ?? c[0];
  return { reseau, mesurable: MESURABLES.includes(reseau) };
}
