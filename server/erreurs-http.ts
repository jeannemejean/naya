// Erreurs des routes (audit du 16 déc. 2026) : un seul mécanisme, posé une fois sur l'app.
import type { ErrorRequestHandler, Express } from "express";

const VERBES = ["get", "post", "put", "patch", "delete", "use"] as const;

/** Une fonction de route (pas un sous-routeur, ni un gestionnaire d'erreur à 4 arguments) renvoie ses rejets à next. */
function envelopper(h: any): any {
  if (Array.isArray(h)) return h.map(envelopper);
  if (typeof h !== "function" || h.length > 3 || typeof h.handle === "function") return h;
  return (req: any, res: any, next: any) => {
    const r = h(req, res, next);
    if (r && typeof r.catch === "function") r.catch(next);
    return r;
  };
}

/**
 * Express 4 ignore la promesse d'une route `async` : sans try/catch, une erreur laissait la requête
 * sans réponse. À appeler juste après express(), avant toute route : elle part alors vers erreurFinale.
 */
export function rattraperErreursAsync(app: Express): void {
  for (const verbe of VERBES) {
    const origine = (app as any)[verbe].bind(app);
    (app as any)[verbe] = (...args: any[]) => origine(...args.map(envelopper));
  }
}

/** Dernier gestionnaire : 4xx avec son message (adresse ou corps illisible), 5xx sans détail interne. */
export const erreurFinale: ErrorRequestHandler = (err, _req, res, next) => {
  const recu = Number(err?.status ?? err?.statusCode);
  const statut = Number.isInteger(recu) && recu >= 400 && recu < 600 ? recu : 500;
  const detail = err?.message || String(err);
  if (statut >= 500) console.error(`[error] ${statut} — ${detail}`);
  else console.warn(`[requete] ${statut} — ${detail}`);
  // Réponse déjà commencée : Express coupe la connexion.
  if (res.headersSent) return next(err);
  res.status(statut).json({ message: statut >= 500 ? "Internal Server Error" : detail });
};
