// PUR. Ce que le serveur et l'écran disent d'un brouillon de la même façon.
import type { Brouillon, Facon } from "./types";

const signature = (...t: (string | null)[]) => t.map((x) => (x ?? "").trim()).join("|");
/** Ce qui rend des façons périmées : le but et ce qu'on mesure, pas le nombre ni la date. */
export const faconsPour = (b: Brouillon): string => signature(b.but, b.mesure, b.unite);

/** Le but ou la mesure ont changé depuis : ces façons répondaient à une autre question. */
export const faconsPerimees = (b: Brouillon): boolean => b.faconsPour !== undefined && b.faconsPour !== faconsPour(b);

/** La façon choisie, ou null. */
export function faconChoisie(b: Brouillon): Facon | null {
  if (b.choix === "toi") return b.idee.trim() ? { titre: b.idee.trim(), complement: "", source: "toi", noeuds: null } : null;
  return b.choix === null || faconsPerimees(b) ? null : b.facons[b.choix] ?? null;
}

/** Ce qui rend un plan périmé : le but, ou la façon. */
export function signaturePlan(b: Brouillon): string | null {
  const f = faconChoisie(b);
  return f && signature(faconsPour(b), f.source, f.titre, f.complement);
}

/** Ouvrir la page prépare un brouillon ; sans aucune réponse, il ne reste rien « à finir ». */
export const brouillonEntame = (b: Brouillon): boolean => b.etape > 1 || !!b.mesure || !!b.suite;
/** Un brouillon écrit avant cette conclusion (annulée, puis refaite) ne passe plus devant elle. */
export const brouillonDepasse = (b: { updatedAt?: Date | null }, conclue: { updatedAt?: Date | null } | undefined): boolean =>
  !!b.updatedAt && !!conclue?.updatedAt && conclue.updatedAt > b.updatedAt;
