// Quand part le premier message d'une personne qu'on programme (spec 2027-01-02) : le rythme de la
// campagne (5 personnes par jour), en comptant les départs déjà prévus. Remplace la salve à l'écran ;
// `prospection_salves` garde le rythme choisi et qui est parti quand. PUR.
import { SALVE_PAR_JOUR_MAX } from "../prospection-salves";

export const RYTHME_DEFAUT = 5;
export const RYTHME_MAX = SALVE_PAR_JOUR_MAX;

/** Le rythme en vigueur : celui de la dernière salve ouverte. */
export function rythmeDe(salves: { id: number; parJour: number }[]): number {
  const derniere = salves.reduce<{ id: number; parJour: number } | null>((a, s) => (!a || s.id > a.id ? s : a), null);
  return derniere?.parJour ?? RYTHME_DEFAUT;
}

export interface EtapeSequence { stepOrder: number; channel: string; delayDays: number | null; condition: string | null }

/** La première étape qui atteindra cette personne : sans adresse, le robot saute les e-mails. */
export function premiereTouche<E extends EtapeSequence>(
  etapes: E[], canaux: { email: boolean; linkedin: boolean }, partis: ReadonlySet<number> = new Set(),
): E | null {
  return etapes.find((e) => !partis.has(e.stepOrder) && (e.channel === "linkedin" ? canaux.linkedin : canaux.email)) ?? null;
}

const JOURS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const JOUR_MIN = 24 * 60;
const MINUTE_MS = 60_000;
const JOURS_PARCOURUS_MAX = 366;
/** Le temps de se raviser après « Programmer l'envoi ». */
const MARGE_MIN = 15;

export interface EntreeCreneaux {
  nombre: number;
  parJour: number;
  /** Premiers départs déjà prévus ou faits dans cette campagne. */
  occupes: Date[];
  maintenant: Date;
  /** Minute et jour locaux de l'utilisatrice à l'instant `maintenant`. */
  nowMin: number;
  jour: string;
  debutMin: number;
  finMin: number;
  joursOuvres: Set<string>;
}

/** Décalage depuis `maintenant`, comme les salves : le robot revérifie la fenêtre avant d'envoyer. */
export function creneauxLibres(e: EntreeCreneaux): Date[] {
  const dates: Date[] = [];
  if (e.joursOuvres.size === 0 || e.finMin <= e.debutMin || e.parJour < 1) return dates;
  const aujourdhui = Math.max(0, JOURS.indexOf(e.jour));
  const pas = (e.finMin - e.debutMin) / e.parJour;

  // Les départs prévus, rangés par jour local, en minutes depuis minuit.
  const prevus = new Map<number, number[]>();
  for (const d of e.occupes) {
    const minute = (d.getTime() - e.maintenant.getTime()) / MINUTE_MS + e.nowMin;
    const jour = Math.floor(minute / JOUR_MIN);
    prevus.set(jour, [...(prevus.get(jour) ?? []), minute - jour * JOUR_MIN]);
  }

  for (let decalage = 0; dates.length < e.nombre && decalage < JOURS_PARCOURUS_MAX; decalage++) {
    if (!e.joursOuvres.has(JOURS[(aujourdhui + decalage) % 7])) continue;
    let libres = Array.from({ length: e.parJour }, (_, i) => e.debutMin + i * pas);
    // Chaque départ prévu prend le créneau le plus proche de son heure.
    for (const m of prevus.get(decalage) ?? []) {
      if (!libres.length) break;
      const pris = libres.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
      libres = libres.filter((x) => x !== pris);
    }
    for (const minute of libres) {
      if (dates.length >= e.nombre) break;
      if (decalage === 0 && minute < e.nowMin + MARGE_MIN) continue;
      dates.push(new Date(e.maintenant.getTime() + (decalage * JOUR_MIN + minute - e.nowMin) * MINUTE_MS));
    }
  }
  return dates;
}
