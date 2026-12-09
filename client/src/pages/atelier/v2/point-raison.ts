// Cerveau (spec 2026-12-08) : l'état de la bulle du petit point (survol, toucher, ailleurs). PUR.
export type Bulle = { survol: boolean; epingle: boolean; visible: boolean };
export type Action =
  | { type: "entre" } | { type: "sort" } | { type: "ailleurs" } | { type: "echap" }
  | { type: "clic"; e: { stopPropagation(): void; preventDefault(): void } };

export const BULLE_FERMEE: Bulle = { survol: false, epingle: false, visible: false };

/** PURE (hors stopPropagation) : l'état de la bulle après une action. */
export function bulle(etat: Bulle, action: Action): Bulle {
  let { survol, epingle } = etat;
  if (action.type === "entre") survol = true;
  if (action.type === "sort") survol = false;
  if (action.type === "ailleurs" || action.type === "echap") { epingle = false; survol = false; }
  if (action.type === "clic") {
    action.e.stopPropagation();
    action.e.preventDefault();
    epingle = !epingle;
    if (!epingle) survol = false;
  }
  return { survol, epingle, visible: survol || epingle };
}

/** La raison à montrer, ou null : une carte sans raison n'a pas de point. */
export function raisonAffichee(raison: string | null | undefined): string | null {
  const t = raison?.trim();
  return t ? t : null;
}
