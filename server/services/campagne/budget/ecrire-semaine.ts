/**
 * Écrire une semaine de campagnes dans le budget de production (spec 2026-12-04, objectifs 1-4).
 * Pour chaque projet qui a un budget : les sources déjà prévues cette semaine (tout circuit
 * confondu) sont décomptées, puis les pièces du fil de ses campagnes sont choisies par priorité,
 * chacune avec ses déclinaisons. Idempotent : une pièce écrite porte `materialisee`, et une
 * source posée remplit le budget.
 */
import { choisirPieces, lundiDe, plafondDeLaSemaine, sourcesDeLaSemaine, type Budget } from "./budget";
import {
  canauxADecliner, candidatesDeLaSemaine, declinaisons, piecesInstagramDm, semaineDeCampagne,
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
  /** Hors corbeille, sauf demande : « la semaine a-t-elle déjà eu du contenu ? » compte aussi ce qui a été jeté. */
  postsDeLaSemaine(userId: string, projectId: number, lundi: string, avecCorbeille?: boolean): Promise<{ scheduledFor: Date | string | null; sourceId: number | null; platform: string | null }[]>;
  objectifPrioritaire(userId: string, projectId: number): Promise<{ campaignIds: number[] }>;
  /** Titres des posts programmés de la campagne : leurs pièces ont déjà un post (posts créés avant le budget). */
  titresPrevus(userId: string, campaignId: number): Promise<Set<string>>;
  /** `ids` aligné sur `plan` : null pour une pièce qui n'a pas pu être placée (plus de jour libre). */
  placer(userId: string, campaign: CampagneSemaine, plan: PieceAPlacer[], lundi: string, apartirDe: string): Promise<{ ids: (number | null)[] }>;
  marquerMaterialisees(campaignId: number, index: number[], lundi: string): Promise<void>;
  /** Atelier v2 : les essais en cours qui occupent la semaine `lundi` ; `dejaPlace` si leur post existe. */
  essaisDeLaSemaine(userId: string, projectId: number, lundi: string): Promise<EssaiSemaine[]>;
  /** Crée le post « à rédiger » de l'essai au premier jour libre ≥ `apartirDe` ; null si aucun jour. */
  placerEssai(userId: string, projectId: number, essai: EssaiSemaine, lundi: string, apartirDe: string): Promise<number | null>;
}
export type EssaiSemaine = { id: number; titre: string; consigne: string; format: string; reseau: string; pilier: string | null; dejaPlace: boolean };

const JOUR = 86400000;
const plus = (j: string, n: number) => new Date(Date.parse(j + "T00:00:00Z") + n * JOUR).toISOString().slice(0, 10);

/** Du jeudi au dimanche, la semaine suivante est à écrire ; sinon rien. */
export function lundiAEcrire(aujourdhui: string): string | null {
  const iso = (new Date(aujourdhui + "T12:00:00Z").getUTCDay() + 6) % 7; // 0 = lundi
  return iso >= 3 ? plus(lundiDe(aujourdhui), 7) : null;
}

/**
 * Du lundi au mercredi, la semaine en cours peut encore se rattraper : après, il ne reste plus le temps
 * de relire et de produire, ses sujets passent à la semaine suivante (écrite le jeudi).
 */
export function lundiARattraper(aujourdhui: string): string | null {
  const iso = (new Date(aujourdhui + "T12:00:00Z").getUTCDay() + 6) % 7;
  return iso <= 2 ? lundiDe(aujourdhui) : null;
}

/** Les campagnes en cours la semaine qui commence `lundi`. */
export function campagnesDeLaSemaine<C extends { startDate: string; endDate: string | null }>(campagnes: C[], lundi: string): C[] {
  return campagnes.filter((c) => semaineDeCampagne(c.startDate, lundi) >= 1 && (!c.endDate || c.endDate >= lundi));
}

/** PURE. Sources encore possibles cette semaine : le plafond (max pendant un lancement) moins les sources déjà prévues. */
export function placesRestantes(
  budget: Budget, campagnes: { startDate: string; endDate: string | null }[],
  posts: { scheduledFor: Date | string | null; sourceId?: number | null; platform?: string | null }[], lundi: string,
  essaiEnCours = false,
): number {
  const enLancement = campagnesDeLaSemaine(campagnes, lundi).some((c) => [1, 2].includes(semaineDeCampagne(c.startDate, lundi)));
  return Math.max(0, plafondDeLaSemaine(budget, { enLancement, essaiEnCours }) - sourcesDeLaSemaine(posts, lundi));
}

/** La semaine en cours (à partir de demain), et la suivante à partir du jeudi. */
export async function ecrireSemainesCourantes(userId: string, aujourdhui: string, deps: DepsSemaine, o: Pick<OptionsSemaine, "sauf"> = {}): Promise<{ sources: number; declinaisons: number }> {
  const a = await ecrireSemaine(userId, lundiDe(aujourdhui), aujourdhui, deps, o);
  const suivante = lundiAEcrire(aujourdhui);
  if (!suivante) return a;
  const b = await ecrireSemaine(userId, suivante, aujourdhui, deps, o);
  return { sources: a.sources + b.sources, declinaisons: a.declinaisons + b.declinaisons };
}

// Une écriture à la fois par utilisatrice (matin + lancement + Repenser en même temps) : chaque
// appel attend le précédent, puis relit places et marques. Un seul processus sert Naya (Railway).
const enCours = new Map<string, Promise<unknown>>();

/** Lot 2 (spec 2026-12-09) : relire la réception et retoucher le fil d'une campagne avant d'écrire sa semaine. */
export type Relire = (c: CampagneSemaine, lundi: string) => Promise<CampagneSemaine>;

/**
 * `siVide` : seulement les projets qui n'ont encore eu aucun contenu cette semaine (rattrapage) ; des posts
 * jetés à la corbeille comptent, une semaine vidée exprès n'est pas réécrite. `seulement` : ce projet-là. `sauf` : ceux qui se font le week-end.
 */
export interface OptionsSemaine { relire?: Relire; siVide?: boolean; seulement?: number; sauf?: Set<number> }

export async function ecrireSemaine(
  userId: string, lundi: string, aujourdhui: string, deps: DepsSemaine, o: OptionsSemaine = {},
): Promise<{ sources: number; declinaisons: number }> {
  const precedent = enCours.get(userId) ?? Promise.resolve();
  const courant = precedent.catch(() => {}).then(() => ecrireSemaineSeule(userId, lundi, aujourdhui, deps, o));
  enCours.set(userId, courant);
  try {
    return await courant;
  } finally {
    if (enCours.get(userId) === courant) enCours.delete(userId);
  }
}

async function ecrireSemaineSeule(
  userId: string, lundi: string, aujourdhui: string, deps: DepsSemaine, o: OptionsSemaine = {},
): Promise<{ sources: number; declinaisons: number }> {
  const bilan = { sources: 0, declinaisons: 0 };
  const apartirDe = plus(aujourdhui, 1);
  for (const projet of await deps.projetsAvecBudget(userId)) {
    if ((o.seulement != null && projet.id !== o.seulement) || o.sauf?.has(projet.id)) continue;
    let campagnes = campagnesDeLaSemaine(await deps.campagnesActives(userId, projet.id), lundi);
    const essais = await deps.essaisDeLaSemaine(userId, projet.id, lundi);
    if (campagnes.length === 0 && essais.length === 0) continue;
    const posts = await deps.postsDeLaSemaine(userId, projet.id, lundi);
    if (o.siVide && sourcesDeLaSemaine(await deps.postsDeLaSemaine(userId, projet.id, lundi, true), lundi) > 0) continue;
    // Un essai en cours porte la semaine à son maximum et prend la première place (priorité « essai »).
    let places = placesRestantes(projet.budget, campagnes, posts, lundi, essais.length > 0);
    for (const e of essais) {
      if (e.dejaPlace || places <= 0) continue;
      if ((await deps.placerEssai(userId, projet.id, e, lundi, apartirDe)) != null) { places--; bilan.sources++; }
    }
    if (campagnes.length === 0) continue;
    // Lot 2 : une semaine à venir, s'il reste une place, chaque campagne qui a un sujet à écrire est relue
    // (réception) avant le choix. Une panne la garde telle quelle.
    if (o.relire && places > 0 && lundi > lundiDe(aujourdhui)) {
      const relues: CampagneSemaine[] = [];
      for (const c of campagnes) {
        const deja = await deps.titresPrevus(userId, c.id);
        const aEcrire = candidatesDeLaSemaine(c, lundi, "campagne").some((x) => !deja.has(x.piece.angle));
        relues.push(aEcrire ? await o.relire(c, lundi).catch(() => c) : c);
      }
      campagnes = relues;
    }
    const prioritaires = new Set((await deps.objectifPrioritaire(userId, projet.id)).campaignIds);

    const candidates: PieceCandidate[] = [];
    for (const c of campagnes) {
      const deja = await deps.titresPrevus(userId, c.id);
      candidates.push(...candidatesDeLaSemaine(c, lundi, prioritaires.has(c.id) ? "prioritaire" : "campagne")
        .filter((x) => !deja.has(x.piece.angle)));
    }
    const choisies = choisirPieces(candidates, places);

    for (const c of campagnes) {
      // Chaque position du plan : la pièce, son genre, et l'index de la pièce dans le fil (sources, dm).
      const plan: PieceAPlacer[] = [];
      const genre: ("source" | "declinaison" | "dm")[] = [];
      const indexFil: (number | null)[] = [];
      const sources = choisies.filter((x) => x.campaignId === c.id);
      const canaux = canauxADecliner(c, semaineDeCampagne(c.startDate, lundi));
      const declinees: PieceAPlacer[] = [];
      for (const s of sources) {
        const at = plan.length;
        plan.push(s.piece); genre.push("source"); indexFil.push(s.index);
        for (const d of declinaisons(s.piece, canaux)) declinees.push({ ...d, declineDe: at });
      }
      // Sources d'abord : elles prennent les premiers jours, leurs déclinaisons suivent.
      for (const d of declinees) { plan.push(d); genre.push("declinaison"); indexFil.push(null); }
      const dejaDm = await deps.titresPrevus(userId, c.id);
      for (const dm of piecesInstagramDm(c, semaineDeCampagne(c.startDate, lundi)).filter((x) => !dejaDm.has(x.piece.angle))) {
        plan.push(dm.piece); genre.push("dm"); indexFil.push(dm.index);
      }
      if (plan.length === 0) continue;
      const { ids } = await deps.placer(userId, c, plan, lundi, apartirDe);
      // Seul ce qui a été placé compte et devient « écrit » : le reste reste un sujet du fil.
      const place = (i: number) => ids[i] != null;
      await deps.marquerMaterialisees(c.id, indexFil.flatMap((ix, i) => (ix != null && place(i) ? [ix] : [])), lundi);
      bilan.sources += genre.filter((g, i) => g === "source" && place(i)).length;
      bilan.declinaisons += genre.filter((g, i) => g === "declinaison" && place(i)).length;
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
