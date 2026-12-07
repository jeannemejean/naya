/**
 * Pièces du fil d'une campagne pour une semaine, et leurs déclinaisons (spec 2026-12-04). PUR.
 * Le plan de contenu (`campaigns.content_plan`) sert de fil : une pièce y devient un post la
 * semaine où elle est écrite (`materialisee` = ce lundi), jamais avant.
 */
import { lundiDe, type Demande, type Priorite } from "./budget";
import { mapFormatToPostFormat } from "../production";

export type PiecePlan = {
  phase: number; week: string; platform: string; format: string; angle: string;
  pillar: string; goal: string; copyDirections: string;
  /** Lundi de la semaine où la pièce a été écrite en post. */
  materialisee?: string;
};

export interface PieceCandidate extends Demande { campaignId: number; index: number; piece: PiecePlan }

const JOUR = 86400000;
const estDm = (platform: string | null | undefined) => (platform ?? "").trim().toLowerCase() === "instagram-dm";

/** 1 pour la semaine du début de la campagne ; 0 ou moins avant. */
export function semaineDeCampagne(debutCampagne: string, lundi: string): number {
  const ecart = Date.parse(lundi + "T00:00:00Z") - Date.parse(lundiDe(debutCampagne) + "T00:00:00Z");
  return Math.round(ecart / (7 * JOUR)) + 1;
}

/** Même lecture que le placement historique (placement.ts) : « Week N », « Month N ». */
export function numeroSemainePiece(p: PiecePlan): number {
  const w = p.week?.match(/[Ww]eek\s*(\d+)/);
  if (w) return parseInt(w[1]);
  const m = p.week?.match(/[Mm]onth\s*(\d+)/);
  if (m) return (parseInt(m[1]) - 1) * 4 + 1;
  return 1;
}

export function candidatesDeLaSemaine(
  c: { id: number; startDate: string; contentPlan: PiecePlan[] }, lundi: string, priorite: Priorite,
): PieceCandidate[] {
  const semaine = semaineDeCampagne(c.startDate, lundi);
  return (c.contentPlan ?? []).flatMap((piece, index) =>
    numeroSemainePiece(piece) === semaine && !piece.materialisee && !estDm(piece.platform)
      ? [{ cle: `${c.id}|${index}`, priorite, ordre: index, campaignId: c.id, index, piece }]
      : []);
}

/** Les relances en message privé de la semaine : hors budget, écrites telles quelles. */
export function piecesInstagramDm(c: { id?: number; contentPlan: PiecePlan[] }, semaine: number): PieceCandidate[] {
  return (c.contentPlan ?? []).flatMap((piece, index) =>
    numeroSemainePiece(piece) === semaine && !piece.materialisee && estDm(piece.platform)
      ? [{ cle: `${c.id ?? 0}|${index}`, priorite: "campagne" as const, ordre: index, campaignId: c.id ?? 0, index, piece }]
      : []);
}

export function canauxDeCampagne(c: { channels?: unknown; contentPlan: PiecePlan[] }): string[] {
  const declares = Array.isArray(c.channels)
    ? (c.channels as any[]).map((x) => (typeof x?.platform === "string" ? x.platform.trim() : "")).filter(Boolean)
    : [];
  const bruts = declares.length ? declares : (c.contentPlan ?? []).map((p) => p.platform);
  const vus = new Set<string>();
  return bruts.filter((p) => {
    const k = p.toLowerCase();
    if (!p || estDm(p) || horsPublication(p) || vus.has(k)) return false;
    vus.add(k);
    return true;
  });
}

/** Un canal de prospection ou d'envoi (e-mail, message direct, newsletter) : on n'y publie pas, on n'y décline rien. */
const horsPublication = (canal: string) => /\bdm\b|message|e-?mail|newsletter|prospection/i.test(canal);

/**
 * Les canaux où décliner les sources de la semaine `semaine` : ceux de la campagne, moins ceux que
 * le plan de cette semaine couvre déjà (sa pièce LinkedIn EST déjà la reprise du post Instagram).
 */
export function canauxADecliner(c: { channels?: unknown; contentPlan: PiecePlan[] }, semaine: number): string[] {
  const couverts = new Set((c.contentPlan ?? []).filter((p) => numeroSemainePiece(p) === semaine).map((p) => p.platform.trim().toLowerCase()));
  return canauxDeCampagne(c).filter((canal) => !couverts.has(canal.trim().toLowerCase()));
}

const estVideo = (format: string) => ["reel", "short", "feed_video"].includes(mapFormatToPostFormat(format));

/**
 * Une déclinaison par autre canal, au plus `maxParSource` : même sujet, même matière, sans
 * nouveau visuel. TikTok ne reprend qu'une vidéo (sinon il faudrait produire une vidéo : ce
 * serait une nouvelle source, spec précision 8).
 */
export function declinaisons(source: PiecePlan, canaux: string[], maxParSource = 2): PiecePlan[] {
  const canalSource = source.platform.trim().toLowerCase();
  return canaux
    .filter((canal) => canal.trim().toLowerCase() !== canalSource)
    .filter((canal) => canal.trim().toLowerCase() !== "tiktok" || estVideo(source.format))
    .slice(0, Math.max(0, maxParSource))
    .map((canal) => ({
      phase: source.phase, week: source.week, platform: canal, format: source.format,
      angle: source.angle, pillar: source.pillar, goal: source.goal,
      copyDirections: `Reprendre « ${source.angle} » pour ${canal} : même sujet, même matière, sans nouveau visuel. ${source.copyDirections}`.trim(),
    }));
}

/** Repenser en cours de campagne (sous budget) : la « Week 1 » du nouveau plan devient la semaine en cours. */
export function decalerSemaines<P extends PiecePlan>(plan: P[], decalage: number): P[] {
  if (decalage <= 0) return plan;
  return plan.map((p) => ({ ...p, week: `Week ${numeroSemainePiece(p) + decalage}` }));
}

/**
 * La date de début d'une campagne change (« Déployer » la remet à aujourd'hui) : ses semaines
 * de plan se lisent depuis ce début, donc elles sont renumérotées pour rester sur les mêmes
 * dates. Sans cela, un plan repensé en « Week 10… » sur une campagne remise au 7 déc. ne
 * produisait plus rien avant février. Une pièce d'une semaine déjà passée sort du plan.
 */
export function realignerPlan<P extends PiecePlan>(plan: P[], ancienDebut: string, nouveauDebut: string): P[] {
  const ecart = semaineDeCampagne(ancienDebut, lundiDe(nouveauDebut)) - 1;
  if (ecart === 0) return plan;
  return plan
    .map((p) => ({ p, n: numeroSemainePiece(p) - ecart }))
    .filter(({ n }) => n >= 1)
    .map(({ p, n }) => ({ ...p, week: `Week ${n}` }));
}
