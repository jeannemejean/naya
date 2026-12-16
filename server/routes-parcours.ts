// Le parcours d'une période, d'un projet ou d'une campagne (spec 2026-12-16). Lecture seule.
// Ouvert avec le fil (FIL_CONDUCTEUR_USERS) ; sinon { actif: false } et les écrans ne changent pas.
import type { Express } from "express";
import { lundiDe, plusJours } from "@shared/atelier";
import type { ReponseParcours } from "@shared/parcours";
import { isAuthenticated } from "./auth";
import { filActifPour } from "./services/fil/interrupteur";
import type { DemandeParcours } from "./services/parcours/charger";
import { parisTodayString } from "./utils/timezone";

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
/** Un projet se regarde sur quelques semaines ; au-delà, la lecture ne sert plus à personne. */
const JOURS_MAX = 120;
const valide = (j: unknown): j is string => typeof j === "string" && JOUR.test(j) && !Number.isNaN(Date.parse(`${j}T00:00:00Z`));
const idOuNull = (v: unknown): number | null | undefined => {
  if (v === undefined) return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

export function registerParcoursRoutes(
  app: Express,
  charger: (userId: string, d: DemandeParcours, aujourdhui: string, maintenant: Date) => Promise<ReponseParcours> = async (userId, d, aujourdhui, maintenant) => {
    const [{ chargerParcours }, { depsParcours }] = await Promise.all([import("./services/parcours/charger"), import("./services/parcours/charger-deps")]);
    return chargerParcours(userId, d, aujourdhui, maintenant, depsParcours);
  },
): void {
  app.get("/api/parcours", isAuthenticated, async (req: any, res) => {
    try {
      if (!filActifPour(req.userId)) return res.json({ actif: false });
      const maintenant = new Date();
      const aujourdhui = parisTodayString(maintenant);
      const du = req.query.du ?? lundiDe(aujourdhui);
      const au = req.query.au ?? (valide(du) ? plusJours(du, 6) : null);
      const projectId = idOuNull(req.query.projet);
      const campagneId = idOuNull(req.query.campagne);
      if (!valide(du) || !valide(au) || au < du || plusJours(du, JOURS_MAX) < au || projectId === undefined || campagneId === undefined) {
        return res.status(400).json({ message: "demande_invalide" });
      }
      res.json(await charger(req.userId, { du, au, projectId, campagneId }, aujourdhui, maintenant));
    } catch (e: any) {
      console.error("[parcours] lecture :", e?.message);
      res.status(500).json({ message: "parcours_indisponible" });
    }
  });
}
