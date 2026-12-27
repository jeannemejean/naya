// Une stratégie qui se prépare : ses réponses sont gardées à chaque changement, rien n'est encore dans le
// planning. Un seul brouillon par projet, garanti par la base.
import type { InsertStrategie, Strategie } from "@shared/schema";
import { brouillonDepasse, brouillonEntame } from "@shared/strategie/brouillon";
import { ecart, jourPlus } from "@shared/strategie/jours";
import type { Brouillon, Facon, JourISO } from "@shared/strategie/types";
import { validerBut } from "@shared/strategie/valider";
import type { ApercuPlan } from "@shared/strategie/vue";
import { aujourdhuiParis } from "../repack-from";
import { depsBrouillon } from "./brouillon-deps";
import { faconsPour, type PlanDeFacon } from "./facons";
import { refus, type RefusGeste } from "./refus";
import { heuresConseillees } from "./temps";

export type ObjectifLu = { id: number; title: string; status: string | null; dueDate: Date | null };
export interface DepsBrouillon {
  projetAMoi: (userId: string, projectId: number) => Promise<boolean>;
  enCours: (userId: string, projectId: number) => Promise<Strategie | null>;
  brouillon: (userId: string, projectId: number) => Promise<Strategie | null>;
  lire: (userId: string, id: number) => Promise<Strategie | null>;
  inserer: (s: InsertStrategie) => Promise<Strategie | null>;
  maj: (id: number, userId: string, champs: { but: string; brouillon: Brouillon }) => Promise<unknown>;
  objectifs: (userId: string, projectId: number) => Promise<ObjectifLu[]>;
  proposer: (userId: string, b: Brouillon, projectId: number) => Promise<Facon[] | { erreur: string }>;
  preparer: (userId: string, b: Brouillon, projectId: number, maintenant: Date) => Promise<PlanDeFacon | { erreur: string }>;
  /** Heures libres par semaine une fois les autres projets servis ; null : on ne sait pas. */
  libres: (userId: string, projectId: number, maintenant: Date) => Promise<number | null>;
}

/** Ce que l'écran peut écrire. Les façons et le plan ne viennent que du serveur. */
export type ChampsBrouillon = Partial<Omit<Brouillon, "facons" | "faconsPour" | "plan" | "planPour">>;
type Ouvert = { ok: true; id: number; brouillon: Brouillon };

const VIDE: Brouillon = {
  etape: 1, goalId: null, but: "", mesure: null, unite: "", depart: null, cible: null, echeance: null,
  facons: [], choix: null, idee: "", heures: null, plan: null, retirees: [], arret: null, attente: [],
};
const estRefus = (x: { ok?: unknown } | object): x is RefusGeste => "ok" in x && x.ok === false;
const POURQUOI: Record<string, [number, string]> = {
  ia_bloquee: [429, "Le budget d'IA du mois est atteint."], facon_manque: [400, "Il manque ta façon d'y arriver."], date_manque: [400, "Il manque une date."],
  indisponible: [502, "Naya n'a pas pu répondre."],
};
const refusIA = (code: string) => {
  const [status, message] = POURQUOI[code] ?? POURQUOI.indisponible;
  return refus(status, code, message);
};

/** L'objectif repris : son titre, sa date si elle est à venir, et les autres objectifs actifs qui attendront. */
function depuisObjectif(objectifs: ObjectifLu[], goalId: number | null, aujourdhui: JourISO): Pick<Brouillon, "goalId" | "but" | "echeance" | "attente"> {
  const g = objectifs.find((o) => o.id === goalId), date = g?.dueDate ? aujourdhuiParis(g.dueDate) : null;
  return {
    goalId: g?.id ?? null, but: g?.title ?? "", echeance: date && date > aujourdhui ? date : null,
    attente: objectifs.filter((o) => o.status === "active" && o.id !== g?.id).map((o) => o.id),
  };
}

/** Celui dont la date vient le plus tôt, sinon le dernier créé. */
function objectifParDefaut(objectifs: ObjectifLu[], aujourdhui: JourISO): number | null {
  const actifs = objectifs.filter((o) => o.status === "active");
  const dates = actifs.filter((o) => o.dueDate && aujourdhuiParis(o.dueDate) > aujourdhui).sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime());
  return (dates[0] ?? [...actifs].sort((a, b) => b.id - a.id)[0])?.id ?? null;
}

export async function ouvrirBrouillon(
  userId: string, projectId: number, maintenant: Date, deps: DepsBrouillon = depsBrouillon, goalId?: number,
): Promise<Ouvert | RefusGeste> {
  if (!(await deps.projetAMoi(userId, projectId))) return refus(404, "introuvable", "Introuvable");
  if (await deps.enCours(userId, projectId)) return refus(409, "deja_en_cours", "Ce projet a déjà une stratégie en cours.");
  const existant = await deps.brouillon(userId, projectId);
  if (existant?.brouillon && brouillonEntame(existant.brouillon)) return goalId && goalId !== existant.brouillon.goalId ? ecrireBrouillon(userId, existant.id, { goalId }, deps, maintenant) : { ok: true, id: existant.id, brouillon: existant.brouillon };
  const aujourdhui = aujourdhuiParis(maintenant), objectifs = await deps.objectifs(userId, projectId);
  if (goalId && !objectifs.some((o) => o.id === goalId)) return refus(404, "but_inconnu", "Ce but n'est plus dans ce projet.");
  return ecrirePremier(userId, projectId, existant, { ...VIDE, ...depuisObjectif(objectifs, goalId ?? objectifParDefaut(objectifs, aujourdhui), aujourdhui) }, deps);
}

/** Le brouillon du projet, prérempli : écrit à la place d'un brouillon resté sans réponse, ou créé. */
async function ecrirePremier(userId: string, projectId: number, existant: Strategie | null, brouillon: Brouillon, deps: DepsBrouillon): Promise<Ouvert | RefusGeste> {
  if (existant) { // ouvert puis quitté sans rien répondre : il suit les objectifs d'aujourd'hui
    await deps.maj(existant.id, userId, { but: brouillon.but, brouillon });
    return { ok: true, id: existant.id, brouillon };
  }
  const cree = await deps.inserer({ userId, projectId, statut: "brouillon", but: brouillon.but, brouillon });
  // Un autre clic l'a créé entre-temps : le même brouillon.
  const st = cree ?? await deps.brouillon(userId, projectId);
  return st?.brouillon ? { ok: true, id: st.id, brouillon: st.brouillon } : refus(409, "deja_en_cours", "Ce projet a déjà une stratégie en cours.");
}

const SEMAINE = 7, DUREE_DEFAUT = 12 * SEMAINE;
/**
 * Après une conclusion. `meme` : la même façon, déjà choisie, avec les mêmes heures et la même durée.
 * Sinon : le même but s'il n'a pas été tenu, et de nouvelles propositions.
 */
export async function ouvrirSuite(
  userId: string, projectId: number, strategieId: number, meme: boolean, maintenant: Date, deps: DepsBrouillon = depsBrouillon,
): Promise<Ouvert | RefusGeste> {
  if (!(await deps.projetAMoi(userId, projectId))) return refus(404, "introuvable", "Introuvable");
  if (await deps.enCours(userId, projectId)) return refus(409, "deja_en_cours", "Ce projet a déjà une stratégie en cours.");
  const [st, existant] = await Promise.all([deps.lire(userId, strategieId), deps.brouillon(userId, projectId)]);
  if (!st || st.projectId !== projectId || st.statut !== "conclue") return refus(404, "introuvable", "Introuvable");
  if (existant?.brouillon && brouillonEntame(existant.brouillon) && !brouillonDepasse(existant, st)) return { ok: true, id: existant.id, brouillon: existant.brouillon };
  const aujourdhui = aujourdhuiParis(maintenant), objectifs = await deps.objectifs(userId, projectId), manquee = st.verdict === "echouee" || st.verdict === "arretee";
  if (!meme && !manquee) return ecrirePremier(userId, projectId, existant, { ...VIDE, ...depuisObjectif(objectifs, objectifParDefaut(objectifs, aujourdhui), aujourdhui) }, deps);

  const fin = st.echeanceInitiale ?? st.echeance, duree = st.poseeLe && fin ? Math.max(SEMAINE, ecart(st.poseeLe, fin)) : DUREE_DEFAUT;
  const goalId = manquee && objectifs.some((o) => o.id === st.goalId) ? st.goalId : null, { attente } = depuisObjectif(objectifs, goalId, aujourdhui);
  const facon = meme ? st.facon ?? null : null, atteint = st.cible !== null && (st.bilan?.valeur ?? 0) >= st.cible;
  return ecrirePremier(userId, projectId, existant, {
    ...VIDE, suite: st.id, goalId, attente, but: st.but, mesure: st.mesure, unite: st.unite, depart: st.mesure === "main" ? st.bilan?.valeur ?? null : null, cible: atteint ? null : st.cible, echeance: jourPlus(aujourdhui, duree), heures: st.heuresSemaine,
    ...(facon?.source === "toi" ? { choix: "toi" as const, idee: facon.titre } : facon ? { choix: 0, facons: [facon], garder: facon } : {}),
  }, deps);
}

async function lire(userId: string, id: number, deps: DepsBrouillon): Promise<{ st: Strategie; b: Brouillon } | RefusGeste> {
  const st = await deps.lire(userId, id);
  if (!st) return refus(404, "introuvable", "Introuvable");
  return st.statut === "brouillon" && st.brouillon ? { st, b: st.brouillon } : refus(409, "pas_un_brouillon", "Cette stratégie est déjà posée.");
}

/** Relit la ligne juste avant d'écrire : une réponse donnée pendant un appel à l'IA n'est pas perdue. */
async function fusionner(userId: string, id: number, champs: (b: Brouillon) => Partial<Brouillon>, deps: DepsBrouillon): Promise<Ouvert | RefusGeste> {
  const l = await lire(userId, id, deps);
  if (estRefus(l)) return l;
  const brouillon: Brouillon = { ...l.b, ...champs(l.b) };
  await deps.maj(id, userId, { but: brouillon.but, brouillon });
  return { ok: true, id, brouillon };
}

export async function ecrireBrouillon(
  userId: string, id: number, champs: ChampsBrouillon, deps: DepsBrouillon = depsBrouillon, maintenant: Date = new Date(),
): Promise<Ouvert | RefusGeste> {
  const l = await lire(userId, id, deps);
  if (estRefus(l)) return l;
  let repris: Partial<Brouillon> = {};
  if (champs.goalId !== undefined && champs.goalId !== l.b.goalId) {
    const objectifs = await deps.objectifs(userId, l.st.projectId);
    if (champs.goalId !== null && !objectifs.some((o) => o.id === champs.goalId)) return refus(404, "but_inconnu", "Ce but n'est plus dans ce projet.");
    const { echeance, ...o } = depuisObjectif(objectifs, champs.goalId, aujourdhuiParis(maintenant));
    // Une date déjà choisie n'est pas effacée par un objectif qui n'en a pas.
    repris = { ...o, ...(echeance ? { echeance } : {}) };
  }
  return fusionner(userId, id, () => ({ ...repris, ...champs }), deps);
}

const manque = (b: Brouillon, aujourdhui: JourISO) => validerBut({ ...b, valeur: null, aujourdhui });

/** Trois façons, demandées à l'IA seulement si le but a changé. */
export async function faconsDuBrouillon(
  userId: string, id: number, maintenant: Date, deps: DepsBrouillon = depsBrouillon,
): Promise<(Ouvert & { libres: number | null }) | RefusGeste> {
  const l = await lire(userId, id, deps);
  if (estRefus(l)) return l;
  const code = manque(l.b, aujourdhuiParis(maintenant));
  if (code) return refus(400, code, "Il manque quelque chose à ton but.");
  const pour = faconsPour(l.b);
  const [facons, libres] = await Promise.all([
    l.b.faconsPour === pour ? null : deps.proposer(userId, l.b, l.st.projectId), deps.libres(userId, l.st.projectId, maintenant).catch(() => null),
  ]);
  if (facons && "erreur" in facons) return refusIA(facons.erreur);
  const garde = l.b.garder, liste = facons && garde ? [garde, ...facons.filter((f) => f.titre !== garde.titre)].slice(0, 3) : facons;
  const r = await fusionner(userId, id, (b) => ({
    heures: b.heures ?? heuresConseillees(libres),
    ...(liste ? {
      facons: liste, faconsPour: liste.length < 3 ? undefined : pour, plan: null, planPour: undefined, retirees: [],
      // Sa propre idée reste choisie ; une façon d'avant n'existe plus.
      choix: b.choix === "toi" ? "toi" as const : 0,
    } : {}),
  }), deps);
  return estRefus(r) ? r : { ...r, libres };
}

/** Le plan de la façon choisie, gardé dans le brouillon. */
export async function planDuBrouillon(
  userId: string, id: number, maintenant: Date, deps: DepsBrouillon = depsBrouillon,
): Promise<{ ok: true; apercu: ApercuPlan } | RefusGeste> {
  const l = await lire(userId, id, deps);
  if (estRefus(l)) return l;
  const code = manque(l.b, aujourdhuiParis(maintenant));
  if (code) return refus(400, code, "Il manque quelque chose à ton but.");
  const p = await deps.preparer(userId, l.b, l.st.projectId, maintenant);
  if ("erreur" in p) return refusIA(p.erreur);
  const r = await fusionner(userId, id, () => ({ plan: p.plan, planPour: p.pour, retirees: p.retirees }), deps);
  if (estRefus(r)) return r;
  const { etapes, outils, minutes, depasse, tropCourte, remplace, horsPlan } = p;
  return { ok: true, apercu: { etapes, taches: p.photo.length, minutes, depasse, tropCourte, remplace, outils, retirees: horsPlan } };
}
