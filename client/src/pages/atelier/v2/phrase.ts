// Atelier v2 : la phrase de la semaine sous le titre. PUR.
const pl = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

export function phraseSemaine(lundi: string, sources: number | null, publications: number, langue: "fr" | "en"): string {
  const date = new Date(`${lundi}T12:00:00Z`).toLocaleDateString(langue === "en" ? "en-US" : "fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
  if (langue === "en") {
    const debut = `Week of ${date}`;
    return sources == null
      ? `${debut} · ${pl(publications, "post", "posts")}.`
      : `${debut} · ${pl(sources, "piece", "pieces")} to produce, ${pl(publications, "post", "posts")} in all.`;
  }
  const debut = `Semaine du ${date}`;
  return sources == null
    ? `${debut} · ${pl(publications, "publication", "publications")}.`
    : `${debut} · ${pl(sources, "contenu", "contenus")} à produire, ${pl(publications, "publication", "publications")} en tout.`;
}
