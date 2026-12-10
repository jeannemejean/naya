// Une règle proposée dit-elle la même chose qu'une règle déjà retenue ou déjà proposée, avec
// d'autres mots ? (Constaté le 10 déc. 2026 : la même consigne proposée deux fois, reformulée,
// puis validée deux fois.) Petit modèle, à température 0. Une panne laisse passer : un doublon
// est une gêne, une règle bloquée à tort serait une perte.
import { lireRegleEquivalente, promptMemeRegle } from "./pur";

export async function regleEquivalente(userId: string, projectId: number | null, texte: string, existantes: string[]): Promise<number | null> {
  if (existantes.length === 0) return null;
  try {
    const [{ callClaude }, { route }] = await Promise.all([import("../claude"), import("../ai/router")]);
    const rep = await callClaude({
      model: route("classification").model, taskKind: "classification", userId, projectId,
      messages: [{ role: "user", content: promptMemeRegle(texte, existantes) }], max_tokens: 10, temperature: 0,
    });
    return lireRegleEquivalente(String(rep ?? ""), existantes.length);
  } catch (e: any) {
    console.error("[regles] comparaison :", e?.message ?? e);
    return null;
  }
}
