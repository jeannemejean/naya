// Fichier d'agenda (.ics) du créneau choisi (spec 2026-12-29). Module pur et déterministe.
import { parisWallClockToInstant } from "../../utils/timezone";

/** « 20270109T100000Z » */
const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");

/** Le texte libre reste une donnée : un retour à la ligne ne peut pas ouvrir une nouvelle propriété. */
const echapper = (s: string) => s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, "")
  .replace(/[\\;,]/g, "\\$&").replace(/\n/g, "\\n");

/** Lignes de 75 octets au plus ; la suite commence par une espace. On coupe entre deux caractères. */
function plier(ligne: string): string {
  let sortie = "", octets = 0;
  for (const c of ligne) {
    const n = Buffer.byteLength(c);
    if (octets + n > 75) { sortie += "\r\n "; octets = 1; }
    sortie += c;
    octets += n;
  }
  return sortie;
}

/** `revision` : à augmenter à chaque renvoi du même créneau, sinon certains agendas gardent l'ancienne heure. */
export function fichierAgenda(e: { uid: string; titre: string; jour: string; heure: string; duree: number; description: string; revision?: number }): string {
  const debut = parisWallClockToInstant(e.jour, e.heure);
  const fin = new Date(debut.getTime() + e.duree * 60_000);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Naya//Week-end//FR",
    "BEGIN:VEVENT",
    `UID:${echapper(e.uid)}`,
    // Obligatoire ; tiré de l'événement pour que le même créneau donne le même fichier.
    `DTSTAMP:${utc(debut)}`,
    ...(e.revision != null ? [`SEQUENCE:${e.revision}`] : []),
    `DTSTART:${utc(debut)}`,
    `DTEND:${utc(fin)}`,
    `SUMMARY:${echapper(e.titre)}`,
    `DESCRIPTION:${echapper(e.description)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${echapper(e.titre)}`,
    "TRIGGER:-PT60M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].map(plier).join("\r\n") + "\r\n";
}
