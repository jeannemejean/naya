// Le week-end décidé le vendredi (spec 2026-12-29) : choisir, changer, répondre, annuler.
// Dépendances injectées (base, agenda, horloge) : testable sans rien. Les créneaux sont des tâches
// ordinaires, qu'elle peut déplacer, cocher ou supprimer dans le Planning : la carte les suit.
// Le prénom et les réponses restent dans la ligne du week-end : jamais dans une tâche ni un journal.
import { randomUUID } from "node:crypto";
import { ajouterJours } from "@shared/vie-perso";
import {
  apprentissage, carteDuMoment, samediDe, LUNDI_SOIR,
  type Choix, type Detail, type Idee, type Instant, type Raison, type Reponse, type Weekend,
} from "@shared/weekend";
import { enMin, type TachePlacee } from "../vie-perso/placement";
import { DUREE_COURSES, dureeCreneau, placerCourses, verifierHeure } from "./creneaux";
import type { Attendu, CibleAnnuler, DepsWeekend, Erreur, Geste, Issue, Moment, TacheWeekend, VueWeekend } from "./types";

/** Les week-ends passés dont Naya tient compte. */
export const PASSES = 8;
const BOUGER_MAX = 3, TITRE_MAX = 80, PREPARATION_MAX_MS = 3 * 60_000;
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const OK: Issue = { ok: true };
const refus = (erreur: Erreur): Issue => ({ ok: false, erreur });

/** Tout ce qui appartient à un choix. Restent les idées, les fournées et `sansIa`. */
const SANS_CHOIX = {
  choix: null, jour: null, heure: null, dureeMin: null, reponse: null, raison: null,
  detail: {
    idee: undefined, quoi: undefined, qui: undefined, message: undefined, messagePour: undefined, premierGeste: undefined, recette: undefined,
    preparation: undefined, prepareeDepuis: undefined, prepareePour: undefined, coursesAilleurs: undefined, coches: undefined, flemme: undefined,
    decision: undefined, creneauxPoses: undefined, cocheVue: undefined,
  },
} satisfies Partial<Weekend>;

const SANS_REPONSE = { reponse: null, raison: null, detail: { cocheVue: undefined } } satisfies Partial<Weekend>;

/** La ligne n'a pas bougé depuis sa lecture : même décision, même réponse (ou toujours aucune). */
const inchange = (w: Weekend): Attendu => ({ reponse: w.reponse, decision: w.detail.decision });

/** De quoi défaire `modif`, et elle seule : ce qui a été écrit en fond entre-temps (une recette) reste. */
function commeAvant(w: Weekend, modif: Partial<Weekend>): Partial<Weekend> {
  const { detail, ...champs } = modif;
  const reprendre = (source: object, cles: object) => Object.fromEntries(Object.keys(cles).map((k) => [k, source[k as never]]));
  return { ...reprendre(w, champs), ...(detail ? { detail: reprendre(w.detail, detail) } : {}) };
}

/**
 * Écrit la ligne d'abord, si personne ne l'a changée, puis touche aux tâches. Si elles échouent, ou si
 * `suite` rend faux (une coche est arrivée entre-temps), la ligne revient.
 */
async function ecrirePuis(userId: string, w: Weekend, modif: Partial<Weekend>, suite: () => Promise<boolean>, d: DepsWeekend): Promise<Issue> {
  if (!await d.ecrire(userId, w.samedi, [w.statut], modif, inchange(w))) return refus("trop_tard");
  const reprendre = () => d.ecrire(userId, w.samedi, [modif.statut ?? w.statut], commeAvant(w, modif),
    modif.detail && "decision" in modif.detail ? {} : { decision: w.detail.decision });
  let abouti: boolean;
  try { abouti = await suite(); } catch (e) { await reprendre(); throw e; }
  if (abouti) return OK;
  await reprendre();
  return refus("trop_tard");
}

interface Etat { samedi: string; i: Instant; w: Weekend | null; principal?: TacheWeekend; courses?: TacheWeekend }

/** Le week-end du moment, mis d'accord avec ses tâches (déplacées, cochées ou supprimées dans le Planning). */
async function relire(userId: string, d: DepsWeekend): Promise<Etat> {
  const i = d.maintenant(), samedi = samediDe(i);
  let w = await d.lire(userId, samedi);
  const decision = w?.detail.decision;
  if (w?.statut !== "decide" || !w.detail.creneauxPoses || !decision) return { samedi, i, w };

  const taches = await d.taches(userId, samedi, decision);
  const trouver = (cle: TacheWeekend["cle"]) => {
    const t = taches.filter((x) => x.cle === cle);
    return t.find((x) => !x.archivee) ?? t.find((x) => x.completed);
  };
  const principal = trouver("principal");
  let courses = trouver("courses");
  // Décoché depuis, dans le Planning : sa réponse ne tient plus, la carte revient. Sans `cocheVue`, une
  // réponse est peut-être en train de s'écrire (la coche vient en dernier) : on n'y touche pas.
  if ((w.reponse === "fait" || w.reponse === "flemme") && w.detail.cocheVue && principal && !principal.completed) {
    if (!await d.ecrire(userId, samedi, ["decide"], SANS_REPONSE, inchange(w))) return relire(userId, d);
    w = { ...w, ...SANS_REPONSE, detail: { ...w.detail, ...SANS_REPONSE.detail } };
  }
  if (!w.reponse && (!principal || principal.completed)) {
    const modif: Partial<Weekend> = principal ? { reponse: "fait", detail: { cocheVue: true } } : { statut: "pas_cette_fois" };
    const r = await ecrirePuis(userId, w, modif, async () => { await d.retirerTaches(userId, samedi, decision, ["courses"]); return true; }, d);
    // La ligne a changé depuis : c'était un geste en cours, pas le Planning. On relit tout.
    if (!r.ok) return relire(userId, d);
    w = { ...w, ...modif, detail: { ...w.detail, ...modif.detail } };
    if (!courses?.completed) courses = undefined;
  }
  if (principal) w = { ...w, jour: principal.jour || w.jour, heure: principal.heure || w.heure, dureeMin: principal.duree };
  return { samedi, i, w, principal, courses };
}

const joursRestants = async (userId: string, { samedi, i }: Etat, d: DepsWeekend) =>
  (await d.joursLibres(userId, samedi)).filter((j) => j >= i.jour);

/** Peut-elle encore revenir à la question ? Aussi après « Pas cette fois » : la sortie quand « annuler » trouve la place prise. */
const peutChanger = (w: Weekend | null, i: Instant, libres: string[]) =>
  !!w && !w.reponse && (w.statut === "decide" || w.statut === "pas_cette_fois")
  && carteDuMoment({ ...w, statut: "ouvert", detail: { ...w.detail, rouvert: true } }, i, libres) === "question";

/** Une préparation interrompue (serveur redémarré) se montre sans IA au bout de 3 minutes. Rien n'est écrit. */
function sansAttente(w: Weekend | null): Weekend | null {
  if (w?.detail.preparation !== "en_cours") return w;
  const enCours = Date.now() - Date.parse(w.detail.prepareeDepuis ?? "") <= PREPARATION_MAX_MS;
  return enCours ? w : { ...w, detail: { ...w.detail, preparation: "sans_ia" } };
}

export async function vue(userId: string, d: DepsWeekend): Promise<VueWeekend> {
  const e = await relire(userId, d);
  const { w, courses } = e;
  const [joursLibres, passes] = await Promise.all([joursRestants(userId, e, d), d.passes(userId, e.samedi, PASSES)]);
  const appris = apprentissage(passes);
  const carte = carteDuMoment(w, e.i, joursLibres);
  const bouger = passes.flatMap((p) => (p.choix === "bouger" && p.detail.quoi ? [p.detail.quoi] : []));
  return {
    carte, weekend: sansAttente(w), joursLibres,
    derniersBouger: Array.from(new Set(bouger)).slice(0, BOUGER_MAX),
    rappel: appris.rappel,
    // La version flemme n'existe que pour « Cuisiner et filmer ».
    flemmeDabord: (w?.choix ?? "cuisiner") === "cuisiner" && appris.flemmeDabord.includes("cuisiner"),
    aPublier: carte === "rien" ? await d.aPublierALaMain(userId, e.samedi) : [],
    courses: courses ? { jour: courses.jour, heure: courses.heure } : null,
    projetCuisine: d.projetCuisine(userId), peutChanger: peutChanger(w, e.i, joursLibres), aujourdhui: e.i.jour,
  };
}

/** Le créneau choisi tel qu'il est maintenant (déplacé ou renommé dans le Planning), ou null. */
export async function creneauAgenda(userId: string, d: DepsWeekend) {
  const { samedi, w, principal: t } = await relire(userId, d);
  // Les valeurs mises d'accord par `relire` : une tâche qui a perdu son heure garde celle du choix.
  const { jour, heure, dureeMin: duree } = w ?? {};
  return w?.statut === "decide" && t && jour && heure && duree != null ? { samedi, titre: t.titre, jour, heure, duree } : null;
}

/** Une phrase sur une ligne, 80 caractères au plus. */
const enTitre = (s: string) => Array.from(s.replace(/\s+/g, " ").trim()).slice(0, TITRE_MAX).join("").trim();
const titreDe = (choix: Choix, detail: Detail) => (choix === "cuisiner" ? enTitre(detail.idee?.titre ?? "")
  : choix === "monde" ? "Voir du monde" : choix === "bouger" ? "Bouger" : enTitre(detail.quoi ?? ""));

type Choisi = { choix: Choix; jour: string; heure: string; duree: number; detail: Detail };

/** Les créneaux d'un choix (le principal, et des courses si l'on cuisine), ou pourquoi l'heure ne va pas. */
async function preparerCreneaux(userId: string, c: Choisi, i: Instant, d: DepsWeekend, dejaPrevues?: Moment):
  Promise<{ taches: TachePlacee[]; coursesAilleurs?: Moment } | { refus: Issue }> {
  const [occ, profil] = await Promise.all([d.occupes(userId, ajouterJours(c.jour, -1), c.jour), d.profil(userId)]);
  const v = verifierHeure(c, occ, profil, i);
  if (!v.ok) return { refus: { ok: false, erreur: v.raison, proposition: v.proposition } };

  const taches: TachePlacee[] = [{ cle: "principal", titre: titreDe(c.choix, c.detail), description: "", jour: c.jour, heure: c.heure, duree: c.duree }];
  // Sans IA, il n'y a pas de liste : pas de courses à poser.
  if (c.choix !== "cuisiner" || c.detail.sansIa) return { taches };
  if (dejaPrevues) return { taches, coursesAilleurs: dejaPrevues };
  const repas = await d.coursesDeRepas(userId, i.jour, c.jour);
  const aVenir = repas && (repas.jour > i.jour || enMin(repas.heure) >= i.min);
  if (repas && aVenir && (repas.jour < c.jour || repas.heure < c.heure)) return { taches, coursesAilleurs: repas };
  const courses = placerCourses(c, occ, profil, i);
  if (courses) taches.push({ cle: "courses", titre: "Courses", description: "", ...courses, duree: DUREE_COURSES });
  return { taches };
}

/** Naya va-t-elle appeler l'IA pour ce choix (voir `travailPour`, ecrire.ts) ? « Bouger » et « rien » : non. */
const vaEcrire = (choix: Choix, d: Detail) => choix === "monde" || (choix === "autre" && !!d.quoi) || (choix === "cuisiner" && !!d.idee && !d.sansIa);

/**
 * Prend la ligne `w` (un seul gagnant : deux onglets ne posent qu'un jeu de créneaux) avec une décision
 * neuve, puis crée ses tâches. Au moindre échec : aucune tâche, et la ligne redevient `w`.
 */
async function poser(userId: string, w: Weekend, modif: Partial<Weekend> & { choix: Choix }, taches: TachePlacee[], d: DepsWeekend): Promise<Issue> {
  const { samedi } = w, decision = randomUUID();
  // Annoncé dès le choix : la préparation part après la réponse, et la règle des 3 minutes couvre un arrêt.
  const apres: Detail = { ...w.detail, ...modif.detail };
  const annonce = apres.preparation !== "prete" && vaEcrire(modif.choix, apres)
    ? { preparation: "en_cours" as const, prepareeDepuis: new Date().toISOString() } : {};
  const prise: Partial<Weekend> = { ...modif, statut: "decide", detail: { ...modif.detail, ...annonce, creneauxPoses: undefined, decision } };
  if (!await d.ecrire(userId, samedi, [w.statut], prise, inchange(w))) return refus("trop_tard");
  if (!taches.length) return OK;
  try {
    await d.creerTaches(userId, samedi, decision, taches, modif.choix === "cuisiner" ? d.projetCuisine(userId) : null);
    if (await d.ecrire(userId, samedi, ["decide"], { detail: { creneauxPoses: true } }, { decision })) return OK;
  } catch (e) {
    await d.retirerTaches(userId, samedi, decision).catch(() => 0);
    await d.ecrire(userId, samedi, ["decide"], commeAvant(w, prise), { decision });
    throw e;
  }
  // Changé, refusé ou redécidé ailleurs pendant la création : ces créneaux-ci n'ont plus d'objet.
  await d.retirerTaches(userId, samedi, decision);
  return refus("trop_tard");
}

export async function decider(userId: string, x: { choix: Choix; jour?: string; heure?: string; idee?: Idee; quoi?: string; qui?: string }, d: DepsWeekend): Promise<Issue> {
  const e = await relire(userId, d);
  const { samedi, i, w } = e;
  const libres = await joursRestants(userId, e, d);
  if (carteDuMoment(w, i, libres) !== "question") return refus("trop_tard");
  const prendre = async (modif: Partial<Weekend> & { choix: Choix }, taches: TachePlacee[]) => {
    const ligne = await d.creerSiAbsent(userId, samedi);
    return ligne.statut === "ouvert" ? poser(userId, ligne, modif, taches, d) : refus("trop_tard");
  };
  if (x.choix === "rien") return prendre({ ...SANS_CHOIX, choix: "rien" }, []);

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
  return prendre({
    ...SANS_CHOIX, choix: x.choix, jour, heure, dureeMin: duree,
    detail: { ...SANS_CHOIX.detail, ...detail, coursesAilleurs: p.coursesAilleurs },
  }, p.taches);
}

const clos = ({ i, samedi }: Etat) => i.jour === ajouterJours(samedi, 2) && i.min >= LUNDI_SOIR;

/** Retire les créneaux ouverts ; faux si le principal vient d'être coché dans le Planning : c'est fait. */
async function retirerCreneaux(userId: string, w: Weekend, d: DepsWeekend): Promise<boolean> {
  const { samedi, detail: { decision } } = w;
  if (!decision) return true;
  await d.retirerTaches(userId, samedi, decision);
  return !(await d.taches(userId, samedi, decision)).some((t) => t.cle === "principal" && t.completed);
}

export async function geste(userId: string, g: Geste, d: DepsWeekend, cible?: CibleAnnuler): Promise<Issue> {
  const e = await relire(userId, d);
  const { samedi, i, w } = e;
  if (g === "pas_maintenant") {
    if (carteDuMoment(w, i, await joursRestants(userId, e, d)) !== "question") return refus("trop_tard");
    await d.creerSiAbsent(userId, samedi);
    return await d.ecrire(userId, samedi, ["ouvert"], { statut: "pas_maintenant" }) ? OK : refus("trop_tard");
  }
  if (!w) return refus("introuvable");
  if (clos(e)) return refus("trop_tard");
  if (g === "annuler") return annuler(userId, e, w, cible, d);

  if (g === "changer") {
    if (!peutChanger(w, i, await joursRestants(userId, e, d))) return refus("trop_tard");
    return ecrirePuis(userId, w, { ...SANS_CHOIX, statut: "ouvert", detail: { ...SANS_CHOIX.detail, rouvert: true } }, () => retirerCreneaux(userId, w, d), d);
  }

  if (w.statut !== "decide" || w.reponse) return refus("trop_tard");
  if (g === "flemme") {
    if (w.choix !== "cuisiner") return refus("invalide");
    return await d.ecrire(userId, samedi, ["decide"], { detail: { flemme: true } }, inchange(w)) ? OK : refus("trop_tard");
  }
  if (w.choix === "rien") return refus("invalide");
  // Le jour et l'heure lus sur la tâche sont gardés : « annuler » la repose là où elle était.
  return ecrirePuis(userId, w, { statut: "pas_cette_fois", jour: w.jour, heure: w.heure, dureeMin: w.dureeMin }, () => retirerCreneaux(userId, w, d), d);
}

/** Le dernier geste à défaire : la réponse, puis le refus, puis la version flemme. */
const aDefaire = (w: Weekend): CibleAnnuler | null =>
  w.reponse ? "reponse" : w.statut === "pas_maintenant" || w.statut === "pas_cette_fois" ? "statut" : w.detail.flemme ? "flemme" : null;

async function annuler(userId: string, e: Etat, w: Weekend, cible: CibleAnnuler | undefined, d: DepsWeekend): Promise<Issue> {
  if (cible && aDefaire(w) !== cible) return OK;
  const r = await defaire(userId, e, w, d);
  if (r.ok || !cible) return r;
  // Deux appuis ensemble : l'autre l'a peut-être déjà défait.
  const apres = await d.lire(userId, w.samedi);
  return apres && aDefaire(apres) !== cible ? OK : r;
}

async function defaire(userId: string, { samedi, i, principal }: Etat, w: Weekend, d: DepsWeekend): Promise<Issue> {
  const ecrire = async (modif: Partial<Weekend>) => (await d.ecrire(userId, samedi, [w.statut], modif, inchange(w)) ? OK : refus("trop_tard"));
  switch (aDefaire(w)) {
    case "reponse":
      // Décocher d'abord : sinon la prochaine lecture, voyant la tâche cochée, noterait « fait » à nouveau.
      if (principal?.completed) await d.cocher(userId, principal.id, false);
      return ecrire(SANS_REPONSE);
    case "flemme": return ecrire({ detail: { flemme: undefined } });
    case null: return refus("invalide");
  }
  if (w.statut === "pas_maintenant") return ecrire({ statut: "ouvert" });

  const { choix, jour, heure, dureeMin: duree, detail } = w;
  if (!choix || !jour || !heure || duree == null) return refus("invalide");
  // La décision est neuve : des courses déjà faites pour l'ancienne se gardent comme « prévues ailleurs ».
  const faites = detail.decision && (await d.taches(userId, samedi, detail.decision)).find((t) => t.cle === "courses" && t.completed);
  const dejaPrevues = faites ? { jour: faites.jour, heure: faites.heure } : detail.coursesAilleurs;
  const p = await preparerCreneaux(userId, { choix, jour, heure, duree, detail }, i, d, dejaPrevues);
  if ("refus" in p) return p.refus;
  return poser(userId, w, { choix, detail: { coursesAilleurs: p.coursesAilleurs } }, p.taches, d);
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
    return !raison || await d.ecrire(userId, samedi, ["decide"], { raison }, inchange(w)) ? OK : refus("trop_tard");
  }
  // Dès le jour du créneau. Déplacé après le week-end, la question du dimanche se pose quand même.
  if (i.jour < (w.jour ?? samedi) && carteDuMoment(w, i, []) !== "bilan") return refus("trop_tard");
  const issue = await ecrirePuis(userId, w, { reponse: r, raison }, async () => {
    if (r === "pas_fait") return true;
    // Cocher en dernier : une coche restée après un échec vaudrait « fait » à la prochaine lecture.
    if (w.detail.decision) await d.retirerTaches(userId, samedi, w.detail.decision, ["courses"]);
    if (principal) await d.cocher(userId, principal.id, true);
    return true;
  }, d);
  // La coche est posée : la décocher défera la réponse. Sans cette marque, la réponse tient quand même.
  if (issue.ok && r !== "pas_fait" && principal) {
    await d.ecrire(userId, samedi, ["decide"], { detail: { cocheVue: true } }, { ...inchange(w), reponse: r }).catch(() => false);
  }
  return issue;
}

export async function cocherCourse(userId: string, index: number, coche: boolean, d: DepsWeekend): Promise<Issue> {
  const { samedi, w } = await relire(userId, d);
  if (!w) return refus("introuvable");
  if (w.statut !== "decide") return refus("trop_tard");
  if (!w.detail.recette?.ingredients[index]) return refus("invalide");
  return await d.basculerCourse(userId, samedi, index, coche) ? OK : refus("trop_tard");
}
