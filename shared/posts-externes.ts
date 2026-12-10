// Posts écrits hors de Naya (Metricool) : Naya les suit mais ne les publie JAMAIS et ne les
// modifie pas (hors corbeille). Un seul prédicat, utilisé par tous les gardes de publication.
export const estExterne = (p: { origine?: string | null }) => p.origine === "metricool";
