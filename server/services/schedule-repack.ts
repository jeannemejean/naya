/**
 * Re-tassage déterministe d'une journée pour garantir ZÉRO chevauchement.
 *
 * Logique (pure, testable) :
 * - on parcourt les tâches par heure de début croissante ;
 * - chaque tâche démarre au plus tôt à `cursor` (= fin de la tâche précédente)
 *   et jamais avant `floorMin` (pour le jour courant : « maintenant ») ;
 * - une tâche qui chevaucherait la pause déjeuner est poussée après ;
 * - on ne déplace QUE les tâches qui en ont besoin (chevauchement réel / pause / passé).
 *
 * Garantit l'absence de chevauchement ET le respect strict des heures de travail :
 * ce qui ne tient pas est renvoyé dans `overflow`, à reporter au jour suivant.
 */
import { echeanceAtelier } from "@shared/atelier";
import { wallClockToInstant } from "../utils/timezone";

export interface RepackTask {
  id: number;
  startMin: number;      // minutes depuis minuit
  durationMin: number;
  /**
   * Tâche sans créneau (heure absente) à placer dans la journée. Elle est traitée
   * APRÈS les tâches déjà horodatées et démarre au curseur courant, jamais à
   * `startMin` (qui est ignoré). Exigence produit : aucune tâche ne doit rester
   * « non planifiée ».
   */
  unplaced?: boolean;
  /**
   * Tâche tenue par une échéance (ex. préparation d'un post) qui ne peut pas être
   * reportée au jour suivant : elle est coulée AVANT les autres tâches flexibles,
   * pour que ce soient ces dernières qui débordent.
   */
  prioritaire?: boolean;
  /**
   * Tâche « rituel » à créneau fixe (`schedulingMode === 'fixed'`). Le repack ne
   * la déplace JAMAIS : elle garde [startMin, startMin+durationMin] tel quel. Les
   * tâches flexibles s'organisent autour d'elle sans jamais la chevaucher. Seule
   * exception : si elle déborde elle-même de la journée de travail, elle part en
   * overflow comme n'importe quelle autre tâche.
   */
  anchored?: boolean;
  /**
   * Occurrence d'un créneau régulier choisi par l'utilisatrice (`ritualId`) : ancrée ET jamais
   * envoyée au jour suivant, même le soir ou en chevauchant un autre créneau (2 déc. 2026 : les
   * renvois créaient des doublons, l'occurrence étant recréée à sa vraie date). Seule exception :
   * posée sur un rendez-vous de l'agenda ou une tâche faite, elle glisse au créneau libre le plus
   * proche du même jour, s'il y en a un (3 déc. 2026).
   */
  rituel?: boolean;
  /**
   * Tâches du même jour qui doivent passer AVANT celle-ci (ex. l'étape précédente d'un
   * post, ou la préparation d'un post publié plus tôt). Un id absent du jour est ignoré.
   */
  apres?: number[];
  /**
   * Sous-ensemble de `apres` dont elle DÉPEND (étapes du même post) : si l'une d'elles
   * déborde au jour suivant, celle-ci la suit — elle ne peut pas passer avant elle.
   */
  depend?: number[];
  /**
   * Démarre au plus tôt (au curseur), au lieu de garder son heure si elle est plus tardive.
   * Pour les étapes de production : une heure tardive héritée laisserait la matinée vide et
   * ferait déborder l'étape suivante au-delà de son échéance.
   */
  auPlusTot?: boolean;
  /**
   * Posée ou étirée à la main à l'instant : elle garde l'heure choisie et les autres s'écartent.
   * Le 16 déc. 2026, étirer une tâche de 60 à 90 min l'envoyait, elle, au lendemain.
   */
  posee?: boolean;
  /**
   * Son heure en base (null : aucune) quand `startMin` vient d'être recalculé
   * (`rentrerDansLaDemiJournee`) : c'est à elle que se compare la nouvelle heure.
   */
  avant?: number | null;
}

export interface RepackOptions {
  dayStartMin: number;
  dayEndMin: number;
  lunchStartMin: number;
  lunchEndMin: number;
  lunchEnabled: boolean;
  /** Début minimal autorisé (jour courant = maintenant). Défaut : dayStartMin. */
  floorMin?: number;
  /**
   * Respiration insérée APRÈS chaque tâche flexible placée, en minutes. Elle avance
   * seulement le curseur : elle ne décale donc jamais une ancre ni une plage bloquée
   * (réservées avant la boucle), et n'entre pas dans le test de débordement — une tâche
   * qui finit pile à `dayEndMin` reste planifiée, son tampon est simplement tronqué.
   */
  bufferMin?: number;
  /**
   * Plages déjà occupées par des éléments que le re-tassage NE POSSÈDE PAS et ne peut
   * donc ni déplacer ni reprogrammer :
   *  - les rendez-vous Google Agenda ;
   *  - les tâches DÉJÀ TERMINÉES (leur créneau est de l'histoire, pas du stock libre).
   *
   * Les tâches flexibles s'organisent autour, exactement comme autour d'un rituel ancré,
   * mais ces plages ne sortent jamais dans `moves` ni dans `overflow` : elles ne nous
   * appartiennent pas.
   */
  blockedRanges?: { start: number; end: number }[];
  /**
   * Demi-journée : la moitié où elle ne travaille pas. Un créneau régulier qui y tombe vient au plus
   * près dans l'autre moitié, s'il y a la place ; sinon il reste à son heure.
   */
  partieFermee?: { start: number; end: number } | null;
  /**
   * Demi-journée : la plus longue plage d'une journée complète. Une tâche plus longue que la moitié
   * ouverte part à une journée où elle tient, au lieu de rester là sans heure.
   */
  plageOrdinaire?: number;
}

/** Ce qu'un geste à la main a changé : la tâche touchée (null : un jour choisi, sans heure) et ce qui a bougé. */
export interface ChangementGeste { id: number; titre: string; jourAvant: string | null; jour: string | null; heure: string | null; fin: string | null }
export interface GesteRetassage { posee: number | null; changes: Map<number, ChangementGeste> }

/**
 * Une tâche d'aujourd'hui dont l'heure est passée, même non cochée : elle garde son créneau (en cours
 * ou dépassé), le re-tassage la contourne. Arbitrage de Jeanne du 17 sept. 2026 (server/index.ts) :
 * le report a lieu une fois, à la reprise du soir. Le 16 déc. 2026, ouvrir le planning à 12 h 27
 * renvoyait encore toute la matinée à l'après-midi.
 * Créée APRÈS l'heure qu'elle porte, elle n'a jamais été prévue là : elle se place après maintenant.
 */
export function gardeSonHeurePassee(
  t: { scheduledDate?: string | null; scheduledTime?: string | null; createdAt?: Date | string | null },
  ctx: { aujourdhui: string; maintenantMin: number },
): boolean {
  if (t.scheduledDate !== ctx.aujourdhui || !t.scheduledTime || !/^\d{2}:\d{2}$/.test(t.scheduledTime)) return false;
  const [h, m] = t.scheduledTime.split(":").map(Number);
  if (h * 60 + m >= ctx.maintenantMin) return false;
  return !t.createdAt || new Date(t.createdAt) <= wallClockToInstant("Europe/Paris", t.scheduledDate, t.scheduledTime);
}

export interface RepackMove {
  id: number;
  newStartMin: number;
  newEndMin: number;
}

export interface RepackResult {
  /** Tâches à repositionner (chevauchement / pause déjeuner). */
  moves: RepackMove[];
  /**
   * Tâches qui ne tiennent PAS dans la journée de travail. L'appelant DOIT les
   * reporter au jour ouvré suivant — jamais les laisser sans créneau (exigence
   * produit : aucune tâche « non planifiée »).
   */
  overflow: number[];
}

/**
 * Réorganise une journée : zéro chevauchement, respect de la pause déjeuner, ET respect strict
 * de la fin de journée de travail (`dayEndMin`). Toute tâche qui finirait après `dayEndMin` est
 * renvoyée dans `overflow`, à reporter au jour ouvré suivant par l'appelant.
 */
export function repackDay(tasks: RepackTask[], opts: RepackOptions): RepackResult {
  const floor = Math.max(opts.dayStartMin, opts.floorMin ?? opts.dayStartMin);

  const skipLunch = (start: number, duration: number): number => {
    if (opts.lunchEnabled && start < opts.lunchEndMin && start + duration > opts.lunchStartMin) {
      return opts.lunchEndMin;
    }
    return start;
  };

  const moves: RepackMove[] = [];
  const overflow: number[] = [];

  // --- Étape 1 : réserver les créneaux des tâches ancrées (rituels à heure fixe).
  // Une tâche ancrée garde IMPÉRATIVEMENT son créneau, elle n'entre jamais dans la
  // boucle de curseur ci-dessous. Deux cas la font quand même basculer en overflow :
  //  - elle déborde elle-même de la journée de travail (comme une tâche normale) ;
  //  - elle chevauche une autre ancre déjà réservée (saisie pathologique : on garde
  //    la première par heure de début, la suivante part en overflow — choix simple
  //    et déterministe, pas de résolution plus fine nécessaire ici).
  const anchoredSorted = tasks
    .filter((t) => t.anchored)
    .sort((a, b) => a.startMin - b.startMin);

  // Les plages externes (rendez-vous, tâches terminées) sont réservées AVANT tout le
  // reste : ni les ancres ni les tâches flexibles ne peuvent se poser dessus.
  const reservedBlocks: { start: number; end: number }[] = (opts.blockedRanges ?? [])
    .filter((b) => b.end > b.start)
    .map((b) => ({ start: b.start, end: b.end }));

  const externes = reservedBlocks.slice();
  const surExterne = (s: number, d: number) => externes.some((b) => s < b.end && s + d > b.start);
  const fermee = opts.partieFermee;
  const surFermee = (s: number, d: number) => !!fermee && s < fermee.end && s + d > fermee.start;
  const aDeplacer: RepackTask[] = [];
  for (const anchor of anchoredSorted) {
    const end = anchor.startMin + anchor.durationMin;
    const overlapsReserved = reservedBlocks.some((b) => anchor.startMin < b.end && end > b.start);
    if (!anchor.rituel && (end > opts.dayEndMin || overlapsReserved)) {
      overflow.push(anchor.id);
      continue;
    }
    // Un créneau régulier posé sur un rendez-vous de l'agenda (ou une tâche faite) glisse au
    // créneau libre le plus proche du même jour, une fois les autres ancres réservées (3 déc. 2026).
    if (anchor.rituel && (surExterne(anchor.startMin, anchor.durationMin) || surFermee(anchor.startMin, anchor.durationMin))) { aDeplacer.push(anchor); continue; }
    reservedBlocks.push({ start: anchor.startMin, end });
  }
  const debutMin = Math.max(opts.dayStartMin, opts.floorMin ?? opts.dayStartMin);
  // L'après-midi est fermé : le dernier créneau se pose d'abord, au plus tard, et les autres devant
  // lui. Le montage reste après la séance.
  if (fermee && fermee.start >= opts.dayEndMin) aDeplacer.reverse();
  for (const anchor of aDeplacer) {
    const d = anchor.durationMin;
    const libre = (x: number) => x >= debutMin && x + d <= opts.dayEndMin
      && !reservedBlocks.some((b) => x < b.end && x + d > b.start)
      && !(opts.lunchEnabled && x < opts.lunchEndMin && x + d > opts.lunchStartMin);
    const candidats = [debutMin, ...(fermee ? [opts.dayEndMin - d] : []), ...(opts.lunchEnabled ? [opts.lunchEndMin, opts.lunchStartMin - d] : []),
      ...reservedBlocks.flatMap((b) => [b.end, b.start - d])].filter(libre);
    const cible = candidats.sort((a, b) => Math.abs(a - anchor.startMin) - Math.abs(b - anchor.startMin) || a - b)[0];
    if (cible == null) { reservedBlocks.push({ start: anchor.startMin, end: anchor.startMin + d }); continue; }
    reservedBlocks.push({ start: cible, end: cible + d });
    moves.push({ id: anchor.id, newStartMin: cible, newEndMin: cible + d });
  }

  // Renvoie la fin du bloc ancré chevauché par [start, start+duration), sinon `start` inchangé.
  const skipAnchors = (start: number, duration: number): number => {
    for (const block of reservedBlocks) {
      if (start < block.end && start + duration > block.start) {
        return block.end;
      }
    }
    return start;
  };

  // --- Étape 2 : couler les tâches flexibles autour des ancres et de la pause
  // déjeuner, exactement comme avant pour ce qui concerne la pause déjeuner seule.
  // Les tâches déjà horodatées gardent la main sur l'ordre de la journée ;
  // celles sans créneau viennent se glisser derrière, dans l'ordre reçu.
  // Le geste à la main : son heure, sinon le premier créneau après, sinon le dernier qui tient
  // avant la fin de la journée. Les autres tâches se placent avant ou après lui.
  let posee = tasks.find((t) => t.posee && !t.anchored && !t.unplaced);
  const glisser = (start: number, duration: number): number => {
    for (let guard = 0; guard < 2 * reservedBlocks.length + 4; guard++) {
      const next = Math.max(skipLunch(start, duration), skipAnchors(start, duration));
      if (next === start) break;
      start = next;
    }
    return start;
  };
  const debutPosee = (t: RepackTask): number => {
    const apres = glisser(Math.max(t.startMin, floor), t.durationMin);
    if (apres + t.durationMin <= opts.dayEndMin) return apres;
    for (let s = opts.dayEndMin - t.durationMin; s >= floor; s -= 5) if (glisser(s, t.durationMin) === s) return s;
    return apres;
  };
  const heurePosee = posee ? debutPosee(posee) : 0;

  const flexible = tasks.filter((t) => !t.anchored && t !== posee);
  const sorted = [...flexible].sort((a, b) => {
    if (!!a.prioritaire !== !!b.prioritaire) return a.prioritaire ? -1 : 1;
    if (!!a.unplaced !== !!b.unplaced) return a.unplaced ? 1 : -1;
    if (a.unplaced && b.unplaced) return 0;
    // Les tâches « au plus tôt » (préparation des posts) ouvrent la journée.
    if (!!a.auPlusTot !== !!b.auPlusTot) return a.auPlusTot ? -1 : 1;
    return a.startMin - b.startMin;
  });

  let cursor = floor;

  // Ordre de passage : celui du tri, sauf qu'une tâche attend que les tâches qu'elle doit
  // suivre (`apres`) soient placées ou reportées. Sans contrainte, c'est exactement le tri.
  const presents = new Set(tasks.filter((t) => !t.anchored).map((t) => t.id));
  const traites = new Set<number>();
  const reportes = new Set<number>();
  const restants = [...sorted];
  const peutPasser = (t: RepackTask) => (t.apres ?? []).every((id) => !presents.has(id) || traites.has(id));
  const prochaine = (): RepackTask => {
    const i = restants.findIndex(peutPasser);
    if (posee && (restants.length === 0 || (i < 0 && peutPasser(posee)))) return posee;
    return restants.splice(i >= 0 ? i : 0, 1)[0]; // i < 0 : cycle impossible ici, on garde le tri
  };
  const debutDe = (t: RepackTask): number => {
    if (t === posee) return Math.max(heurePosee, cursor);
    return t.unplaced || t.prioritaire || t.auPlusTot ? cursor : Math.max(t.startMin, cursor);
  };

  while (restants.length > 0 || posee) {
    let task = prochaine();
    if (posee && task !== posee && peutPasser(posee)
      && glisser(debutDe(task), task.durationMin) + task.durationMin + (opts.bufferMin ?? 0) > heurePosee) {
      restants.unshift(task); // elle mordrait sur le geste : il passe d'abord
      task = posee;
    }
    traites.add(task.id);
    // L'étape précédente du même post part au jour suivant : celle-ci la suit.
    if ((task.depend ?? []).some((id) => reportes.has(id))) {
      overflow.push(task.id);
      reportes.add(task.id);
      continue;
    }
    // Une tâche sans créneau démarre au curseur : son startMin ne veut rien dire.
    // Une tâche prioritaire passe devant : elle prend le curseur, pas son ancienne heure.
    let start = debutDe(task);
    if (task === posee) posee = undefined;

    // On alterne pause déjeuner / blocs ancrés jusqu'à stabilisation : sauter l'un
    // peut faire retomber sur l'autre (ex. juste après l'ancre = dans la pause).
    // Borne de sécurité largement suffisante (au plus un saut par bloc bloquant).
    for (let guard = 0; guard < reservedBlocks.length + 2; guard++) {
      const next = Math.max(skipLunch(start, task.durationMin), skipAnchors(start, task.durationMin), cursor);
      if (next === start) break;
      start = next;
    }

    // La tâche ne tient pas dans la journée de travail → l'appelant la reporte
    // au jour ouvré suivant (curseur inchangé).
    if (start + task.durationMin > opts.dayEndMin) {
      overflow.push(task.id);
      reportes.add(task.id);
      continue;
    }

    // Une tâche sans créneau doit TOUJOURS produire un move : elle n'a pas d'heure.
    if (task.unplaced || start !== (task.avant !== undefined ? task.avant : task.startMin)) {
      moves.push({ id: task.id, newStartMin: start, newEndMin: start + task.durationMin });
    }
    cursor = start + task.durationMin + (opts.bufferMin ?? 0);
  }

  return { moves, overflow };
}

export interface RepackTaskEcheance extends RepackTask {
  /** Dernier jour (YYYY-MM-DD) où la tâche peut être faite — ex. le jour de publication du post. */
  echeance?: string | null;
}

export interface RepackResultEcheances extends RepackResult {
  /**
   * Tâches à échéance qui ne tiennent pas dans la journée même en passant en priorité.
   * Elles ne sont NI déplacées NI reportées : les reporter les ferait tomber après le post.
   */
  forcees: number[];
}

/**
 * `repackDay` qui respecte les échéances : une tâche qui déborderait vers `jourSuivant`
 * alors que son échéance tombe avant ne part pas — elle passe devant, et ce sont les
 * tâches sans échéance (ou à échéance plus lointaine) qui débordent à sa place.
 */
export function repackDayAvecEcheances(
  tasks: RepackTaskEcheance[],
  opts: RepackOptions,
  _date?: string,
  jourSuivant?: string,
): RepackResultEcheances {
  const premier = repackDay(tasks, opts);
  if (!jourSuivant) return { ...premier, forcees: [] };
  const bloquee = (t: RepackTaskEcheance) => !!t.echeance && t.echeance < jourSuivant;
  const debordeTrop = new Set(premier.overflow);
  if (!tasks.some((t) => debordeTrop.has(t.id) && bloquee(t))) return { ...premier, forcees: [] };

  const second = repackDay(tasks.map((t) => (bloquee(t) ? { ...t, prioritaire: true } : t)), opts);
  const parId = new Map(tasks.map((t) => [t.id, t]));
  const forcees = second.overflow.filter((id) => bloquee(parId.get(id)!));
  const forceesSet = new Set(forcees);
  return { moves: second.moves, overflow: second.overflow.filter((id) => !forceesSet.has(id)), forcees };
}

export interface RepackTaskRang extends RepackTaskEcheance {
  /** Rang commun (orchestre/contrainte.ts, comparerRang) : 0 = garde sa place en premier. */
  rang?: number;
}

/**
 * Chef d'orchestre (spec 2026-11-19-chef-d-orchestre-design.md §2). Quand la journée déborde, QUI
 * part se choisit au rang et non à l'heure : les tâches flexibles sont admises une à une, de la
 * mieux classée à la moins bien classée, tant que la journée tient dans son ordre habituel (les
 * tâches gardées ne sont donc pas chamboulées). Une tâche n'est admise qu'après les étapes dont
 * elle dépend. Ce qui reste déborde ; une échéance qui tombe avant `jourSuivant` n'est pas
 * reportée mais « forcée » (comme repackDayAvecEcheances). Sans débordement : repackDayAvecEcheances.
 */
export function repackDayParRang(
  tasks: RepackTaskRang[],
  opts: RepackOptions,
  date?: string,
  jourSuivant?: string,
): RepackResultEcheances {
  const base = repackDayAvecEcheances(tasks, opts, date, jourSuivant);
  if (base.overflow.length === 0 && base.forcees.length === 0) return base;

  const ancres = tasks.filter((t) => t.anchored);
  const bloquee = (t: RepackTaskEcheance) => !!jourSuivant && !!t.echeance && t.echeance < jourSuivant;
  // Une échéance dure qui tombe avant demain est admise AVANT tout le reste : un rang meilleur
  // (une échéance souple déjà dépassée, par exemple) ne doit jamais la faire forcer.
  const parRang = tasks
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => !t.anchored)
    .sort((a, b) => Number(bloquee(b.t)) - Number(bloquee(a.t))
      || (a.t.rang ?? Number.MAX_SAFE_INTEGER) - (b.t.rang ?? Number.MAX_SAFE_INTEGER) || a.i - b.i)
    .map(({ t }) => t);
  const presents = new Set(tasks.map((t) => t.id));
  const gardees = new Set<number>();
  const essai = (ids: Set<number>) => repackDay(tasks.filter((t) => t.anchored || ids.has(t.id)), opts);
  const tient = (r: RepackResult) => r.overflow.every((id) => ancres.some((a) => a.id === id));

  // Plusieurs passes : une étape refusée parce que celle dont elle dépend n'était pas encore
  // admise retente sa chance au tour suivant.
  for (let change = true; change;) {
    change = false;
    for (const t of parRang) {
      if (gardees.has(t.id)) continue;
      if ((t.depend ?? []).some((id) => presents.has(id) && !gardees.has(id))) continue;
      const avec = new Set(gardees).add(t.id);
      if (tient(essai(avec))) { gardees.add(t.id); change = true; }
    }
  }

  const final = essai(gardees);
  const parti = parRang.filter((t) => !gardees.has(t.id));
  const forceesT = parti.filter(bloquee);
  const overflow = [...final.overflow, ...parti.filter((t) => !bloquee(t)).map((t) => t.id)];
  // Une tâche forcée garde son créneau s'il est libre. Sans créneau (arrivée en débordement), ou
  // si les tâches gardées ont été coulées dessus (14 déc. 2026 : « Valider la semaine » sous trois
  // autres), elle prend le premier trou, sinon la fin de journée, au-delà de l'horaire si besoin :
  // jamais de tâche sans heure, jamais deux tâches au même moment.
  const moves = [...final.moves];
  const occupees = [
    ...(opts.blockedRanges ?? []).filter((b) => b.end > b.start),
    ...tasks.filter((t) => (t.anchored || gardees.has(t.id)) && !overflow.includes(t.id)).map((t) => {
      const mv = moves.find((m) => m.id === t.id);
      return mv ? { start: mv.newStartMin, end: mv.newEndMin } : { start: t.startMin, end: t.startMin + t.durationMin };
    }),
  ];
  const conflit = (debut: number, duree: number) => occupees.find((o) => debut < o.end && debut + duree > o.start);
  for (const t of forceesT) {
    const sienne = t.avant !== undefined ? t.avant : t.unplaced ? null : t.startMin;
    if (sienne != null && !conflit(sienne, t.durationMin)) {
      occupees.push({ start: sienne, end: sienne + t.durationMin });
      continue;
    }
    let debut = Math.max(opts.dayStartMin, opts.floorMin ?? opts.dayStartMin);
    for (let garde = 0; garde < 2 * occupees.length + 4; garde++) {
      const pause = opts.lunchEnabled && debut < opts.lunchEndMin && debut + t.durationMin > opts.lunchStartMin;
      const prochain = pause ? opts.lunchEndMin : conflit(debut, t.durationMin)?.end ?? debut;
      if (prochain === debut) break;
      debut = prochain;
    }
    debut = Math.min(debut, 24 * 60 - t.durationMin);
    moves.push({ id: t.id, newStartMin: debut, newEndMin: debut + t.durationMin });
    occupees.push({ start: debut, end: debut + t.durationMin });
  }
  return { moves, overflow, forcees: forceesT.map((t) => t.id) };
}

/** Au-delà, une tâche qui n'a trouvé de place nulle part garde son jour, sans heure (« à caser »). */
export const JOURS_CASCADE_MAX = 20;

export interface TacheCascade extends RepackTaskRang {
  /** Ne change jamais de jour (occurrence de rituel : une seule par rituel et par jour en base). */
  epinglee?: boolean;
}

/** `debut` null : la tâche est sur ce jour, sans heure (« à caser »). */
export interface PositionCascade { jour: string; debut: number | null; fin: number | null }

/** Plus longue plage d'un seul tenant d'une journée vide (la pause la coupe en deux). */
export function plusLonguePlage(o: Pick<RepackOptions, "dayStartMin" | "dayEndMin" | "lunchStartMin" | "lunchEndMin" | "lunchEnabled">): number {
  const pauseDansLaJournee = o.lunchEnabled && o.lunchEndMin > o.lunchStartMin
    && o.lunchStartMin < o.dayEndMin && o.lunchEndMin > o.dayStartMin;
  return pauseDansLaJournee
    ? Math.max(o.lunchStartMin - o.dayStartMin, o.dayEndMin - o.lunchEndMin)
    : o.dayEndMin - o.dayStartMin;
}

/**
 * Demi-journée : ce qui était posé hors de la moitié ouverte, ou sans heure, y prend le premier trou, les
 * mieux classées d'abord ; ce qui y est déjà garde son heure. Sans trou : sans heure, et le rang décide
 * ensuite qui part au jour suivant. Les étapes « au plus tôt » ouvrent déjà la journée. PUR.
 */
function rentrerDansLaDemiJournee(taches: TacheCascade[], o: RepackOptions): TacheCascade[] {
  const dehors = (t: TacheCascade) => !t.anchored && !t.posee && !t.auPlusTot
    && (!!t.unplaced || t.startMin < o.dayStartMin || t.startMin + t.durationMin > o.dayEndMin);
  const dedans = taches.filter((t) => !dehors(t));
  const r = repackDay(dedans, o);
  const debuts = new Map(r.moves.map((m) => [m.id, m.newStartMin]));
  const parties = new Set(r.overflow);
  const tampon = o.bufferMin ?? 0;
  const occupees = [
    ...(o.blockedRanges ?? []),
    ...(o.lunchEnabled ? [{ start: o.lunchStartMin, end: o.lunchEndMin }] : []),
    ...dedans.filter((t) => !parties.has(t.id)).map((t) => {
      const debut = debuts.get(t.id) ?? t.startMin, marge = t.anchored ? 0 : tampon;
      return { start: debut - marge, end: debut + t.durationMin + marge };
    }),
  ].filter((b) => b.end > b.start);
  const plancher = Math.max(o.dayStartMin, o.floorMin ?? o.dayStartMin);
  const places = new Map<number, number | null>();
  const rang = (t: TacheCascade) => t.rang ?? Number.MAX_SAFE_INTEGER;
  for (const t of taches.filter(dehors).sort((a, b) => rang(a) - rang(b))) {
    const libre = (s: number) => s >= plancher && s + t.durationMin <= o.dayEndMin && !occupees.some((b) => s < b.end && s + t.durationMin > b.start);
    const debut = [plancher, ...occupees.map((b) => b.end)].filter(libre).sort((a, b) => a - b)[0] ?? null;
    places.set(t.id, debut);
    if (debut != null) occupees.push({ start: debut - tampon, end: debut + t.durationMin + tampon });
  }
  return taches.map((t) => {
    if (!places.has(t.id)) return t;
    const debut = places.get(t.id)!;
    const { unplaced, ...reste } = t;
    return { ...reste, avant: unplaced ? null : t.startMin, startMin: debut ?? 0, ...(debut == null ? { unplaced: true } : {}) };
  });
}

/**
 * Re-tassage jour par jour, le débordement d'un jour alimentant le suivant (PUR). Rend la seule
 * position FINALE des tâches qui changent : une écriture par tâche, pas une par jour traversé.
 *
 * Une tâche qu'aucune journée ne peut accueillir ne part pas au loin : le 14 déc. 2026, une tâche
 * plus longue que l'après-midi (4 h) était repoussée de 400 jours ouvrés à chaque passage (jusqu'en
 * 2082), une écriture en base par jour, donc environ 100 s par re-tassage.
 *  - plus longue que toute plage d'une journée vide : elle garde son heure si elle finit dans la
 *    journée (les autres la contournent, pause comprise), sinon son jour, sans heure ;
 *  - sans place pendant JOURS_CASCADE_MAX jours ouvrés, ou épinglée à son jour : son jour, sans heure.
 */
export function repackEnCascade(e: {
  parJour: Map<string, TacheCascade[]>;
  jourSuivant: (jour: string) => string;
  options: (jour: string) => RepackOptions;
  /** Ordre et rangs de la journée, calculés quand le débordement de la veille y est arrivé. */
  preparer?: (taches: TacheCascade[]) => void;
}): { positions: Map<number, PositionCascade>; forcees: Array<{ jour: string; n: number }>; sansPlace: number[] } {
  const parJour = new Map<string, TacheCascade[]>(Array.from(e.parJour, ([jour, l]) => [jour, [...l]]));
  const origine = new Map<number, { jour: string; sansHeure: boolean }>();
  parJour.forEach((l, jour) => { for (const t of l) origine.set(t.id, { jour, sansHeure: !!t.unplaced }); });
  const positions = new Map<number, PositionCascade>();
  const forcees: Array<{ jour: string; n: number }> = [];
  const sansPlace: number[] = [];
  const reports = new Map<number, number>();
  const laisserSurSonJour = (id: number) => {
    const o = origine.get(id)!;
    sansPlace.push(id);
    if (o.sansHeure) positions.delete(id);
    else positions.set(id, { jour: o.jour, debut: null, fin: null });
  };

  const file = Array.from(parJour.keys()).sort();
  for (let i = 0; i < file.length; i++) {
    const jour = file[i];
    const opts = e.options(jour);
    const plage = opts.plageOrdinaire ?? plusLonguePlage(opts);
    let ordinaires: TacheCascade[] = [];
    const tenues: { start: number; end: number }[] = [];
    for (const t of parJour.get(jour)!) {
      if (t.rituel || t.durationMin <= plage) { ordinaires.push(t); continue; }
      const fin = t.startMin + t.durationMin;
      if (!t.unplaced && (t.anchored || fin <= opts.dayEndMin)) tenues.push({ start: t.startMin, end: fin });
      else laisserSurSonJour(t.id);
    }
    if (ordinaires.length === 0) continue;
    e.preparer?.(ordinaires);

    const suivant = e.jourSuivant(jour);
    const occupe = { ...opts, blockedRanges: [...(opts.blockedRanges ?? []), ...tenues] };
    if (opts.partieFermee) ordinaires = rentrerDansLaDemiJournee(ordinaires, occupe);
    const r = repackDayParRang(ordinaires, occupe, jour, suivant);
    if (r.forcees.length > 0) forcees.push({ jour, n: r.forcees.length });
    for (const mv of r.moves) positions.set(mv.id, { jour, debut: mv.newStartMin, fin: mv.newEndMin });

    const deborde = new Set(r.overflow);
    for (const t of ordinaires.filter((x) => deborde.has(x.id))) {
      const n = (reports.get(t.id) ?? 0) + 1;
      if (t.epinglee || n > JOURS_CASCADE_MAX) { laisserSurSonJour(t.id); continue; }
      reports.set(t.id, n);
      positions.set(t.id, { jour: suivant, debut: null, fin: null });
      if (!parJour.has(suivant)) { parJour.set(suivant, []); file.push(suivant); file.sort(); }
      // Sans heure, elle se range derrière les tâches déjà horodatées ; et plus rien à ancrer.
      const { anchored: _ancre, posee: _geste, avant: _avant, ...reste } = t;
      parJour.get(suivant)!.push({ ...reste, startMin: 0, unplaced: true });
    }
  }
  return { positions, forcees, sansPlace };
}

/**
 * Tâches qu'un rééquilibrage de semaine a le droit de déplacer : non faites, non liées
 * à un post, et pas une relance de prospect (sa date est celle qu'il a demandée) — une tâche de production est tenue par la date de publication de son post,
 * un plafond de charge ne doit jamais la pousser après.
 */
export function tachesARebalancer<T extends { completed?: boolean | null; contentId?: number | null; taskType?: string | null; actionData?: unknown; source?: string | null;
  ritualId?: number | null; schedulingMode?: string | null; scheduledDate?: string | null; scheduledTime?: string | null; createdAt?: Date | string | null }>(
  taches: T[], ctx?: { aujourdhui: string; maintenantMin: number },
): T[] {
  // Les tâches d'atelier de contenu ont aussi une échéance (la veille du premier post).
  // « Relancer X » est tenue par la date que le prospect a demandée : jamais avancée ni repoussée.
  return taches.filter((t) => !t.completed && t.contentId == null && echeanceAtelier(t) == null && t.source !== "relance_prospect"
    && t.source !== "vie_perso"
    // Un créneau régulier n'existe qu'une fois par jour (tasks_ritual_date_uq), une heure fixe est un choix.
    && t.ritualId == null && t.schedulingMode !== "fixed"
    // Ce passage part tout seul à chaque tâche cochée : ce qui est passé attend la reprise du soir.
    && !(ctx && ((t.scheduledDate && t.scheduledDate < ctx.aujourdhui) || gardeSonHeurePassee(t, ctx))));
}
