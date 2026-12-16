// Atelier v2, « Ce qui marche » (spec 2026-12-06-atelier-board, objectif 4) : les constats chiffrés
// par projet, « Je retiens ça pour la suite ? » (une règle proposée, validée par l'utilisatrice) et
// « Pas maintenant » (masqué 30 jours). Le texte d'une règle est toujours recalculé ici, jamais reçu.
// Un constat dont la règle est déjà retenue n'est plus proposé, et un « Oui » dessus se conclut
// ({ deja: true }) au lieu d'échouer (constaté le 16 déc. 2026 : la carte revenait chaque jour).
import type { Express } from "express";
import type { PropositionVue } from "@shared/agent";
import { isAuthenticated } from "./auth";
import { etatCeQuiMarche, type Constat, type EtatCeQuiMarche, type OptionsConstats, type PostNaya, type StatType } from "./services/atelier/ce-qui-marche";
import { atelierV2ActifPour } from "./services/fil/interrupteur";

/** Une règle de contenu, vue d'ici : son texte et d'où elle vient (« constat:<clé> » si retenue ici). */
export type RegleRetenue = { texte: string; sourceRef: string | null };

export interface DepsCeQuiMarche {
  actif(userId: string): boolean;
  projets(userId: string): Promise<{ id: number; nom: string }[]>;
  stats(userId: string, projectId: number): Promise<StatType[] | "illisible" | "non_connecte">;
  /** Posts de Naya du projet sur 30 jours (publiés ou prévus), pour le rapprochement. */
  postsNaya(userId: string, projectId: number): Promise<PostNaya[]>;
  masques(userId: string): Promise<Record<string, string>>;
  masquer(userId: string, cle: string, jusqua: string): Promise<void>;
  /** Règles actives du projet, celles de toutes les marques comprises. */
  reglesRetenues(userId: string, projectId: number): Promise<RegleRetenue[]>;
  /** La règle déjà proposée pour ce constat et pas encore répondue. */
  propositionEnAttente(userId: string, projectId: number, estLaMeme: (r: RegleRetenue) => boolean): Promise<PropositionVue | null>;
  proposerRegle(userId: string, args: { projetId: number; texte: string; sens: "suivre" | "eviter"; sourceRef: string }): Promise<PropositionVue | { erreur: string }>;
  aujourdhui(): string;
}

const JOUR = 86400000;
const plus = (j: string, n: number) => new Date(Date.parse(j + "T00:00:00Z") + n * JOUR).toISOString().slice(0, 10);
const pct = (x: number) => `${(Math.round(x * 1000) / 10).toLocaleString("fr-FR")} %`;
const FORMATS: Record<string, string> = { reel: "reels", carrousel: "carrousels", image: "images", texte: "posts texte", story: "stories", post: "posts" };
const RESEAUX: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", linkedin: "LinkedIn" };

function libelle(c: Constat): string {
  const v = c.groupe.valeur;
  switch (c.groupe.dimension) {
    case "format": return FORMATS[v] ?? v;
    case "pilier": return `posts du pilier « ${v} »`;
    case "reseau": return `posts sur ${RESEAUX[v] ?? v}`;
    case "essai": return "posts de cet essai";
  }
}

/** Ce que le constat demande, sans ses chiffres (ils changent chaque jour) : « Faire plus de reels ». */
const consigneDuConstat = (c: Constat) => `Faire ${c.sens === "suivre" ? "plus" : "moins"} de ${libelle(c)}`;

/** La règle proposée quand l'utilisatrice retient un constat (gabarit fixe, en français). */
export function texteDuConstat(c: Constat): string {
  return `${consigneDuConstat(c)} : ${pct(c.engagement)} d'engagement contre ${pct(c.moyenne)} en moyenne.`;
}

const refDuConstat = (c: Constat) => `constat:${c.cle}`;
const cleTexte = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().replace(/[\s.!?…;:,]+$/, "");

/**
 * Cette règle vient de ce constat : même référence (même si l'utilisatrice a réécrit le texte), ou
 * même consigne, quels que soient les chiffres. Deux essais portent la même consigne : pour eux,
 * seule la référence compte.
 */
const vientDuConstat = (c: Constat) => {
  const consigne = cleTexte(consigneDuConstat(c));
  return (r: RegleRetenue): boolean => {
    if (r.sourceRef === refDuConstat(c)) return true;
    if (c.groupe.dimension === "essai") return false;
    const texte = cleTexte(r.texte);
    return texte === consigne || texte.startsWith(`${consigne} : `);
  };
};

export const constatRetenu = (c: Constat, regles: RegleRetenue[]): boolean => regles.some(vientDuConstat(c));

export type BlocCeQuiMarche = { projectId: number; nom: string; etat: EtatCeQuiMarche; linkedin: boolean };

/** Les constats masqués d'un projet (clés rangées « projet:dimension:valeur:sens »). */
const masquesDu = (masques: Record<string, string>, projectId: number) => Object.fromEntries(
  Object.entries(masques).filter(([k]) => k.startsWith(`${projectId}:`)).map(([k, v]) => [k.slice(String(projectId).length + 1), v]),
);

async function bloc(
  deps: DepsCeQuiMarche, userId: string, p: { id: number; nom: string }, masques: Record<string, string>, options: OptionsConstats = {},
): Promise<BlocCeQuiMarche> {
  const [stats, posts] = await Promise.all([
    deps.stats(userId, p.id).catch(() => "illisible" as const),
    deps.postsNaya(userId, p.id).catch(() => [] as PostNaya[]),
  ]);
  return {
    projectId: p.id, nom: p.nom,
    etat: etatCeQuiMarche(stats, posts, masquesDu(masques, p.id), deps.aujourdhui(), options),
    linkedin: posts.some((x) => x.platform.toLowerCase() === "linkedin"),
  };
}

export const depsCeQuiMarche: DepsCeQuiMarche = {
  actif: (u) => atelierV2ActifPour(u),
  projets: async (u) => (await (await import("./storage")).storage.getProjects(u)).map((p: any) => ({ id: p.id, nom: p.name })),
  stats: async (u, p) => (await import("./services/metricool/releve")).statsDuProjet(u, p),
  postsNaya: async (u, p) => (await import("./services/atelier/ce-qui-marche-deps")).postsNaya(u, p),
  masques: async (u) => (await import("./services/atelier/ce-qui-marche-deps")).masques(u),
  masquer: async (u, c, j) => (await import("./services/atelier/ce-qui-marche-deps")).masquer(u, c, j),
  reglesRetenues: async (u, p) => (await import("./services/atelier/ce-qui-marche-deps")).reglesRetenues(u, p),
  propositionEnAttente: async (u, p, f) => (await import("./services/atelier/ce-qui-marche-deps")).propositionEnAttente(u, p, f),
  proposerRegle: async (u, args) => (await import("./services/agent/propositions")).proposerHorsConversation(u, "retenir_regle", args, new Date()),
  aujourdhui: () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()),
};

export function registerCeQuiMarcheRoutes(app: Express, deps: DepsCeQuiMarche = depsCeQuiMarche): void {
  const garde = (req: any, res: any, next: any) => (deps.actif(req.userId) ? next() : res.status(403).json({ message: "inactif" }));
  const prudent = (f: (req: any, res: any) => Promise<unknown>) => async (req: any, res: any) => {
    try { await f(req, res); } catch (e: any) { console.error("[ce-qui-marche]", e?.message ?? e); if (!res.headersSent) res.status(500).json({ message: "ce_qui_marche_failed" }); }
  };

  // Règles illisibles : on montre les constats quand même (un « Oui » de trop se conclut tout seul).
  const regles = (userId: string, projectId: number) => deps.reglesRetenues(userId, projectId).catch((e: any) => {
    console.error("[ce-qui-marche] règles :", e?.message ?? e);
    return [] as RegleRetenue[];
  });

  app.get("/api/atelier-v2/ce-qui-marche", isAuthenticated, garde, prudent(async (req, res) => {
    const projets = await deps.projets(req.userId);
    const demande = String(req.query.projet ?? "tout");
    const retenus = demande === "tout" ? projets : projets.filter((p) => String(p.id) === demande);
    if (demande !== "tout" && retenus.length === 0) return res.status(404).json({ message: "not_found" });
    const masques = await deps.masques(req.userId);
    const blocs = await Promise.all(retenus.map(async (p) => {
      const retenues = await regles(req.userId, p.id);
      return bloc(deps, req.userId, p, masques, { dejaRetenu: (c) => constatRetenu(c, retenues) });
    }));
    // « Tout » : seulement les projets dont on peut dire quelque chose (lisibles, ou qui publient).
    res.json({ blocs: demande === "tout" ? blocs.filter((b) => b.etat.statut !== "non_connecte" || b.linkedin) : blocs });
  }));

  app.post("/api/atelier-v2/constats/retenir", isAuthenticated, garde, prudent(async (req, res) => {
    const projetId = Number(req.body?.projetId);
    const cle = typeof req.body?.cle === "string" ? req.body.cle : "";
    const p = (await deps.projets(req.userId)).find((x) => x.id === projetId);
    if (!p || !cle) return res.status(404).json({ message: "not_found" });
    const b = await bloc(deps, req.userId, p, {}, { sansPlafond: true });
    const c = b.etat.statut === "ok" ? b.etat.constats.find((x) => x.cle === cle) : undefined;
    if (!c) return res.status(404).json({ message: "constat_introuvable" });
    if (constatRetenu(c, await regles(req.userId, projetId))) return res.json({ deja: true });
    const attente = await deps.propositionEnAttente(req.userId, projetId, vientDuConstat(c));
    if (attente) return res.json(attente);
    const r = await deps.proposerRegle(req.userId, { projetId, texte: texteDuConstat(c), sens: c.sens, sourceRef: refDuConstat(c) });
    if ("erreur" in r) {
      // La même consigne avec d'autres mots : elle a dit oui et c'est déjà fait. On range le constat
      // (un an si la règle est retenue, 30 jours si une règle jumelle attend encore sa réponse).
      const jours = r.erreur === "deja_retenue" ? 365 : r.erreur === "deja_proposee" ? 30 : null;
      if (jours == null) return res.status(409).json({ message: r.erreur });
      await deps.masquer(req.userId, `${projetId}:${c.cle}`, plus(deps.aujourdhui(), jours));
      return res.json({ deja: true });
    }
    res.json(r);
  }));

  app.post("/api/atelier-v2/constats/masquer", isAuthenticated, garde, prudent(async (req, res) => {
    const cle = typeof req.body?.cle === "string" && req.body.cle.length <= 100 ? req.body.cle : "";
    const projetId = Number(req.body?.projetId);
    if (!cle) return res.status(400).json({ message: "cle" });
    if (!(await deps.projets(req.userId)).some((p) => p.id === projetId)) return res.status(404).json({ message: "not_found" });
    // Masqué pour ce projet seulement : le même constat reste visible ailleurs.
    await deps.masquer(req.userId, `${projetId}:${cle}`, plus(deps.aujourdhui(), 30));
    res.json({ ok: true });
  }));
}
