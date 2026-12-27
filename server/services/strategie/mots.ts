// Les mots d'une stratégie dans les textes donnés à l'IA (en français : la langue de travail des consignes).
import type { JourISO, Mesure, Verdict } from "@shared/strategie/types";

export const VERDICT: Record<Verdict, string> = { reussie: "réussie", partie: "réussie en partie", echouee: "échouée", arretee: "arrêtée avant la fin" };
export const jourLong = (j: JourISO) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${j}T12:00:00Z`));

const NOMS: Record<string, string> = { clients: "clients signés", rendez_vous: "rendez-vous obtenus", reponses: "réponses de prospects" };
export const nomMesure = (m: Mesure | null, unite: string) => (!m ? "" : m.startsWith("abonnes:") ? `abonnés ${unite}` : NOMS[m] ?? unite);
