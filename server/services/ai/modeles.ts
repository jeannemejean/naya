// Ce que chaque génération de modèles Claude accepte. PUR.

/** Les modèles récents (4.7 et plus, famille 5) refusent `temperature` : l'envoyer ferait échouer l'appel. */
export const accepteTemperature = (modele: string): boolean => !/claude-(opus|sonnet|haiku|fable|mythos)-(5|4-[78])/.test(modele);

/** Erreur qui tient au modèle demandé (refusé, inconnu, interdit, en panne) : un autre modèle peut répondre. */
export function autreModelePossible(e: unknown): boolean {
  const s = (e as any)?.status;
  return typeof s === "number" && (s === 400 || s === 403 || s === 404 || s === 429 || s >= 500);
}

/** Modèle que la clé ne peut pas utiliser : inutile de le redemander à chaque message. */
export const modeleInterdit = (e: unknown): boolean => [403, 404].includes((e as any)?.status);

/** La réflexion d'un modèle ne se relit pas par un autre : retirée avant de changer de modèle. */
export function sansReflexion<M extends { content: unknown }>(messages: M[]): M[] {
  return messages.map((m) => (Array.isArray(m.content)
    ? { ...m, content: m.content.filter((b: any) => b?.type !== "thinking" && b?.type !== "redacted_thinking") }
    : m));
}
