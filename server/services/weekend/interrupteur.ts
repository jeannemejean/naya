// Interrupteur du week-end (spec 2026-12-29) : WEEKENDS_USERS="idUtilisatrice:idProjetCuisine,autreId".
// Variable vide ou absente : personne. Suppose la vie perso (VIE_PERSO_USERS).
import { viePersoActivePour } from "../vie-perso/deps";

/** L'entrée de l'utilisatrice, coupée en [id, idProjetCuisine?]. */
const entree = (userId: string, env: NodeJS.ProcessEnv) =>
  (env.WEEKENDS_USERS ?? "").split(",").map((s) => s.split(":").map((p) => p.trim())).find(([id]) => id === userId && id !== "");

export function weekendsActifsPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return !!entree(userId, env) && viePersoActivePour(userId, env);
}

/** Le projet que portent les créneaux « Cuisiner et filmer ». Null s'il n'est pas donné. */
export function projetCuisine(userId: string, env: NodeJS.ProcessEnv = process.env): number | null {
  const id = Number(entree(userId, env)?.[1]);
  return Number.isInteger(id) && id > 0 ? id : null;
}
