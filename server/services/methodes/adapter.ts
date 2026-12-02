/**
 * Adaptation d'une méthode au point de départ d'un utilisateur (spec §2, étape 3).
 * Rien n'est codé pour un utilisateur : un levier est écarté seulement si une condition
 * qu'il exige est explicitement fausse. La méthode de la bibliothèque n'est jamais modifiée.
 */
import type { Condition, Etape, Levier, Methode, PointDeDepart } from "./types";
import { trouverBoucle } from "./valider";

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

  const remplaces = new Map(controlerAjouts(copie, ajouts, ecartes).map((l) => [l.id, l]));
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

/**
 * PURE. Les ajouts suivent les règles d'une méthode : id d'étape interdit, sources connues
 * ou « non sourcé », liens vers des ids connus, aucune boucle. Un ajout fautif est écarté
 * (et le levier d'origine qu'il devait remplacer est gardé). Rend les ajouts acceptés, copiés.
 */
function controlerAjouts(m: Methode, ajouts: Levier[], ecartes: MethodeAdaptee["ecartes"]): Levier[] {
  const sources = new Set(m.sources.map((s) => s.id));
  const etapes = new Set(m.etapes.map((e) => e.id));
  const ecarter = (l: Levier, raison: string) => ecartes.push({ id: l.id, raison: `ajout « ${l.nom} » refusé : ${raison}` });

  let acceptes = ajouts.map((l) => structuredClone(l)).filter((l) => {
    if (etapes.has(l.id)) { ecarter(l, "son id est celui d'une étape"); return false; }
    if (l.sources.some((s) => !sources.has(s))) { ecarter(l, "il cite une source inconnue"); return false; }
    if (!l.sources.length && !l.nonSource) { ecarter(l, "valeur sans source non marquée « non sourcé »"); return false; }
    return true;
  });

  // Références et boucles : on recommence tant qu'un ajout tombe (un refus peut en invalider un autre).
  for (;;) {
    const parId = new Map(acceptes.map((l) => [l.id, l]));
    const noeuds = [...m.etapes, ...m.leviers.map((l) => parId.get(l.id) ?? l), ...acceptes.filter((l) => !m.leviers.some((x) => x.id === l.id))];
    const ids = new Set(noeuds.map((n) => n.id));
    const fautif = acceptes.find((l) => [...l.dependDe, ...l.declenche.map((d) => d.cible)].some((r) => !ids.has(r)));
    if (fautif) { ecarter(fautif, "il renvoie à un id inconnu"); acceptes = acceptes.filter((l) => l !== fautif); continue; }
    const boucle = trouverBoucle(noeuds);
    if (!boucle) return acceptes;
    // Dans la boucle, on écarte d'abord un ajout nouveau, sinon un remplacement.
    const dansBoucle = acceptes.filter((l) => boucle.includes(l.id));
    const cible = dansBoucle.find((l) => !m.leviers.some((x) => x.id === l.id)) ?? dansBoucle[0];
    if (!cible) return acceptes; // impossible : la méthode d'origine est validée sans boucle
    ecarter(cible, `il crée une boucle (${boucle.join(" → ")})`);
    acceptes = acceptes.filter((l) => l !== cible);
  }
}
