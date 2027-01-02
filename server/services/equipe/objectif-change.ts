// « L'objectif a changé » : elle le réécrit et lui donne une date, depuis la question que Naya lui pose.
// C'est le MÊME objectif qui prend un nouveau texte (ses tâches et ses étapes restent reliées). Ce qui
// mesurait l'ancien (chiffres, description, période, réponses déjà données) ne vaut plus pour le nouveau :
// il est écarté, et l'ancien objectif entier est gardé en mémoire.
import type { CleInformation } from "@shared/equipe";
import { lireDate, typeReponse } from "./reponses";

export const TITRE_OBJECTIF_MAX = 500;
const REPONSES_LIEES: CleInformation[] = ["objectif_cible", "objectif_actuel", "objectif_echeance"];

export interface ObjectifLu {
  id: number; projetId: number; titre: string; description: string | null; cible: string | null; actuel: string | null;
  periode: string | null; echeance: Date | null; statut: string; /** Porté par une stratégie en cours. */ strategie: boolean;
}
export type ChampsObjectif = { title?: string; dueDate?: Date | null; description?: null; targetValue?: null; currentValue?: null; timeframe?: null };
export interface DepsObjectifChange {
  projet(userId: string, id: number): Promise<{ id: number; nom: string } | null>;
  objectif(userId: string, id: number): Promise<ObjectifLu | null>;
  retenir(userId: string, projetId: number, contenu: string, fil: "founder", type: string): Promise<unknown>;
  /** Périme les réponses de ces types : gardées, mais Naya ne s'appuie plus dessus. */
  oublier(userId: string, projetId: number, types: string[]): Promise<void>;
  maj(id: number, champs: ChampsObjectif): Promise<unknown>;
}
export type ErreurObjectif =
  | "projet_introuvable" | "objectif_introuvable" | "objectif_termine" | "strategie_en_cours" | "date_invalide" | "date_passee" | "titre_vide" | "rien_de_change";

const propre = (s: string) => s.replace(/\s+/g, " ").trim();
const jourLong = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function souvenir(o: ObjectifLu, projet: string, nouveau: string, aujourdhui: string): string {
  const details = [
    o.description?.trim(), o.cible && `chiffre visé : ${o.cible}`, o.actuel && `où il en était : ${o.actuel}`,
    o.periode && `période : ${o.periode}`, o.echeance && `date visée : ${jourLong(o.echeance)}`,
  ].filter(Boolean);
  return `Ancien objectif, remplacé le ${jourLong(new Date(`${aujourdhui}T12:00:00Z`))} (${projet}) :\n« ${o.titre.trim()} »${details.length ? `\n${details.join(" ; ")}` : ""}\nNouvel objectif : ${nouveau}`;
}

export async function changerObjectif(
  deps: DepsObjectifChange,
  e: { userId: string; projetId: number; objectifId: number; titre: string; echeance: string | null; /** AAAA-MM-JJ, Paris. */ aujourdhui: string },
): Promise<{ ok: true; titre: string } | { erreur: ErreurObjectif }> {
  const titre = propre(e.titre).slice(0, TITRE_OBJECTIF_MAX);
  if (!titre) return { erreur: "titre_vide" };
  const date = e.echeance ? lireDate(e.echeance) : null;
  if (e.echeance && !date) return { erreur: "date_invalide" };
  if (e.echeance && e.echeance < e.aujourdhui) return { erreur: "date_passee" };

  const projet = await deps.projet(e.userId, e.projetId);
  if (!projet) return { erreur: "projet_introuvable" };
  const o = await deps.objectif(e.userId, e.objectifId);
  if (!o || o.projetId !== projet.id) return { erreur: "objectif_introuvable" };
  // Une fenêtre restée ouverte : l'objectif a pu être atteint, ou passer sous une stratégie, entre-temps.
  if (o.statut !== "active") return { erreur: "objectif_termine" };
  if (o.strategie) return { erreur: "strategie_en_cours" };

  if (propre(o.titre) === titre) {
    if (!date) return { erreur: "rien_de_change" };
    await deps.maj(o.id, { dueDate: date });
    return { ok: true, titre };
  }
  // L'objectif change en dernier : une panne avant laisse l'ancien en place, et elle peut recommencer.
  await deps.retenir(e.userId, projet.id, souvenir(o, projet.nom, titre, e.aujourdhui), "founder", `ancien_objectif:o${o.id}`);
  await deps.oublier(e.userId, projet.id, REPONSES_LIEES.map((c) => typeReponse(c, o.id)));
  await deps.maj(o.id, { title: titre, dueDate: date, description: null, targetValue: null, currentValue: null, timeframe: null });
  return { ok: true, titre };
}
