// L'édito : ce qu'a coûté un appel IA qui n'a pas abouti (PUR). Sans ça, le plafond du matin et le
// coût montré seraient trop bas.
import { estimateClaudeCostEur } from "../usage";

export function coutApresEchec(e: unknown, appel: { model: string; system: string; prompt: string; maxTokens: number }): number {
  const { coutEur, status } = (e ?? {}) as { coutEur?: number; status?: number };
  if (typeof coutEur === "number") return coutEur;
  // Refusé par le fournisseur (surcharge, consigne trop longue) : rien n'est facturé.
  if (typeof status === "number") return 0;
  // Coupé avant la réponse : le travail a eu lieu sans qu'on en connaisse la taille. Compté au plus haut.
  return estimateClaudeCostEur(appel.model, Math.ceil((appel.system.length + appel.prompt.length) / 3), appel.maxTokens);
}
