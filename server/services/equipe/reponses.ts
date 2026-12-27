// Ranger une réponse de l'utilisatrice là où elle sert. Deux écritures : le souvenir daté (toujours),
// et l'endroit où le reste de Naya la lit (ADN de marque, objectif, projet, preuve).
// Ce qu'elle a écrit elle-même n'est JAMAIS écrasé : un champ déjà rempli garde son texte, la
// réponse récente vit à côté, datée. Seuls « où en est le chiffre » et « où en est le projet », qui
// changent par nature, se mettent à jour.
import { QUESTION_MAX, REPONSE_MAX, type CleInformation } from "@shared/equipe";
import { CHAMP_ADN, INFORMATIONS, cleReponse, estCleAdn, estVide } from "./informations";

export const PREFIXE_REPONSE = "reponse:";
export const TYPE_RESULTAT = "resultat_tache";
export const typeReponse = (cle: CleInformation, objectifId: number | null): string => `${PREFIXE_REPONSE}${cleReponse(cle, objectifId)}`;

/** Ce qui parle de la marque peut servir à un message ou à un post ; le reste est privé (fil `founder`). */
const PUBLIQUES = new Set<CleInformation>(["offre", "tarifs", "cible", "douleur", "positionnement"]);
export const filDe = (cle: CleInformation): "cap" | "founder" => (PUBLIQUES.has(cle) ? "cap" : "founder");

/** Le souvenir : une première ligne qui dit de quoi il s'agit, puis ses mots. */
export const contenuReponse = (intitule: string, projet: string | null, texte: string): string =>
  `${intitule.replace(/\s+/g, " ").trim().slice(0, QUESTION_MAX)}${projet ? ` (${projet})` : ""} :\n${texte}`;
export const texteDeReponse = (contenu: string): string => {
  const i = contenu.indexOf("\n");
  return (i === -1 ? contenu : contenu.slice(i + 1)).trim();
};

export interface DepsReponses {
  projet(userId: string, id: number): Promise<{ id: number; nom: string; note: string | null; principal: boolean } | null>;
  objectif(userId: string, id: number): Promise<{ id: number; projetId: number; titre: string; cible: string | null; actuel: string | null; echeance: Date | null; /** Porté par une stratégie en cours. */ strategie?: boolean } | null>;
  /** L'ADN du projet, ou le global s'il n'en a pas. */
  adn(userId: string, projetId: number): Promise<{ propre: boolean; champs: Record<string, unknown> } | null>;
  majAdn(userId: string, projetId: number | null, champs: Record<string, string>): Promise<void>;
  majObjectif(id: number, champs: { targetValue?: string; currentValue?: string; dueDate?: Date }): Promise<void>;
  majNote(userId: string, projetId: number, note: string): Promise<void>;
  creerPreuve(userId: string, projetId: number, texte: string): Promise<number>;
  /** Écrit le souvenir et périme ceux du même type pour ce projet. */
  retenir(userId: string, projetId: number, contenu: string, fil: "cap" | "founder", type: string): Promise<number>;
}

export type Rangement = "champ" | "memoire";
/** Ce qui a été écrit hors mémoire, avant et après : de quoi l'annuler (agent/journal.ts). */
export interface Ecriture { table: "brand_dna" | "project_goals" | "projects" | "project_proofs"; id: number | string; avant: Record<string, unknown> | null; apres: Record<string, unknown> }
export type ErreurReponse = "projet_introuvable" | "objectif_introuvable" | "reponse_vide" | "date_invalide";

/** `AAAA-MM-JJ` → midi UTC (le jour reste le même dans tous les fuseaux d'Europe), ou null. */
export function lireDate(texte: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texte.trim());
  if (!m) return null;
  const d = new Date(`${texte.trim()}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== texte.trim() ? null : d;
}

export async function rangerReponse(
  deps: DepsReponses,
  e: { userId: string; projetId: number; cle: CleInformation; objectifId: number | null; texte: string },
): Promise<{ range: Rangement; souvenirId: number; contenu: string; ecrit: Ecriture | null } | { erreur: ErreurReponse }> {
  const texte = (e.texte ?? "").trim().slice(0, REPONSE_MAX);
  if (!texte) return { erreur: "reponse_vide" };
  const projet = await deps.projet(e.userId, e.projetId);
  if (!projet) return { erreur: "projet_introuvable" };

  const parObjectif = e.cle.startsWith("objectif_");
  const objectif = parObjectif && e.objectifId != null ? await deps.objectif(e.userId, e.objectifId) : null;
  if (parObjectif && (!objectif || objectif.projetId !== projet.id)) return { erreur: "objectif_introuvable" };
  const date = e.cle === "objectif_echeance" ? lireDate(texte) : null;
  if (e.cle === "objectif_echeance" && !date) return { erreur: "date_invalide" };

  let ecrit: Ecriture | null = null;
  if (estCleAdn(e.cle)) {
    const champ = CHAMP_ADN[e.cle];
    const adn = await deps.adn(e.userId, projet.id);
    // Sans ADN propre, l'ADN global n'est complété que pour le projet principal : ailleurs il
    // décrirait une autre marque.
    if (adn && (adn.propre || projet.principal) && estVide(adn.champs[champ])) {
      await deps.majAdn(e.userId, adn.propre ? projet.id : null, { [champ]: texte });
      ecrit = { table: "brand_dna", id: adn.propre ? projet.id : "global", avant: { [champ]: adn.champs[champ] ?? null }, apres: { [champ]: texte } };
    }
  } else if (e.cle === "preuve") {
    ecrit = { table: "project_proofs", id: await deps.creerPreuve(e.userId, projet.id, texte), avant: null, apres: { whatWasDone: texte, status: "proposed" } };
  } else if (e.cle === "situation") {
    // L'ancienne note n'est pas perdue : elle devient un souvenir avant d'être remplacée.
    if (!estVide(projet.note) && projet.note!.trim() !== texte) {
      await deps.retenir(e.userId, projet.id, contenuReponse("Où en était le projet avant", projet.nom, projet.note!.trim()), "founder", "ancienne_situation");
    }
    await deps.majNote(e.userId, projet.id, texte);
    ecrit = { table: "projects", id: projet.id, avant: { statusNote: projet.note }, apres: { statusNote: texte } };
  } else if (objectif) {
    const maj = e.cle === "objectif_actuel" ? { avant: { currentValue: objectif.actuel }, apres: { currentValue: texte } }
      : objectif.strategie ? null
      : e.cle === "objectif_cible" && estVide(objectif.cible) ? { avant: { targetValue: objectif.cible }, apres: { targetValue: texte } }
      : e.cle === "objectif_echeance" && !objectif.echeance && date ? { avant: { dueDate: null }, apres: { dueDate: date } }
      : null;
    if (maj) {
      await deps.majObjectif(objectif.id, maj.apres);
      ecrit = { table: "project_goals", id: objectif.id, ...maj };
    }
  }

  const intitule = `${INFORMATIONS[e.cle].nom}${objectif ? ` « ${objectif.titre} »` : ""}`;
  const contenu = contenuReponse(intitule, projet.nom, texte);
  const souvenirId = await deps.retenir(e.userId, projet.id, contenu, filDe(e.cle), typeReponse(e.cle, objectif?.id ?? null));
  return { range: ecrit ? "champ" : "memoire", souvenirId, contenu, ecrit };
}
