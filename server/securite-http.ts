// En-têtes de sécurité et 404 de l'API (QA du 7 déc. 2026).
import type { NextFunction, Request, RequestHandler, Response } from "express";

/**
 * nosniff, cadre réservé au site (personne ne peut afficher Naya dans un cadre pour piéger un clic),
 * referrer prudent ; en production, https imposé au navigateur pour 180 jours. Pas de
 * includeSubDomains : d'autres sous-domaines du nom pourraient ne pas être en https.
 */
export function entetesSecurite(production: boolean): RequestHandler {
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    if (production) res.setHeader("Strict-Transport-Security", "max-age=15552000");
    next();
  };
}

/** Monté sur /api après toutes les routes : une adresse inconnue répond 404, pas la page de l'app. */
export const apiIntrouvable: RequestHandler = (_req, res) => {
  res.status(404).json({ message: "not_found" });
};
