// « Claude a changé » (accueil) : logique pure du bloc des gestes de Claude par le connecteur.
import type { ChangementClaude } from "@shared/agent";

/** Annulable jusqu'à 24 h pile (comme le serveur), figé ensuite ; un geste annulé le reste. */
export function etatChangement(c: ChangementClaude, maintenant: Date): "annulable" | "annulee" | "fige" {
  if (c.annulee) return "annulee";
  const fin = new Date(c.annulableJusqua).getTime();
  return Number.isFinite(fin) && maintenant.getTime() <= fin ? "annulable" : "fige";
}

/** « lun. 21/12 à 10:05 », à l'heure de Paris (celle de Naya). */
export function quandChangement(iso: string, langue: string): string {
  const fr = !langue.startsWith("en");
  const parts = new Intl.DateTimeFormat(fr ? "fr-FR" : "en-GB", {
    timeZone: "Europe/Paris", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date(iso));
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${p("weekday")} ${p("day")}/${p("month")}${fr ? " à " : ", "}${p("hour")}:${p("minute")}`;
}
