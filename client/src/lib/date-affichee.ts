// Les dates telles qu'elles s'affichent : toujours dans la langue de l'app (jamais celle du
// navigateur), jamais « 2026-12-07 » ni « Dec 7 » dans une page en français.
const localeDe = (langue: string | undefined) => (langue?.startsWith("en") ? "en-GB" : "fr-FR");

const JOUR = /^\d{4}-\d{2}-\d{2}$/;

/** « lun. 7 déc. ». Un jour seul est lu à midi UTC : il ne glisse pas d'un fuseau à l'autre. */
export function jourAffiche(
  d: string | Date | null | undefined, langue: string | undefined,
  options: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" },
): string {
  if (!d) return "";
  const seul = typeof d === "string" && JOUR.test(d);
  const date = seul ? new Date(`${d}T12:00:00Z`) : new Date(d);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(localeDe(langue), seul ? { ...options, timeZone: "UTC" } : options).format(date);
}

/** « à l'instant », « il y a 3 heures », « hier », puis la date. */
export function ilYA(d: string | Date, langue: string | undefined, maintenant: Date = new Date()): string {
  const ecart = maintenant.getTime() - new Date(d).getTime();
  const minutes = Math.floor(ecart / 60_000), heures = Math.floor(ecart / 3600_000), jours = Math.floor(ecart / 86400_000);
  const rel = new Intl.RelativeTimeFormat(localeDe(langue), { numeric: "auto" });
  if (minutes < 1) return langue?.startsWith("en") ? "just now" : "à l'instant";
  if (minutes < 60) return rel.format(-minutes, "minute");
  if (heures < 24) return rel.format(-heures, "hour");
  if (jours === 1) return rel.format(-1, "day");
  return jourAffiche(new Date(d), langue, { day: "numeric", month: "short" });
}
