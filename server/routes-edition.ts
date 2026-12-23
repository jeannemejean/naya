// L'édito (spec 2026-12-23-edition-du-matin) : lire l'édition d'un jour, écarter ou reprendre un
// sujet, régler ses magazines. Hors EDITION_USERS : 404. Rien ici ne lance d'IA ni ne publie.
import type { Express } from "express";
import type { Edition, EditionReglages, SujetEdition } from "@shared/schema";
import type { Magazine } from "@shared/edition";
import { isAuthenticated } from "./auth";
import { AdresseRefusee, telechargerTexte } from "./services/edition/adresse-sure";
import { activerMagazine, adresseSaisie, ajouterMagazine, dejaPresent, ecarter, MAGAZINES_MAX, reconnaitre, reprendre, vueEdition } from "./services/edition/ecran";
import { editionActivePour } from "./services/edition/interrupteur";
import type { changerMagazines, changerSujets } from "./services/edition/stockage";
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
  now(): Date;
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
  now: () => new Date(),
};

const id = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n <= 2_147_483_647 ? n : null; };
const jourValide = (j: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(j) && !Number.isNaN(Date.parse(`${j}T00:00:00Z`)) && new Date(`${j}T00:00:00Z`).toISOString().startsWith(j);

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
    const reglages = await deps.reglages(req.userId);
    const [edition, precedents] = reglages
      ? await Promise.all([deps.edition(req.userId, reglages.projectId, jour), deps.precedents(req.userId, reglages.projectId)]) : [null, []];
    res.json(vueEdition({ jour, reglages, edition, sujets: edition ? await deps.sujets(edition.id) : [], precedents, maintenant }));
  }));

  app.post("/api/edition/sujets/:id/ecarter", prudent(async (req, res) => {
    const n = id(req.params.id);
    if (!n) return res.status(404).json({ message: "not_found" });
    const raison = typeof req.body?.raison === "string" ? sansCasse(couper(req.body.raison.trim(), 500)) || null : null;
    repondre(res, await deps.changerSujets(req.userId, n, (l) => ecarter(l, n, raison)));
  }));
  app.post("/api/edition/sujets/:id/reprendre", prudent(async (req, res) => {
    const n = id(req.params.id);
    if (!n) return res.status(404).json({ message: "not_found" });
    repondre(res, await deps.changerSujets(req.userId, n, (l) => reprendre(l, n)));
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
