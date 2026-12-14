// En-têtes de sécurité et 404 de l'API (QA du 7 déc. 2026).
// 14 déc. 2026 : opposition à la fouille de textes et de données (TDM) et aux robots d'IA,
// sur le modèle d'autto-insider.com. Ce sont des DÉCLARATIONS (en-têtes, robots.txt, mentions
// légales) : aucun filtrage par User-Agent, rien qui gêne le connecteur MCP, l'OAuth ou les webhooks.
import type { NextFunction, Request, RequestHandler, Response } from "express";

/** Seules pages ouvertes au référencement (Google, Bing) : l'accueil public et les pages légales. */
export const PAGES_PUBLIQUES = new Set(["/", "/privacy", "/terms", "/data-deletion", "/mentions-legales"]);
export const ROBOTS_PUBLIC = "noai, noimageai";
export const ROBOTS_PRIVE = "noindex, nofollow, noai, noimageai";
export const POLITIQUE_TDM = "https://www.hellonaya.app/mentions-legales";

export function estPagePublique(chemin: string): boolean {
  const c = chemin.length > 1 ? chemin.replace(/\/+$/, "") : chemin;
  return PAGES_PUBLIQUES.has(c);
}

/**
 * nosniff ; aucun site ne peut afficher Naya dans un cadre (piège à clic) ; referrer prudent ;
 * micro réservé à Naya (dictée), caméra et position refusées ; opposition TDM / IA sur chaque
 * réponse ; en production, https imposé pour un an. includeSubDomains ne couvre que les
 * sous-domaines de l'hôte qui l'envoie (www.hellonaya.app), pas le reste du domaine.
 */
export function entetesSecurite(production: boolean): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(self), geolocation=(), interest-cohort=()");
    res.setHeader("X-Robots-Tag", estPagePublique(req.path) ? ROBOTS_PUBLIC : ROBOTS_PRIVE);
    res.setHeader("tdm-reservation", "1");
    res.setHeader("tdm-policy", POLITIQUE_TDM);
    if (production) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    next();
  };
}

/** Monté sur /api après toutes les routes : une adresse inconnue répond 404, pas la page de l'app. */
export const apiIntrouvable: RequestHandler = (_req, res) => {
  res.status(404).json({ message: "not_found" });
};
