// Le week-end décidé le vendredi (spec 2026-12-29) : types, dates, carte à montrer et règles
// d'apprentissage, partagés entre serveur et client. Module pur : tout se calcule à l'ouverture.
import { ajouterJours, jourSemaine } from "./vie-perso";

export type Choix = "cuisiner" | "monde" | "bouger" | "rien" | "autre";
export type Reponse = "fait" | "flemme" | "pas_fait";
export type Raison = "pas_envie" | "pas_le_temps" | "trop_gros" | "mieux_a_faire";
export type Statut = "ouvert" | "decide" | "pas_maintenant" | "pas_cette_fois";
export interface Idee { titre: string; dureeMin: number; pourquoi: string }
export interface Recette { ingredients: { article: string; quantite: string }[]; etapes: string[]; plans: string[] }
export interface Detail {
  idees?: Idee[]; fournees?: number; idee?: Idee; quoi?: string; qui?: string; message?: string; premierGeste?: string;
  /** « AAAA-MM-JJ HH:MM » : le créneau dont parle `message`. Déplacé depuis, le message ne vaut plus. */
  messagePour?: string;
  recette?: Recette; preparation?: "en_cours" | "prete" | "sans_ia"; prepareeDepuis?: string;
  /** La décision déjà préparée, réussie ou non : une seule tentative chacune. */
  prepareePour?: string;
  coursesAilleurs?: { jour: string; heure: string }; coches?: number[]; flemme?: boolean;
  /** Titres des fournées remplacées : « trois autres idées » ne les ramène pas. */
  ideesVues?: string[];
  /** Vrai quand les idées montrées viennent de la version sans IA. */
  sansIa?: boolean;
  /** Tirée au hasard à chaque « C'est décidé » et portée par ses tâches : celles d'un choix d'avant n'y comptent plus. */
  decision?: string;
  /** Vrai une fois les tâches créées : avant, leur absence ne veut pas dire « supprimées ». */
  creneauxPoses?: boolean;
  /** Vrai quand la coche du créneau a été vue après « fait » ou « flemme » : décocher défait alors la réponse. */
  cocheVue?: boolean;
  /** Vrai après « changer » : la question reste alors jusqu'au dimanche 18 h. */
  rouvert?: boolean;
}
export interface Weekend { samedi: string; statut: Statut; choix: Choix | null; jour: string | null; heure: string | null; dureeMin: number | null; detail: Detail; reponse: Reponse | null; raison: Raison | null }
export type Carte = "question" | "decide" | "rien" | "jour" | "bilan" | null;
export interface Instant { jour: string; min: number }          // heure de Paris

const VENDREDI_SOIR = 16 * 60, SAMEDI_MIDI = 12 * 60, DIMANCHE_SOIR = 18 * 60;
/** Le lundi, à partir de cette heure, le week-end est clos : plus de question ni de réponse. */
export const LUNDI_SOIR = 20 * 60;

/** Vendredi à dimanche : ce week-end ; lundi : celui d'avant ; mardi à jeudi : le prochain. */
export function samediDe(i: Instant): string {
  const j = jourSemaine(i.jour); // 0 = dimanche … 6 = samedi
  return ajouterJours(i.jour, j === 0 ? -1 : j === 1 ? -2 : 6 - j);
}

/** La carte à montrer à cet instant. `w` est la ligne de `samediDe(i)`, ou null. */
export function carteDuMoment(w: Weekend | null, i: Instant, joursLibres: string[]): Carte {
  const samedi = samediDe(i);
  const vendredi = ajouterJours(samedi, -1), dimanche = ajouterJours(samedi, 1), lundi = ajouterJours(samedi, 2);

  if (!w || w.statut === "ouvert") {
    const ouverte = w?.detail.rouvert
      ? i.jour >= vendredi && (i.jour < dimanche || (i.jour === dimanche && i.min < DIMANCHE_SOIR))
      : (i.jour === vendredi && i.min >= VENDREDI_SOIR) || (i.jour === samedi && i.min < SAMEDI_MIDI);
    return ouverte && joursLibres.length > 0 ? "question" : null;
  }
  if (w.statut !== "decide" || w.reponse) return null;

  const finDeSemaine = i.jour >= vendredi && i.jour <= dimanche;
  if (w.choix === "rien") return finDeSemaine ? "rien" : null;

  const jour = w.jour ?? samedi;
  // Une activité du dimanche encore en cours à 18 h : la question attend la fin du créneau.
  const [h, m] = (w.heure ?? "00:00").split(":").map(Number);
  const fin = jour === dimanche ? h * 60 + m + (w.dureeMin ?? 0) : 0;
  if (i.jour === dimanche && i.min >= Math.max(DIMANCHE_SOIR, fin)) return "bilan";
  if (i.jour === lundi) return i.min < LUNDI_SOIR ? "bilan" : null;
  if (!finDeSemaine) return null;
  return i.jour < jour ? "decide" : "jour";
}

/** Ce que les week-ends passés changent au prochain vendredi. `passes` : les week-ends décidés, du plus récent au plus ancien. */
export function apprentissage(passes: Weekend[]): { dureeMax: number | null; flemmeDabord: Choix[]; rappel: { titre: string; reponse: "fait" | "flemme" } | null } {
  // « Trop gros » ne vaut que s'il vient du dernier week-end décidé.
  const dureeMax = passes[0]?.raison === "trop_gros" ? 30 : null;

  // Deux « pas fait » aux deux dernières réponses données pour un même choix (sans réponse : rien n'est supposé).
  const reponses = new Map<Choix, Reponse[]>();
  for (const w of passes) {
    if (!w.choix || !w.reponse) continue;
    reponses.set(w.choix, [...(reponses.get(w.choix) ?? []), w.reponse]);
  }
  const flemmeDabord = Array.from(reponses)
    .filter(([, r]) => r[0] === "pas_fait" && r[1] === "pas_fait")
    .map(([choix]) => choix);

  const dernier = passes[0];
  const reponse = dernier?.reponse;
  const titre = dernier?.detail.idee?.titre ?? dernier?.detail.quoi;
  const rappel = titre && (reponse === "fait" || reponse === "flemme") ? { titre, reponse } : null;
  return { dureeMax, flemmeDabord, rappel };
}
