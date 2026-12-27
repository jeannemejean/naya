// PUR. Un geste qui revient chaque semaine tient sur une ligne tant qu'il n'est pas dans le planning :
// quarante lignes presque pareilles ne se lisent pas.
import { estRepetition } from "@shared/strategie/mise-en-place";
import type { JourISO } from "@shared/strategie/types";
import type { TacheVue } from "@shared/strategie/vue";

export type LigneEtape =
  | { genre: "tache"; tache: TacheVue }
  | { genre: "geste"; titre: string; fois: number; jusquau: JourISO; retard: number; /** La première : sa clé porte le geste. */ tache: TacheVue };

const geste = (t: TacheVue) => (t.id === null && !t.faite && estRepetition(t.cle) ? t.cle.split("|")[0] : null);

export function regrouper(taches: TacheVue[]): LigneEtape[] {
  const parGeste = new Map<string, TacheVue[]>();
  for (const t of taches) { const g = geste(t); if (g) parGeste.set(g, [...(parGeste.get(g) ?? []), t]); }
  // D'abord ce qui a un jour, ensuite ce qui revient.
  const lignes = taches.flatMap((t): LigneEtape[] => {
    const g = geste(t), fois = g ? parGeste.get(g)! : [];
    if (fois.length < 2) return [{ genre: "tache", tache: t }];
    if (fois[0] !== t) return [];
    return [{ genre: "geste", titre: t.titre.replace(/\s*\(\d+\/\d+\)$/, ""), fois: fois.length, jusquau: fois.map((f) => f.quand.semaine ?? f.quand.jour ?? "").sort().at(-1)!, retard: fois.filter((f) => f.retard).length, tache: t }];
  });
  return [...lignes.filter((x) => x.genre === "tache"), ...lignes.filter((x) => x.genre === "geste")];
}
