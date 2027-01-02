import bcrypt from "bcryptjs";
import session from "express-session";
import connectPg from "connect-pg-simple";
import type { Express, Request, RequestHandler } from "express";
import { createHmac, randomBytes } from "node:crypto";
import { nanoid } from "nanoid";
import jwt from "jsonwebtoken";
import { pool } from "./db";
import { espacerProlongations } from "./magasin-session";
import { storage } from "./storage";
import { peutEntrer } from "./services/access";
import type { User } from "@shared/schema";

/**
 * Secret qui signe les sessions. Sans SESSION_SECRET en production, on ne signe jamais avec la
 * valeur de développement (elle est dans le code) : secret dérivé de JWT_SECRET, donc stable d'un
 * déploiement à l'autre, et une alerte au démarrage.
 */
export function secretDeSession(env: NodeJS.ProcessEnv = process.env): string {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  if (env.NODE_ENV !== "production") return "naya-default-secret-change-in-production";
  console.error("[auth] SESSION_SECRET absent en production : définis-le. En attendant, les sessions sont signées avec un secret dérivé.");
  return env.JWT_SECRET
    ? createHmac("sha256", env.JWT_SECRET).update("naya-session").digest("hex")
    : randomBytes(32).toString("hex");
}

// Session configuration
export function getSession() {
  const sessionTtl = 7 * 24 * 60 * 60 * 1000; // 1 week in ms
  const pgStore = connectPg(session);
  // Le pool de l'app, jamais un pool à part : le sien fermait ses connexions au bout de 10 s
  // d'inactivité, et chaque retour sur Naya repayait l'ouverture d'une connexion (plus d'une seconde).
  const sessionStore = espacerProlongations(new pgStore({
    pool,
    createTableIfMissing: false,
    ttl: sessionTtl / 1000, // connect-pg-simple expects seconds
    tableName: "sessions",
  }));

  return session({
    secret: secretDeSession(),
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    // La session web se prolonge à chaque requête : on ne perd pas la connexion en l'utilisant.
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      // Un autre site ne peut pas envoyer un formulaire au nom de l'utilisatrice connectée. Les
      // retours de connexion (Google, réseaux, Stripe) sont des navigations : le cookie y est bien envoyé.
      sameSite: "lax",
      maxAge: sessionTtl,
    },
  });
}

/**
 * Ouvre la session d'un compte sous un NOUVEL identifiant : une session posée avant la connexion,
 * ou celle d'un autre compte dans le même navigateur, n'est jamais reprise.
 */
export function ouvrirSession(req: Request, userId: string): Promise<void> {
  return new Promise((ok, ko) => {
    req.session.regenerate((e) => {
      if (e) return ko(e);
      req.session.userId = userId;
      ok();
    });
  });
}

// Password hashing
export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
}

// Password verification
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

// Generate user ID
export function generateUserId(): string {
  return nanoid();
}

// JWT — pour l'app mobile
export function generateJWT(userId: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not set");
  return jwt.sign({ userId }, secret, { expiresIn: "30d" });
}

// Renouvellement glissant (18 nov. 2026) : le jeton mobile durait 30 jours sans jamais se
// renouveler ; à son expiration, l'app recevait des 401 partout et montrait des écrans vides.
// Un jeton valide qui expire dans moins de 15 jours est remplacé à la volée (en-tête
// X-Naya-Token, que l'app enregistre) : tant que l'app sert, la connexion tient.
export const RENOUVELER_SOUS_S = 15 * 24 * 3600;
export function jetonARenouveler(exp: number | undefined, maintenantS: number): boolean {
  return typeof exp === "number" && exp - maintenantS < RENOUVELER_SOUS_S;
}

export function verifyJWT(token: string): { userId: string; exp?: number } | null {
  try {
    const secret = process.env.JWT_SECRET;
    if (!secret) return null;
    return jwt.verify(token, secret) as { userId: string; exp?: number };
  } catch {
    return null;
  }
}

// Setup auth middleware
export async function setupAuth(app: Express) {
  app.set("trust proxy", 1);
  app.use(getSession());
}

// Middleware unifié : cookie session (web) OU Bearer JWT (mobile)
export const isAuthenticated: RequestHandler = async (req, res, next) => {
  // Web : session cookie
  if (req.session?.userId) {
    (req as any).userId = req.session.userId;
    // La fiche du compte n'est plus gardée dans la session (elle y restait périmée, mot de passe
    // chiffré compris) : on nettoie celles d'avant, et on relit le compte.
    delete (req.session as any).cachedUser;
    if ((req as any).compteVerifie === req.session.userId) return next();
    try {
      // Déjà lu pour cette requête par le contrôle d'accès (gateNayaAccess) : pas de second aller-retour.
      const lu = (req as any).compteLu;
      const user = lu?.id === req.session.userId ? lu : await storage.getUser(req.session.userId);
      if (!peutEntrer(user)) return res.status(401).json({ message: "Unauthorized" });
      (req as any).user = user;
    } catch (e: any) {
      // Base momentanément en panne : on ne déconnecte pas (pas de 401), mais on ne laisse entrer
      // personne sans avoir vérifié le compte.
      console.error("[auth] compte illisible :", e?.message ?? e);
      return res.status(503).json({ message: "Service momentarily unavailable" });
    }
    return next();
  }

  // Mobile : Bearer JWT
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) {
    const payload = verifyJWT(auth.slice(7));
    if (payload) {
      try {
        const user = await storage.getUser(payload.userId);
        if (!peutEntrer(user)) return res.status(401).json({ message: "Unauthorized" });
        (req as any).userId = payload.userId;
        if (jetonARenouveler(payload.exp, Math.floor(Date.now() / 1000))) {
          try { res.setHeader("X-Naya-Token", generateJWT(payload.userId)); } catch { /* sans secret : on garde l'ancien */ }
        }
        // Rétrocompatibilité : les routes existantes lisent req.session.userId
        req.session.userId = payload.userId;
        (req as any).user = user;
        return next();
      } catch {
        return res.status(401).json({ message: "Unauthorized" });
      }
    }
  }

  return res.status(401).json({ message: "Unauthorized" });
};

// Extend Express session type
declare module "express-session" {
  interface SessionData {
    userId: string;
  }
}
