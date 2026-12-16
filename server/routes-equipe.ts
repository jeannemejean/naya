// L'équipe de chefs de projet (16 déc. 2026) : ses réponses, rangées là où Naya s'en sert.
// Trois gestes : répondre à la question d'une tâche faite, répondre à la question du jour, la remettre à
// plus tard. Et une lecture : ce que les tâches précédentes ont déjà donné.
import type { Express } from "express";
import { z } from "zod";
import { CLES_INFORMATION, REPONSE_MAX } from "@shared/equipe";
import { isAuthenticated } from "./auth";
import { aujourdhuiParis } from "./services/repack-from";
import { MASQUE_DU_JOUR, cleMasque } from "./services/equipe/informations";
import { rangerReponse } from "./services/equipe/reponses";
import { depsReponses } from "./services/equipe/reponses-deps";
import { rangerResultat } from "./services/equipe/resultats";
import { depsResultats, endormir, relaisDe } from "./services/equipe/resultats-deps";

/** Une question remise à plus tard ne revient pas avant trois semaines. */
const SOMMEIL_JOURS = 21;
const plusJours = (jour: string, n: number) => new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const Question = z.object({
  projetId: z.number().int().positive(), cle: z.enum(CLES_INFORMATION), objectifId: z.number().int().positive().nullable().default(null),
});
const Texte = z.string().trim().min(1).max(REPONSE_MAX);
const idDe = (v: string) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };

export function registerEquipeRoutes(app: Express) {
  app.post("/api/tasks/:id/resultat", isAuthenticated, async (req: any, res) => {
    const id = idDe(req.params.id);
    const texte = Texte.safeParse(req.body?.texte);
    if (!id || !texte.success) return res.status(400).json({ message: "reponse_invalide" });
    try {
      const r = await rangerResultat(depsResultats, { userId: req.userId, tacheId: id, texte: texte.data });
      if ("erreur" in r) return res.status(r.erreur === "introuvable" ? 404 : 400).json({ message: r.erreur });
      res.json(r);
    } catch (e: any) {
      console.error("[equipe] résultat :", e?.message ?? e);
      res.status(500).json({ message: "resultat_failed" });
    }
  });

  app.get("/api/tasks/:id/relais", isAuthenticated, async (req: any, res) => {
    const id = idDe(req.params.id);
    if (!id) return res.status(400).json({ message: "id invalide" });
    try { res.json(await relaisDe(req.userId, id)); } catch (e: any) {
      console.error("[equipe] relais :", e?.message ?? e);
      res.status(500).json({ message: "relais_failed" });
    }
  });

  app.post("/api/equipe/reponse", isAuthenticated, async (req: any, res) => {
    const q = Question.safeParse(req.body);
    const texte = Texte.safeParse(req.body?.texte);
    if (!q.success || !texte.success) return res.status(400).json({ message: "reponse_invalide" });
    try {
      const r = await rangerReponse(depsReponses, { userId: req.userId, ...q.data, texte: texte.data });
      if ("erreur" in r) return res.status(r.erreur.endsWith("introuvable") ? 404 : 400).json({ message: r.erreur });
      const jour = aujourdhuiParis(new Date());
      // Sa réponse est gardée : si la mise en sommeil échoue, elle verra juste une question de plus.
      await endormir(req.userId, jour, { [MASQUE_DU_JOUR]: plusJours(jour, 1) }).catch((e: any) => console.error("[equipe] sommeil :", e?.message ?? e));
      res.json({ ok: true });
    } catch (e: any) {
      console.error("[equipe] réponse :", e?.message ?? e);
      res.status(500).json({ message: "reponse_failed" });
    }
  });

  app.post("/api/equipe/plus-tard", isAuthenticated, async (req: any, res) => {
    const q = Question.safeParse(req.body);
    if (!q.success) return res.status(400).json({ message: "question_invalide" });
    try {
      const jour = aujourdhuiParis(new Date());
      await endormir(req.userId, jour, {
        [cleMasque(q.data.projetId, q.data.cle, q.data.objectifId)]: plusJours(jour, SOMMEIL_JOURS), [MASQUE_DU_JOUR]: plusJours(jour, 1),
      });
      res.json({ ok: true });
    } catch (e: any) {
      console.error("[equipe] plus tard :", e?.message ?? e);
      res.status(500).json({ message: "plus_tard_failed" });
    }
  });
}
