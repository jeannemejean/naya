// Après une mise en ligne, un onglet ouvert demande encore les fichiers de l'ancienne version, qui
// n'existent plus : la page tombait sur l'écran d'erreur (retour du 7 déc., Profils de veille).
// On recharge alors la page, une seule fois (garde de 30 s contre toute boucle).
const CLE = "naya:rechargement-version";
const GARDE_MS = 30_000;

export function estErreurDeChargement(e: unknown): boolean {
  const message = e instanceof Error ? e.message : "";
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(message);
}

type Stockage = { getItem(k: string): string | null; setItem(k: string, v: string): void };

export function rechargerUneFois(stockage: Stockage, maintenant: number, recharger: () => void): boolean {
  try {
    const dernier = Number(stockage.getItem(CLE) ?? 0);
    if (maintenant - dernier < GARDE_MS) return false;
    stockage.setItem(CLE, String(maintenant));
  } catch {
    // Stockage bloqué : on recharge quand même ; au pire l'écran d'erreur s'affichera au second échec.
  }
  recharger();
  return true;
}

/** À appeler au démarrage : Vite signale un préchargement raté par l'évènement « vite:preloadError ». */
export function installerRechargementApresMiseEnLigne(): void {
  window.addEventListener("vite:preloadError", (ev) => {
    if (rechargerUneFois(window.sessionStorage, Date.now(), () => window.location.reload())) ev.preventDefault();
  });
}
