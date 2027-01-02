// Le fil de la prospection (spec 2027-01-02) : une personne est à une seule étape, et le serveur et
// les écrans emploient les mêmes mots. Types et libellés de code seulement ; la règle est dans
// server/services/prospection/etapes.ts.

export const ETAPES_FIL = ["prepare", "a_toi", "en_route", "termine"] as const;
export type EtapeFil = (typeof ETAPES_FIL)[number];

export type MotifFil =
  // Naya prépare
  | "profil" | "recherche_email" | "redaction"
  // À toi, dans l'ordre où Jeanne les traite
  | "reponse" | "linkedin" | "relire" | "trier"
  // En route
  | "programme" | "envoye" | "invitation" | "pause" | "conversation"
  // Terminé
  | "ecarte" | "jamais_joint" | "sans_reponse" | "signe" | "desinscrit";

export type CanalFil = "email" | "linkedin";
export type AvisTri = "garder" | "ecarter";

export interface PersonneFil {
  id: number;
  nom: string;
  poste: string | null;
  entreprise: string | null;
  campagneId: number;
  etape: EtapeFil;
  motif: MotifFil;
  /** Canal du prochain message (programmé) ou du dernier parti. */
  canal: CanalFil | null;
  /** Date qui va avec le motif : départ prévu, dernier envoi. */
  le: string | null;
  email: string | null;
  /** Naya a cherché son adresse, trouvée ou non. */
  emailCherche: boolean;
  linkedin: boolean;
  /** Déjà dans ses relations LinkedIn : ce qui part par là est un message, pas une invitation. */
  connecte?: boolean;
  /** Messages déjà validés (au téléphone) : il ne reste qu'à programmer. */
  valide: boolean;
  /** Pourquoi l'envoi est retenu, ou pourquoi Naya hésite. */
  raison: string | null;
  avis: AvisTri | null;
}

export interface ComptesFil {
  prepare: number; a_toi: number; en_route: number; termine: number;
  reponse: number; linkedin: number; relire: number; trier: number;
}

/** Au-delà, LinkedIn et les boîtes mail prennent la prospection pour du spam. */
export const RYTHME_MAX = 30;
/** Rythme de la campagne, et dates des prochains premiers messages libres. */
export interface DepartFil { parJour: number; creneaux: string[]; /** Aucun message prévu : rien ne peut partir. */ sansSequence?: boolean }
/** Sans campagne demandée (l'accueil), seuls les comptes sont donnés. */
export interface VueFil { comptes: Record<number, ComptesFil>; personnes: PersonneFil[]; depart?: DepartFil }

/** Une ligne de la vue « Relire ». */
export interface MessageARelire {
  stepId: number;
  canal: CanalFil;
  /** « Invitation LinkedIn », « E-mail »… : le rôle dit lequel. */
  invitation: boolean;
  sujet: string | null;
  texte: string;
  /** Faux : Naya l'écrira juste avant l'envoi, il n'y a rien à relire. */
  ecrit: boolean;
  /** Jours après le message précédent ; null pour le premier, qui porte la date de départ. */
  apresJours: number | null;
  condition: "si_acceptee" | "si_non_acceptee" | null;
  /** Ce qui empêche de programmer sans « quand même ». */
  defauts: { code: string; raison: string }[];
  correction: { avant: string; apres: string } | null;
}

export interface PersonneARelire {
  id: number;
  nom: string;
  poste: string | null;
  entreprise: string | null;
  email: string | null;
  emailCherche: boolean;
  linkedin: boolean;
  /** Suite déjà commencée puis arrêtée : elle repart dès qu'on programme, sans prendre un jour de départ. */
  reprise: boolean;
  pourquoi: string | null;
  valide: boolean;
  raison: string | null;
  messages: MessageARelire[];
}

export interface VueRelire { personnes: PersonneARelire[]; depart: DepartFil }

export type RefusProgrammation =
  | "introuvable" | "a_revoir" | "desinscrit" | "collegue_a_repondu" | "pas_prete" | "deja_en_route" | "sans_canal" | "echec";
/** Les refus que Jeanne peut passer outre, chacun séparément. */
export const ACCEPTABLES = ["a_revoir", "collegue_a_repondu"] as const;
export type AcceptationEnvoi = (typeof ACCEPTABLES)[number];
export interface BilanProgrammation {
  /** `attend` : la suite dépend d'une invitation LinkedIn déjà partie, la date ne se promet pas. */
  programmes: { leadId: number; le: string; attend?: true }[];
  refus: { leadId: number; raison: RefusProgrammation; defauts?: { code: string; raison: string }[] }[];
}
