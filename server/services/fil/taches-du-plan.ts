// PUR. Une tâche du plan peut changer de forme : la reprise du matin la découpe en parties, ou la
// fusionne dans une autre. Elle reste une tâche du plan, faite quand ce qui la porte est fait.
import { aujourdhuiParis } from "../repack-from";
import type { TachePlacee } from "./plan-placement-deps";

export interface LigneTache {
  id: number; title: string; completed: boolean | null; completedAt: Date | string | null;
  actionData: unknown; archivedAt: Date | string | null; scheduledDate: string | null;
  scheduledTime?: string | null;
}

/** Une tâche désignée par sa clé dans un plan, par son rang dans une tâche découpée, ou par son numéro. */
export interface Repere { planId?: number; cle: string }
interface Marques {
  planId?: number; noeud?: string; cle?: string; annulee?: boolean; jourChoisi?: unknown;
  partieDe?: { cle: string; rang: number; sur: number }; clesAbsorbees?: Repere[];
}

const marques = (t: { actionData: unknown }): Marques =>
  t.actionData && typeof t.actionData === "object" && !Array.isArray(t.actionData) ? (t.actionData as Marques) : {};
/**
 * Une tâche déjà créée compte comme placée (pas recréée), sauf si l'annulation d'une avance
 * de la frise l'a retirée : elle reviendra quand la phase sera de nouveau active.
 */
export const compteCommePlacee = (t: { archivedAt: unknown; actionData: unknown }): boolean => !(t.archivedAt && marques(t).annulee === true);

const texte = (r: Repere) => `${r.planId ?? ""}/${r.cle}`;

function repere(t: { id: number; actionData: unknown }): Repere {
  const { planId, cle, partieDe } = marques(t);
  if (typeof cle === "string" && typeof planId === "number") return { planId, cle };
  const propre = partieDe ? `${partieDe.cle}#${partieDe.rang}` : `t:${t.id}`;
  return typeof planId === "number" && partieDe ? { planId, cle: propre } : { cle: propre };
}
/** Porte-t-elle, elle-même ou par une fusion, une tâche d'un plan ? */
function porteUnPlan(t: { actionData: unknown }): boolean {
  const m = marques(t);
  return (typeof m.planId === "number" && typeof m.cle === "string") || !!m.partieDe || !!m.clesAbsorbees?.length;
}

/** `actionData` d'une partie (rang à partir de 0). `undefined` : la tâche découpée n'est pas d'un plan. */
export function marquesDePartie(parent: { id: number; actionData: unknown }, rang: number, sur: number): Record<string, unknown> | undefined {
  if (!porteUnPlan(parent)) return undefined;
  const { planId, cle } = repere(parent);
  const { noeud } = marques(parent);
  return { ...(planId != null ? { planId } : {}), ...(noeud ? { noeud } : {}), partieDe: { cle, rang: rang + 1, sur } };
}

/** `actionData` de la tâche qui en absorbe d'autres. `undefined` : aucune n'est d'un plan. */
export function marquesDeFusion(t: { actionData: unknown }, absorbees: { id: number; actionData: unknown }[]): Record<string, unknown> | undefined {
  const neuves = absorbees.filter(porteUnPlan).map(repere);
  if (!neuves.length) return undefined;
  const m = marques(t);
  return { ...m, clesAbsorbees: [...(m.clesAbsorbees ?? []), ...neuves] };
}

type Etat = { completed: boolean; completedAt: string | null; archivee: boolean; jour: string | null; porteur: number; parties: number[]; suivante: number };
const jourDe = (d: Date | string | null) => (d ? aujourdhuiParis(new Date(d)) : null);
const dernier = (jours: (string | null)[]) => jours.filter((j): j is string => !!j).sort().at(-1) ?? null;

/** Les tâches du plan par clé, parties et fusions comprises. Une partie abandonnée ne vaut pas une partie faite. */
export function regrouperTachesDuPlan(l: LigneTache[], planId: number): Map<string, TachePlacee> {
  const lignes = [...l].sort((a, b) => a.id - b.id);
  const parties = new Map<string, LigneTache[]>(), absorbants = new Map<string, LigneTache>();
  for (const t of lignes) {
    const m = marques(t);
    if (m.partieDe) {
      const k = texte({ planId: m.planId, cle: m.partieDe.cle });
      parties.set(k, [...(parties.get(k) ?? []), t]);
    }
    for (const r of m.clesAbsorbees ?? []) absorbants.set(texte(r), t);
  }

  const etat = (t: LigneTache, vus: ReadonlySet<number>): Etat => {
    const seule: Etat = {
      completed: !!t.completed, completedAt: t.completed ? jourDe(t.completedAt) : null, archivee: t.archivedAt != null,
      jour: t.scheduledDate, porteur: t.id, parties: [], suivante: t.id,
    };
    if (!t.archivedAt || t.completed || vus.has(t.id)) return seule;
    const deja = new Set([...vus, t.id]);
    const k = texte(repere(t));
    const decoupes = parties.get(k) ?? [], absorbant = absorbants.get(k);
    // Découpée puis fusionnée (ou l'inverse, après une annulation) : le geste le plus récent fait foi.
    if (absorbant && absorbant.id > (decoupes.at(-1)?.id ?? 0)) return { ...etat(absorbant, deja), parties: [] };
    if (!decoupes.length) return absorbant ? { ...etat(absorbant, deja), parties: [] } : seule;
    const { sur } = marques(decoupes.at(-1)!).partieDe!;
    const parRang = new Map(decoupes.filter((p) => marques(p).partieDe!.sur === sur).map((p) => [marques(p).partieDe!.rang, etat(p, deja)]));
    const etats = [...parRang].sort(([a], [b]) => a - b).map(([, e]) => e), restantes = etats.filter((e) => !e.completed);
    const completed = parRang.size >= sur && !restantes.length;
    return {
      completed, completedAt: completed ? dernier(etats.map((e) => e.completedAt)) : null,
      archivee: !completed && restantes.every((e) => e.archivee),
      jour: dernier(restantes.map((e) => e.jour)) ?? dernier(etats.map((e) => e.jour)),
      porteur: (restantes.at(-1) ?? etats.at(-1)!).porteur,
      suivante: (restantes.find((e) => !e.archivee) ?? restantes[0] ?? etats.at(-1)!).suivante,
      parties: restantes.filter((e) => !e.archivee).flatMap((e) => (e.parties.length ? e.parties : [e.porteur])),
    };
  };

  const parId = new Map(lignes.map((t) => [t.id, t]));
  const m = new Map<string, TachePlacee>();
  for (const t of lignes) {
    const a = marques(t);
    if (a.planId !== planId || typeof a.cle !== "string" || !compteCommePlacee(t)) continue;
    const e = etat(t, new Set()), s = parId.get(e.suivante)!;
    m.set(a.cle, {
      id: t.id, completed: e.completed, completedAt: e.completedAt, titre: t.title, noeud: String(a.noeud ?? ""), archivee: e.archivee, jour: e.jour,
      jourChoisi: typeof a.jourChoisi === "string" ? a.jourChoisi : null,
      ...(t.scheduledTime ? { heure: t.scheduledTime } : {}),
      ...(e.porteur !== t.id ? {
        porteur: e.porteur, parties: e.parties, suite: { id: s.id, titre: s.title, jour: s.scheduledDate, heure: s.scheduledTime ?? null },
      } : {}),
    });
  }
  return m;
}
