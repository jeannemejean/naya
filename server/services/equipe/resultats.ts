// Ce qu'une tâche a rapporté : rangé à l'endroit qui en a besoin, gardé sur la tâche (livrable), et
// relu par la suite (dossier du projet, tâche qui en dépend). Dépendances injectées : testable sans base.
import { REPONSE_MAX, resultatAttendu } from "@shared/equipe";
import { contenuReponse, rangerReponse, type DepsReponses } from "./reponses";

export interface TacheLue { id: number; title: string; projectId: number | null; goalId: number | null; actionData: unknown }

export interface DepsResultats {
  tache(userId: string, id: number): Promise<TacheLue | null>;
  objectifsActifs(projetId: number): Promise<{ id: number }[]>;
  nomProjet(userId: string, id: number): Promise<string | null>;
  souvenir(userId: string, projetId: number | null, contenu: string): Promise<number>;
  /** Garde le texte sur la tâche ; le souvenir est déjà écrit, il ne l'est pas deux fois. */
  livrable(tache: TacheLue, userId: string, texte: string, souvenirId: number): Promise<void>;
  reponses: DepsReponses;
}

export async function rangerResultat(
  deps: DepsResultats, e: { userId: string; tacheId: number; texte: string },
): Promise<{ ok: true; cle: string | null } | { erreur: "introuvable" | "sans_question" | "reponse_vide" }> {
  const texte = (e.texte ?? "").trim().slice(0, REPONSE_MAX);
  if (!texte) return { erreur: "reponse_vide" };
  const tache = await deps.tache(e.userId, e.tacheId);
  if (!tache) return { erreur: "introuvable" };
  const attendu = resultatAttendu(tache);
  if (!attendu) return { erreur: "sans_question" };

  let souvenirId: number | null = null;
  let cle: string | null = null;
  if (attendu.cle && tache.projectId != null) {
    let objectifId = attendu.cle.startsWith("objectif_") ? tache.goalId : null;
    if (attendu.cle.startsWith("objectif_") && objectifId == null) {
      const actifs = await deps.objectifsActifs(tache.projectId);
      if (actifs.length === 1) objectifId = actifs[0].id;
    }
    const r = await rangerReponse(deps.reponses, { userId: e.userId, projetId: tache.projectId, cle: attendu.cle, objectifId, texte });
    if ("souvenirId" in r) { souvenirId = r.souvenirId; cle = attendu.cle; }
  }
  // Sans clé, ou si l'endroit visé n'a pas pu la recevoir (date illisible, objectif ambigu) : en mémoire.
  // Ce qu'elle a écrit n'est jamais perdu.
  if (souvenirId == null) {
    const projet = tache.projectId != null ? await deps.nomProjet(e.userId, tache.projectId) : null;
    souvenirId = await deps.souvenir(e.userId, tache.projectId, contenuReponse(attendu.question, projet, texte));
  }
  await deps.livrable(tache, e.userId, texte, souvenirId);
  return { ok: true, cle };
}

