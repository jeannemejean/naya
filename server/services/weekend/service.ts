// Le week-end décidé le vendredi (spec 2026-12-29) : choisir, changer, répondre, annuler.
// Dépendances injectées (base, agenda, horloge) : testable sans rien. Les créneaux sont des tâches
// ordinaires, qu'elle peut déplacer, cocher ou supprimer dans le Planning : la carte les suit.
// Le prénom et les réponses restent dans la ligne du week-end : jamais dans une tâche ni un journal.
import { ajouterJours, type ProfilViePerso } from "@shared/vie-perso";
import {
  apprentissage, carteDuMoment, samediDe, LUNDI_SOIR,
  type Carte, type Choix, type Detail, type Idee, type Instant, type Raison, type Reponse, type Statut, type Weekend,
} from "@shared/weekend";
import { enMin, type Occupes, type TachePlacee } from "../vie-perso/placement";
import { DUREE_COURSES, dureeCreneau, placerCourses, verifierHeure } from "./creneaux";

export interface TacheWeekend { id: number; cle: "principal" | "courses"; jour: string; heure: string; duree: number; completed: boolean; archivee: boolean }
type Moment = { jour: string; heure: string };

export interface DepsWeekend {
  lire(userId: string, samedi: string): Promise<Weekend | null>;
  /** Les `n` week-ends d'avant `avant` (exclu), du plus récent au plus ancien. */
  passes(userId: string, avant: string, n: number): Promise<Weekend[]>;
  creerSiAbsent(userId: string, samedi: string): Promise<Weekend>;
  /**
   * Écrit seulement si le statut est encore l'un de `depuis` ; faux sinon. `modif.detail` est FUSIONNÉ
   * clé par clé (une clé à `undefined` est retirée) : une recette écrite en fond n'est jamais écrasée.
   */
  ecrire(userId: string, samedi: string, depuis: Statut[], modif: Partial<Weekend>): Promise<boolean>;
  taches(userId: string, samedi: string): Promise<TacheWeekend[]>;
  creerTaches(userId: string, samedi: string, t: TachePlacee[], projectId: number | null): Promise<number>;
  /** Supprime les tâches NON FAITES de ce week-end (toutes, ou ces clés). */
  retirerTaches(userId: string, samedi: string, cles?: string[]): Promise<number>;
  cocher(userId: string, tacheId: number, fait: boolean): Promise<void>;
  /** Coche ou décoche UN article en une seule requête. */
  basculerCourse(userId: string, samedi: string, index: number, coche: boolean): Promise<boolean>;
  /** Plages occupées ; un jour de vacances est entièrement pris. */
  occupes(userId: string, de: string, a: string): Promise<Occupes>;
  /** Les prochaines courses du plan de repas, non faites, entre ces jours. */
  coursesDeRepas(userId: string, de: string, a: string): Promise<Moment | null>;
  /** Samedi et dimanche, moins les vacances. */
  joursLibres(userId: string, samedi: string): Promise<string[]>;
  aPublierALaMain(userId: string, samedi: string): Promise<Moment[]>;
  profil(userId: string): Promise<ProfilViePerso>;
  projetCuisine(userId: string): number | null;
  maintenant(): Instant;
}

export type Erreur = "introuvable" | "trop_tard" | "invalide" | "prise" | "passee";
export type Issue = { ok: true } | { ok: false; erreur: Erreur; proposition?: Moment | null };
export type Geste = "pas_maintenant" | "pas_cette_fois" | "changer" | "annuler" | "flemme";
export interface VueWeekend {
  carte: Carte; weekend: Weekend | null; joursLibres: string[]; derniersBouger: string[];
  rappel: ReturnType<typeof apprentissage>["rappel"]; flemmeDabord: boolean;
  /** Rempli seulement après « Ne rien faire, exprès » : la seule carte qui le dit. */
  aPublier: Moment[];
  courses: Moment | null; projetCuisine: number | null;
}

const PASSES = 8, BOUGER_MAX = 3, TITRE_MAX = 80;
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const OK: Issue = { ok: true };
const refus = (erreur: Erreur): Issue => ({ ok: false, erreur });

/** Tout ce qui appartient à un choix. Restent les idées, les fournées et `sansIa`. */
const SANS_CHOIX = {
  choix: null, jour: null, heure: null, dureeMin: null, reponse: null, raison: null,
  detail: {
    idee: undefined, quoi: undefined, qui: undefined, message: undefined, premierGeste: undefined, recette: undefined,
    preparation: undefined, prepareeDepuis: undefined, coursesAilleurs: undefined, coches: undefined, flemme: undefined, creneauxPoses: undefined,
  },
} satisfies Partial<Weekend>;

/** Rend la ligne telle qu'elle était, quand la suite d'un geste a échoué. */
const commeAvant = (w: Weekend): Partial<Weekend> => ({ ...w, detail: { ...SANS_CHOIX.detail, rouvert: undefined, ...w.detail } });

interface Etat { samedi: string; i: Instant; w: Weekend | null; principal?: TacheWeekend; courses?: TacheWeekend }

/** Le week-end du moment, mis d'accord avec ses tâches (déplacées, cochées ou supprimées dans le Planning). */
async function relire(userId: string, d: DepsWeekend): Promise<Etat> {
  const i = d.maintenant(), samedi = samediDe(i);
  let w = await d.lire(userId, samedi);
  if (w?.statut !== "decide" || !w.detail.creneauxPoses) return { samedi, i, w };

  const taches = await d.taches(userId, samedi);
  const trouver = (cle: TacheWeekend["cle"]) => {
    const t = taches.filter((x) => x.cle === cle);
    return t.find((x) => !x.archivee) ?? t.find((x) => x.completed);
  };
  const principal = trouver("principal");
  let courses = trouver("courses");
  if (!w.reponse && (!principal || principal.completed)) {
    // Relue APRÈS les tâches : un geste en cours écrit la ligne d'abord, il ne passe pas pour un geste du Planning.
    w = await d.lire(userId, samedi);
    if (w?.statut !== "decide" || !w.detail.creneauxPoses) return { samedi, i, w };
    if (!w.reponse) {
      const modif: Partial<Weekend> = principal ? { reponse: "fait" } : { statut: "pas_cette_fois" };
      if (!await d.ecrire(userId, samedi, ["decide"], modif)) return { samedi, i, w: await d.lire(userId, samedi) };
      await d.retirerTaches(userId, samedi, ["courses"]);
      w = { ...w, ...modif };
      if (!courses?.completed) courses = undefined;
    }
  }
  if (principal) w = { ...w, jour: principal.jour || w.jour, heure: principal.heure || w.heure, dureeMin: principal.duree };
  return { samedi, i, w, principal, courses };
}

const joursRestants = async (userId: string, { samedi, i }: Etat, d: DepsWeekend) =>
  (await d.joursLibres(userId, samedi)).filter((j) => j >= i.jour);

export async function vue(userId: string, d: DepsWeekend): Promise<VueWeekend> {
  const e = await relire(userId, d);
  const { w, courses } = e;
  const [joursLibres, passes] = await Promise.all([joursRestants(userId, e, d), d.passes(userId, e.samedi, PASSES)]);
  const appris = apprentissage(passes);
  const carte = carteDuMoment(w, e.i, joursLibres);
  const bouger = passes.flatMap((p) => (p.choix === "bouger" && p.detail.quoi ? [p.detail.quoi] : []));
  return {
    carte, weekend: w, joursLibres,
    derniersBouger: Array.from(new Set(bouger)).slice(0, BOUGER_MAX),
    rappel: appris.rappel,
    // La version flemme n'existe que pour « Cuisiner et filmer ».
    flemmeDabord: (w?.choix ?? "cuisiner") === "cuisiner" && appris.flemmeDabord.includes("cuisiner"),
    aPublier: carte === "rien" ? await d.aPublierALaMain(userId, e.samedi) : [],
    courses: courses ? { jour: courses.jour, heure: courses.heure } : null,
    projetCuisine: d.projetCuisine(userId),
  };
}

/** Une phrase sur une ligne, 80 caractères au plus. */
const enTitre = (s: string) => Array.from(s.replace(/\s+/g, " ").trim()).slice(0, TITRE_MAX).join("").trim();
const titreDe = (choix: Choix, detail: Detail) => (choix === "cuisiner" ? enTitre(detail.idee?.titre ?? "")
  : choix === "monde" ? "Voir du monde" : choix === "bouger" ? "Bouger" : enTitre(detail.quoi ?? ""));

type Choisi = { choix: Choix; jour: string; heure: string; duree: number; detail: Detail };

/** Les créneaux d'un choix (le principal, et des courses si l'on cuisine), ou pourquoi l'heure ne va pas. */
async function preparerCreneaux(userId: string, c: Choisi, i: Instant, d: DepsWeekend, coursesFaites = false):
  Promise<{ taches: TachePlacee[]; coursesAilleurs?: Moment } | { refus: Issue }> {
  const [occ, profil] = await Promise.all([d.occupes(userId, ajouterJours(c.jour, -1), c.jour), d.profil(userId)]);
  const v = verifierHeure(c, occ, profil, i);
  if (!v.ok) return { refus: { ok: false, erreur: v.raison, proposition: v.proposition } };

  const taches: TachePlacee[] = [{ cle: "principal", titre: titreDe(c.choix, c.detail), description: "", jour: c.jour, heure: c.heure, duree: c.duree }];
  // Sans IA, il n'y a pas de liste : pas de courses à poser.
  if (c.choix !== "cuisiner" || c.detail.sansIa || coursesFaites) return { taches };
  const repas = await d.coursesDeRepas(userId, i.jour, c.jour);
  const aVenir = repas && (repas.jour > i.jour || enMin(repas.heure) >= i.min);
  if (repas && aVenir && (repas.jour < c.jour || repas.heure < c.heure)) return { taches, coursesAilleurs: repas };
  const courses = placerCourses(c, occ, profil, i);
  if (courses) taches.push({ cle: "courses", titre: "Courses", description: "", ...courses, duree: DUREE_COURSES });
  return { taches };
}

/**
 * Prend la ligne (un seul gagnant : deux onglets ne posent qu'un jeu de créneaux), puis crée les
 * tâches. Au moindre échec : aucune tâche, et la ligne revient à `avant`.
 */
async function poser(userId: string, samedi: string, depuis: Statut, modif: Partial<Weekend>, taches: TachePlacee[], avant: Partial<Weekend>, d: DepsWeekend): Promise<Issue> {
  if (!await d.ecrire(userId, samedi, [depuis], modif)) return refus("trop_tard");
  if (!taches.length) return OK;
  try {
    // Un ancien créneau archivé dans le Planning ne doit pas doubler le nouveau.
    await d.retirerTaches(userId, samedi);
    await d.creerTaches(userId, samedi, taches, modif.choix === "cuisiner" ? d.projetCuisine(userId) : null);
    if (await d.ecrire(userId, samedi, ["decide"], { detail: { creneauxPoses: true } })) return OK;
  } catch (e) {
    // Les tâches d'abord : une fois la ligne rendue, une autre décision peut poser les siennes.
    await d.retirerTaches(userId, samedi).catch(() => 0);
    await d.ecrire(userId, samedi, ["decide"], avant);
    throw e;
  }
  // Changé ou refusé ailleurs pendant la création : ces créneaux n'ont plus d'objet.
  await d.retirerTaches(userId, samedi);
  return refus("trop_tard");
}

export async function decider(userId: string, x: { choix: Choix; jour?: string; heure?: string; idee?: Idee; quoi?: string; qui?: string }, d: DepsWeekend): Promise<Issue> {
  const e = await relire(userId, d);
  const { samedi, i, w } = e;
  const libres = await joursRestants(userId, e, d);
  if (carteDuMoment(w, i, libres) !== "question") return refus("trop_tard");
  const avant: Partial<Weekend> = { statut: "ouvert", ...SANS_CHOIX };
  if (x.choix === "rien") {
    await d.creerSiAbsent(userId, samedi);
    return poser(userId, samedi, "ouvert", { ...SANS_CHOIX, statut: "decide", choix: "rien" }, [], avant, d);
  }

  const { jour, heure } = x;
  if (!jour || !libres.includes(jour) || !heure || !HEURE.test(heure)) return refus("invalide");
  const sansIa = w?.detail.sansIa === true;
  const { dureeMax } = apprentissage(await d.passes(userId, samedi, PASSES));
  const detail: Detail = {};
  if (x.choix === "cuisiner") {
    // Le titre seul vient de l'écran : la durée est celle de l'idée proposée.
    const titre = x.idee?.titre.trim();
    if (!titre) return refus("invalide");
    const proposee = w?.detail.idees?.find((p) => p.titre.trim() === titre);
    if (!proposee && !sansIa) return refus("invalide");
    detail.idee = proposee ?? { titre, dureeMin: dureeCreneau("cuisiner", undefined, { sansIa, dureeMax }), pourquoi: "" };
  } else {
    if (x.quoi?.trim()) detail.quoi = x.quoi.trim();
    if (x.choix === "monde" && x.qui?.trim()) detail.qui = x.qui.trim();
    if (x.choix === "autre" && !detail.quoi) return refus("invalide");
  }

  const duree = dureeCreneau(x.choix, detail.idee, { sansIa, dureeMax });
  const p = await preparerCreneaux(userId, { choix: x.choix, jour, heure, duree, detail: { ...detail, sansIa } }, i, d);
  if ("refus" in p) return p.refus;
  await d.creerSiAbsent(userId, samedi);
  return poser(userId, samedi, "ouvert", {
    ...SANS_CHOIX, statut: "decide", choix: x.choix, jour, heure, dureeMin: duree,
    detail: { ...SANS_CHOIX.detail, ...detail, coursesAilleurs: p.coursesAilleurs },
  }, p.taches, avant, d);
}

/** Écrit la ligne d'abord (voir `relire`), puis touche aux tâches ; si elles échouent, la ligne revient. */
async function ecrirePuis(userId: string, w: Weekend, modif: Partial<Weekend>, suite: () => Promise<unknown>, d: DepsWeekend): Promise<Issue> {
  if (!await d.ecrire(userId, w.samedi, [w.statut], modif)) return refus("trop_tard");
  try { await suite(); } catch (e) {
    await d.ecrire(userId, w.samedi, [modif.statut ?? w.statut], commeAvant(w));
    throw e;
  }
  return OK;
}

const clos = ({ i, samedi }: Etat) => i.jour === ajouterJours(samedi, 2) && i.min >= LUNDI_SOIR;

export async function geste(userId: string, g: Geste, d: DepsWeekend): Promise<Issue> {
  const e = await relire(userId, d);
  const { samedi, i, w } = e;
  if (g === "pas_maintenant") {
    if (carteDuMoment(w, i, await joursRestants(userId, e, d)) !== "question") return refus("trop_tard");
    await d.creerSiAbsent(userId, samedi);
    return await d.ecrire(userId, samedi, ["ouvert"], { statut: "pas_maintenant" }) ? OK : refus("trop_tard");
  }
  if (!w) return refus("introuvable");
  if (clos(e)) return refus("trop_tard");
  if (g === "annuler") return annuler(userId, e, w, d);

  if (g === "changer") {
    // Aussi après « Pas cette fois » : c'est la sortie quand « annuler » trouve la place prise.
    if (!["decide", "pas_cette_fois"].includes(w.statut) || w.reponse) return refus("trop_tard");
    const rouvert: Weekend = { ...w, statut: "ouvert", detail: { ...w.detail, rouvert: true } };
    if (carteDuMoment(rouvert, i, await joursRestants(userId, e, d)) !== "question") return refus("trop_tard");
    return ecrirePuis(userId, w, { ...SANS_CHOIX, statut: "ouvert", detail: { ...SANS_CHOIX.detail, rouvert: true } }, () => d.retirerTaches(userId, samedi), d);
  }

  if (w.statut !== "decide" || w.reponse) return refus("trop_tard");
  if (g === "flemme") {
    if (w.choix !== "cuisiner") return refus("invalide");
    return await d.ecrire(userId, samedi, ["decide"], { detail: { flemme: true } }) ? OK : refus("trop_tard");
  }
  if (w.choix === "rien") return refus("invalide");
  // Le jour et l'heure lus sur la tâche sont gardés : « annuler » la repose là où elle était.
  return ecrirePuis(userId, w, { statut: "pas_cette_fois", jour: w.jour, heure: w.heure, dureeMin: w.dureeMin }, () => d.retirerTaches(userId, samedi), d);
}

/** Défait le dernier geste : la réponse, puis le refus, puis la version flemme. */
async function annuler(userId: string, { samedi, i, principal }: Etat, w: Weekend, d: DepsWeekend): Promise<Issue> {
  const ecrire = async (modif: Partial<Weekend>) => (await d.ecrire(userId, samedi, [w.statut], modif) ? OK : refus("trop_tard"));
  if (w.reponse) {
    // Décocher d'abord : sinon la prochaine lecture, voyant la tâche cochée, noterait « fait » à nouveau.
    if (principal?.completed) await d.cocher(userId, principal.id, false);
    return ecrire({ reponse: null, raison: null });
  }
  if (w.statut === "pas_maintenant") return ecrire({ statut: "ouvert" });
  if (w.statut === "pas_cette_fois") {
    if (!w.choix || !w.jour || !w.heure || w.dureeMin == null) return refus("invalide");
    const coursesFaites = (await d.taches(userId, samedi)).some((t) => t.cle === "courses" && t.completed);
    const p = await preparerCreneaux(userId, { choix: w.choix, jour: w.jour, heure: w.heure, duree: w.dureeMin, detail: w.detail }, i, d, coursesFaites);
    if ("refus" in p) return p.refus;
    return poser(userId, samedi, "pas_cette_fois",
      { statut: "decide", choix: w.choix, detail: { creneauxPoses: undefined, coursesAilleurs: p.coursesAilleurs } }, p.taches, commeAvant(w), d);
  }
  return w.detail.flemme ? ecrire({ detail: { flemme: undefined } }) : refus("invalide");
}

export async function repondre(userId: string, r: Reponse, raison: Raison | null, d: DepsWeekend): Promise<Issue> {
  const e = await relire(userId, d);
  const { samedi, i, w, principal } = e;
  if (!w) return refus("introuvable");
  if (w.statut !== "decide" || clos(e)) return refus("trop_tard");
  if (!w.choix || w.choix === "rien" || (r === "flemme" && w.choix !== "cuisiner") || (raison && r !== "pas_fait")) return refus("invalide");
  // La raison arrive après « pas fait » : la même réponse complète la première, une autre passe par « annuler ».
  if (w.reponse) {
    if (w.reponse !== r) return refus("trop_tard");
    return !raison || await d.ecrire(userId, samedi, ["decide"], { raison }) ? OK : refus("trop_tard");
  }
  // Dès le jour du créneau. Déplacé après le week-end, la question du dimanche se pose quand même.
  if (i.jour < (w.jour ?? samedi) && carteDuMoment(w, i, []) !== "bilan") return refus("trop_tard");
  return ecrirePuis(userId, w, { reponse: r, raison }, async () => {
    if (r === "pas_fait") return;
    // Cocher en dernier : une coche restée après un échec vaudrait « fait » à la prochaine lecture.
    await d.retirerTaches(userId, samedi, ["courses"]);
    if (principal) await d.cocher(userId, principal.id, true);
  }, d);
}

export async function cocherCourse(userId: string, index: number, coche: boolean, d: DepsWeekend): Promise<Issue> {
  const { samedi, w } = await relire(userId, d);
  if (!w) return refus("introuvable");
  if (w.statut !== "decide") return refus("trop_tard");
  if (!w.detail.recette?.ingredients[index]) return refus("invalide");
  return await d.basculerCourse(userId, samedi, index, coche) ? OK : refus("trop_tard");
}
