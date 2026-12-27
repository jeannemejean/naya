// Ce que le serveur donne aux écrans Projets et Stratégie. Les phrases voyagent en clés et valeurs :
// l'écran les écrit dans la langue de la personne.
import type { Etat } from "./etat";
import type { MiseEnPlace } from "./mise-en-place";
import type { Bilan, Brouillon, Changement, Facon, GesteAnnulable, JourISO, Mesure, Verdict } from "./types";

/** `indisponible` : une raison courte, traduite par l'écran. `le` : le jour du chiffre, ou le dernier jour lisible. */
export type RaisonIndisponible = "agenda_non_relie" | "agenda" | "releve" | "lecture";
export type Lecture = { valeur: number | null; le: JourISO | null; indisponible: RaisonIndisponible | null };
export type MesureProposee = {
  mesure: Mesure;
  /** Le réseau d'un compte (« Instagram ») ; vide ailleurs, l'écran nomme la mesure. */
  unite: string;
  nom?: string;
  /** Le chiffre d'aujourd'hui, à garder comme départ. */
  valeur: number | null;
  parSemaine: number | null;
  conseillee: boolean;
};
/** Ce qui vient avant le résultat. */
export type EtapeAvant = { cle: "messages" | "reponses" | "rendez_vous" | "posts"; valeur: number | null; attendu: number | null };

export const CLES_PHRASE = [
  "vacances", "a_poser", "a_poser_sans_but", "a_finir", "a_completer", "but_atteint", "a_conclure_date", "a_conclure_etapes",
  "arret_atteint", "chiffre_attendu", "rattrapage", "a_surveiller", "a_surveiller_bloquee", "a_surveiller_replacees", "a_surveiller_partie",
  "sans_nouvelles", "prochaine", "trop_tot", "en_bonne_voie",
] as const;
export type ClePhrase = (typeof CLES_PHRASE)[number];
/** Les jours restent en AAAA-MM-JJ : l'écran les met en forme. */
export type Phrase = { cle: ClePhrase; valeurs: Record<string, string | number> };

/** Un jour pour ce qui est dans le planning, une semaine pour la suite. */
export type QuandTache = { jour?: JourISO; heure?: string; semaine?: JourISO };
/** `id` null : pas encore créée. `retard` : son jour est passé et elle n'a pas été replacée. */
export type TacheVue = { id: number | null; titre: string; quand: QuandTache; faite: boolean; cle: string; retard?: true };
export type EtapeVue = {
  id: number | null; numero: number; titre: string; du: JourISO; au: JourISO;
  statut: "faite" | "en_cours" | "a_venir"; faites: number; total: number; taches: TacheVue[];
};

/** Le plan proposé, avant la pose : rien n'est encore dans le planning. */
export type ApercuPlan = {
  etapes: EtapeVue[]; taches: number;
  /** Minutes par semaine, environ ; `depasse` : plus que les heures choisies. */
  minutes: number; depasse: boolean;
  /** La date est trop proche : la première où ce plan tient. */
  tropCourte: JourISO | null;
  /** Étapes déjà ouvertes sur ce but, que ce plan remplace. */
  remplace: number;
  /** Ce que Naya prépare elle-même, à valider : pas des tâches. */
  outils: { noeud: string; nom: string; n: number; par: "jour" | "semaine" | "deux_semaines" | "mois"; unite: string; etape: number }[];
  /** Ce qui a été retiré du plan proposé, avec de quoi le remettre. */
  retirees: { noeud: string; titre: string }[];
};

/** Ce qu'une modification changerait dans le planning, avant de l'appliquer. */
export type ApercuModification = {
  decalees: number; ajoutees: number; retirees: number;
  arret: { avant: JourISO; apres: JourISO } | null;
  /** La date est trop proche : la première où ce plan tient. */
  tropCourte: JourISO | null;
  /** Minutes par semaine, environ, quand un temps par semaine est choisi. */
  minutes: number | null; depasse: boolean;
};

export type StrategieVue = {
  id: number; goalId: number | null; but: string; facon: Facon | null; unite: string; mesure: Mesure | null; cible: number | null; depart: number | null;
  echeance: JourISO; echeanceInitiale: JourISO; heuresSemaine: number | null; poseeLe: JourISO;
  arret: { date: JourISO; initial: JourISO; mesure: Mesure; seuil: number; valeur: number | null } | null;
  changements: Changement[];
  /** Le dernier geste, tant qu'il peut s'annuler. */
  annulable: GesteAnnulable | null;
  /** Quand « Décaler la suite » est le geste qui aide : la date de fin que Naya propose. */
  dateProposee: JourISO | null;
};
/** Ce que la page « Conclure » montre avant de trancher. `verdict` null : le chiffre manque, Naya ne propose rien. */
export type Conclusion = {
  bilan: Bilan; verdict: Verdict | null; avant: EtapeAvant[]; semaines: number;
  /** Prévues par Naya, encore dans le planning ; et celles que la personne a écrites, qui restent toujours. */
  tachesRestantes: number; tachesGardees: number;
  campagnes: { id: number; nom: string }[];
};
export type StrategiePassee = {
  id: number; but: string; du: JourISO | null; au: JourISO | null; verdict: Verdict | null; bilan: Bilan | null; lecon: string | null; facon: Facon | null;
  /** La conclusion peut encore s'annuler. */
  annulable: boolean;
};
export type ObjectifVue = {
  id: number; titre: string; actif: boolean; depuis: JourISO | null;
  /** Des étapes de cet objectif encore ouvertes. */
  etapes: number;
};

export type VueStrategie = {
  aujourdhui: JourISO;
  statut: "aucune" | "brouillon" | "en_cours";
  etat: Etat;
  phrase: Phrase;
  strategie: StrategieVue | null;
  miseEnPlace: MiseEnPlace | null;
  resultat: (Lecture & { part: number }) | null;
  avant: EtapeAvant[];
  etapes: EtapeVue[];
  /** Les tâches en retard que « Replacer » peut remettre dans le planning. */
  aReplacer: number;
  /** Les autres objectifs du projet : en attente, ou encore actifs à côté. */
  attente: ObjectifVue[];
  /** D'autres plans validés continuent sur ce projet. */
  autresPlans: { id: number; titre: string }[];
  /** Plan repris au premier jour : mesure et cible à donner. */
  aCompleter: { signesVus: number | null } | null;
  /** Une façon par messages, et pas encore de campagne gardée. */
  campagneAttendue: boolean;
  /** Le projet est en pause. `campagnes` : combien elle en a arrêté. */
  pause: { depuis: JourISO | null; campagnes: number } | null;
  passees: StrategiePassee[];
  /** Sans son plan : l'étape 3 le demande à part. */
  brouillon: (Brouillon & { id: number }) | null;
  /** Ce que Naya sait relever, quand il y a une mesure à choisir. */
  mesures: MesureProposee[];
  joursSansNouvelles: number | null;
  dernierMouvement: JourISO | null;
};

export type LigneProjet = {
  id: number; nom: string; client: boolean; principal: boolean;
  /** Sa lecture a échoué : la ligne le dit, les autres restent. */
  indisponible: boolean;
  strategieId: number | null;
  but: string | null; echeance: JourISO | null;
  etat: Etat | null; phrase: Phrase | null;
  resultat: (Lecture & { part: number; cible: number | null; unite: string; mesure: Mesure | null }) | null;
  /** Le signe le plus proche du résultat (« 2 rendez-vous obtenus »). */
  avant: EtapeAvant | null;
  miseEnPlace: { faites: number; total: number; prevues: number } | null;
  aReplacer: number;
  dernierMouvement: JourISO | null; joursSansNouvelles: number | null;
};
export type Tableau = {
  aujourdhui: JourISO; besoins: number; projets: LigneProjet[]; /** `campagnes` : celles que la pause a arrêtées. */
  enPause: { id: number; nom: string; depuis: JourISO | null; campagnes: number }[];
};
