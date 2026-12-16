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
  /** Cerveau (spec 2026-12-08) : en quoi la pièce sert l'objectif, une phrase. */
  raison?: string;
  /** Langue du post entier (sur chaque réseau) ; absente = langue de la marque. */
  langue?: "fr" | "en";
  /** Forme de contenu venue de la méthode (ex. « regard », « coulisses »). */
  forme?: string;
  /** Parcours (spec 2026-12-16) : le moment où la cible en est quand elle voit la pièce. */
  temps?: TempsPiece;
  /** Ce que Naya fait ensuite avec les personnes touchées, une phrase. */
  suite?: string;
};

/** Les quatre temps du parcours : elle te découvre, elle réagit, tu lui écris, elle répond. */
export const TEMPS_PIECE = ["decouvre", "reagit", "ecris", "repond"] as const;
export type TempsPiece = (typeof TEMPS_PIECE)[number];

export const RAISON_MAX = 160;

const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Une ligne, au plus RAISON_MAX caractères, coupée au dernier espace avec « … ». */
export function raisonCourte(v: unknown): string {
  const r = texte(v).replace(/\s+/g, " ");
  if (r.length <= RAISON_MAX) return r;
  const coupe = r.slice(0, RAISON_MAX - 1);
  const espace = coupe.lastIndexOf(" ");
  return (espace > RAISON_MAX / 2 ? coupe.slice(0, espace) : coupe).trimEnd() + "…";
}

/**
 * PURE. Une pièce renvoyée par l'IA : null si un champ obligatoire manque. La langue n'est
 * gardée que si une campagne du projet l'ouvre ; la forme, que si la méthode la connaît.
 */
export function normaliserPiece(p: unknown, opts: { langues: Set<string>; formes: string[] }): PiecePlan | null {
  if (!p || typeof p !== "object") return null;
  const o = p as Record<string, unknown>;
  const angle = texte(o.angle), platform = texte(o.platform), format = texte(o.format);
  if (!angle || !platform || !format) return null;
  const piece: PiecePlan = {
    phase: typeof o.phase === "number" ? o.phase : Number(o.phase) || 1,
    week: texte(o.week) || "Week 1", platform, format, angle,
    pillar: texte(o.pillar), goal: texte(o.goal), copyDirections: texte(o.copyDirections),
  };
  if (typeof o.materialisee === "string") piece.materialisee = o.materialisee;
  const raison = raisonCourte(o.raison);
  if (raison) piece.raison = raison;
  const langue = texte(o.langue).toLowerCase();
  if ((langue === "fr" || langue === "en") && opts.langues.has(langue)) piece.langue = langue;
  const forme = texte(o.forme).toLowerCase();
  if (forme && opts.formes.includes(forme)) piece.forme = forme;
  const temps = TEMPS_PIECE.find((x) => x === texte(o.temps).toLowerCase());
  if (temps) piece.temps = temps;
  const suite = raisonCourte(o.suite);
  if (suite) piece.suite = suite;
  return piece;
}

/** La raison portée par le post : pourquoi lui, puis ce qui vient après. Lue à l'atelier et par la rédaction. */
export function raisonDuPost(p: Pick<PiecePlan, "raison" | "suite">): string | null {
  const phrase = (x: string | undefined) => (!x ? "" : /[.!?…]$/.test(x) ? x : `${x}.`);
  return p.suite ? [phrase(p.raison), phrase(p.suite)].filter(Boolean).join(" ") : p.raison || null;
}

export interface PieceCandidate extends Demande { campaignId: number; index: number; piece: PiecePlan }

const JOUR = 86400000;
/** Un message (DM Instagram, e-mail, prospection) : hors budget, écrit tel quel, jamais décliné. */
export const estDm = (platform: string | null | undefined) => {
  const p = (platform ?? "").trim().toLowerCase();
  return p === "instagram-dm" || /\bdm\b|message|e-?mail|newsletter|prospection/.test(p);
};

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

/**
 * Un sujet qui n'a pas eu de place sa semaine reste candidat deux semaines (spec 2026-12-16) : au-delà,
 * il n'est plus d'actualité. Les sujets de la semaine, de toutes les campagnes, passent avant les sujets en retard.
 */
export const SEMAINES_RATTRAPAGE = 2;
const PAR_SEMAINE_DE_RETARD = 1000;

export function candidatesDeLaSemaine(
  c: { id: number; startDate: string; contentPlan: PiecePlan[]; channels?: unknown }, lundi: string, priorite: Priorite,
): PieceCandidate[] {
  const semaine = semaineDeCampagne(c.startDate, lundi);
  return sujetsNonEcrits(c).flatMap(({ piece, index }) => {
    const retard = semaine - numeroSemainePiece(piece);
    return retard >= 0 && retard <= SEMAINES_RATTRAPAGE
      ? [{ cle: `${c.id}|${index}`, priorite, ordre: retard * PAR_SEMAINE_DE_RETARD + index, enRetard: retard > 0, campaignId: c.id, index, piece }]
      : [];
  });
}

/** Les sujets du plan pas encore écrits en posts (hors messages privés et réseaux relais). */
export function sujetsNonEcrits(c: { contentPlan: PiecePlan[]; channels?: unknown }): { piece: PiecePlan; index: number }[] {
  // Un réseau relais n'a pas de sujet à lui : ses pièces du plan ne sont jamais des sources.
  const relais = new Set(canauxRelais(c).map((x) => x.toLowerCase()));
  return (c.contentPlan ?? []).flatMap((piece, index) =>
    !piece.materialisee && !estDm(piece.platform) && !relais.has((piece.platform ?? "").trim().toLowerCase()) ? [{ piece, index }] : []);
}

/** Le lundi de la semaine d'une pièce du plan. */
export function lundiDeLaPiece(debutCampagne: string, piece: PiecePlan): string {
  return new Date(Date.parse(lundiDe(debutCampagne) + "T00:00:00Z") + (numeroSemainePiece(piece) - 1) * 7 * JOUR).toISOString().slice(0, 10);
}

const RELAIS = /amplif|reformul|repris|reprend|relais|d[ée]clin|repurpos|cross-?post/i;

/**
 * Les réseaux RELAIS d'une campagne, lus dans ce qu'elle dit de chaque canal (rôle, fréquence,
 * formats) : « Secondary — amplification », « 2 reformulations/semaine des posts Instagram ».
 * Un relais reprend les sujets des autres réseaux au lieu d'avoir les siens (retour du 11 déc. 2026 :
 * le plan donnait un sujet à part à LinkedIn, et rien n'était jamais décliné).
 */
export function canauxRelais(c: { channels?: unknown }): string[] {
  if (!Array.isArray(c.channels)) return [];
  return (c.channels as any[]).flatMap((x) => {
    const platform = typeof x?.platform === "string" ? x.platform.trim() : "";
    if (!platform || estDm(platform)) return [];
    const dit = [x?.role, x?.frequency, ...(Array.isArray(x?.contentFormat) ? x.contentFormat : [])]
      .filter((v) => typeof v === "string").join(" ");
    return RELAIS.test(dit) ? [platform] : [];
  });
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
  const bruts = declares.length ? declares : (c.contentPlan ?? []).map((p) => (p.platform ?? "").trim()).filter(Boolean);
  const vus = new Set<string>();
  return bruts.filter((p) => {
    const k = p.toLowerCase();
    if (!p || estDm(p) || vus.has(k)) return false;
    vus.add(k);
    return true;
  });
}

/**
 * Les canaux où décliner les sources de la semaine `semaine` : ceux de la campagne, moins ceux que
 * le plan de cette semaine couvre déjà (sa pièce LinkedIn EST déjà la reprise du post Instagram).
 */
export function canauxADecliner(c: { channels?: unknown; contentPlan: PiecePlan[] }, semaine: number): string[] {
  const couverts = new Set((c.contentPlan ?? []).filter((p) => numeroSemainePiece(p) === semaine).map((p) => (p.platform ?? "").trim().toLowerCase()));
  // Un relais reçoit toujours les reprises, même si le plan lui avait donné une pièce cette semaine.
  const relais = new Set(canauxRelais(c).map((x) => x.toLowerCase()));
  return canauxDeCampagne(c).filter((canal) => relais.has(canal.trim().toLowerCase()) || !couverts.has(canal.trim().toLowerCase()));
}

const estVideo = (format: string) => ["reel", "short", "feed_video"].includes(mapFormatToPostFormat(format));

/**
 * Une déclinaison par autre canal, au plus `maxParSource` : même sujet, même matière, sans
 * nouveau visuel. TikTok ne reprend qu'une vidéo (sinon il faudrait produire une vidéo : ce
 * serait une nouvelle source, spec précision 8).
 */
export function declinaisons(source: PiecePlan, canaux: string[], maxParSource = 2): PiecePlan[] {
  const canalSource = (source.platform ?? "").trim().toLowerCase();
  return canaux
    .filter((canal) => canal.trim().toLowerCase() !== canalSource)
    .filter((canal) => canal.trim().toLowerCase() !== "tiktok" || estVideo(source.format))
    .slice(0, Math.max(0, maxParSource))
    .map((canal) => ({
      phase: source.phase, week: source.week, platform: canal, format: source.format,
      angle: source.angle, pillar: source.pillar, goal: source.goal,
      copyDirections: `Reprendre « ${source.angle} » pour ${canal} : même sujet, même matière, sans nouveau visuel. ${source.copyDirections}`.trim(),
      ...(source.raison ? { raison: source.raison } : {}),
      ...(source.langue ? { langue: source.langue } : {}),
      ...(source.forme ? { forme: source.forme } : {}),
      ...(source.temps ? { temps: source.temps } : {}),
      ...(source.suite ? { suite: source.suite } : {}),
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
