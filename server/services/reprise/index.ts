// Reprise des tâches non faites (spec 2026-10-26-naya-reprise-intelligente-design.md).
//
// Remplace les deux reports aveugles (6 h et fin de journée) : chaque tâche en retard suit
// la règle de son propriétaire (tri.ts), Naya décide du reste au regard des objectifs
// (decision.ts), tout est replacé là où il y a vraiment la place (placement.ts), et chaque
// changement est journalisé pour la carte « Ce que j'ai repris » et l'annulation.
import { plusLonguePlage } from "../schedule-repack";
import { randomUUID } from "crypto";
import { lundiDe, plusJours, etatPost } from "@shared/atelier";
import { horsViePerso } from "@shared/vie-perso";
import { dansLaFenetre, horairesDe, minutesTravaillees } from "@shared/journee";
import type { InsertRepriseTache, RepriseTache } from "@shared/schema";
import { grilleCreneaux, heureDeCreneau, joursTravailles, hhmmToMin, minToHHMM, type PlacementDeps } from "../campagne/placement";
import { echeanceTache, estTachePublier, jourDuPost, postAProduire } from "../campagne/production";
import { maxTasksForDay } from "../day-sizing";
import { classer, planRepriseAtelier, estTacheAtelier } from "./tri";
import { normaliserDecisions, decisionParDefaut, type Decision, type EntreePrompt, type SortieReprise, type TacheAReprendre } from "./decision";
import { placerElements, type ElementAPlacer } from "./placement";
import { deciderJoursPosts, estPostManque, type Campagne, type PostManque, type SortiePosts } from "./posts";
import { wallClockToInstant } from "../../utils/timezone";
import { estPerimee } from "../orchestre/contrainte";
import { marquesDeFusion, marquesDePartie } from "../fil/taches-du-plan";
import { marqueDOrigine } from "../projets/origine";
import { genrePlan, dependantsAPousser, etalerRetard, echeanceRepoussee } from "./plan";

type Tache = Record<string, any> & { id: number; title: string; taskType: string; scheduledDate: string | null };

/** Au-delà, les plus anciennes sont gardées telles quelles : la réponse doit tenir. */
export const MAX_TACHES_IA = 40;
/** Fenêtre de placement : trois semaines de jours ouvrés au plus. */
const HORIZON_JOURS = 21;
/** Tâches en retard remontées jusqu'à deux mois en arrière. */
const RECUL_JOURS = 60;
/** Posts jamais partis : un mois en arrière au plus (au-delà, ils ne se rattrapent plus). */
const RECUL_POSTS = 30;

export interface DepsReprise extends PlacementDeps {
  getTasksInRange(userId: string, startDate: string, endDate: string): Promise<any[]>;
  updateTask(id: number, patch: any): Promise<any>;
  createTask(task: any): Promise<any>;
  getContentById(id: number, userId: string): Promise<any>;
  fixOverlappingTasks(userId: string, fromDate: string): Promise<unknown>;
  /** Créneaux réguliers : qui suit qui (le montage après la séance). Absent : aucun lien. */
  getActiveRituals?(userId: string): Promise<Array<{ id: number; apresRitualId?: number | null; indispensable?: boolean | null }>>;
  /** L'occurrence de ce rituel déjà en base ce jour-là, terminée ou archivée comprise (une seule par jour). */
  occurrenceDuRituel?(ritualId: number, date: string): Promise<{ id: number } | undefined>;
  ajouterReprises(lignes: InsertRepriseTache[]): Promise<void>;
  /** Noms des projets et intitulés des objectifs, pour le prompt. */
  libelles(userId: string): Promise<{ projets: Map<number, string>; objectifs: Map<number, string> }>;
  /** Rendez-vous de l'agenda (Google) sur la période : la grille les évite d'emblée. */
  evenementsAgenda?(userId: string, debut: string, fin: string): Promise<Array<{ date: string; startTime: string; endTime: string; allDay?: boolean }>>;
  /** L'avis de Naya ; null si l'IA n'est pas disponible (panne, budget). */
  decider(userId: string, entree: Omit<EntreePrompt, "contexte">): Promise<SortieReprise | null>;
  /** Posts jamais partis : modifier le post (date), lire ses campagnes, l'avis de Naya. */
  updateContent?(id: number, patch: any): Promise<any>;
  campagnes?(userId: string): Promise<Map<number, Campagne>>;
  /** Le premier jour de chaque salon : son annonce sort avant. */
  salons?(userId: string): Promise<Map<number, string>>;
  deciderPosts?(userId: string, entree: { aujourdhui: string; cible: string; fin: string; posts: PostManque[]; campagnes: Map<number, Campagne>; dejaPrevus: Array<{ title?: string | null; platform?: string | null; jour: string }> }): Promise<SortiePosts | null>;
  /** Liens « doit exister avant » entre tâches non faites (plan à rebours). Absent : aucun lien. */
  aretesDependances?(userId: string): Promise<{ taskId: number; dependsOnTaskId: number }[]>;
  /** Échéance et rythme des leviers de chaque plan à rebours (rattrapage d'une cadence). */
  cadencesDesPlans?(userId: string, planIds: number[]): Promise<Map<number, { echeance: string; cadences: Map<string, { parSemaine: number; nom: string }> }>>;
  /** Le retard ne tient pas en 3 semaines : l'échéance proposée (jamais plus tôt qu'une déjà proposée). */
  suggererEcheance?(planId: number, date: string): Promise<void>;
  /** Atelier des semaines qui reçoivent des posts reprogrammés (idempotent). */
  placerAteliers?(userId: string, posts: any[], aujourdhui: string): Promise<unknown>;
}

export interface OptionsReprise {
  userId: string;
  aujourdhui: string;
  /** Premier jour où replacer (aujourd'hui le matin, le prochain jour ouvré le soir). */
  cible: string;
  /** Les tâches d'aujourd'hui sont-elles « en retard » ? (oui en fin de journée) */
  inclureAujourdhui: boolean;
  /** Redémarrage : les compteurs de reports repartent de zéro, les tâches ne sont pas en cause. */
  reinitialiserReports?: boolean;
  /** L'heure qu'il est (minutes, Paris) : replacée aujourd'hui, une tâche va après. Le re-tassage ne
   *  rattrape plus une heure passée (arbitrage du 17 sept. 2026). */
  maintenantMin?: number;
  /** false : pas d'appel à Naya, tout est gardé (le placement reste intelligent). */
  ia?: boolean;
}

export interface BilanReprise { replacees: number; modifiees: number; archivees: number; creees: number; postsReprogrammes: number; postsRetires: number }

const etat = (t: Tache) => ({
  title: t.title ?? null, description: t.description ?? null, estimatedDuration: t.estimatedDuration ?? null,
  scheduledDate: t.scheduledDate ?? null, scheduledTime: t.scheduledTime ?? null, scheduledEndTime: t.scheduledEndTime ?? null,
});

/** Nombre de tâches qu'une journée supporte (même calcul que la génération quotidienne). `type` : son réglage dans le Planning. */
export function plafondDeLaJournee(prefs: any, type?: string | null): number {
  const energie = prefs?.currentEnergyLevel === "depleted" ? 0.4 : prefs?.currentEnergyLevel === "low" ? 0.6
    : prefs?.currentEnergyLevel === "medium" ? 0.8 : 1.0;
  return maxTasksForDay({ availableMin: Math.max(60, minutesTravaillees(type, horairesDe(prefs), prefs?.lunchBreakEnabled !== false)), energyFactor: energie, bufferMin: Math.min(30, Math.max(0, prefs?.bufferMin ?? 10)) });
}

// Vie perso hors plafond de travail (elle occupe ses soirs et week-ends, pas une place de tâche).
export const compte = (t: Tache) => !t.completed && t.type !== "milestone" && t.source !== "milestone" && t.source !== "vie_perso";

/** « 2026-10-27 » → « mardi 27 octobre » (raisons du journal, lues telles quelles). */
const jourLong = (j: string) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${j}T12:00:00Z`));

/** « Séances photo — Jeanne » → « Séances photo ». */
const titreRituel = (t?: string | null) => (t ?? "").split(" — ")[0].trim();

export async function reprendreTaches(deps: DepsReprise, o: OptionsReprise): Promise<BilanReprise> {
  const journal: InsertRepriseTache[] = [];
  // Écrit au fil du passage, pas seulement à la fin : un passage interrompu (déploiement, erreur)
  // laissait des tâches archivées ou déplacées sans rien à l'écran ni moyen d'annuler.
  const viderJournal = async () => {
    const lignes = [...journal];
    if (!lignes.length) return;
    await deps.ajouterReprises(lignes);
    journal.splice(0, lignes.length);
  };
  try {
    return await passage(deps, o, journal, viderJournal);
  } catch (e) {
    await viderJournal().catch((x: any) => console.error(`[Reprise] journal non écrit user=${o.userId} :`, x?.message ?? x));
    throw e;
  }
}

async function passage(deps: DepsReprise, o: OptionsReprise, journal: InsertRepriseTache[], viderJournal: () => Promise<void>): Promise<BilanReprise> {
  const bilan: BilanReprise = { replacees: 0, modifiees: 0, archivees: 0, creees: 0, postsReprogrammes: 0, postsRetires: 0 };
  const { userId, aujourdhui, cible } = o;
  const prefs = await deps.getUserPreferences(userId);
  if (prefs?.planningStatus === "paused") return bilan;

  const finRetard = o.inclureAujourdhui ? aujourdhui : plusJours(aujourdhui, -1);
  const fin = plusJours(cible, HORIZON_JOURS);
  const [anciennes, aVenir] = await Promise.all([
    deps.getTasksInRange(userId, plusJours(aujourdhui, -RECUL_JOURS), finRetard),
    deps.getTasksInRange(userId, cible, fin),
  ]);
  const enRetard = (anciennes as Tache[]).filter((t) => !t.completed && !t.archivedAt && t.scheduledDate && t.scheduledDate <= finRetard);
  // Le vivier (chef d'orchestre, spec 2026-11-19 §3) : une tâche à venir dont l'échéance souple est
  // dépassée de plus de 14 jours a été repoussée sans fin vers l'avant ; elle n'est jamais « en
  // retard » et bouchait les semaines suivantes. Naya la juge avec les tâches en retard.
  const idsEnRetard = new Set(enRetard.map((t) => t.id));
  const perimees = (aVenir as Tache[]).filter((t) => !t.completed && !t.archivedAt && !idsEnRetard.has(t.id) && estPerimee(t, aujourdhui));
  const idsPerimees = new Set(perimees.map((t) => t.id));

  const { isWorkDay, demi } = await joursTravailles(deps, userId, cible, fin);
  const jours: string[] = [];
  for (let d = cible; d <= fin; d = plusJours(d, 1)) if (isWorkDay(d)) jours.push(d);
  // L'agenda d'abord : sans lui, la grille voyait un trou là où il y avait un rendez-vous, la
  // vérification en base décalait l'heure après la fin de journée, et le re-tassage
  // renvoyait la tâche de jour en jour (essai du 26 oct. : une tâche du 28 partie au 17 nov.).
  const agenda = await (deps.evenementsAgenda?.(userId, cible, fin) ?? Promise.resolve([])).catch(() => []);
  const rendezVous = agenda
    .filter((e) => !e.allDay && /^\d{2}:\d{2}$/.test(e.startTime) && /^\d{2}:\d{2}$/.test(e.endTime))
    .map((e) => ({ scheduledDate: e.date, scheduledTime: e.startTime, estimatedDuration: Math.max(0, hhmmToMin(e.endTime) - hhmmToMin(e.startTime)) }));
  const grille = grilleCreneaux(prefs, [...aVenir, ...rendezVous], demi);
  const plage = plusLonguePlage({
    dayStartMin: hhmmToMin(prefs?.workDayStart || "09:00"), dayEndMin: hhmmToMin(prefs?.workDayEnd || "18:00"),
    lunchStartMin: hhmmToMin(prefs?.lunchBreakStart || "12:00"), lunchEndMin: hhmmToMin(prefs?.lunchBreakEnd || "13:00"),
    lunchEnabled: prefs?.lunchBreakEnabled !== false,
  });
  const plancher = (j: string) => (j === aujourdhui ? o.maintenantMin ?? 0 : 0);
  if (plancher(cible) > 0) grille.occuper(cible, "00:00", plancher(cible));
  const dejaPrevues = new Map<string, number>();
  for (const t of aVenir as Tache[]) if (t.scheduledDate && compte(t)) dejaPrevues.set(t.scheduledDate, (dejaPrevues.get(t.scheduledDate) ?? 0) + 1);

  const lot = randomUUID();
  /** Une tâche qui refuse l'écriture ne fait pas tomber tout le passage (10 déc. 2026 : un rituel en
   *  double, et plus rien n'était repris). Rend false : elle reste où elle est, le lendemain la revoit. */
  const ecrire = async (id: number, patch: Record<string, unknown>): Promise<boolean> => {
    try { await deps.updateTask(id, patch); return true; }
    catch (e: any) { console.error(`[Reprise] tâche ${id} laissée à sa place user=${userId} :`, e?.message ?? e); return false; }
  };
  /** Relit les tâches : celles qui ont été cochées, déplacées ou retirées depuis le début du passage
   *  (l'avis de Naya prend une minute ou deux) ne sont plus à reprendre. */
  const changeesDepuis = async (): Promise<(t: Tache) => boolean> => {
    const debut = plusJours(aujourdhui, -RECUL_JOURS);
    const fraiches = new Map(((await deps.getTasksInRange(userId, debut, fin)) as Tache[]).map((t) => [t.id, t]));
    return (t) => {
      const f = fraiches.get(t.id);
      if (!f) return !!t.scheduledDate && t.scheduledDate >= debut && t.scheduledDate <= fin; // hors de la plage relue : on ne sait pas
      return !!f.completed || !!f.archivedAt || f.scheduledDate !== t.scheduledDate || (f.scheduledTime ?? null) !== (t.scheduledTime ?? null);
    };
  };
  const noter = (t: Tache, action: string, raison: string, apres: Record<string, unknown>) =>
    journal.push({ userId, lot, taskId: t.id, action, raison, avant: etat(t), apres });
  const archiver = async (t: Tache, raison: string, action = "perimee") => {
    // Vivier : l'échéance périmée part avec l'archive ; sinon une annulation renverrait la tâche
    // au tri dès le lendemain.
    if (!await ecrire(t.id, idsPerimees.has(t.id) ? { archivedAt: new Date(), dueDate: null } : { archivedAt: new Date() })) return;
    noter(t, action, raison, { ...etat(t), archive: true });
    bilan.archivees++;
  };

  // ── 0. Les posts jamais partis : reprogrammés ou retirés, AVANT le tri (leurs étapes et
  //       leur atelier suivent alors leur nouveau jour). ──
  const dejaTraitees = new Set<number>();
  if (deps.getPostsEntre && deps.updateContent) {
    const jourParis = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(d));
    const heureParis = (d: Date | string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(d));
    const proches = await deps.getPostsEntre(userId, new Date(`${plusJours(aujourdhui, -RECUL_POSTS)}T00:00:00Z`), new Date(`${plusJours(fin, 1)}T00:00:00Z`));
    let manques = (proches as any[]).filter((p) => p.scheduledFor && jourParis(p.scheduledFor) >= plusJours(aujourdhui, -RECUL_POSTS) && estPostManque(p, jourParis(p.scheduledFor), finRetard));
    if (manques.some((p) => p.salonId != null)) {
      const salons = (await deps.salons?.(userId).catch((e: any) => { console.error(`[Reprise] salons illisibles user=${userId} :`, String(e?.message ?? e).slice(0, 200)); return null; })) ?? new Map<number, string>();
      // Salon inconnu : ses posts ne bougent pas, plutôt qu'une annonce après la date.
      manques = manques.filter((p) => p.salonId == null || salons.has(p.salonId))
        .map((p) => (p.salonId == null ? p : { ...p, salon: { role: p.salonRole ?? "annonce", auPlusTard: ["jour", "apres"].includes(p.salonRole) ? null : plusJours(salons.get(p.salonId)!, -1) } }));
    }
    if (manques.length > 0) {
      const dejaPrevus = (proches as any[])
        .filter((p) => p.scheduledFor && jourParis(p.scheduledFor) >= cible && !manques.some((m) => m.id === p.id))
        .map((p) => ({ title: p.title, platform: p.platform, jour: jourParis(p.scheduledFor) }));
      const campagnes = (await deps.campagnes?.(userId).catch(() => null)) ?? new Map<number, Campagne>();
      const finPosts = plusJours(cible, 13);
      let sortie: SortiePosts | null = null;
      if (o.ia !== false && deps.deciderPosts) {
        sortie = await deps.deciderPosts(userId, { aujourdhui, cible, fin: finPosts, posts: manques, campagnes, dejaPrevus })
          .catch((e: any) => { console.error(`[Reprise] avis sur les posts indisponible user=${userId} :`, e?.message ?? e); return null; });
      }
      const decisions = deciderJoursPosts({ posts: manques, sortie, cible, fin: finPosts, dejaPrevus, jourDe: (p) => jourParis(p.scheduledFor), estTravaille: isWorkDay });
      const reprogrammes: any[] = [];
      for (const d of decisions) {
        const p = manques.find((x) => x.id === d.id)!;
        // Reprogrammé, publié ou retiré pendant que Naya réfléchissait : sa nouvelle date fait foi.
        const frais = await deps.getContentById(p.id, userId).catch(() => null);
        if (!frais?.scheduledFor || new Date(frais.scheduledFor).getTime() !== new Date(p.scheduledFor).getTime()
          || !estPostManque(frais, jourParis(frais.scheduledFor), finRetard)) continue;
        const avant = { title: p.title, scheduledFor: new Date(p.scheduledFor).toISOString(), scheduledDate: jourParis(p.scheduledFor) };
        if (d.action === "retirer") {
          await deps.updateContent(p.id, { scheduledFor: null });
          // Ses étapes de production n'ont plus d'objet : archivées avec lui, restaurées avec lui.
          const liees = deps.getTasksForContents ? await deps.getTasksForContents(userId, [p.id]) : [];
          const archivees: number[] = [];
          for (const t of liees as any[]) if (!t.completed && !t.archivedAt && await ecrire(t.id, { archivedAt: new Date() })) { archivees.push(t.id); dejaTraitees.add(t.id); }
          journal.push({ userId, lot, contentId: p.id, action: "post_retire", raison: d.raison || "Son moment est passé : je l'ai retiré du calendrier.", avant, apres: { title: p.title, scheduledFor: null, archive: true, tachesArchivees: archivees } });
          bilan.postsRetires++;
          continue;
        }
        const quand = wallClockToInstant("Europe/Paris", d.jour!, heureParis(p.scheduledFor));
        await deps.updateContent(p.id, { scheduledFor: quand });
        journal.push({ userId, lot, contentId: p.id, action: "post_reprogramme", raison: d.raison || "Toujours utile : je l'ai reprogrammé.", avant, apres: { title: p.title, scheduledFor: quand.toISOString(), scheduledDate: d.jour } });
        reprogrammes.push({ ...p, scheduledFor: quand });
        bilan.postsReprogrammes++;
      }
      if (reprogrammes.length > 0) await deps.placerAteliers?.(userId, reprogrammes, aujourdhui).catch((e: any) => console.error(`[Reprise] atelier des posts reprogrammés user=${userId} :`, e?.message ?? e));
      await viderJournal();
    }
  }

  // ── 1. Le tri ──
  const libres: Tache[] = [];
  const elements: ElementAPlacer[] = [];
  const aEcrire = new Map<string, { tache?: Tache; decision?: Decision; action: string; raison: string; nouvelle?: Tache & { rang: number; parent: Tache }; sansReport?: boolean }>();
  /** Occurrences de levier du plan manquées (retard de cadence). */
  const manquees: Array<{ t: Tache; planId: number; noeud: string }> = [];
  const semaines = new Set<string>();

  const rituelsManques: Array<{ ritualId: number; jour: string; titre: string }> = [];
  const rituelsRemis: Array<{ ritualId: number; jour: string; nouveauJour: string }> = [];
  /** Créneaux indispensables déjà rattrapés pendant ce passage (un seul rattrapage par créneau). */
  const rattrapes: Tache[] = [];
  const rituels = new Map((deps.getActiveRituals ? await deps.getActiveRituals(userId).catch(() => []) : []).map((r) => [r.id, r]));
  // Plages fixes (créneaux) par jour : un créneau remis ne se pose jamais par-dessus.
  const fixesDuJour = (j: string, ignorer: (x: Tache) => boolean = () => false) => (aVenir as Tache[])
    .filter((x) => x.scheduledDate === j && !ignorer(x) && !x.archivedAt && !x.completed && x.schedulingMode === "fixed" && x.scheduledTime)
    .map((x) => [hhmmToMin(x.scheduledTime!), hhmmToMin(x.scheduledTime!) + (x.estimatedDuration || 30)] as [number, number]);
  /** L'heure où un créneau fixe tient `jour` : la sienne ou juste après les créneaux qu'il
   *  chevaucherait, et toujours fini avant la fin de journée ; null s'il ne tient pas (10 déc. 2026 :
   *  un tournage de 1 h 30 posé à 18 h pour une journée qui finit à 18 h). */
  const debutQuiTient = (t: Tache, jour: string, ignorer?: (x: Tache) => boolean): number | null => {
    const duree = t.estimatedDuration || 30;
    const journee = grille.fenetre(jour);
    let debut = t.scheduledTime ? hhmmToMin(t.scheduledTime) : journee.debut;
    // Demi-journée : son heure tombe dans la moitié fermée, il vient dans l'autre.
    if (journee.fermee && !dansLaFenetre(debut, duree, journee)) debut = journee.debut;
    debut = Math.max(plancher(jour), debut);
    for (let i = 0; i < 20; i++) {
      const gene = fixesDuJour(jour, ignorer).find(([d, f]) => debut < f && debut + duree > d);
      if (!gene) break;
      debut = gene[1];
    }
    return debut + duree <= journee.fin ? debut : null;
  };
  /** Ce créneau a-t-il déjà son occurrence ce jour-là ? Terminée ou archivée comprise : la base n'en
   *  accepte qu'une par jour (tasks_ritual_date_uq). */
  const dejaCeJour = async (t: Tache, jour: string): Promise<boolean> => {
    const x = t.ritualId != null ? await deps.occurrenceDuRituel?.(t.ritualId, jour) : undefined;
    return !!x && x.id !== t.id;
  };
  /** Remet un créneau fixe à `jour`, à l'heure trouvée par debutQuiTient. */
  const remettre = async (t: Tache, jour: string, debut: number, raison: string) => {
    const duree = t.estimatedDuration || 30;
    const patch = { scheduledDate: jour, scheduledTime: minToHHMM(debut), scheduledEndTime: minToHHMM(debut + duree) };
    if (!await ecrire(t.id, patch)) return;
    noter(t, "replacer", raison, { ...etat(t), ...patch });
    Object.assign(t, patch);
    grille.occuper(jour, patch.scheduledTime, duree);
    bilan.replacees++;
  };
  const jourOuvreApres = (j: string) => jours.find((x) => x > j) ?? plusJours(j, 1);

  // Plan à rebours : les tâches critiques en retard, et ce qui en dépend (en retard comme à venir),
  // qui passe derrière elles — un matin après l'autre (décision 5, Review Focus 1).
  const genreDe = (t: Tache) => genrePlan({ source: t.source, critique: t.critique, actionData: t.actionData });
  const critiquesEnRetard = [...enRetard, ...perimees].filter((t) => !dejaTraitees.has(t.id) && genreDe(t) === "critique" && classer(t).genre === "libre");
  const titres = new Map<string, string>([...enRetard, ...perimees, ...(aVenir as Tache[])].map((t) => [`t:${t.id}`, t.title]));
  const aPousser = new Map<number, string>();
  if (critiquesEnRetard.length && jours.length && deps.aretesDependances) {
    const aretes = await deps.aretesDependances(userId).catch(() => []);
    const prerequis = new Map(critiquesEnRetard.map((t) => [t.id, `t:${t.id}`]));
    const candidates = [...enRetard, ...perimees, ...(aVenir as Tache[])].filter((t) => !prerequis.has(t.id) && !dejaTraitees.has(t.id));
    const jourMax = new Map(critiquesEnRetard.map((t) => [t.id, jours[0]]));
    for (const { id, apres } of dependantsAPousser(aretes, prerequis, candidates, jourMax)) aPousser.set(id, apres);
  }
  const pousser = (t: Tache) => {
    const cle = `t:${t.id}`;
    if (aEcrire.has(cle)) return;
    elements.push({ cle, duree: t.estimatedDuration || 30, priorite: 2, jourMin: t.scheduledDate && t.scheduledDate > cible ? t.scheduledDate : cible, apres: aPousser.get(t.id)! });
    aEcrire.set(cle, { tache: t, action: "decaler", raison: `Elle dépend de « ${titres.get(aPousser.get(t.id)!) ?? ""} » : elle passe après.`, sansReport: true });
  };

  for (const t of [...enRetard, ...perimees]) {
    if (dejaTraitees.has(t.id)) continue;
    const c = classer(t);
    if (c.genre === "ignorer") continue;
    if (idsPerimees.has(t.id) && c.genre !== "libre") continue;
    if (c.genre === "rituel" && t.ritualId != null && rituels.get(t.ritualId)?.indispensable && jours.length) {
      const avant = t.scheduledDate!;
      const rid = t.ritualId;
      // Un même créneau déjà prévu dans la semaine (le suivant, ou un autre rattrapage, ou son jumeau
      // d'un autre jour : « Tournage Reels » le mardi et le jeudi) suffit : pas de deuxième séance.
      // (10 déc. 2026 : les tournages du mardi et du jeudi rattrapés le même vendredi.)
      const cleTitre = titreRituel(t.title).trim().toLowerCase();
      const jumeau = [...(aVenir as Tache[]), ...rattrapes].find((x) => x.id !== t.id && !x.completed && !x.archivedAt
        && x.scheduledDate && x.scheduledDate >= cible && x.scheduledDate <= plusJours(cible, 7)
        && (x.ritualId === rid || (x.ritualId != null && titreRituel(x.title).trim().toLowerCase() === cleTitre)));
      if (jumeau) {
        await archiver(t, `Un autre « ${titreRituel(t.title)} » est prévu le ${jourLong(jumeau.scheduledDate!)} : il compte pour celui-ci.`);
        rituelsManques.push({ ritualId: rid, jour: avant, titre: titreRituel(t.title) });
        continue;
      }
      // Ce qui le suit (le montage) sera décalé après lui : il ne le gêne pas. Le premier jour ouvré
      // où il tient avant la fin de journée, dans la semaine ; sinon il revient à sa prochaine date.
      const ignorer = (x: Tache) => x.ritualId != null && rituels.get(x.ritualId)?.apresRitualId === rid;
      let place: { jour: string; debut: number } | null = null;
      for (const j of jours.slice(0, 5)) {
        const debut = debutQuiTient(t, j, ignorer);
        if (debut != null && !await dejaCeJour(t, j)) { place = { jour: j, debut }; break; }
      }
      if (!place) {
        await archiver(t, "Indispensable, mais aucune place cette semaine avant la fin de tes journées : il revient à sa prochaine date.");
        rituelsManques.push({ ritualId: rid, jour: avant, titre: titreRituel(t.title) });
        continue;
      }
      await remettre(t, place.jour, place.debut, `Indispensable à tes objectifs : je le remets au ${place.jour}, le reste de la journée s'organise autour.`);
      rattrapes.push(t);
      rituelsRemis.push({ ritualId: rid, jour: avant, nouveauJour: place.jour });
      continue;
    }
    if (c.genre === "rituel") {
      await archiver(t, "Rituel manqué : il revient à sa prochaine date.");
      if (t.ritualId != null && t.scheduledDate) rituelsManques.push({ ritualId: t.ritualId, jour: t.scheduledDate, titre: titreRituel(t.title) });
      continue;
    }
    if (c.genre === "atelier") { semaines.add(c.semaine); continue; }
    if (c.genre === "etapePost") {
      const post = await deps.getContentById(c.contentId, userId).catch(() => null);
      if (!post || !postAProduire(post, aujourdhui)) {
        await archiver(t, post?.publishedAt ? "Le post est déjà parti." : "La date du post est passée.");
        continue;
      }
      const jourPost = jourDuPost(post.scheduledFor);
      const echeance = echeanceTache(t.title, jourPost);
      const cle = `t:${t.id}`;
      // « Publier » va le jour du post (le re-tassage la cale à son heure) ; les autres étapes
      // avant leur échéance, et le re-tassage remet les étapes du post dans l'ordre.
      elements.push(estTachePublier(t.title)
        ? { cle, duree: t.estimatedDuration || 15, priorite: 1, jourExact: jourPost }
        : { cle, duree: t.estimatedDuration || 30, priorite: 1, jourMin: cible, jourMax: echeance && echeance > cible ? echeance : cible, ordre: t.scheduledDate });
      aEcrire.set(cle, { tache: t, action: "replacer", raison: "" });
      continue;
    }
    // Plan à rebours : une tâche critique ne passe jamais par l'IA (ni archivée ni fusionnée) ;
    // elle revient en tête du premier jour ouvré.
    if (aPousser.has(t.id)) { pousser(t); continue; }
    if (genreDe(t) === "critique") {
      if (!jours.length) continue; // aucun jour ouvré devant : elle attend, jamais confiée à l'IA
      const cle = `t:${t.id}`;
      elements.push({ cle, duree: t.estimatedDuration || 45, priorite: 1, jourExact: jours[0] });
      aEcrire.set(cle, { tache: t, action: "critique_remise", raison: `Critique : le reste du plan en dépend. Je la remets en tête du ${jourLong(jours[0])}.`, sansReport: true });
      continue;
    }
    // Les messages d'après un salon : validés par elle, ils attendent sur la page du salon. Remis au
    // jour suivant tant qu'elle ne les a pas faits, jamais confiés à l'IA.
    if (t.source === "salon") {
      if (!jours.length) continue;
      const cle = `t:${t.id}`;
      elements.push({ cle, duree: t.estimatedDuration || 45, priorite: 1, jourMin: cible });
      aEcrire.set(cle, { tache: t, action: "replacer", raison: "" });
      continue;
    }
    const g = genrePlan({ source: t.source, critique: t.critique, actionData: t.actionData });
    if (g && g !== "critique" && !idsPerimees.has(t.id)) { manquees.push({ t, ...g.cadence }); continue; }
    libres.push(t);
  }

  // ── 1 bis (plan). Retard de cadence : étalé sur 3 semaines au plus, le surplus archivé et
  //    l'échéance proposée plus loin. Sans plan ni rythme connu : reprise ordinaire. ──
  if (manquees.length) {
    const plans = deps.cadencesDesPlans
      ? await deps.cadencesDesPlans(userId, [...new Set(manquees.map((m) => m.planId))]).catch(() => new Map())
      : new Map();
    const groupes = new Map<string, typeof manquees>();
    for (const m of manquees) groupes.set(`${m.planId}|${m.noeud}`, [...(groupes.get(`${m.planId}|${m.noeud}`) ?? []), m]);
    for (const groupe of groupes.values()) {
      const { planId, noeud } = groupe[0];
      const plan = plans.get(planId);
      const cadence = plan?.cadences.get(noeud);
      if (!plan || !cadence) { libres.push(...groupe.map((m) => m.t)); continue; }
      // Les plus récentes sont rattrapées ; les plus anciennes forment le surplus.
      const tries = [...groupe].sort((a, b) => String(a.t.scheduledDate).localeCompare(String(b.t.scheduledDate)));
      const { fenetres, surplus } = etalerRetard(tries.length, cadence.parSemaine, jours, cible);
      for (const m of tries.slice(0, surplus)) {
        await archiver(m.t, "Ne tient pas sans surcharger tes semaines : je te propose de repousser l'échéance.", "retard_hors_delai");
      }
      tries.slice(surplus).forEach((m, i) => {
        const cle = `t:${m.t.id}`;
        elements.push({ cle, duree: m.t.estimatedDuration || 45, priorite: 2, jourMin: fenetres[i].jourMin, jourMax: fenetres[i].jourMax, jourMaxStrict: true, ordre: m.t.scheduledDate });
        aEcrire.set(cle, { tache: m.t, action: "rattrapage", raison: `Retard de « ${cadence.nom} » réparti sur les semaines qui viennent.`, sansReport: true });
      });
      if (surplus > 0) await deps.suggererEcheance?.(planId, echeanceRepoussee(plan.echeance, surplus, cadence.parSemaine)).catch(() => {});
    }
  }

  // ── 1 ter. Ce qui est à venir et dépend d'une tâche critique remise passe derrière elle. ──
  for (const t of aVenir as Tache[]) if (aPousser.has(t.id) && !idsEnRetard.has(t.id) && !idsPerimees.has(t.id)) pousser(t);

  // ── 1 bis. Pas de montage sans séance : un créneau qui SUIT un créneau manqué (dans les 7 jours)
  //          s'archive aussi ; il revient avec la prochaine occurrence de celui-ci (2 déc. 2026). ──
  if (rituelsManques.length || rituelsRemis.length) {
    const suit = new Map(Array.from(rituels.values()).map((r) => [r.id, r.apresRitualId ?? null]));
    for (const t of aVenir as Tache[]) {
      if (t.completed || t.archivedAt || t.ritualId == null || !t.scheduledDate) continue;
      // Il suit un créneau indispensable remis plus tard : il passe après lui.
      const r = rituelsRemis.find((x) => x.ritualId === suit.get(t.ritualId!) && t.scheduledDate! > x.jour && t.scheduledDate! <= x.nouveauJour);
      if (r) {
        // Le premier jour ouvré après lui où il tient avant la fin de journée ; sinon il revient à sa prochaine date.
        let j = jourOuvreApres(r.nouveauJour);
        let debut: number | null = null;
        for (let k = 0; k < 5; k++) {
          debut = debutQuiTient(t, j);
          if (debut != null && await dejaCeJour(t, j)) debut = null;
          if (debut != null) break;
          j = jourOuvreApres(j);
        }
        if (debut == null) await archiver(t, "Il suit un créneau remis à plus tard, et aucune place ne l'attend après lui : il revient à sa prochaine date.");
        else await remettre(t, j, debut, "Il suit un créneau remis à plus tard : il passe après lui.");
        continue;
      }
      const m = rituelsManques.find((x) => x.ritualId === suit.get(t.ritualId!) && t.scheduledDate! > x.jour && t.scheduledDate! <= plusJours(x.jour, 7));
      if (m) { t.archivedAt = new Date(); await archiver(t, `« ${m.titre} » n'a pas été fait : ce créneau qui le suit revient avec lui.`); }
    }
  }

  // ── 2. L'atelier : chaque semaine touchée, et celles dont l'ordre est cassé ──
  for (const t of aVenir as Tache[]) {
    const s = (t.actionData as any)?.semaine;
    if (estTacheAtelier(t) && !t.completed && !t.archivedAt && typeof s === "string") semaines.add(s);
  }
  for (const semaine of Array.from(semaines).sort()) {
    const taches = ((await requisAtelier(deps)(userId, semaine)) as Tache[]).filter((t) => !t.completed);
    if (taches.length === 0) continue;
    const posts = await requisPosts(deps)(userId, new Date(`${plusJours(semaine, -1)}T00:00:00Z`), new Date(`${plusJours(semaine, 8)}T00:00:00Z`));
    const joursPostsRestants = (posts as any[])
      .filter((p) => postAProduire(p, aujourdhui) && lundiDe(jourDuPost(p.scheduledFor)) === semaine && ["a_rediger", "brouillon"].includes(etatPost(p)))
      .map((p) => jourDuPost(p.scheduledFor));
    const plan = planRepriseAtelier({ taches, joursPostsRestants, cible, estTravaille: isWorkDay });
    for (const id of plan.archiver) {
      const t = taches.find((x) => x.id === id)!;
      await archiver(t, "Les posts de cette semaine sont prêts ou passés : plus besoin de cet atelier.");
    }
    for (const { id, jour } of plan.placer) {
      const t = taches.find((x) => x.id === id)!;
      const cle = `t:${t.id}`;
      elements.push({ cle, duree: t.estimatedDuration || 30, priorite: 1, jourExact: jour });
      aEcrire.set(cle, { tache: t, action: "replacer", raison: "Remis dans l'ordre : l'atelier d'abord, la validation ensuite." });
    }
  }

  // ── 3. Naya décide du reste ──
  if (libres.length > 0) {
    await viderJournal();
    // Les plus reportées d'abord dans la fenêtre de l'IA : ce sont elles qui posent question.
    const parUrgence = [...libres].sort((a, b) => (b.learnedAdjustmentCount ?? 0) - (a.learnedAdjustmentCount ?? 0) || String(a.scheduledDate).localeCompare(String(b.scheduledDate)));
    const pourIa = parUrgence.slice(0, MAX_TACHES_IA);
    let sortie: SortieReprise | null = null;
    if (o.ia !== false) {
      try {
        const { projets, objectifs } = await deps.libelles(userId);
        // Ce qui relève de sa vie perso (courses, week-end…) n'a rien à faire dans cet avis.
        const faites = horsViePerso((await deps.getTasksInRange(userId, plusJours(aujourdhui, -7), aujourdhui)) as (Tache & { source?: string | null })[])
          .filter((t: Tache) => t.completed).map((t: Tache) => String(t.title)).slice(0, 40);
        sortie = await deps.decider(userId, {
          aujourdhui,
          taches: pourIa.map((t) => ({ ...(t as TacheAReprendre), projet: t.projectId ? projets.get(t.projectId) ?? null : null, objectif: t.goalId ? objectifs.get(t.goalId) ?? null : null })),
          charge: jours.slice(0, 10).map((j) => ({ jour: j, minutesLibres: minutesLibres(grille, j), taches: dejaPrevues.get(j) ?? 0 })),
          faitesRecemment: faites,
        });
      } catch (e: any) {
        console.error(`[Reprise] avis de Naya indisponible user=${userId} :`, e?.message ?? e);
      }
    }
    const decisions = [
      ...normaliserDecisions(pourIa as TacheAReprendre[], sortie, aujourdhui, plage),
      ...parUrgence.slice(MAX_TACHES_IA).map((t) => decisionParDefaut(t as TacheAReprendre)),
    ];
    const parId = new Map(libres.map((t) => [t.id, t]));
    const changee = await changeesDepuis();
    for (const d of decisions) {
      const t = parId.get(d.id)!;
      if (changee(t)) continue;
      d.absorbe = d.absorbe.filter((id) => !changee(parId.get(id)!));
      for (const id of d.absorbe) await archiver(parId.get(id)!, `Fusionnée dans « ${d.titre ?? t.title} ».`, "fusionnee");
      if (d.action === "abandonner") { await archiver(t, d.raison || "Elle ne sert plus tes objectifs.", "abandonner"); continue; }
      if (d.action === "decouper") {
        let precedente: string | null = null;
        d.sousTaches.forEach((s, rang) => {
          const cle = `n:${t.id}:${rang}`;
          elements.push({ cle, duree: s.duree, priorite: d.priorite, jourMin: cible, jourMax: d.auPlusTard, apres: precedente, ordre: t.scheduledDate });
          aEcrire.set(cle, { decision: d, action: "decouper", raison: d.raison, nouvelle: { ...s, title: s.titre, rang, parent: t } as any });
          precedente = cle;
        });
        continue;
      }
      const cle = `t:${t.id}`;
      elements.push({ cle, duree: d.duree, priorite: d.priorite, jourMin: cible, jourMax: d.auPlusTard, ordre: t.scheduledDate });
      aEcrire.set(cle, { tache: t, decision: d, action: d.action === "garder" ? "replacer" : d.action, raison: d.raison });
    }
  }

  // ── 4. Le placement ──
  const places = await placerElements(elements, {
    jours,
    aDeLaPlace: (j, duree) => grille.aDeLaPlace(j, duree),
    placesRestantes: (j) => plafondDeLaJournee(prefs, demi.get(j)) - (dejaPrevues.get(j) ?? 0),
    reserver: async (j, duree, forcer) => {
      // La journée a-t-elle encore la place ? (la grille a pu changer depuis le tri des jours)
      // Forcé ou non, jamais une heure après la fin de journée (1er déc. 2026 : atelier à
      // 19 h 35, validation à 21 h 15). Forcé, null = le jour imposé, sans heure.
      if (!grille.aDeLaPlace(j, duree)) return null;
      const heure = await heureDeCreneau(deps, grille, userId, j, duree, true);
      // La base a décalé l'heure au-delà de la fin de journée : ce jour-là n'a pas la place.
      if (hhmmToMin(heure) + duree > grille.fenetre(j).fin) return null;
      return heure;
    },
  });

  // ── 5. Les écritures ──
  const changee = elements.length ? await changeesDepuis() : () => false;
  const creeesParParent = new Map<number, { parent: Tache; decision: Decision; ids: number[]; titres: string[]; premier?: { jour: string; heure: string | null } }>();
  for (const e of elements) {
    const p = places.get(e.cle);
    const w = aEcrire.get(e.cle);
    if (!p || !w || changee(w.tache ?? w.nouvelle!.parent)) continue;
    const creneau = { scheduledDate: p.jour, scheduledTime: p.heure, scheduledEndTime: p.heure ? minToHHMM(hhmmToMin(p.heure) + e.duree) : null };

    if (w.nouvelle) {
      const { parent, rang } = w.nouvelle;
      const partie = marquesDePartie(parent as any, rang, w.decision!.sousTaches.length), origine = marqueDOrigine(parent as any);
      const creee = await deps.createTask({
        userId, projectId: parent.projectId ?? undefined, goalId: parent.goalId ?? undefined, campaignId: parent.campaignId ?? undefined,
        clientId: parent.clientId ?? undefined, title: w.nouvelle.title, description: w.nouvelle.description ?? null,
        type: parent.type || "planning", category: parent.category || "planning", priority: parent.priority ?? 2,
        estimatedDuration: e.duree, taskEnergyType: parent.taskEnergyType ?? undefined, source: "replan",
        // Une tâche du plan découpée garde son étape : elle est faite quand toutes ses parties le sont.
        ...(partie ? { milestoneId: parent.milestoneId ?? undefined } : {}), ...(partie || origine ? { actionData: { ...partie, ...origine } } : {}),
        ...creneau, completed: false,
      });
      const g = creeesParParent.get(parent.id) ?? { parent, decision: w.decision!, ids: [], titres: [] };
      g.ids.push(creee.id);
      g.titres.push(w.nouvelle.title);
      if (rang === 0) g.premier = p;
      creeesParParent.set(parent.id, g);
      bilan.creees++;
      continue;
    }

    const t = w.tache!;
    const d = w.decision;
    const change = !!d && (d.action === "reformuler" || d.action === "fusionner");
    // Une tâche du vivier n'était pas en retard : pas de report compté.
    const reports = o.reinitialiserReports || change ? 0
      : (t.learnedAdjustmentCount ?? 0) + (idsPerimees.has(t.id) || w.sansReport ? 0 : 1);
    const patch: Record<string, unknown> = { ...creneau, learnedAdjustmentCount: reports };
    // Une tâche « auto » reprise sur un autre jour n'est plus la génération de ce jour-là :
    // marquée « auto », elle empêcherait la génération d'y poser la suite (capaciteRestanteDuJour).
    if (t.source === "auto") patch.source = "replan";
    // Vivier : l'échéance périmée est remplacée par celle de Naya, ou retirée (sinon la tâche
    // reviendrait au tri chaque jour).
    if (idsPerimees.has(t.id)) patch.dueDate = d?.auPlusTard ? wallClockToInstant("Europe/Paris", d.auPlusTard, "23:59") : null;
    if (change) {
      if (d!.titre) patch.title = d!.titre;
      if (d!.description) patch.description = d!.description;
      patch.estimatedDuration = e.duree;
      const fusion = d!.absorbe.length ? marquesDeFusion(t as any, libres.filter((x) => d!.absorbe.includes(x.id)) as any) : undefined;
      if (fusion) patch.actionData = fusion;
    }
    if (!await ecrire(t.id, patch)) continue;
    noter(t, w.action, w.raison, { ...etat({ ...t, ...patch }), absorbees: d?.absorbe ?? [] });
    if (change) bilan.modifiees++; else bilan.replacees++;
  }
  for (const { parent, decision, ids, titres, premier } of Array.from(creeesParParent.values())) {
    await deps.updateTask(parent.id, idsPerimees.has(parent.id) ? { archivedAt: new Date(), dueDate: null } : { archivedAt: new Date() });
    noter(parent, "decouper", decision.raison, { ...etat(parent), scheduledDate: premier?.jour ?? null, creees: ids, sousTaches: titres, archive: true });
    bilan.modifiees++;
  }

  await viderJournal();
  await deps.fixOverlappingTasks(userId, cible);
  let reordonnees = false;
  // Dans une journée, l'atelier se fait dans l'ordre de ses parties et la validation en
  // dernier. Le re-tassage range par heure : il ne le sait pas (essai du 26 oct. : « Valider
  // la semaine » à 10 h, l'atelier à 10 h 23 ; la partie 3/3 avant la 1/3).
  for (const semaine of Array.from(semaines)) {
    const taches = ((await requisAtelier(deps)(userId, semaine)) as Tache[]).filter((t) => !t.completed && t.scheduledDate && t.scheduledTime);
    for (const [, duJour] of Array.from(groupesParJour(taches))) {
      for (const { id, scheduledTime, scheduledEndTime } of ordreAtelierDansLaJournee(duJour)) {
        await deps.updateTask(id, { scheduledTime, scheduledEndTime });
        reordonnees = true;
      }
    }
  }
  if (reordonnees) await deps.fixOverlappingTasks(userId, cible);
  console.log(`[Reprise] user=${userId} lot=${lot} → ${JSON.stringify(bilan)}`);
  return bilan;
}

const groupesParJour = (taches: Tache[]) => {
  const m = new Map<string, Tache[]>();
  for (const t of taches) m.set(t.scheduledDate!, [...(m.get(t.scheduledDate!) ?? []), t]);
  return m;
};

/**
 * Les créneaux d'une journée d'atelier, redistribués pour que les parties se suivent dans
 * l'ordre et que la validation vienne en dernier. Ne rend que les tâches à changer. PUR.
 */
export function ordreAtelierDansLaJournee(taches: Array<{ id: number; taskType: string; scheduledTime?: string | null; estimatedDuration?: number | null; actionData?: unknown }>) {
  if (taches.length < 2) return [];
  const rang = (t: (typeof taches)[number]) => (t.taskType === "atelier_validation" ? 1000 : Number((t.actionData as any)?.partie) || 0);
  const creneaux = taches.map((t) => hhmmToMin(t.scheduledTime!)).sort((a, b) => a - b);
  const voulu = [...taches].sort((a, b) => rang(a) - rang(b) || a.id - b.id);
  // Les créneaux existants, dans l'ordre voulu ; une tâche plus longue que la précédente
  // ne la chevauche pas : la suivante attend sa fin (le re-tassage remet ensuite la journée à plat).
  let finPrecedente = 0;
  return voulu
    .map((t, i) => {
      const debut = Math.max(creneaux[i], finPrecedente);
      finPrecedente = debut + (t.estimatedDuration || 30);
      return { t, debut };
    })
    .filter(({ t, debut }) => t.scheduledTime !== minToHHMM(debut))
    .map(({ t, debut }) => ({ id: t.id, scheduledTime: minToHHMM(debut), scheduledEndTime: minToHHMM(debut + (t.estimatedDuration || 30)) }));
}

function minutesLibres(grille: ReturnType<typeof grilleCreneaux>, jour: string): number {
  // Le plus long trou n'est pas exposé par la grille : on sonde par pas de 15 min.
  let libre = 0;
  for (let m = 15; m <= 600; m += 15) if (grille.aDeLaPlace(jour, m)) libre = m; else break;
  return libre;
}

const requisAtelier = (deps: DepsReprise) => {
  if (!deps.getTachesAtelier) throw new Error("DepsReprise.getTachesAtelier manquant");
  return deps.getTachesAtelier.bind(deps);
};
const requisPosts = (deps: DepsReprise) => {
  if (!deps.getPostsEntre) throw new Error("DepsReprise.getPostsEntre manquant");
  return deps.getPostsEntre.bind(deps);
};

// ─── Ce que la carte du matin montre ──────────────────────────────────────────────────

export interface VueReprise {
  id: number;
  action: string;
  raison: string;
  titre: string;
  /** L'ancien titre, quand Naya l'a changé. */
  titreAvant: string | null;
  jour: string | null;
  sousTaches: string[];
  annulable: boolean;
  annulee: boolean;
}

/** Lignes informatives : rien à défaire (une tâche critique ne retourne pas dans le passé, R5). */
const NON_ANNULABLES = new Set(["replacer", "post_reprogramme", "critique_remise"]);

/** Les lignes du journal, prêtes pour l'accueil : les changements, puis les simples replacements. PUR. */
export function vueReprises(lignes: RepriseTache[]): { changements: VueReprise[]; replacees: VueReprise[] } {
  const vues = lignes.map((l): VueReprise => {
    const avant = (l.avant ?? {}) as Record<string, any>;
    const apres = (l.apres ?? {}) as Record<string, any>;
    const titre = String(apres.title ?? avant.title ?? "");
    return {
      id: l.id, action: l.action, raison: l.raison,
      titre, titreAvant: avant.title && avant.title !== titre ? String(avant.title) : null,
      jour: apres.archive && l.action !== "decouper" ? null : apres.scheduledDate ?? null,
      sousTaches: Array.isArray(apres.sousTaches) ? apres.sousTaches.map(String) : [],
      annulable: !NON_ANNULABLES.has(l.action) && !l.annuleeAt, annulee: !!l.annuleeAt,
    };
  });
  return { changements: vues.filter((v) => v.action !== "replacer"), replacees: vues.filter((v) => v.action === "replacer") };
}

// ─── Annuler ce que la reprise a fait ─────────────────────────────────────────────────

export interface DepsAnnulation {
  getReprise(id: number, userId: string): Promise<RepriseTache | undefined>;
  marquerRepriseAnnulee(id: number, userId: string): Promise<void>;
  getTask(id: number): Promise<any>;
  updateTask(id: number, patch: any): Promise<any>;
  fixOverlappingTasks(userId: string, fromDate: string): Promise<unknown>;
  getContentById?(id: number, userId: string): Promise<any>;
  updateContent?(id: number, patch: any): Promise<any>;
  /** Remet les étapes d'un objectif dans l'état d'avant une avance de la frise. */
  retablirEtapes?(userId: string, etats: { id: number; status: string; completedAt: string | null; activatedAt: string | null }[]): Promise<void>;
  /** Remet la ligne « rattrapage » d'une stratégie dans son état d'avant (spec 2026-12-27). */
  retablirRattrapage?(userId: string, strategieId: number, rattrapage: unknown): Promise<void>;
  /** L'occurrence de ce rituel déjà en base ce jour-là (une seule par jour, archivées comprises). */
  occurrenceDuRituel?(ritualId: number, date: string): Promise<{ id: number } | undefined>;
  /** Un autre post programmé de la même campagne porte déjà ce sujet (réécrit par le budget de production). */
  sujetDejaPrevu?(userId: string, contentId: number): Promise<boolean>;
}

/** Défait une ligne du journal. Rend false si elle ne se défait pas (simple replacement, déjà annulée). */
export async function annulerReprise(deps: DepsAnnulation, userId: string, id: number, aujourdhui: string): Promise<boolean> {
  const l = await deps.getReprise(id, userId);
  if (!l || l.annuleeAt || NON_ANNULABLES.has(l.action)) return false;
  const avant = l.avant as Record<string, any>;
  const apres = l.apres as Record<string, any>;
  const jour = (j: unknown) => (typeof j === "string" && j >= aujourdhui ? j : aujourdhui);
  const ressortir = async (taskId: number, j: unknown) => {
    let retour = jour(j);
    // Un créneau régulier revient au premier jour qui n'a pas déjà le sien (tasks_ritual_date_uq).
    const ritualId = deps.occurrenceDuRituel ? (await deps.getTask(taskId))?.ritualId : null;
    if (ritualId != null) {
      for (let k = 0; k < 14; k++) {
        const deja = await deps.occurrenceDuRituel!(ritualId, retour);
        if (!deja || deja.id === taskId) break;
        retour = plusJours(retour, 1);
      }
    }
    return deps.updateTask(taskId, { archivedAt: null, scheduledDate: retour, scheduledTime: null, scheduledEndTime: null });
  };

  if (l.action === "post_retire") {
    // Le post revient demain, à son heure d'origine ; ses étapes reviennent avec lui (le
    // re-tassage les remet dans l'ordre, à rebours de la publication).
    if (!l.contentId || !deps.updateContent) return false;
    // Son sujet a été réécrit depuis (budget de production) : le ramener ferait un doublon.
    if (deps.sujetDejaPrevu && await deps.sujetDejaPrevu(userId, l.contentId)) return false;
    const heure = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(avant.scheduledFor));
    const demain = plusJours(aujourdhui, 1);
    // Retiré avant son heure (bascule du budget de production, 4 déc. 2026) : il revient à sa date.
    const origine = new Date(avant.scheduledFor);
    const aVenir = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(origine) > aujourdhui;
    await deps.updateContent(l.contentId, { scheduledFor: aVenir ? origine : wallClockToInstant("Europe/Paris", demain, heure) });
    for (const id of (apres.tachesArchivees as number[] | undefined) ?? []) await deps.updateTask(id, { archivedAt: null, scheduledDate: aujourdhui, scheduledTime: null, scheduledEndTime: null });
    await deps.marquerRepriseAnnulee(id, userId);
    await deps.fixOverlappingTasks(userId, aujourdhui);
    return true;
  }
  if (l.action === "phase_avancee") {
    if (!deps.retablirEtapes || !Array.isArray(avant?.etapes)) return false;
    await deps.retablirEtapes(userId, avant.etapes);
    await deps.marquerRepriseAnnulee(id, userId);
    await deps.fixOverlappingTasks(userId, aujourdhui);
    return true;
  }
  if (l.action === "rattrapage_strategie") {
    // Les jours d'avant reviennent tels quels, passés compris. Cochée ou déplacée depuis : elle reste où elle est.
    const posees = new Map(((apres.taches ?? []) as { id: number; scheduledDate: string }[]).map((t) => [t.id, t.scheduledDate]));
    for (const a of (avant.taches ?? []) as { id: number; scheduledDate: string | null; scheduledTime: string | null; scheduledEndTime: string | null; archivedAt: string | Date | null }[]) {
      const t = await deps.getTask(a.id);
      if (!t || t.userId !== userId || t.completed || t.archivedAt || t.scheduledDate !== posees.get(a.id)) continue;
      await deps.updateTask(a.id, { scheduledDate: a.scheduledDate, scheduledTime: a.scheduledTime, scheduledEndTime: a.scheduledEndTime, archivedAt: a.archivedAt ? new Date(a.archivedAt) : null });
    }
    await deps.retablirRattrapage?.(userId, avant.strategieId, avant.rattrapage ?? null);
    await deps.marquerRepriseAnnulee(id, userId);
    return true;
  }
  if (l.taskId == null) return false;
  const taskId = l.taskId;
  switch (l.action) {
    case "reformuler":
    case "fusionner":
      await deps.updateTask(taskId, { title: avant.title, description: avant.description, estimatedDuration: avant.estimatedDuration });
      for (const absorbee of (apres.absorbees as number[] | undefined) ?? []) await ressortir(absorbee, apres.scheduledDate);
      break;
    case "moment": { // rangement du matin : l'heure d'avant revient, et le rangement n'y touche plus
      const t = await deps.getTask(taskId);
      const ad = t?.actionData && typeof t.actionData === "object" && !Array.isArray(t.actionData) ? t.actionData : {};
      const memeJour = typeof avant.scheduledDate === "string" && avant.scheduledDate >= aujourdhui;
      await deps.updateTask(taskId, {
        scheduledDate: jour(avant.scheduledDate),
        scheduledTime: memeJour ? avant.scheduledTime ?? null : null,
        scheduledEndTime: memeJour ? avant.scheduledEndTime ?? null : null,
        actionData: { ...ad, heureChoisie: jour(avant.scheduledDate) },
      });
      break;
    }
    case "cede_place": // la place laissée à un objectif : la tâche revient, et n'en bouge plus
    case "equilibre": { // le jour d'avant revient, et l'équilibre n'y touche plus
      const t = await deps.getTask(taskId);
      const ad = t?.actionData && typeof t.actionData === "object" && !Array.isArray(t.actionData) ? t.actionData : {};
      await deps.updateTask(taskId, { scheduledDate: jour(avant.scheduledDate), scheduledTime: null, scheduledEndTime: null, actionData: { ...ad, jourChoisi: jour(avant.scheduledDate) } });
      break;
    }
    case "rattrapage": // ne pas rattraper : l'occurrence est abandonnée
    case "declenche": // la tâche proposée par un signal est retirée
      await deps.updateTask(taskId, { archivedAt: new Date() });
      break;
    case "decouper":
      for (const creee of (apres.creees as number[] | undefined) ?? []) {
        const t = await deps.getTask(creee);
        if (t && t.userId === userId && !t.completed) await deps.updateTask(creee, { archivedAt: new Date() });
      }
      await ressortir(taskId, apres.scheduledDate);
      break;
    default: // abandonner, perimee, fusionnee
      await ressortir(taskId, avant.scheduledDate);
  }
  await deps.marquerRepriseAnnulee(id, userId);
  await deps.fixOverlappingTasks(userId, aujourdhui);
  return true;
}
