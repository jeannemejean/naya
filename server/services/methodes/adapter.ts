/**
 * Adaptation d'une méthode au point de départ d'un utilisateur (spec §2, étape 3).
 * Rien n'est codé pour un utilisateur : un levier est écarté seulement si une condition
 * qu'il exige est explicitement fausse. La méthode de la bibliothèque n'est jamais modifiée.
 */
import type { Condition, Etape, Levier, Methode, PointDeDepart } from "./types";

export interface MethodeAdaptee {
  methodeId: string;
  version: number;
  etapes: Etape[];
  leviers: Levier[];
  ecartes: { id: string; raison: string }[];
  avertissements: string[];
}

const RAISONS: Record<Condition, string> = {
  reseau: "demande un réseau existant, absent au départ",
  preuves: "demande des preuves déjà réalisées, absentes au départ",
  invitations_evenements: "demande d'être invité aux événements, ce qui n'est pas le cas au départ",
};

/** PURE. */
export function adapterAuPointDeDepart(m: Methode, depart: PointDeDepart, ajouts: Levier[] = []): MethodeAdaptee {
  const copie = structuredClone(m);
  const ecartes: MethodeAdaptee["ecartes"] = [];

  const remplaces = new Map(ajouts.map((l) => [l.id, structuredClone(l)]));
  let leviers = copie.leviers.map((l) => remplaces.get(l.id) ?? l);
  for (const [id, l] of remplaces) if (!copie.leviers.some((x) => x.id === id)) leviers.push(l);

  leviers = leviers.filter((l) => {
    const manquante = (l.requiert ?? []).find((c) => depart[c] === false);
    if (manquante) ecartes.push({ id: l.id, raison: `« ${l.nom} » ${RAISONS[manquante]}` });
    return !manquante;
  });

  const retires = new Set(ecartes.map((e) => e.id));
  const avertissements: string[] = [];
  const nettoyer = <T extends { id: string; dependDe: string[] }>(n: T): T => {
    const perdus = n.dependDe.filter((d) => retires.has(d));
    if (perdus.length) avertissements.push(`${n.id} ne dépend plus de ${perdus.join(", ")} (écarté au départ)`);
    return { ...n, dependDe: n.dependDe.filter((d) => !retires.has(d)) };
  };
  const etapes = copie.etapes.map(nettoyer);
  leviers = leviers.map(nettoyer).map((l) => {
    const perdus = l.declenche.filter((d) => retires.has(d.cible));
    if (perdus.length) avertissements.push(`${l.id} ne déclenche plus ${perdus.map((d) => d.cible).join(", ")} (écarté au départ)`);
    return { ...l, declenche: l.declenche.filter((d) => !retires.has(d.cible)) };
  });

  return { methodeId: m.id, version: m.version, etapes, leviers, ecartes, avertissements };
}
