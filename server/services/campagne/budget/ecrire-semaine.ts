/**
 * Écrire une semaine de campagnes dans le budget de production (spec 2026-12-04, objectifs 1-4).
 * Pour chaque projet qui a un budget : les sources déjà prévues cette semaine (tout circuit
 * confondu) sont décomptées, puis les pièces du fil de ses campagnes sont choisies par priorité,
 * chacune avec ses déclinaisons. Idempotent : une pièce écrite porte `materialisee`, et une
 * source posée remplit le budget.
 */
import { choisirPieces, lundiDe, plafondDeLaSemaine, sourcesDeLaSemaine, type Budget } from "./budget";
import {
  canauxDeCampagne, candidatesDeLaSemaine, declinaisons, piecesInstagramDm, semaineDeCampagne,
  type PieceCandidate, type PiecePlan,
} from "./pieces";

export type CampagneSemaine = {
  id: number; projectId: number; startDate: string; endDate: string | null;
  channels: unknown; contentPlan: PiecePlan[]; phases: unknown;
};
export type PieceAPlacer = PiecePlan & { declineDe?: number };

export interface DepsSemaine {
  projetsAvecBudget(userId: string): Promise<{ id: number; budget: Budget }[]>;
  campagnesActives(userId: string, projectId: number): Promise<CampagneSemaine[]>;
  postsDeLaSemaine(userId: string, projectId: number, lundi: string): Promise<{ scheduledFor: Date | string | null; sourceId: number | null; platform: string | null }[]>;
  objectifPrioritaire(userId: string, projectId: number): Promise<{ campaignIds: number[] }>;
  placer(userId: string, campaign: CampagneSemaine, plan: PieceAPlacer[], lundi: string, apartirDe: string): Promise<{ ids: number[] }>;
  marquerMaterialisees(campaignId: number, index: number[], lundi: string): Promise<void>;
}

const JOUR = 86400000;
const plus = (j: string, n: number) => new Date(Date.parse(j + "T00:00:00Z") + n * JOUR).toISOString().slice(0, 10);

/** Du jeudi au dimanche, la semaine suivante est à écrire ; sinon rien. */
export function lundiAEcrire(aujourdhui: string): string | null {
  const iso = (new Date(aujourdhui + "T12:00:00Z").getUTCDay() + 6) % 7; // 0 = lundi
  return iso >= 3 ? plus(lundiDe(aujourdhui), 7) : null;
}

export async function ecrireSemaine(
  userId: string, lundi: string, aujourdhui: string, deps: DepsSemaine,
): Promise<{ sources: number; declinaisons: number }> {
  const bilan = { sources: 0, declinaisons: 0 };
  const apartirDe = plus(aujourdhui, 1);
  for (const projet of await deps.projetsAvecBudget(userId)) {
    const campagnes = (await deps.campagnesActives(userId, projet.id))
      .filter((c) => semaineDeCampagne(c.startDate, lundi) >= 1 && (!c.endDate || c.endDate >= lundi));
    if (campagnes.length === 0) continue;
    const enLancement = campagnes.some((c) => [1, 2].includes(semaineDeCampagne(c.startDate, lundi)));
    const plafond = plafondDeLaSemaine(projet.budget, { enLancement, essaiEnCours: false });
    const deja = sourcesDeLaSemaine(await deps.postsDeLaSemaine(userId, projet.id, lundi), lundi);
    const prioritaires = new Set((await deps.objectifPrioritaire(userId, projet.id)).campaignIds);

    const candidates: PieceCandidate[] = campagnes.flatMap((c) =>
      candidatesDeLaSemaine(c, lundi, prioritaires.has(c.id) ? "prioritaire" : "campagne"));
    const choisies = choisirPieces(candidates, plafond - deja);

    for (const c of campagnes) {
      const plan: PieceAPlacer[] = [];
      const ecrites: number[] = [];
      const sources = choisies.filter((x) => x.campaignId === c.id);
      const canaux = canauxDeCampagne(c);
      const declinees: PieceAPlacer[] = [];
      for (const s of sources) {
        const at = plan.length;
        plan.push(s.piece);
        ecrites.push(s.index);
        for (const d of declinaisons(s.piece, canaux)) declinees.push({ ...d, declineDe: at });
      }
      // Sources d'abord : elles prennent les premiers jours, leurs déclinaisons suivent.
      plan.push(...declinees);
      for (const dm of piecesInstagramDm(c, semaineDeCampagne(c.startDate, lundi))) {
        plan.push(dm.piece);
        ecrites.push(dm.index);
      }
      if (plan.length === 0) continue;
      await deps.placer(userId, c, plan, lundi, apartirDe);
      await deps.marquerMaterialisees(c.id, ecrites, lundi);
      bilan.sources += sources.length;
      bilan.declinaisons += declinees.length;
    }
  }
  return bilan;
}

const TYPES_CLIENTS = ["lead_generation", "conversion", "sales", "vente", "acquisition"];

/**
 * PURE. Les campagnes qui servent l'objectif prioritaire : seulement si le projet a un plan
 * validé (plans_objectif), celles qui visent des clients (type, ou prospection liée).
 */
export function campagnesPrioritaires(
  campagnes: { id: number; campaignType: string | null; linkedProspectionCampaignId: number | null }[],
  aUnPlanValide: boolean,
): number[] {
  if (!aUnPlanValide) return [];
  return campagnes
    .filter((c) => TYPES_CLIENTS.includes((c.campaignType ?? "").toLowerCase()) || c.linkedProspectionCampaignId != null)
    .map((c) => c.id);
}
