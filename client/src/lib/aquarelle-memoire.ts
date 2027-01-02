// Le dernier état connu du style aquarelle, gardé par le navigateur : index.html le lit avant le premier affichage.
export const MEMOIRE_AQUARELLE = "naya_aquarelle";

export function aquarelleEnMemoire(): boolean {
  try { return localStorage.getItem(MEMOIRE_AQUARELLE) === "1"; } catch { return false; }
}
export function retenirAquarelle(permise: boolean): void {
  try { localStorage.setItem(MEMOIRE_AQUARELLE, permise ? "1" : "0"); } catch { /* stockage bloqué : on s'en passe */ }
}
/** À la déconnexion : l'écran d'entrée et le compte suivant ne doivent rien en garder. */
export function oublierAquarelle(): void {
  try { localStorage.removeItem(MEMOIRE_AQUARELLE); } catch { /* idem */ }
}
