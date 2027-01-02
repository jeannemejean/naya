// Ce qui attend le oui de Jeanne, au même endroit (spec 2027-01-02-compagnon-a-valider). Lecture seule :
// aucune IA, aucune écriture. Les gestes restent ceux de L'édito, de l'atelier et de la prospection.
import type { Express } from "express";
import type { PartieAValider } from "@shared/a-valider";
import type { EditionVue } from "@shared/edition";
import { debutDuJourParis } from "@shared/stories-du-jour";
import { isAuthenticated } from "./auth";
import { reunir, type PostLu, type ProspectLu } from "./services/a-valider/reunir";
import { parisTodayString } from "./utils/timezone";

/** Les posts depuis ce matin et pour deux semaines : plus loin, rien ne presse. */
const HORIZON_MS = 14 * 86_400_000;

export interface DepsAValider {
  /** Null : L'édito n'est pas allumé pour ce compte. */
  edition(userId: string, jour: string, maintenant: Date): Promise<EditionVue | null>;
  posts(userId: string, debut: Date, fin: Date): Promise<PostLu[]>;
  prospects(userId: string): Promise<ProspectLu[]>;
  now(): Date;
}
export const depsAValider: DepsAValider = {
  edition: async (u, jour, maintenant) => {
    const { depsRoutesEdition, lireEdition } = await import("./routes-edition");
    return depsRoutesEdition.actif(u) ? lireEdition(depsRoutesEdition, u, jour, maintenant) : null;
  },
  posts: async (u, debut, fin) => (await import("./routes-atelier")).lirePostsAValider(u, debut, fin),
  prospects: async (u) => (await (await import("./lectures-prospects")).requeteProspectsAValider(u)).map(({ statutCampagne, ...p }) => ({ ...p, campagneActive: statutCampagne === "active" })),
  now: () => new Date(),
};

export function registerAValiderRoutes(app: Express, deps: DepsAValider = depsAValider): void {
  app.get("/api/a-valider", isAuthenticated, async (req: any, res) => {
    const maintenant = deps.now(), pannes: PartieAValider[] = [];
    // Une partie illisible ne cache pas les autres, mais elle se dit.
    const lire = <T>(partie: PartieAValider, p: Promise<T>, sinon: T) => p.catch((e: any) => { console.error(`[a-valider] ${partie}:`, e?.message ?? e); pannes.push(partie); return sinon; });
    const [edition, posts, prospects] = await Promise.all([
      lire("reels", deps.edition(req.userId, parisTodayString(maintenant), maintenant), null),
      lire("posts", deps.posts(req.userId, debutDuJourParis(maintenant), new Date(maintenant.getTime() + HORIZON_MS)), []),
      lire("prospects", deps.prospects(req.userId), []),
    ]);
    res.json(reunir({ maintenant, edition, posts, prospects, pannes }));
  });
}
