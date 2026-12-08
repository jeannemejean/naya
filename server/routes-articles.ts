// Chantier D : la page d'un article prêt à coller (Substack, article LinkedIn). Réservée aux
// utilisatrices sous ARTICLES_USERS ; un article d'une autre utilisatrice n'existe pas (404).
import type { Express } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { isAuthenticated } from "./auth";
import { db } from "./db";
import { content } from "@shared/schema";
import { articlesActifPour } from "./services/articles/interrupteur";

export interface DepsRoutesArticles { lire(userId: string, id: number): Promise<any | undefined> }

const depsParDefaut: DepsRoutesArticles = {
  async lire(userId, id) {
    const [l] = await db.select().from(content).where(and(eq(content.id, id), eq(content.userId, userId), isNull(content.supprimeLe)));
    return l;
  },
};

/** La consigne de l'article : le sous-titre, « Autre titre : … », puis les « À revoir : … ». */
export function lireConsigneArticle(consigne: string | null | undefined): { sousTitre: string; autreTitre: string | null; aRevoir: string[] } {
  const blocs = (consigne ?? "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  let sousTitre = "", autreTitre: string | null = null;
  const aRevoir: string[] = [];
  for (const b of blocs) {
    if (b.startsWith("Autre titre :")) autreTitre = b.slice("Autre titre :".length).trim();
    else if (b.startsWith("À revoir :")) aRevoir.push(b.slice("À revoir :".length).trim());
    else if (!sousTitre) sousTitre = b;
  }
  return { sousTitre, autreTitre, aRevoir };
}

export function registerArticlesRoutes(app: Express, deps: DepsRoutesArticles = depsParDefaut, auth: any = isAuthenticated): void {
  app.get("/api/articles/:id", auth, async (req: any, res) => {
    if (!articlesActifPour(req.userId)) return res.status(404).json({ message: "introuvable" });
    const id = Number(req.params.id);
    const l = Number.isInteger(id) && id > 0 ? await deps.lire(req.userId, id) : undefined;
    if (!l || l.postFormat !== "article") return res.status(404).json({ message: "introuvable" });
    const c = lireConsigneArticle(l.consigne);
    res.json({ id: l.id, titre: l.title, autreTitre: c.autreTitre, sousTitre: c.sousTitre, corps: l.body, aRevoir: c.aRevoir, publie: !!l.publishedAt });
  });
}
