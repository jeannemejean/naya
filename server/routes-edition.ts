// L'édito (spec 2026-12-23-edition-du-matin) : lire l'édition d'un jour, écarter ou reprendre un
// sujet, régler ses magazines. Hors EDITION_USERS : 404. Rien ici ne lance d'IA ni ne publie.
import type { Express } from "express";
import type { Edition, EditionReglages, ReelEdito, SujetEdition } from "@shared/schema";
import type { EditionVue, Magazine } from "@shared/edition";
import { isAuthenticated } from "./auth";
import { AdresseRefusee, telechargerTexte } from "./services/edition/adresse-sure";
import { activerMagazine, adresseSaisie, ajouterMagazine, dejaPresent, ecarter, MAGAZINES_MAX, reconnaitre, reprendre, vueEdition } from "./services/edition/ecran";
import { editionActivePour, reelsActifsPour, reelsEnDirect } from "./services/edition/interrupteur";
import { minuteParis } from "./services/edition/reels/horaires";
import { FIN_TEXTES_MIN } from "./services/edition/reels/passage";
import { vueReels } from "./services/edition/reels/vue";
import type { changerMagazines, changerSujets } from "./services/edition/stockage";
import type { TopInstagram } from "./services/metricool/envoi/musique";
import { couper, sansCasse } from "./services/edition/texte-sain";
import { parisTodayString } from "./utils/timezone";

export interface DepsRoutesEdition {
  actif(userId: string): boolean;
  reglages(userId: string): Promise<EditionReglages | null>;
  edition(userId: string, projectId: number, jour: string): Promise<Edition | null>;
  sujets(editionId: number): Promise<SujetEdition[]>;
  precedents(userId: string, projectId: number): Promise<string[]>;
  changerSujets: typeof changerSujets;
  changerMagazines: typeof changerMagazines;
  telecharger(url: string): Promise<string>;
  /** Les Reels du matin (EDITO_REELS_USERS) : ce que l'écran en montre. Null : pas allumés pour elle. */
  reels(userId: string): DepsVueReels | null;
  now(): Date;
}
export interface DepsVueReels {
  deSujets(sujetIds: number[]): Promise<ReelEdito[]>;
  /** Tous ceux qui attendent encore, ou ne sont pas encore partis, avec leur sujet. */
  ouverts(): Promise<{ r: ReelEdito; s: SujetEdition }[]>;
  videos(mediaIds: number[]): Promise<Map<number, string>>;
  /** Les heures déjà prises sur l'Instagram du projet. */
  occupees(projectId: number): Promise<Date[]>;
  top(): Promise<TopInstagram>;
  recentes(projectId: number): Promise<Set<string>>;
  direct: boolean;
}

const stockage = () => import("./services/edition/stockage");
export const depsRoutesEdition: DepsRoutesEdition = {
  actif: (u) => editionActivePour(u),
  reglages: async (u) => (await stockage()).reglagesDe(u),
  edition: async (u, p, j) => (await stockage()).editionDuJour(u, p, j),
  sujets: async (e) => (await stockage()).sujetsDe(e),
  precedents: async (u, p) => (await stockage()).joursPrecedents(u, p),
  changerSujets: async (...a) => (await stockage()).changerSujets(...a),
  changerMagazines: async (...a) => (await stockage()).changerMagazines(...a),
  telecharger: (url) => telechargerTexte(url),
  reels: (u) => (reelsActifsPour(u) ? depsVueReels(u) : null),
  now: () => new Date(),
};

const depsVueReels = (u: string): DepsVueReels => {
  const reels = () => import("./services/edition/reels/stockage");
  return {
    deSujets: async (ids) => (await reels()).reelsDeSujets(u, ids), ouverts: async () => (await reels()).reelsOuverts(u),
    videos: async (ids) => (await reels()).urlsMedias(ids), occupees: async (p) => (await reels()).heuresPrises(u, p, new Date()),
    top: async () => (await import("./services/metricool/envoi/musique-deps")).topDuJour(),
    recentes: async (p) => (await import("./services/metricool/envoi/deps")).depsEnvoi.musiquesRecentes(u, p, new Date(Date.now() - 30 * 86_400_000)),
    direct: reelsEnDirect(),
  };
};

const SANS_TOP: TopInstagram = { jour: null, morceaux: [] };
/** La musique n'est qu'une proposition : elle ne retarde pas la page. */
const vite = <T>(p: Promise<T>, sinon: T, ms = 1500): Promise<T> =>
  Promise.race([p.catch(() => sinon), new Promise<T>((r) => setTimeout(() => r(sinon), ms).unref?.())]);

const id = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n <= 2_147_483_647 ? n : null; };
const jourValide = (j: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(j) && !Number.isNaN(Date.parse(`${j}T00:00:00Z`)) && new Date(`${j}T00:00:00Z`).toISOString().startsWith(j);

async function lireReels(deps: DepsRoutesEdition, userId: string, reglages: EditionReglages, jour: string, sujets: SujetEdition[], maintenant: Date) {
  const d = deps.reels(userId);
  if (!d) return null;
  const [reels, avant, occupees, top, recentes] = await Promise.all([
    d.deSujets(sujets.map((s) => s.id)), d.ouverts(), d.occupees(reglages.projectId).catch(() => []), vite(d.top(), SANS_TOP), vite(d.recentes(reglages.projectId), new Set<string>()),
  ]);
  const videos = await d.videos([...reels, ...avant.map((x) => x.r)].flatMap((r) => r.mediaId ?? []));
  return vueReels({ jour, maintenant, jours: reglages.jours, sujets, reels, avant, videos, occupees, top, recentes, direct: d.direct });
}

/** L'édition d'un jour telle que l'écran la montre : la page L'édito et la liste « À valider » du téléphone. */
export async function lireEdition(deps: DepsRoutesEdition, userId: string, jour: string, maintenant: Date): Promise<EditionVue> {
  const reglages = await deps.reglages(userId);
  const [edition, precedents] = reglages
    ? await Promise.all([deps.edition(userId, reglages.projectId, jour), deps.precedents(userId, reglages.projectId)]) : [null, []];
  const sujets = edition ? await deps.sujets(edition.id) : [];
  return vueEdition({ jour, reglages, edition, sujets, precedents, maintenant, reels: reglages && await lireReels(deps, userId, reglages, jour, sujets, maintenant) });
}

export function registerEditionRoutes(app: Express, deps: DepsRoutesEdition = depsRoutesEdition): void {
  app.get("/api/edition/actif", isAuthenticated, (req: any, res) => { res.json({ actif: deps.actif(req.userId) }); });
  app.use("/api/edition", isAuthenticated, (req: any, res, next) => {
    if (!deps.actif(req.userId)) return res.status(404).json({ message: "not_found" });
    next();
  });
  const prudent = (f: (req: any, res: any) => Promise<unknown>) => async (req: any, res: any) => {
    try { await f(req, res); } catch (e: any) { console.error("[edition]", e?.message ?? e); if (!res.headersSent) res.status(500).json({ message: "edition_failed" }); }
  };
  const repondre = (res: any, r: "introuvable" | "refuse" | "fait") =>
    r === "fait" ? res.json({ ok: true }) : res.status(r === "introuvable" ? 404 : 409).json({ ok: false, erreur: r });

  app.get("/api/edition", prudent(async (req, res) => {
    const maintenant = deps.now();
    const jour = req.query.jour === undefined ? parisTodayString(maintenant) : String(req.query.jour);
    if (!jourValide(jour)) return res.status(400).json({ message: "jour_invalide" });
    res.json(await lireEdition(deps, req.userId, jour, maintenant));
  }));

  app.post("/api/edition/sujets/:id/ecarter", prudent(async (req, res) => {
    const n = id(req.params.id);
    if (!n) return res.status(404).json({ message: "not_found" });
    const raison = typeof req.body?.raison === "string" ? sansCasse(couper(req.body.raison.trim(), 500)) || null : null;
    // Avec les Reels, un remplaçant ne monte que s'il est encore temps d'en faire une vidéo.
    const maintenant = deps.now(), tot = minuteParis(maintenant) < FIN_TEXTES_MIN, jour = parisTodayString(maintenant);
    const avecReels = !!deps.reels(req.userId);
    repondre(res, await deps.changerSujets(req.userId, n, (l) => ecarter(l, n, raison, !avecReels || (tot && l[0]?.jour === jour))));
  }));
  app.post("/api/edition/sujets/:id/reprendre", prudent(async (req, res) => {
    const n = id(req.params.id);
    if (!n) return res.status(404).json({ message: "not_found" });
    const ouverts = await deps.reels(req.userId)?.ouverts() ?? [];
    const pris = new Set(ouverts.filter(({ r }) => r.etat === "en_montage" || r.mediaId).map(({ s }) => s.id));
    repondre(res, await deps.changerSujets(req.userId, n, (l) => reprendre(l, n, pris)));
  }));

  app.post("/api/edition/magazines", prudent(async (req, res) => {
    const url = typeof req.body?.url === "string" ? adresseSaisie(req.body.url.slice(0, 500)) : null;
    if (!url) return res.status(400).json({ ok: false, erreur: "adresse" });
    const r = await deps.reglages(req.userId);
    if (!r) return res.status(404).json({ ok: false, erreur: "introuvable" });
    if (dejaPresent(r.sources, url)) return res.status(409).json({ ok: false, erreur: "deja" });
    if (r.sources.length >= MAGAZINES_MAX) return res.status(409).json({ ok: false, erreur: "pleine" });
    let lu: Awaited<ReturnType<typeof reconnaitre>>;
    try {
      lu = await reconnaitre(url, deps.telecharger);
    } catch (e: any) {
      if (e instanceof AdresseRefusee) return res.status(400).json({ ok: false, erreur: "adresse" });
      console.warn("[edition] magazine non lu :", e?.message ?? e);
      return res.status(422).json({ ok: false, erreur: "illisible" });
    }
    if (!lu) return res.status(422).json({ ok: false, erreur: "illisible" });
    const nom = (typeof req.body?.nom === "string" ? couper(req.body.nom.replace(/\s+/g, " ").trim(), 80) : "")
      || (lu.type === "instagram" ? `@${new URL(lu.url).pathname.split("/")[1]}` : new URL(url).hostname.replace(/^www\./, ""));
    const magazine: Magazine = { nom, ...lu, actif: true };
    const fait = await deps.changerMagazines(req.userId, (l) => ajouterMagazine(l, magazine));
    return fait === "refuse" ? res.status(409).json({ ok: false, erreur: "deja" }) : repondre(res, fait);
  }));
  app.patch("/api/edition/magazines", prudent(async (req, res) => {
    const { url, actif } = req.body ?? {};
    if (typeof url !== "string" || typeof actif !== "boolean") return res.status(400).json({ ok: false, erreur: "adresse" });
    const fait = await deps.changerMagazines(req.userId, (l) => activerMagazine(l, url, actif));
    repondre(res, fait === "refuse" ? "introuvable" : fait);
  }));
}
