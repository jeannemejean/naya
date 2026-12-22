// Types partagés entre le serveur et le client pour l'agent omniscient.
export type ClasseOutil = "lecture" | "direct" | "a_valider";
export interface ActionFaite { actionId: number; resume: string; annulableJusqua: string /* ISO */ }
/** Un geste de Claude par le connecteur, ou de Naya d'elle-même, pour « Claude a changé » sur l'accueil. */
export interface ChangementClaude extends ActionFaite { le: string /* ISO */; annulee: boolean; par: "claude" | "naya" }
export interface Changement { libelle: string; avant: string | null; apres: string | null }
export interface PropositionVue { id: number; resume: string; changements: Changement[]; expireA: string /* ISO */; selectionnable?: boolean /* validable ligne par ligne */ }
export interface ReponseAgent {
  message: string;
  faites: ActionFaite[];
  propositions: PropositionVue[];
  recherches: string[];
  suggestions?: string[];
  actions?: [];
}
