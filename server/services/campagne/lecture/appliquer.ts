/**
 * Lot 2 des campagnes (spec 2026-12-09) : appliquer au fil les retouches proposées par l'IA. PUR.
 * Seules les pièces non écrites de la semaine bougent ; le nombre, le réseau, l'étape et la langue
 * restent. « Avancer » échange les semaines avec une pièce plus tardive de la même étape et du même
 * réseau : rien ne se perd. Toute proposition invalide laisse la pièce d'origine.
 */
import type { DecisionPiece } from "@shared/lecture-campagne";
import { numeroSemainePiece, raisonCourte, type PiecePlan } from "../budget/pieces";

export type RetouchePiece = {
  index: number; decision: "garder" | DecisionPiece;
  angle?: string; format?: string; copyDirections?: string; forme?: string; avancer?: number; pourquoi?: string;
};
export type ReponseRelecture = { lecture: string; pieces: RetouchePiece[] };
export type Changement = { angle: string; decision: DecisionPiece; pourquoi: string };

const estDm = (p: string) => /dm/i.test(p);
const memeReseau = (a: PiecePlan, b: PiecePlan) => a.platform.trim().toLowerCase() === b.platform.trim().toLowerCase();
const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Index des pièces non écrites (hors messages privés) de la semaine `semaine` du fil. */
export function indexDeLaSemaine(plan: PiecePlan[], semaine: number): number[] {
  return plan.flatMap((p, i) => (numeroSemainePiece(p) === semaine && !p.materialisee && !estDm(p.platform) ? [i] : []));
}

/** Index des pièces non écrites plus tardives, de la même étape et du même réseau que la pièce `index`. */
export function piecesPlusTard(plan: PiecePlan[], semaine: number, index: number): number[] {
  const ref = plan[index];
  if (!ref) return [];
  return plan.flatMap((p, i) =>
    numeroSemainePiece(p) > semaine && !p.materialisee && p.phase === ref.phase && memeReseau(p, ref) ? [i] : []);
}

export function appliquerRelecture(
  planInitial: PiecePlan[], semaine: number, reponse: ReponseRelecture, opts: { formes: string[]; formats: string[] },
): { plan: PiecePlan[]; changements: Changement[] } {
  const plan = planInitial.map((p) => ({ ...p }));
  const semaineIdx = new Set(indexDeLaSemaine(planInitial, semaine));
  const traitees = new Set<number>();
  const avancees = new Set<number>();
  const changements: Changement[] = [];
  const formats = new Map(opts.formats.map((f) => [f.toLowerCase(), f]));

  for (const r of reponse.pieces ?? []) {
    const i = r?.index;
    if (typeof i !== "number" || !semaineIdx.has(i) || traitees.has(i)) continue;
    const pourquoi = raisonCourte(r.pourquoi);
    if (r.decision === "garder" || !pourquoi) continue;

    if (r.decision === "adapter") {
      const avant = plan[i];
      const format = formats.get(texte(r.format).toLowerCase()) ?? avant.format;
      const forme = texte(r.forme).toLowerCase();
      const apres: PiecePlan = {
        ...avant,
        angle: texte(r.angle) || avant.angle,
        format,
        copyDirections: texte(r.copyDirections) || avant.copyDirections,
        ...(forme && opts.formes.includes(forme) ? { forme } : {}),
      };
      if (apres.angle === avant.angle && apres.format === avant.format && apres.copyDirections === avant.copyDirections && apres.forme === avant.forme) continue;
      plan[i] = { ...apres, raison: pourquoi };
      traitees.add(i);
      changements.push({ angle: apres.angle, decision: "adapter", pourquoi });
      continue;
    }

    if (r.decision === "avancer") {
      const j = r.avancer;
      if (typeof j !== "number" || avancees.has(j) || !piecesPlusTard(planInitial, semaine, i).includes(j)) continue;
      const semaineI = plan[i].week, semaineJ = plan[j].week;
      plan[j] = { ...plan[j], week: semaineI, raison: pourquoi };
      plan[i] = { ...plan[i], week: semaineJ };
      traitees.add(i); avancees.add(j);
      changements.push({ angle: plan[j].angle, decision: "avancer", pourquoi });
    }
  }
  return { plan, changements };
}
