// Reprendre ou redéployer une campagne : ce qui reste à placer de son plan. PUR.

const cle = (titre: unknown) => String(titre ?? "").trim().toLowerCase();

/**
 * Les tâches du plan qui ne sont pas déjà dans l'agenda de la campagne, faites ou non : une tâche
 * cochée avant la pause ne revient pas. Compté par titre (deux « Bilan » au plan, un seul fait :
 * l'autre reste à placer).
 */
export function resteAPlacer<T extends { title?: unknown }>(plan: unknown, existantes: Array<{ title?: unknown }>): T[] {
  const dejaLa = new Map<string, number>();
  for (const t of existantes) dejaLa.set(cle(t.title), (dejaLa.get(cle(t.title)) ?? 0) + 1);
  return (Array.isArray(plan) ? (plan as T[]) : []).filter((t) => {
    const n = dejaLa.get(cle(t?.title)) ?? 0;
    if (n > 0) dejaLa.set(cle(t?.title), n - 1);
    return n === 0;
  });
}

export interface TacheDuPlan {
  id: number; title?: string | null; description?: string | null; completed?: boolean | null; source?: string | null;
  contentId?: number | null; taskType?: string | null; schedulingMode?: string | null;
}

/**
 * Redéployer sans rien effacer : `aPlacer`, les tâches du plan à poser depuis aujourd'hui ; `deplacees`,
 * celles qui sont déjà dans l'agenda et qu'on déplace au lieu de les recréer (notes, travail et liens
 * restent). Une tâche faite, épinglée à son heure, ou ajoutée par elle ne bouge pas. Le titre d'abord ;
 * si elle l'a réécrit, la description du plan la reconnaît encore.
 */
export function partagerPourRedeployer<T extends { title?: unknown; description?: unknown }>(
  plan: unknown, existantes: TacheDuPlan[],
): { aPlacer: T[]; deplacees: Array<{ piece: T; id: number }> } {
  const taches = (Array.isArray(plan) ? (plan as T[]) : []).filter(Boolean);
  const libres = existantes.filter((t) => t.contentId == null);
  const prise = new Map<T, TacheDuPlan>();
  const apparier = (ok: (p: T, t: TacheDuPlan) => boolean) => {
    for (const p of taches) {
      if (prise.has(p)) continue;
      const i = libres.findIndex((t) => ok(p, t));
      if (i >= 0) prise.set(p, libres.splice(i, 1)[0]);
    }
  };
  apparier((p, t) => cle(t.title) === cle(p.title));
  apparier((p, t) => t.source === "campaign" && !!cle(p.description) && cle(t.description) === cle(p.description));
  const bouge = (t: TacheDuPlan) => !t.completed && t.source === "campaign" && t.schedulingMode !== "fixed";
  const aPlacer = taches.filter((p) => { const t = prise.get(p); return !t || bouge(t); });
  return { aPlacer, deplacees: aPlacer.flatMap((piece) => { const t = prise.get(piece); return t ? [{ piece, id: t.id }] : []; }) };
}

interface DepsPose {
  createTask?(t: any): Promise<any>; updateTask?(id: number, patch: any): Promise<any>;
  getTasksInRange?(userId: string, debut: string, fin: string): Promise<any[]>;
  findFirstFreeSlot?(userId: string, date: string, duree: number): Promise<{ date: string; time: string }>;
}

/** Les mêmes accès, où « créer » une tâche de `deplacees` change seulement son créneau (l'ancien est libre pendant la pose). */
export function deplacerAuLieuDeCreer<D extends DepsPose>(deps: D, deplacees: Array<{ piece: { title?: unknown; description?: unknown }; id: number }>): D {
  const restantes = [...deplacees];
  const ids = new Set(deplacees.map((d) => d.id));
  return Object.assign(Object.create(deps), {
    getTasksInRange: async (userId: string, debut: string, fin: string) => (await deps.getTasksInRange!(userId, debut, fin)).filter((t) => !ids.has(t.id)),
    createTask: async (t: any) => {
      const i = restantes.findIndex((d) => cle(d.piece.title) === cle(t.title) && cle(d.piece.description) === cle(t.description));
      if (i < 0) return deps.createTask!(t);
      const [{ id }] = restantes.splice(i, 1);
      const libre = t.scheduledTime ? null : await deps.findFirstFreeSlot?.(t.userId, t.scheduledDate, t.estimatedDuration || 30);
      const debut = libre?.time ?? t.scheduledTime ?? null;
      const fin = debut ? Number(debut.slice(0, 2)) * 60 + Number(debut.slice(3, 5)) + (t.estimatedDuration || 30) : null;
      return deps.updateTask!(id, {
        scheduledDate: libre?.date ?? t.scheduledDate, scheduledTime: debut,
        scheduledEndTime: fin == null ? null : `${String(Math.floor(fin / 60)).padStart(2, "0")}:${String(fin % 60).padStart(2, "0")}`,
      });
    },
  });
}
