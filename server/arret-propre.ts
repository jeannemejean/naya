// Arrêt propre du serveur. À chaque mise en ligne, l'hébergeur demande au serveur en place de
// s'arrêter (SIGTERM) puis le coupe. Personne n'écoutait ce signal : un envoi, une campagne en
// cours de rédaction ou une reprise de fin de journée étaient coupés au milieu. Désormais, le
// serveur ne lance plus rien de nouveau, finit ce qui est commencé, ferme la base et sort.
// Module sans dépendance : toutes les tâches de fond l'importent.

let enArret = false;
let arretEnCours: Promise<{ abandonnes: string[] }> | null = null;
const travaux = new Map<Promise<unknown>, string>();

/** À lire entre deux éléments d'une longue boucle : vrai = s'arrêter là, le reste sera repris. */
export const arretDemande = (): boolean => enArret;

/** Compte `p` parmi les travaux que l'arrêt attend. Rend `p` telle quelle (erreur comprise). */
export function suivreTravail<T>(nom: string, p: Promise<T>): Promise<T> {
  travaux.set(p, nom);
  const retirer = () => { travaux.delete(p); };
  p.then(retirer, retirer);
  return p;
}

/**
 * Un passage planifié (à donner à setInterval ou setTimeout) : rien ne démarre pendant l'arrêt,
 * l'arrêt attend celui qui est commencé, et une erreur est journalisée sans jamais être levée.
 */
export function passage(nom: string, fn: () => unknown): () => Promise<void> {
  return async () => {
    if (enArret) return;
    try {
      await suivreTravail(nom, Promise.resolve().then(fn));
    } catch (e: any) {
      console.error(`[${nom}] passage en erreur :`, e?.message ?? e);
    }
  };
}

export interface DepsArret {
  serveur: { close(cb?: (e?: Error) => void): unknown };
  pool: { end(): Promise<unknown> };
  /** Au-delà, ce qui tourne encore est abandonné : l'hébergeur couperait de toute façon. */
  delaiMs: number;
}

/** Rend les travaux abandonnés faute de temps. Un second appel rend le même arrêt. */
export function arreter(deps: DepsArret): Promise<{ abandonnes: string[] }> {
  return (arretEnCours ??= (async () => {
    enArret = true;
    let minuterie: NodeJS.Timeout | undefined;
    let expire = false;
    const delai = new Promise<void>((r) => { minuterie = setTimeout(() => { expire = true; r(); }, deps.delaiMs); });
    const requetes = new Promise<void>((r) => { deps.serveur.close(() => r()); });
    // Un travail peut en lancer un autre avant de finir : on relit la liste jusqu'à ce qu'elle soit vide.
    const tout = (async () => {
      await requetes;
      while (travaux.size > 0 && !expire) await Promise.allSettled(Array.from(travaux.keys()));
    })();
    await Promise.race([tout, delai]);
    clearTimeout(minuterie);
    const abandonnes = Array.from(travaux.values());
    await Promise.race([deps.pool.end().catch(() => {}), new Promise((r) => setTimeout(r, 2000))]);
    return { abandonnes };
  })());
}

/** Branche l'arrêt sur SIGTERM (le signal de l'hébergeur). */
export function installerArretPropre(deps: DepsArret): void {
  process.on("SIGTERM", () => {
    if (enArret) return;
    const noms = Array.from(new Set(travaux.values()));
    console.log(`[arret] demandé ; en cours : ${noms.join(", ") || "rien"}`);
    void arreter(deps).then(({ abandonnes }) => {
      if (abandonnes.length) console.error(`[arret] abandonné faute de temps : ${abandonnes.join(", ")}`);
      else console.log("[arret] terminé proprement");
      process.exit(0);
    });
  });
}

/** Pour les tests. */
export function _reinitialiserArret(): void { enArret = false; arretEnCours = null; travaux.clear(); }
