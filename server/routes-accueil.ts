// Accueil v2 (spec 2026-12-06-accueil-nouveau-look) : les cartes de chiffres, les lignes de Naya, les
// publications automatiques du jour et le nombre de tâches reprises. Les tâches viennent toujours de
// /api/tasks/range. Hors interrupteur : { actif: false }, sans aucune lecture.
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { storage } from "./storage";
import { accueilV2ActifPour, aquarelleActivePour } from "./services/fil/interrupteur";
import { cartesAccueil } from "./services/accueil/cartes";
import { sourcesCartes } from "./services/accueil/cartes-deps";
import { chargerLignesNaya } from "./services/accueil/lignes";
import { passerUrgences } from "./services/accueil/urgences";
import { depsUrgences } from "./services/accueil/urgences-deps";

const HEURE = 3600_000;
const paris = (d: Date) => Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}).formatToParts(d).map((x) => [x.type, x.value]));
const jourParis = (d: Date) => { const p = paris(d); return `${p.year}-${p.month}-${p.day}`; };

async function prudent<T>(nom: string, f: () => Promise<T>, defaut: T): Promise<T> {
  try { return await f(); } catch (e: any) { console.error(`[accueil] ${nom} :`, e?.message ?? e); return defaut; }
}

export function registerAccueilRoutes(app: Express) {
  // Léger, lu par la barre latérale et le thème sur toutes les pages : aucune lecture de données.
  app.get("/api/accueil/actif", isAuthenticated, (req: any, res) => {
    res.json({ actif: accueilV2ActifPour(req.userId), aquarelle: aquarelleActivePour(req.userId) });
  });

  app.get("/api/accueil", isAuthenticated, async (req: any, res) => {
    const userId: string = req.userId;
    if (!accueilV2ActifPour(userId)) return res.json({ actif: false });
    const maintenant = new Date();
    // En arrière-plan : une publication échouée dans la journée devient une tâche au chargement suivant.
    void passerUrgences(userId, maintenant, depsUrgences).catch((e: any) => console.error("[accueil] urgences :", e?.message ?? e));
    const aujourdhui = jourParis(maintenant);
    const [c, lignes, publications, repris] = await Promise.all([
      prudent("cartes", async () => {
        const prefs = await storage.getUserPreferences(userId);
        return cartesAccueil((prefs as any)?.accueil ?? null, maintenant, sourcesCartes(userId, maintenant));
      }, null as Awaited<ReturnType<typeof cartesAccueil>> | null),
      prudent("lignes", () => chargerLignesNaya(userId, maintenant), []),
      prudent("publications", async () => {
        const posts = await storage.getPostsEntre(userId, new Date(maintenant.getTime() - 26 * HEURE), new Date(maintenant.getTime() + 26 * HEURE));
        return posts
          .filter((p: any) => p.scheduledFor && jourParis(new Date(p.scheduledFor)) === aujourdhui && p.autoPost === true
            && p.contentStatus === "ready" && !p.publishedAt && p.postStatus !== "posted" && p.postStatus !== "failed")
          .map((p: any) => { const h = paris(new Date(p.scheduledFor)); return { id: p.id, titre: p.title ?? "", heure: `${h.hour}:${h.minute}`, reseau: p.platform ?? "" }; });
      }, [] as { id: number; titre: string; heure: string; reseau: string }[]),
      prudent("repris", async () => (await storage.getReprisesNonVues(userId, new Date(maintenant.getTime() - 36 * HEURE))).length, 0),
    ]);
    res.json({
      actif: true,
      cartes: c?.cartes ?? [], catalogue: c?.catalogue ?? [], favoris: c?.favoris ?? [], choix: c?.choix ?? null,
      lignes, publications, repris,
    });
  });
}
