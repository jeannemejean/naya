// PUR. Le dessin « fait / prévu », semaine par semaine. Il part toujours de zéro : une seule semaine donne
// déjà un trait lisible. Le fait s'arrête à maintenant, le prévu va jusqu'à la fin du plan.
import type { MiseEnPlace } from "@shared/strategie/mise-en-place";

export const LARGEUR = 470, HAUTEUR = 120;
const GAUCHE = 8, DROITE = 462, BAS = 112, HAUT = 12;

export type Courbe = { fait: string; prevu: string; /** `part` : où en est le temps, entre 0 et 1. */ ici: { x: number; yFait: number; yPrevu: number; part: number } };

export function courbe({ semaines, aVenir, total }: Pick<MiseEnPlace, "semaines" | "aVenir" | "total">): Courbe | null {
  if (!semaines.length || total <= 0) return null;
  const n = semaines.length + aVenir.length;
  const x = (i: number) => GAUCHE + (i * (DROITE - GAUCHE)) / n;
  const y = (v: number) => BAS - (Math.min(v, total) * (BAS - HAUT)) / total;
  const trace = (valeurs: number[]) => [0, ...valeurs].map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const maintenant = semaines[semaines.length - 1];
  return {
    fait: trace(semaines.map((s) => s.faites)), prevu: trace([...semaines, ...aVenir].map((s) => s.prevues)),
    ici: { x: x(semaines.length), yFait: y(maintenant.faites), yPrevu: y(maintenant.prevues), part: semaines.length / n },
  };
}
