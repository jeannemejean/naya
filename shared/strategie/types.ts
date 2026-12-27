// Types communs d'une stratégie : base, serveur et écran.
// Spec : docs/superpowers/specs/2026-12-27-projets-et-strategie-design.md

export type JourISO = string; // AAAA-MM-JJ

/** Ce que Naya regarde pour dire si ça marche. `abonnes:12` : les abonnés du compte 12. « main » : un chiffre donné par la personne. */
export type Mesure = "clients" | "rendez_vous" | "reponses" | `abonnes:${number}` | "main";

/** Une tâche de la photo du plan, prise à la pose. `jour` : le jour prévu, jamais celui où la reprise l'a déplacée. */
export type ItemPhoto = {
  noeud: string;
  /** La clé de la tâche dans le plan (`actionData.cle`). */
  cle: string;
  titre: string;
  etape: number;
  jour: JourISO;
  retiree?: true;
  /** Entrée après la pose (campagne validée). */
  ajoutee?: true;
};

export type Facon = {
  titre: string;
  complement: string;
  detail?: string;
  source: "methode" | "naya" | "toi";
  /** Étapes et leviers gardés de la méthode documentée ; null quand le plan est rédigé. */
  noeuds: string[] | null;
};

export type Verdict = "reussie" | "partie" | "echouee" | "arretee";
export const VERDICTS: readonly Verdict[] = ["reussie", "partie", "echouee", "arretee"];
export type StatutStrategie = "brouillon" | "en_cours" | "conclue";

/** Des tâches en retard ont été replacées ; jusqu'au dernier jour, on ne juge pas. */
export type Rattrapage = { le: JourISO; jusquau: JourISO; cles: string[] };

export type Releve = { jour: JourISO; valeur: number };

export type Changement = {
  le: JourISO;
  genre: "date" | "heures" | "arret" | "retiree" | "campagne" | "etape";
  avant: string | null;
  apres: string | null;
  raison?: string;
};

export type Bilan = {
  faites: number;
  prevues: number;
  total: number;
  valeur: number | null;
  cible: number | null;
  unite: string;
  mesure?: Mesure | null;
  depart?: number | null;
  /** Dernier jour où le chiffre était lisible, ou « jamais », quand la source est en panne. */
  indisponible?: string;
};

export type Arret = { date: JourISO; mesure: Mesure; seuil: number };

export type Brouillon = {
  etape: 1 | 2 | 3;
  goalId: number | null;
  but: string;
  mesure: Mesure | null;
  unite: string;
  depart: number | null;
  cible: number | null;
  echeance: JourISO | null;
  facons: Facon[];
  /** La stratégie conclue dont celle-ci prend la suite. */
  suite?: number;
  /** « Continuer sur la même lancée » : cette façon reste proposée la première. */
  garder?: Facon;
  /** Le but pour lequel ces façons, puis ce plan, ont été préparés : inchangé, l'IA n'est pas rappelée. */
  faconsPour?: string;
  planPour?: string;
  choix: number | "toi" | null;
  /** Sa propre façon, quand `choix` vaut « toi ». */
  idee: string;
  heures: number | null;
  /** Le plan préparé (PlanPrepare côté serveur), opaque ici. */
  plan: unknown | null;
  /** Étapes et gestes retirés du plan proposé. */
  retirees: string[];
  arret: Arret | null;
  /** Objectifs du projet qui attendront pendant cette stratégie. */
  attente: number[];
};

/** Le dernier geste, annulable tant que `jusqua` n'est pas passé. `avant` : les états exacts à remettre. */
export type GesteAnnulable = "pose" | "modification" | "retrait" | "conclusion";
export type Annulation = { geste: GesteAnnulable; le: string; jusqua: string; avant: Record<string, unknown> };
