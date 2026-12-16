// Les règles des suites (spec 2026-12-16 « suites de la prospection »). PURES : aucune lecture ici.
import { plusJours } from "@shared/atelier";
import type { CanalSuite, SensReponse, SuiteSequence } from "@shared/suites";
import { premierJourTravaille } from "../reponses/relance-date";

/** Le temps laissé au prospect pour répondre à un message avant de proposer autre chose. */
export const JOURS_AVANT_SUITE_SUIVANTE = 7;
const MOIS_DE_REPOS = 3;

/** Une suite déjà validée (la tâche qui la porte). `faiteLe` : jour où elle a été cochée. */
export interface SuitePassee { type: "autre_canal" | "reposer"; canal: CanalSuite; ouverte: boolean; faiteLe: string | null }

export interface ProspectFini {
  email: string | null; linkedinUrl: string | null; instagramUrl: string | null;
  stage: string | null; sequence: string | null;
  archive: boolean; test: boolean;
  /** Désinscrit ou « ne plus contacter ». Une lecture impossible vaut « oui ». */
  desinscrit: boolean;
  aRepondu: boolean;
  /** Canaux des messages déjà partis, du plus ancien au plus récent. */
  canauxUtilises: CanalSuite[];
  /** Jour du dernier message parti (YYYY-MM-DD), null si inconnu. */
  dernierEnvoi: string | null;
  suites: SuitePassee[];
}

const FINIES = new Set(["completed", "failed", "bounced"]);
/** Étapes où l'échange a repris, ou s'est arrêté : plus rien à proposer. */
export const ETAPES_SANS_SUITE: ReadonlySet<string> = new Set(["no_follow", "in_discussion", "proposal_sent", "signed"]);

/** Les `n` premiers jours travaillés APRÈS `jour`. Vide si aucun jour n'est travaillé. */
export function joursTravaillesApres(jour: string, n: number, joursTravail: Set<string>): string[] {
  const sortie: string[] = [];
  let depart = plusJours(jour, 1);
  while (sortie.length < n) {
    const j = premierJourTravaille(depart, joursTravail);
    if (!j) return [];
    sortie.push(j);
    depart = plusJours(j, 1);
  }
  return sortie;
}

/** `n` dates à partir du premier jour travaillé dès `depart`, `parJour` au plus le même jour. */
export function etaler(n: number, depart: string, joursTravail: Set<string>, parJour = 5): string[] {
  const jours = joursTravaillesApres(plusJours(depart, -1), Math.ceil(n / parJour), joursTravail);
  return jours.flatMap((j) => Array<string>(parJour).fill(j)).slice(0, n);
}

/** Le même jour `mois` plus tard, ramené au dernier jour du mois s'il n'existe pas (30 nov. → 28 fév.). */
function plusMois(jour: string, mois: number): string {
  const [a, m, d] = jour.split("-").map(Number);
  const dernier = new Date(Date.UTC(a, m - 1 + mois + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + mois, Math.min(d, dernier))).toISOString().slice(0, 10);
}

/** La date de retour par défaut : dans trois mois, un jour travaillé. */
export const dateDeRepos = (aujourdhui: string, joursTravail: Set<string>): string | null =>
  premierJourTravaille(plusMois(aujourdhui, MOIS_DE_REPOS), joursTravail);

/** Les coordonnées encore utilisables, dans l'ordre où Naya les essaie. */
export function canauxJoignables(p: Pick<ProspectFini, "email" | "linkedinUrl" | "instagramUrl" | "sequence">): CanalSuite[] {
  const rempli = (v: string | null) => !!v?.trim();
  return [
    ...(rempli(p.email) && p.sequence !== "bounced" ? ["email" as const] : []),    // adresse rejetée
    ...(rempli(p.linkedinUrl) && p.sequence !== "failed" ? ["linkedin" as const] : []), // profil injoignable
    ...(rempli(p.instagramUrl) ? ["instagram" as const] : []),
  ];
}

const utilises = (p: Pick<ProspectFini, "canauxUtilises" | "suites">) => [...p.canauxUtilises, ...p.suites.map((s) => s.canal)];

/** Où réécrire après un repos : le dernier canal utilisé qui marche encore. Null si plus aucun. */
export function canalDeRepos(p: ProspectFini): CanalSuite | null {
  const joignables = canauxJoignables(p);
  return utilises(p).filter((c) => joignables.includes(c)).at(-1) ?? joignables[0] ?? null;
}

/** La suite d'une séquence finie sans réponse, ou null s'il n'y a rien à décider. */
export function choisirSuite(p: ProspectFini, o: { aujourdhui: string; joursTravail: Set<string> }): SuiteSequence | null {
  if (!p.sequence || !FINIES.has(p.sequence) || ETAPES_SANS_SUITE.has(p.stage ?? "")) return null;
  if (p.archive || p.test || p.desinscrit || p.aRepondu) return null;
  if (p.suites.some((s) => s.ouverte)) return null;
  const tropTot = (jour: string | null) => !!jour && plusJours(jour, JOURS_AVANT_SUITE_SUIVANTE) > o.aujourdhui;
  if (p.suites.some((s) => tropTot(s.faiteLe))) return null;
  // Une séquence est « finie » dès son dernier envoi. Adresse rejetée ou profil injoignable : rien à attendre.
  if (p.sequence === "completed" && tropTot(p.dernierEnvoi)) return null;

  const repos = canalDeRepos(p);
  if (!repos) return { type: "clore", raison: "injoignable" };
  // Un repos annulé avant sa date (fiche close puis rouverte, tâche retirée) n'a pas eu lieu.
  if (p.suites.some((s) => s.type === "reposer" && s.faiteLe)) return { type: "clore", raison: "sans_reponse" };

  const deja = utilises(p);
  const nouveau = canauxJoignables(p).find((c) => !deja.includes(c));
  if (nouveau) {
    const [date] = joursTravaillesApres(o.aujourdhui, 1, o.joursTravail);
    return date ? { type: "autre_canal", canal: nouveau, date } : null;
  }
  const date = dateDeRepos(o.aujourdhui, o.joursTravail);
  return date ? { type: "reposer", canal: repos, date } : null;
}

/**
 * Le sens d'une réponse, d'après la tonalité lue à la réception. Une date demandée l'emporte sur un
 * ton négatif : « pas maintenant, revenez en mars » n'est pas un refus.
 */
export function sensDeReponse(tonalite: string | null, dateDetectee: boolean): SensReponse {
  if (tonalite === "positive") return "oui";
  if (dateDetectee && (tonalite === "neutre" || tonalite === "negative")) return "pas_maintenant";
  return tonalite === "negative" ? "non" : "incertain";
}
