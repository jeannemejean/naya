/**
 * Validateur d'une méthode : forme (zod), puis cohérence. Une méthode incohérente ferait
 * boucler le plan à rebours ou présenterait une valeur inventée comme sourcée.
 */
import { schemaMethode, type Methode } from "./types";

type Sourcee = { sources: string[]; nonSource?: boolean };

/** PURE. */
export function validerMethode(m: unknown): { ok: true; methode: Methode } | { ok: false; erreurs: string[] } {
  const p = schemaMethode.safeParse(m);
  if (!p.success) {
    return { ok: false, erreurs: p.error.issues.map((i) => `forme invalide (${i.path.join(".")}) : ${i.message}`) };
  }
  const methode = p.data;
  const erreurs: string[] = [];
  const sources = new Set(methode.sources.map((s) => s.id));

  const verifierSources = (quoi: string, v: Sourcee) => {
    for (const s of v.sources) if (!sources.has(s)) erreurs.push(`source inconnue « ${s} » citée par ${quoi}`);
    if (v.sources.length === 0 && !v.nonSource) erreurs.push(`valeur sans source et non marquée « non sourcé » : ${quoi}`);
  };

  // Étapes et leviers partagent un seul espace d'ids.
  const noeuds = [...methode.etapes, ...methode.leviers];
  const ids = new Set<string>();
  for (const n of noeuds) {
    if (ids.has(n.id)) erreurs.push(`id en double : ${n.id}`);
    ids.add(n.id);
  }

  for (const e of methode.etapes) verifierSources(`l'étape ${e.id}`, e);
  for (const l of methode.leviers) verifierSources(`le levier ${l.id}`, l);
  (["debloque", "echoue", "delais"] as const).forEach((k) =>
    methode[k].forEach((c, i) => verifierSources(`${k}[${i}]`, c)));

  for (const n of noeuds) {
    for (const d of n.dependDe) if (!ids.has(d)) erreurs.push(`${n.id} dépend d'un id inconnu : ${d}`);
  }
  for (const l of methode.leviers) {
    for (const d of l.declenche) if (!ids.has(d.cible)) erreurs.push(`${l.id} déclenche un id inconnu : ${d.cible}`);
  }

  for (const f of methode.facons ?? []) {
    for (const n of f.noeuds) if (!ids.has(n)) erreurs.push(`la façon ${f.id} cite un id inconnu : ${n}`);
  }

  const boucle = trouverBoucle(noeuds);
  if (boucle) erreurs.push(`boucle de dépendances : ${boucle.join(" → ")}`);

  return erreurs.length ? { ok: false, erreurs } : { ok: true, methode };
}

/** PURE. Parcours en profondeur sur `dependDe` ; rend le chemin de la première boucle, ou null. */
export function trouverBoucle(noeuds: { id: string; dependDe: string[] }[]): string[] | null {
  const aretes = new Map(noeuds.map((n) => [n.id, n.dependDe]));
  const etat = new Map<string, 1 | 2>(); // 1 = en cours, 2 = fini
  const pile: string[] = [];
  const visiter = (id: string): string[] | null => {
    if (etat.get(id) === 2) return null;
    if (etat.get(id) === 1) return [...pile.slice(pile.indexOf(id)), id];
    etat.set(id, 1); pile.push(id);
    for (const d of aretes.get(id) ?? []) {
      if (!aretes.has(d)) continue;
      const b = visiter(d);
      if (b) return b;
    }
    pile.pop(); etat.set(id, 2);
    return null;
  };
  for (const n of noeuds) {
    const b = visiter(n.id);
    if (b) return b;
  }
  return null;
}
