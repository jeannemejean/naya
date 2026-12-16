// « Quand X, alors Y » (spec 2026-12-16-parcours-connectes) : les règles écrites par l'utilisatrice se
// vérifient au moment où les choses arrivent (une tâche cochée) et chaque matin (la veille, les idées
// déposées), au lieu d'attendre qu'elle lance une génération. Deux temps : un tri par mots, gratuit, puis
// une lecture par l'IA des seules règles possibles. Dans le doute, rien ne se déclenche.

export interface RegleSuivie {
  id: number; projectId: number | null; condition: string; resume: string; motsCles: string[]; taches: TacheSuite[]; mode: string;
}
export interface TacheSuite { title: string; description?: string; type?: string; category?: string; priority?: number; estimatedDuration?: number; taskEnergyType?: string }
/** Ce qui vient d'arriver. `tacheId` : la tâche terminée ; sinon une idée déposée. */
export interface Evenement { texte: string; projectId: number | null; tacheId: number | null }

export interface DepsQuandAlors {
  regles(userId: string): Promise<RegleSuivie[]>;
  /** L'IA confirme : les règles dont la condition est vraiment remplie. */
  confirmer(userId: string, candidates: { regle: RegleSuivie; evenement: Evenement }[]): Promise<Set<number>>;
  /** Passe la règle de « suivie » à « déclenchée » ; faux si elle l'était déjà. */
  reserver(userId: string, regleId: number, tacheId: number | null): Promise<boolean>;
  rendre(userId: string, regleId: number): Promise<void>;
  /** Langue du compte, jalons verrouillés, tâches de contenu ou de prospection : ce qui peut vraiment être créé. */
  filtrer(userId: string, taches: TacheSuite[], projectId: number | null): Promise<TacheSuite[]>;
  /** Pose la tâche au premier créneau libre à partir de ce jour ; rend le jour retenu. */
  creer(userId: string, tache: TacheSuite, o: { projectId: number | null; regleId: number; aPartirDu: string }): Promise<{ jour: string | null } | null>;
  prevenir(userId: string, regle: RegleSuivie, evenement: Evenement, titres: string[]): Promise<void>;
}

const mots = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** « signer », « signé », « signature » : même mot pour le tri ; « contrat » et « contenu » non. L'IA tranche ensuite. */
function proches(a: string, b: string): boolean {
  if (a === b) return true;
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  return n >= 4 && n >= 0.6 * Math.min(a.length, b.length);
}

/** Un mot-clé dont tous les mots utiles se retrouvent dans le texte. */
export function regleTouchee(motsCles: string[], texte: string): boolean {
  const presents = mots(texte);
  return motsCles.some((k) => {
    const tous = mots(k), longs = tous.filter((m) => m.length > 3);
    const utiles = longs.length > 0 ? longs : tous;
    return utiles.length > 0 && utiles.every((m) => presents.some((p) => proches(m, p)));
  });
}

const normal = (s: string) => s.trim().toLowerCase();

/** Les règles que ces événements touchent peut-être, une fois chacune. */
export function reglesPossibles(regles: RegleSuivie[], evenements: Evenement[]): { regle: RegleSuivie; evenement: Evenement }[] {
  // Une idée qui a CRÉÉ une règle contient ses mots : elle ne peut pas la déclencher.
  const enonces = new Set(regles.map((r) => normal(r.condition)));
  const utiles = evenements.filter((e) => e.tacheId != null || !enonces.has(normal(e.texte)));
  return regles.flatMap((regle) => {
    const evenement = utiles.find((e) => (regle.projectId == null || e.projectId == null || e.projectId === regle.projectId) && regleTouchee(regle.motsCles, e.texte));
    return evenement && regle.taches.length > 0 ? [{ regle, evenement }] : [];
  });
}

/** Le jour d'où chercher un créneau : tout de suite, ou une tâche par jour quand la règle étale. */
export function departs(mode: string, n: number, premierJour: string): string[] {
  const jour = (i: number) => new Date(Date.parse(`${premierJour}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
  return Array.from({ length: n }, (_, i) => jour(mode === "spread_week" ? i : 0));
}

export async function declencherRegles(userId: string, evenements: Evenement[], premierJour: string, deps: DepsQuandAlors): Promise<{ regles: number; taches: number }> {
  const bilan = { regles: 0, taches: 0 };
  const possibles = reglesPossibles(evenements.length > 0 ? await deps.regles(userId) : [], evenements);
  if (possibles.length === 0) return bilan;
  const confirmees = await deps.confirmer(userId, possibles);
  for (const { regle, evenement } of possibles) {
    if (!confirmees.has(regle.id) || !(await deps.reserver(userId, regle.id, evenement.tacheId))) continue;
    const projectId = regle.projectId ?? evenement.projectId;
    const posees: string[] = [];
    try {
      const taches = await deps.filtrer(userId, regle.taches, projectId);
      const jours = departs(regle.mode, taches.length, premierJour);
      for (const [i, tache] of Array.from(taches.entries())) {
        if (await deps.creer(userId, tache, { projectId, regleId: regle.id, aPartirDu: jours[i] })) posees.push(tache.title);
      }
    } catch (e) {
      // Rien de posé : la règle redevient suivie et repassera demain. Sinon, on garde ce qui l'est.
      if (posees.length === 0) { await deps.rendre(userId, regle.id); throw e; }
      console.error(`[quand-alors] règle ${regle.id} posée en partie :`, (e as Error)?.message ?? e);
    }
    bilan.regles++;
    bilan.taches += posees.length;
    if (posees.length > 0) await deps.prevenir(userId, regle, evenement, posees);
  }
  return bilan;
}
