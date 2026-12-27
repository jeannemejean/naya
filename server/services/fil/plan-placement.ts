// Placement glissant du plan à rebours (spec 2026-12-02, décision 10) : seules les 2 prochaines
// semaines sont dans le calendrier. À chaque passage (validation, puis auto-planner du matin),
// la fenêtre avance ; `placeJusqua` et la clé de chaque occurrence empêchent tout doublon.
// Les leviers pilotés par un outil existant (`module`) ne créent aucune tâche.
import { friseDuPlan, type PlanPrepare } from "../methodes/preparer";
import { jourTravailleSuivant, lundiIso, tachesDeLaCouche, type Couche } from "../cerveau/couche";
import type { Frise, LevierFrise, PhaseFrise } from "../methodes/frise";
import type { InsertRepriseTache, PlanObjectif } from "@shared/schema";
import { ENERGIE_DE_NATURE, type Nature } from "@shared/profil-journee";
import { randomUUID } from "crypto";
import { depsPlacementPlan, type DepsPlacementPlan, type TachePlacee } from "./plan-placement-deps";
import { traiterEvenements } from "./plan-evenements";
import type { DepsEvenements } from "./plan-evenements-deps";
import { joursDePlacement } from "../strategie/photo";

export const FENETRE_JOURS = 14;
const DUREE_TACHE = 45;
const PERIODE: Record<string, number> = { jour: 1, semaine: 7, deux_semaines: 14, mois: 30 };

const JOUR = 86_400_000;
export const jourPlus = (j: string, n: number) => new Date(Date.parse(j + "T00:00:00Z") + n * JOUR).toISOString().slice(0, 10);

export type TachePrevue = {
  titre: string; date: string; milestoneId: number; critique: boolean;
  echeanceDure: string | null; noeud: string; cle: string; pourquoi: string;
  /** Un jour non travaillé reporte l'occurrence au jour suivant, sauf pour un rythme quotidien. */
  deplacable: boolean;
  /** Nature du nœud (lot d) : écrite en type d'énergie, lue par le rangement du matin. */
  nature?: Nature;
  /** Cerveau, lot 2 : champs ajoutés à actionData (genre de tâche de vague, campagne de prospection). */
  actionPlus?: Record<string, unknown>;
};

/**
 * PURE. L'étape en cours d'un objectif : la première, par ordre, active ou débloquée. Une étape
 * confirmée débloque la suivante (`unlocked`) sans la passer `active`.
 */
export function etapeEnCours(etapes: { id: number; status: string; order: number | null }[]): { id: number } | undefined {
  const e = [...etapes].sort((x, y) => (x.order ?? 0) - (y.order ?? 0)).find((x) => x.status === "active" || x.status === "unlocked");
  return e ? { id: e.id } : undefined;
}

/** PURE. Dates d'occurrence d'un levier dans [de, a] (aucune s'il a un module ou pas de cadence). */
export function occurrences(l: LevierFrise, phases: PhaseFrise[], de: string, a: string, ancre?: string): string[] {
  if (l.module || !l.cadence || l.cadence.min <= 0) return [];
  const depart = ancre ?? phases.find((p) => p.numero === l.phaseDebut)?.debut ?? phases[0]?.debut;
  if (!depart) return [];
  const pas = PERIODE[l.cadence.par] / l.cadence.min;
  const dates: string[] = [];
  for (let k = 0; ; k++) {
    const d = jourPlus(depart, Math.floor(k * pas));
    if (d > a) break;
    if (d >= de && dates.at(-1) !== d) dates.push(d);
  }
  return dates;
}

const ecartJours = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / JOUR);

/**
 * PURE. Le départ qui continue le rythme des répétitions déjà posées (dates croissantes). À plusieurs
 * par période, la dernière peut être la première ou la deuxième de sa période : on garde le rang qui
 * explique le plus de répétitions récentes.
 */
export function departDuRythme(cadence: { min: number; par: keyof typeof PERIODE }, posees: string[]): string {
  const periode = PERIODE[cadence.par], derniere = posees.at(-1)!;
  const decalages = Array.from({ length: cadence.min }, (_, k) => Math.floor((k * periode) / cadence.min));
  let depart = derniere, meilleur = -1;
  for (const decalage of decalages) {
    const essai = jourPlus(derniere, -decalage);
    const n = posees.slice(-2 * cadence.min).filter((d) => decalages.includes(((ecartJours(essai, d) % periode) + periode) % periode)).length;
    if (n > meilleur) { meilleur = n; depart = essai; }
  }
  return depart;
}

/**
 * Début réel d'un levier : sa phase prévue, ou plus tôt si cette phase est devenue active en avance.
 * Une phase plus loin, il continue sur le rythme de ses dernières répétitions posées : repartir de la date
 * prévue, ou d'une ouverture annulée depuis, donnerait d'autres jours, en double du calendrier.
 */
function ancreDuLevier(l: LevierFrise, frise: Frise, phaseActive: number, phaseDepuis: string | null, posees?: string[]): string | undefined {
  const prevu = frise.phases.find((p) => p.numero === l.phaseDebut)?.debut;
  if (!prevu) return prevu;
  if (l.phaseDebut === phaseActive) return phaseDepuis && phaseDepuis < prevu ? phaseDepuis : prevu;
  return posees?.length && l.cadence && l.cadence.min > 0 ? departDuRythme(l.cadence, posees) : prevu;
}

/** PURE. Les dates des répétitions déjà posées de chaque levier, dans l'ordre. */
export function repetitionsPosees(cles: Iterable<string>): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const cle of [...cles].filter((c) => RE_OCCURRENCE.test(c)).sort()) {
    const [noeud, date] = cle.split("|");
    m.set(noeud, [...(m.get(noeud) ?? []), date]);
  }
  return m;
}

/**
 * PURE. Les tâches de la fenêtre [de, a] pour la phase active. Les étapes de la phase active se
 * font maintenant, quelle que soit la date prévue (en avance comme en retard) ; leur échéance
 * dure n'est jamais dans le passé.
 */
export function tachesDeLaFenetre(
  frise: Frise, jalons: { phase: number; milestoneId: number }[], phaseActive: number, de: string, a: string,
  phaseDepuis: string | null = null, repetitions: Map<string, string[]> = new Map(), trous = false,
): TachePrevue[] {
  const phase = frise.phases.find((p) => p.numero === phaseActive);
  const milestoneId = jalons.find((j) => j.phase === phaseActive)?.milestoneId;
  if (!phase || milestoneId == null || de > a) return [];
  const prevues: TachePrevue[] = [];
  for (const e of phase.etapes) {
    prevues.push({
      titre: e.titre, date: de, milestoneId, critique: e.critique,
      echeanceDure: e.critique ? (phase.fin > de ? phase.fin : de) : null, noeud: e.id, cle: `${e.id}|etape`,
      pourquoi: e.critique ? "Critique : tout le reste du plan en dépend." : `Étape du plan : ${e.titre}`,
      deplacable: true, nature: e.nature,
    });
  }
  for (const l of phase.leviers) {
    const posees = l.phaseDebut === phaseActive ? undefined : repetitions.get(l.id);
    const ancre = ancreDuLevier(l, frise, phaseActive, phaseDepuis, posees) ?? phase.debut;
    const derniere = posees?.at(-1);
    // Jusqu'à la dernière posée, tout est déjà au calendrier (ou en a été retiré) : la suite seulement.
    // `trous` : des vacances retirées, dont les répétitions n'ont jamais été posées.
    const dates = occurrences(l, frise.phases, de, a, ancre).filter((d) => trous || !derniere || d > derniere);
    const n = l.cadence?.min ?? 1;
    const pas = l.cadence ? PERIODE[l.cadence.par] / n : 1;
    for (const d of dates) {
      const k = Math.ceil(ecartJours(ancre, d) / pas - 1e-9); // les dates sont arrondies vers le bas : le rang, vers le haut
      prevues.push({
        titre: n === 1 ? l.nom : `${l.nom} (${(k % n) + 1}/${n})`, date: d, milestoneId,
        critique: l.critique, echeanceDure: null, noeud: l.id, cle: `${l.id}|${d}`,
        pourquoi: l.critique ? `Critique : « ${l.nom} » bloque d'autres leviers.` : `Levier du plan : ${l.nom}`,
        deplacable: l.cadence?.par !== "jour", nature: l.nature,
      });
    }
  }
  return prevues.sort((x, y) => x.date.localeCompare(y.date));
}

/**
 * PURE. Une tâche déjà créée compte comme placée (pas recréée), sauf si l'annulation d'une avance
 * de la frise l'a retirée : elle reviendra quand la phase sera de nouveau active.
 */
export function compteCommePlacee(t: { archivedAt: unknown; actionData: unknown }): boolean {
  return !(t.archivedAt && (t.actionData as { annulee?: unknown } | null)?.annulee === true);
}

const RE_OCCURRENCE = /^[^|]+\|\d{4}-\d{2}-\d{2}$/;

/**
 * PURE. Phase finie : les répétitions des semaines passées, encore ouvertes, que la suivante
 * remplace. La semaine en cours reste entière, comme une répétition tombée un jour non travaillé et
 * reportée à cette semaine. Seulement celles qui portent le nom du levier : une tâche précisée (« Relancer
 * Adidas… ») est un vrai travail, elle reste. Un jour choisi à la main, à venir, reste aussi.
 */
export function repetitionsPassees(frise: Frise, placees: Map<string, TachePlacee>, aujourdhui: string, ouvre: (iso: string) => boolean = () => true): TachePlacee[] {
  const lundi = lundiIso(aujourdhui);
  const noms = new Map<string, string>();
  for (const p of frise.phases) for (const l of p.leviers) noms.set(l.id, l.nom);
  return [...placees].filter(([cle, t]) => {
    if (!RE_OCCURRENCE.test(cle) || t.completed || t.archivee) return false;
    const [noeud, date] = cle.split("|");
    const nom = noms.get(noeud);
    if (!nom || (jourTravailleSuivant(date, ouvre) ?? date) >= lundi || (t.jourChoisi && t.jourChoisi >= aujourdhui)) return false;
    return t.titre === nom || (t.titre.startsWith(`${nom} (`) && /^\(\d+\/\d+\)$/.test(t.titre.slice(nom.length + 1)));
  }).map(([, t]) => t);
}

/**
 * PURE. Les liens « doit exister avant » entre tâches du plan. Une tâche dépend de chaque étape
 * de la phase active dont son nœud dépend, et, pour un levier prérequis, de sa dernière
 * occurrence à sa date ou avant (dans `prevues`, qui comprend les tâches déjà placées). Rien vers
 * une phase passée (déjà confirmée) ni vers un levier sans tâche (module).
 */
export function liensDeLaFenetre(
  frise: Frise, phaseActive: number, prevues: { cle: string; noeud: string; date: string }[],
): { cle: string; dependDeCle: string }[] {
  const etapesActives = new Set(frise.phases.find((p) => p.numero === phaseActive)?.etapes.map((e) => e.id) ?? []);
  const noeuds = new Map<string, { dependDe: string[] }>();
  for (const p of frise.phases) for (const n of [...p.etapes, ...p.leviers]) noeuds.set(n.id, n);
  const parLevier = new Map<string, { cle: string; date: string }[]>();
  for (const t of prevues) if (RE_OCCURRENCE.test(t.cle)) parLevier.set(t.noeud, [...(parLevier.get(t.noeud) ?? []), t]);
  const liens: { cle: string; dependDeCle: string }[] = [];
  for (const t of prevues) {
    for (const d of noeuds.get(t.noeud)?.dependDe ?? []) {
      if (etapesActives.has(d)) { liens.push({ cle: t.cle, dependDeCle: `${d}|etape` }); continue; }
      const avant = (parLevier.get(d) ?? []).filter((o) => o.date <= t.date).sort((x, y) => y.date.localeCompare(x.date))[0];
      if (avant) liens.push({ cle: t.cle, dependDeCle: avant.cle });
    }
  }
  return liens;
}

/**
 * PURE. Les suites d'un levier fait (R9) : pour chaque `declenche` vers un levier avec des délais,
 * une tâche à `fait + délai` (jamais dans le passé). Une cible étape ne crée rien.
 */
export function declenchementsAFaire(
  frise: Frise, faites: { id: number; noeud: string; titre: string; completedAt: string }[], aujourdhui: string,
): TachePrevue[] {
  const leviers = new Map<string, LevierFrise>();
  for (const p of frise.phases) for (const l of p.leviers) leviers.set(l.id, l);
  const res: TachePrevue[] = [];
  for (const f of faites) {
    const source = leviers.get(f.noeud);
    if (!source) continue;
    for (const d of source.declenche) {
      const cible = leviers.get(d.cible);
      if (!cible || !d.delaisJours?.length) continue;
      for (const delai of d.delaisJours) {
        const prevu = jourPlus(f.completedAt, delai);
        res.push({
          titre: `${cible.nom} : suite de « ${f.titre} »`, date: prevu < aujourdhui ? aujourdhui : prevu,
          milestoneId: 0, critique: cible.critique, echeanceDure: null, noeud: cible.id,
          cle: `dec|${f.id}|${cible.id}|${delai}`, pourquoi: `Déclenché par « ${f.titre} » (J+${delai}).`, deplacable: true, nature: cible.nature,
        });
      }
    }
  }
  return res;
}

/** PURE. Rythme des leviers sans module (seuls ceux-là ont des tâches), en occurrences par semaine. */
export function cadencesDuPlan(frise: Frise): Map<string, { parSemaine: number; nom: string }> {
  const m = new Map<string, { parSemaine: number; nom: string }>();
  for (const p of frise.phases) for (const l of p.leviers) {
    if (l.module || !l.cadence || l.cadence.min <= 0) continue;
    m.set(l.id, { parSemaine: (l.cadence.min * 7) / PERIODE[l.cadence.par], nom: l.nom });
  }
  return m;
}

export function planPrepareDe(l: PlanObjectif): PlanPrepare {
  return {
    methodeId: l.methodeId, methodeVersion: l.methodeVersion, provisoire: l.provisoire, methode: (l.methode as any) ?? null,
    pointDeDepart: (l.pointDeDepart as any) ?? {}, ajouts: (l.ajouts as any) ?? [], reglages: (l.reglages as any) ?? [],
    echeance: String(l.echeance), echeanceProposee: false, aujourdhui: String(l.aujourdhui),
    retirees: (l.retirees as string[] | null) ?? [],
  };
}

const estJourNonTravaille = (r: { ok: false; message?: string }) => /work days|jour (non )?travaill/i.test(r.message ?? "");

/** `rendus` : des vacances retirées. Seules leurs répétitions sautées sont posées, le reste du plan attend le matin. */
export async function placerFenetre(
  userId: string, planId: number, maintenant: Date, deps: DepsPlacementPlan = depsPlacementPlan, rendus?: { debut: string; fin: string },
): Promise<{ creees: number }> {
  const ligne = await deps.lirePlan(userId, planId);
  if (!ligne || ligne.statut !== "valide") return { creees: 0 };
  const aujourdhui = deps.aujourdhui(maintenant);
  const a = jourPlus(aujourdhui, FENETRE_JOURS - 1);
  const jalons = (ligne.jalons as { phase: number; milestoneId: number }[]) ?? [];
  const active = await deps.etapeActive(userId, ligne.goalId);
  const phaseActive = jalons.find((j) => j.milestoneId === active?.id)?.phase;
  if (phaseActive == null) return { creees: 0 };
  // Nouvelle phase active (ou premier placement) : la fenêtre repart d'aujourd'hui.
  const changement = ligne.phasePlacee !== phaseActive;
  const phaseDepuis = changement ? aujourdhui : (ligne.phaseDepuis ? String(ligne.phaseDepuis) : aujourdhui);
  const suite = ligne.placeJusqua ? jourPlus(String(ligne.placeJusqua), 1) : aujourdhui;
  const de = changement || suite < aujourdhui ? aujourdhui : suite;
  const projectId = await deps.projetDe(userId, ligne.goalId);
  if (projectId == null) return { creees: 0 };
  const milestoneActif = jalons.find((j) => j.phase === phaseActive)!.milestoneId;

  const frise = friseDuPlan(planPrepareDe(ligne));
  const placees = await deps.tachesPlacees(userId, planId);
  const ids = new Map<string, number>([...placees].map(([cle, t]) => [cle, t.id]));
  const nouvelles = new Set<string>();
  const vacances = await deps.joursVacances?.(userId, aujourdhui) ?? new Set<string>();
  let creees = 0;
  /** Crée la tâche ; un jour non travaillé la décale (jusqu'à `borne`). Renvoie le jour bloquant, s'il y en a un. */
  const poser = async (t: TachePrevue, borne: string): Promise<string | null> => {
    let date = t.date;
    for (;;) {
      if (vacances.has(date) && RE_OCCURRENCE.test(t.cle)) return null; // vacances : pas de rattrapage au retour
      const r = await deps.creer(userId, {
        title: t.titre, type: "planning", category: "planning", priority: t.critique ? 1 : 2,
        projectId, goalId: ligne.goalId, milestoneId: t.milestoneId, scheduledDate: date,
        estimatedDuration: DUREE_TACHE, source: "plan_rebours", critique: t.critique, pourquoi: t.pourquoi,
        ...(t.nature ? { taskEnergyType: ENERGIE_DE_NATURE[t.nature] } : {}),
        actionData: { planId, noeud: t.noeud, cle: t.cle, ...(t.echeanceDure ? { echeanceDure: t.echeanceDure } : {}), ...(t.actionPlus ?? {}) },
      });
      if (r.ok) { creees++; ids.set(t.cle, r.tache.id); nouvelles.add(t.cle); return null; }
      if (estJourNonTravaille(r) && !t.deplacable) return null; // rythme quotidien : ce jour-là n'en a pas
      if (estJourNonTravaille(r) && jourPlus(date, 1) <= borne) { date = jourPlus(date, 1); continue; }
      if (estJourNonTravaille(r)) return t.date;
      console.warn(`[fil/plan] tâche « ${t.titre} » refusée : ${r.message ?? r.status}`);
      return null;
    }
  };

  if (rendus) {
    // Déjà placé jusque-là seulement : plus loin, ou à une nouvelle phase, le passage du matin s'en charge.
    const placee = ligne.placeJusqua ? String(ligne.placeJusqua) : "";
    if (changement) return { creees: 0 };
    const debut = rendus.debut < aujourdhui ? aujourdhui : rendus.debut, fin = rendus.fin < placee ? rendus.fin : placee;
    for (const t of tachesDeLaFenetre(frise, jalons, phaseActive, debut, fin, phaseDepuis, repetitionsPosees(placees.keys()), true)) {
      if (RE_OCCURRENCE.test(t.cle) && !ids.has(t.cle)) await poser(t, fin);
    }
    return { creees };
  }
  const ouvre = deps.joursTravailles ? await deps.joursTravailles(userId).catch(() => () => true) : () => true;
  // Phase suivante ouverte : les répétitions des semaines passées sont rangées (jamais cochées) et
  // notées. Celles de cette semaine et d'après restent : les leviers continuent d'une phase à l'autre.
  const rangees = new Set<number>();
  if (deps.archiverTache && ligne.phasePlacee != null && phaseActive > ligne.phasePlacee) {
    const lignes: InsertRepriseTache[] = [];
    const lot = randomUUID();
    for (const t of repetitionsPassees(frise, placees, aujourdhui, ouvre)) {
      try { await deps.archiverTache(userId, t.id); }
      catch (e: any) { console.error(`[fil/plan] rangement de la tâche ${t.id} :`, e?.message ?? e); continue; }
      rangees.add(t.id);
      lignes.push({
        userId, lot, taskId: t.id, action: "perimee", raison: "Cette semaine-là est passée : la prochaine fois est déjà prévue par ton plan.",
        avant: { title: t.titre, scheduledDate: t.jour ?? null }, apres: {},
      });
    }
    if (lignes.length) await deps.journal?.(lignes).catch((e: any) => console.error("[fil/plan] journal du rangement :", e?.message ?? e));
  }
  // Suites des leviers faits (R9), avant la fenêtre : une fenêtre pleine ne les bloque pas.
  const faites = [...placees.values()].filter((t) => t.completed && t.completedAt)
    .map((t) => ({ id: t.id, noeud: t.noeud, titre: t.titre, completedAt: t.completedAt! }));
  for (const t of declenchementsAFaire(frise, faites, aujourdhui)) {
    if (!ids.has(t.cle)) await poser({ ...t, milestoneId: milestoneActif }, jourPlus(t.date, FENETRE_JOURS - 1));
  }
  // Cerveau, lot 2 : la couche prospection validée (tâches de vague, recherche des pistes) et
  // l'activation de la recherche de prospects à J-7 (une seule fois : clé notée dans `evenements`).
  const couche = (ligne as any).couche as Couche | null | undefined;
  // Couche remplacée : les tâches non faites dont la clé n'existe plus dans la couche actuelle sont archivées.
  if (deps.archiverTache) {
    const actuelles = new Set(couche?.campagnes?.length
      ? tachesDeLaCouche(couche, { aujourdhui, joursTravailles: () => true, jusqua: "9999-12-31" }).map((t) => t.cle)
      : []);
    for (const [cle, t] of placees) {
      if (!cle.startsWith("couche|") || t.completed || t.archivee || actuelles.has(cle)) continue;
      await deps.archiverTache(userId, t.id).catch((e: any) => console.error("[cerveau] archivage d'une tâche de couche :", e?.message ?? e));
      ids.delete(cle);
    }
  }
  if (couche?.campagnes?.length) {
    const vus = new Set<string>(((ligne.evenements as string[] | null) ?? []));
    for (const t of tachesDeLaCouche(couche, { aujourdhui, joursTravailles: ouvre, jusqua: a })) {
      const c = (couche.campagnes as any[]).find((x) => x?.cle === t.campagneCle);
      const jourVague = t.cle.split("|")[2];
      if (t.genre === "activer_routine") {
        // Une seule activation par campagne : si Jeanne remet la recherche en pause, les vagues
        // suivantes ne la relancent pas.
        const cleCampagne = `couche|${t.campagneCle}|activer`;
        if (t.date > aujourdhui || vus.has(cleCampagne) || jourVague < aujourdhui || c?.prospectionCampaignId == null) continue;
        await deps.activerSourcing?.(userId, c.prospectionCampaignId, maintenant).catch((e: any) => console.error("[cerveau] activation du sourcing :", e?.message ?? e));
        await deps.noterEvenement?.(planId, cleCampagne);
        vus.add(cleCampagne);
        continue;
      }
      if (ids.has(t.cle)) continue;
      let date = t.date;
      if (date < aujourdhui) {
        if (t.genre !== "recherche") continue; // une vague passée n'a plus de tâche
        date = aujourdhui;
      }
      await poser({
        titre: t.titre, date, milestoneId: milestoneActif, critique: t.critique,
        echeanceDure: t.genre === "lancer" ? t.date : null, noeud: `couche:${t.campagneCle}`, cle: t.cle,
        pourquoi: t.pourquoi, deplacable: true, nature: t.nature,
        actionPlus: { cerveau: { genre: t.genre, prospectionCampaignId: c?.prospectionCampaignId ?? null } },
      }, t.genre === "recherche" ? a : t.genre === "valider" ? jourPlus(jourVague, -1) : jourVague);
    }
  }
  // Fenêtre déjà placée : seules les étapes de la phase active sont revues (une étape retirée par
  // l'annulation d'une avance revient quand la phase redevient active).
  const fenetrePlacee = de > a;
  const repetitions = repetitionsPosees(placees.keys());
  let prevues = fenetrePlacee
    ? tachesDeLaFenetre(frise, jalons, phaseActive, aujourdhui, aujourdhui, phaseDepuis, repetitions).filter((t) => t.cle.endsWith("|etape"))
    : tachesDeLaFenetre(frise, jalons, phaseActive, de, a, phaseDepuis, repetitions);
  // Une stratégie (spec 2026-12-27) : chaque tâche de l'étape a son jour, montré à la pose. Au-delà de la
  // fenêtre, elle attend qu'elle arrive.
  const photo = await deps.photoDuPlan?.(userId, planId);
  if (photo?.length) {
    const debutPrevu = frise.phases.find((p) => p.numero === phaseActive)?.debut ?? aujourdhui;
    const jours = joursDePlacement(photo, phaseActive, debutPrevu, phaseDepuis);
    prevues = prevues.flatMap((t) => {
      const jour = jours.get(t.cle);
      if (!jour) return [t];
      return jour > a ? [] : [{ ...t, date: jour < aujourdhui ? aujourdhui : jour }];
    });
  }
  let bloque: string | null = null;
  for (const t of prevues) {
    if (ids.has(t.cle)) continue;
    const b = await poser(t, a);
    if (b && (!bloque || b < bloque)) bloque = b;
  }
  // Liens « doit exister avant » : fenêtre + tâches déjà placées ; seulement ceux qui touchent une
  // tâche créée maintenant (les autres existent déjà).
  const connues = new Map<string, { cle: string; noeud: string; date: string }>();
  for (const [cle, t] of placees) {
    if (t.archivee || rangees.has(t.id)) continue; // rangée : elle ne sera pas faite, rien ne l'attend
    if (cle.endsWith("|etape") || RE_OCCURRENCE.test(cle)) connues.set(cle, { cle, noeud: t.noeud, date: cle.split("|")[1] });
  }
  for (const t of prevues) connues.set(t.cle, t);
  for (const l of liensDeLaFenetre(frise, phaseActive, [...connues.values()])) {
    if (!nouvelles.has(l.cle) && !nouvelles.has(l.dependDeCle)) continue;
    const x = ids.get(l.cle), y = ids.get(l.dependDeCle);
    if (x != null && y != null) await deps.lier(userId, x, y).catch(() => false);
  }
  if (fenetrePlacee) return { creees };
  await deps.majPlacement(planId, { placeJusqua: bloque ? jourPlus(bloque, -1) : a, phasePlacee: phaseActive, phaseDepuis });
  return { creees };
}

/** Tous les plans valides de l'utilisatrice (auto-planner du matin). Un échec n'arrête rien. */
export async function placerFenetresActives(
  userId: string, maintenant: Date, deps: DepsPlacementPlan = depsPlacementPlan, depsEv?: DepsEvenements,
): Promise<void> {
  for (const id of await deps.plansValides(userId)) {
    // Les signaux d'abord (une réponse positive fait avancer la frise) : la nouvelle phase est
    // placée le matin même. traiterEvenements ne lève jamais.
    await traiterEvenements(userId, id, maintenant, depsEv);
    try { await placerFenetre(userId, id, maintenant, deps); }
    catch (e: any) { console.error(`[fil/plan] placement du plan ${id} :`, e?.message ?? e); }
  }
}

/** Vacances retirées : les répétitions des plans que le placement avait sautées ces jours-là reviennent. */
export async function reposerRepetitions(userId: string, rendus: { debut: string; fin: string }, maintenant: Date, deps: DepsPlacementPlan = depsPlacementPlan): Promise<void> {
  for (const id of await deps.plansValides(userId)) {
    try { await placerFenetre(userId, id, maintenant, deps, rendus); }
    catch (e: any) { console.error(`[fil/plan] répétitions du plan ${id} après des vacances :`, e?.message ?? e); }
  }
}
