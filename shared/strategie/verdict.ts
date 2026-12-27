// PUR. Le verdict que Naya propose à la fin : la personne le change si elle veut. Comparé à ce qui était
// prévu à ce jour, jamais au plan entier : une stratégie arrêtée tôt n'a pas « échoué » parce qu'il restait
// des tâches. Sans chiffre, aucun verdict.
import { partDeBarre } from "./rythme";
import type { Verdict } from "./types";

export function verdictPropose(o: { depart: number; cible: number | null; valeur: number | null; faites: number; prevues: number }): Verdict | null {
  if (o.valeur === null || o.cible === null) return null;
  if (o.valeur >= o.cible) return "reussie";
  if (o.prevues === 0 || o.faites < o.prevues / 2) return "arretee";
  return partDeBarre(o.depart, o.valeur, o.cible) >= 1 / 3 ? "partie" : "echouee";
}
