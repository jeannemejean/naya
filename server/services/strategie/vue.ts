// Tout ce que la page Stratégie d'un projet montre, lu une seule fois. Rien n'est écrit ici, et aucun chiffre
// ne vient d'un texte d'IA. Le tableau des projets se sert de la même lecture, allégée.
import type { Strategie } from "@shared/schema";
import { brouillonDepasse, brouillonEntame } from "@shared/strategie/brouillon";
import { etatStrategie, type Etat } from "@shared/strategie/etat";
import { ecart, jourPlus } from "@shared/strategie/jours";
import { miseEnPlace, type MiseEnPlace } from "@shared/strategie/mise-en-place";
import { chiffreAttendu, departDeBarre, partDeBarre } from "@shared/strategie/rythme";
import type { JourISO, Mesure } from "@shared/strategie/types";
import type { EtapeAvant, EtapeVue, Lecture, ObjectifVue, Phrase, VueStrategie } from "@shared/strategie/vue";
import type { TachePlacee } from "../fil/plan-placement-deps";
import type { Frise } from "../methodes/frise";
import { aujourdhuiParis } from "../repack-from";
import { etapesAvant, lireMesure, mesuresPossibles, type SourcesMesures } from "./mesures";
import { compterACote, dateProposee, etapeOuverte, etapesDuPlan, prochaineTache, tachesDuCompte, tachesEnRetard, tachesLaissees, type EtapeReelle, type Jalon } from "./plan-lu";
import { depsVue } from "./vue-deps";

export type ProjetLu = { id: number; name: string; client: boolean; principal: boolean; enPause: boolean; enPauseDepuis: JourISO | null; campagnesArretees: number };
export type ObjectifLu = { id: number; title: string; status: string | null; createdAt: Date | null; etapes: number };

export interface DepsVue {
  /** null : inconnu, ou d'un autre compte. */
  projet: (userId: string, projectId: number) => Promise<ProjetLu | null>;
  /** Toutes celles du projet, la dernière conclue d'abord. */
  strategies: (userId: string, projectId: number) => Promise<Strategie[]>;
  objectifs: (userId: string, projectId: number) => Promise<ObjectifLu[]>;
  /** null : supprimé, ou illisible. */
  plan: (userId: string, planId: number) => Promise<{ frise: Frise; jalons: Jalon[]; /** La date de fin que la reprise a déjà suggérée. */ suggeree?: JourISO | null; /** Campagnes gardées pour ce plan. */ campagnes?: number } | null>;
  etapes: (userId: string, goalId: number) => Promise<EtapeReelle[]>;
  placees: (userId: string, planId: number) => Promise<Map<string, TachePlacee>>;
  /** Tâches cochées depuis ce jour pour cet objectif. */
  cocheesDuBut: (userId: string, goalId: number, depuis: JourISO) => Promise<{ actionData: unknown }[]>;
  /** Objectifs actifs du projet qui ont un plan validé. */
  autresPlans: (userId: string, projectId: number) => Promise<{ id: number; titre: string }[]>;
  vacances: (userId: string, depuis: JourISO) => Promise<ReadonlySet<JourISO>>;
  /** Dernière tâche cochée, message parti ou post publié. */
  dernierMouvement: (userId: string, projectId: number) => Promise<JourISO | null>;
  mesures: SourcesMesures;
}

/** PURE. Cette façon de faire passe par des messages à des prospects : il lui faut une campagne. */
export const parMessages = (frise: Pick<Frise, "phases">) => frise.phases.some((p) => p.leviers.some((l) => l.module === "prospection"));

/** Au-delà, les vacances passées ne changent plus rien à ce qui se lit. */
const RECUL_MAX = 300;
/** Depuis quand lire les vacances : la pose, ou le recul maximal. */
export const debutDeLecture = (poseeLe: JourISO, aujourdhui: JourISO): JourISO => [poseeLe, jourPlus(aujourdhui, -RECUL_MAX)].sort()[1];
const jourDe = (d: Date | string | null | undefined): JourISO | null => (d ? aujourdhuiParis(new Date(d)) : null);

function finDesVacances(vacances: ReadonlySet<JourISO>, aujourdhui: JourISO): JourISO | null {
  if (!vacances.has(aujourdhui)) return null;
  let j = aujourdhui;
  while (vacances.has(jourPlus(j, 1))) j = jourPlus(j, 1);
  return j;
}

function sansNouvelles(depuis: JourISO | null, aujourdhui: JourISO, vacances: ReadonlySet<JourISO>): number | null {
  if (!depuis) return null;
  const off = [...vacances].filter((j) => j > depuis && j < aujourdhui).length;
  return Math.max(0, ecart(depuis, aujourdhui) - off);
}

/** Le jour où chaque étape s'est ouverte : la première à la pose, les autres quand celle d'avant a fini. */
function ouvertures(jalons: Jalon[], etapes: EtapeReelle[], ouverte: number, poseeLe: JourISO): Map<number, JourISO> {
  const fin = new Map(etapes.map((e) => [e.id, jourDe(e.completedAt)]));
  const m = new Map<number, JourISO>();
  let dernier = poseeLe;
  for (const j of [...jalons].sort((a, b) => a.phase - b.phase)) {
    if (j.phase > ouverte) break;
    m.set(j.phase, dernier);
    dernier = fin.get(j.milestoneId) ?? dernier;
  }
  return m;
}

function phraseDe(etat: Etat, o: {
  aujourdhui: JourISO; st: Strategie | null; mep: MiseEnPlace | null; resultat: Lecture | null; valeurArret: number | null; vacances: JourISO | null; dernier: JourISO | null;
  prochaine: ReturnType<typeof prochaineTache>; aUnBut: boolean; replacees: { n: number; jusquau: JourISO } | null; aReplacer: number;
}): Phrase {
  const { st, mep } = o;
  switch (etat.code) {
    case "vacances": return { cle: "vacances", valeurs: { jusquau: o.vacances! } };
    case "a_poser": return { cle: o.aUnBut ? "a_poser" : "a_poser_sans_but", valeurs: {} };
    case "a_finir": case "a_completer": case "chiffre_attendu": return { cle: etat.code, valeurs: {} };
    case "but_atteint": return { cle: "but_atteint", valeurs: { valeur: o.resultat!.valeur!, cible: st!.cible! } };
    case "a_conclure": return st!.echeance! < o.aujourdhui ? { cle: "a_conclure_date", valeurs: { echeance: st!.echeance! } } : { cle: "a_conclure_etapes", valeurs: {} };
    case "arret_atteint": return { cle: "arret_atteint", valeurs: { valeur: o.valeurArret!, seuil: st!.arretSeuil!, jour: st!.arretDate!, mesure: (st!.arretMesure ?? st!.mesure)!, unite: st!.unite } };
    case "rattrapage": return { cle: "rattrapage", valeurs: { n: st!.rattrapage!.cles.length, jusquau: st!.rattrapage!.jusquau } };
    case "a_surveiller":
      if (etat.geste === "decaler") return { cle: "a_surveiller_bloquee", valeurs: { n: mep!.retard } };
      if (o.replacees) return { cle: "a_surveiller_replacees", valeurs: o.replacees };
      return o.aReplacer < mep!.retard ? { cle: "a_surveiller_partie", valeurs: { n: mep!.retard, reste: o.aReplacer } } : { cle: "a_surveiller", valeurs: { n: mep!.retard } };
    case "sans_nouvelles": return { cle: "sans_nouvelles", valeurs: { n: etat.jours!, depuis: o.dernier ?? st!.poseeLe! } };
    default: return o.prochaine ? { cle: "prochaine", valeurs: { ...o.prochaine } } : { cle: etat.code as "trop_tot" | "en_bonne_voie", valeurs: {} };
  }
}

/** `leger` : sans ce que seule la page du projet montre (mesures possibles). */
export async function vueStrategie(
  userId: string, projectId: number, maintenant: Date, deps: DepsVue = depsVue, o: { leger?: boolean } = {},
): Promise<VueStrategie | null> {
  const projet = await deps.projet(userId, projectId);
  if (!projet) return null;
  const aujourdhui = aujourdhuiParis(maintenant);
  const lignes = await deps.strategies(userId, projectId);
  const st = lignes.find((s) => s.statut === "en_cours") ?? null, conclues = lignes.filter((s) => s.statut === "conclue");
  const brouillon = lignes.find((s) => s.statut === "brouillon" && !brouillonDepasse(s, conclues[0])) ?? null;
  const poseeLe = st ? (st.poseeLe ?? jourDe(st.createdAt) ?? aujourdhui) : aujourdhui;

  const [objectifs, vacances, dernierMouvement, plan, etapes, placees, cochees, plans] = await Promise.all([
    deps.objectifs(userId, projectId),
    deps.vacances(userId, st ? debutDeLecture(poseeLe, aujourdhui) : jourPlus(aujourdhui, -RECUL_MAX)),
    deps.dernierMouvement(userId, projectId),
    st?.planId ? deps.plan(userId, st.planId) : null,
    st?.goalId ? deps.etapes(userId, st.goalId) : [],
    st?.planId ? deps.placees(userId, st.planId) : new Map<string, TachePlacee>(),
    st?.goalId ? deps.cocheesDuBut(userId, st.goalId, poseeLe) : [],
    st ? deps.autresPlans(userId, projectId) : [],
  ]);

  const aCompleter = !!st && (st.mesure === null || st.cible === null);
  const echouees = new Set(conclues.filter((s) => s.verdict === "echouee" || s.verdict === "arretee").map((s) => s.goalId));
  const attente: ObjectifVue[] = objectifs
    .filter((g) => g.status !== "completed" && g.id !== st?.goalId && (g.status === "active" || !echouees.has(g.id)))
    .map((g) => ({
      id: g.id, titre: g.title, actif: g.status === "active", etapes: g.etapes,
      depuis: g.status !== "active" && st?.attente.includes(g.id) ? poseeLe : jourDe(g.createdAt),
    }));

  let mep: MiseEnPlace | null = null, etapesVues: EtapeVue[] = [], resultat: VueStrategie["resultat"] = null, avant: EtapeAvant[] = [];
  let valeurArret: number | null = null, aReplacer = 0, replacees: { n: number; jusquau: JourISO } | null = null, etapesFinies = false;
  if (st) {
    const photo = st.reference, jalons = plan?.jalons ?? [], ouverte = etapeOuverte(jalons, etapes);
    const lu = { phases: plan?.frise.phases ?? [], jalons, etapes, photo, placees, vacances, aujourdhui };
    mep = miseEnPlace({ photo, taches: tachesDuCompte(placees), aCote: compterACote(cochees, st.planId, photo), aujourdhui, vacances, etapeOuverte: ouverte, laissees: tachesLaissees(lu) });
    const statuts = new Map(etapes.map((e) => [e.id, e.status]));
    etapesFinies = jalons.length > 0 && jalons.every((j) => ["completed", "skipped"].includes(statuts.get(j.milestoneId) ?? ""));
    const retard = tachesEnRetard(lu);
    aReplacer = retard.filter((t) => t.aReplacer).length;
    if (retard.length && !aReplacer) replacees = { n: retard.length, jusquau: retard.map((t) => t.jour!).sort().at(-1)! };
    if (plan) etapesVues = etapesDuPlan(lu);

    const arretMesure = st.arretDate && st.arretSeuil !== null ? ((st.arretMesure ?? st.mesure) as Mesure | null) : null;
    const [chiffre, arret, signes] = await Promise.all([
      lireMesure(st, maintenant, deps.mesures),
      arretMesure && arretMesure !== st.mesure ? lireMesure({ ...st, mesure: arretMesure, depart: null }, maintenant, deps.mesures) : null,
      plan && !aCompleter ? etapesAvant(st, plan.frise, ouvertures(jalons, etapes, ouverte, poseeLe), maintenant, deps.mesures) : [],
    ]);
    avant = signes;
    valeurArret = arretMesure ? (arret ?? chiffre).valeur : null;
    if (st.mesure !== null) resultat = { ...chiffre, part: partDeBarre(departDeBarre(st.mesure as Mesure, st.depart), chiffre.valeur, st.cible) };
  }

  const joursSansNouvelles = sansNouvelles(st ? [dernierMouvement ?? poseeLe, poseeLe].sort().at(-1)! : dernierMouvement, aujourdhui, vacances);
  const vacancesJusquau = finDesVacances(vacances, aujourdhui);
  let etat = etatStrategie({
    aujourdhui, vacancesJusquau, brouillon: !!brouillon?.brouillon && brouillonEntame(brouillon.brouillon), joursSansNouvelles,
    strategie: st && mep ? {
      mesure: st.mesure as Mesure | null, cible: st.cible, valeur: resultat?.valeur ?? null, echeance: st.echeance ?? plan?.frise.echeance ?? aujourdhui, poseeLe, etapesFinies,
      arret: st.arretDate && st.arretSeuil !== null ? { date: st.arretDate, seuil: st.arretSeuil, valeur: valeurArret } : null,
      chiffreAttendu: st.mesure === "main" && chiffreAttendu([...(st.releves ?? []), { jour: poseeLe }], aujourdhui), rattrapage: st.rattrapage, mep,
    } : null,
  });
  // La nuit leur a déjà redonné un jour : rien à faire, l'écran le dit. Rien de créé à replacer : c'est l'étape qui a pris du retard.
  if (etat.code === "a_surveiller" && etat.geste === "replacer" && !aReplacer) etat = replacees ? { ...etat, besoin: false, geste: "ouvrir" } : { ...etat, geste: "decaler" };

  const [mesures, signesVus] = await Promise.all([
    !o.leger && (!st || aCompleter) ? mesuresPossibles(userId, projectId, maintenant, deps.mesures) : [],
    !o.leger && aCompleter ? deps.mesures.aDesProspects(userId, projectId).then((oui) => (oui ? deps.mesures.signes(userId, projectId) : null)).catch(() => null) : null,
  ]);
  return {
    aujourdhui, statut: st ? "en_cours" : brouillon ? "brouillon" : "aucune", etat,
    phrase: phraseDe(etat, {
      aujourdhui, st, mep, resultat, valeurArret, vacances: vacancesJusquau, dernier: dernierMouvement, prochaine: prochaineTache(etapesVues, aujourdhui), aUnBut: attente.length > 0, replacees, aReplacer,
    }),
    strategie: st ? {
      id: st.id, goalId: st.goalId, but: st.but, facon: st.facon ?? null, unite: st.unite, mesure: st.mesure as Mesure | null, cible: st.cible, depart: st.depart,
      echeance: st.echeance ?? aujourdhui, echeanceInitiale: st.echeanceInitiale ?? st.echeance ?? aujourdhui, heuresSemaine: st.heuresSemaine, poseeLe,
      arret: st.arretDate && st.arretSeuil !== null
        ? { date: st.arretDate, initial: st.arretInitial ?? st.arretDate, mesure: (st.arretMesure ?? st.mesure ?? "main") as Mesure, seuil: st.arretSeuil, valeur: valeurArret } : null,
      changements: st.changements, annulable: st.annulation && new Date(st.annulation.jusqua) > maintenant ? st.annulation.geste : null,
      dateProposee: etat.geste === "decaler" && plan
        ? dateProposee({ echeance: st.echeance ?? plan.frise.echeance, suggeree: plan.suggeree ?? null, phases: plan.frise.phases, ouverte: etapeOuverte(plan.jalons, etapes), aujourdhui }) : null,
    } : null,
    miseEnPlace: mep, resultat, avant, etapes: etapesVues, aReplacer, attente, autresPlans: plans.filter((p) => p.id !== st?.goalId),
    aCompleter: aCompleter ? { signesVus } : null,
    pause: projet.enPause ? { depuis: projet.enPauseDepuis, campagnes: projet.campagnesArretees } : null,
    campagneAttendue: !!st && !!plan && !plan.campagnes && parMessages(plan.frise),
    passees: conclues.map((s) => ({ id: s.id, but: s.but, du: s.poseeLe, au: s.conclueLe, verdict: s.verdict ?? null, bilan: s.bilan ?? null, lecon: s.lecon, facon: s.facon ?? null,
      annulable: !st && !projet.enPause && s.annulation?.geste === "conclusion" && new Date(s.annulation.jusqua) > maintenant })),
    brouillon: brouillon?.brouillon ? { ...brouillon.brouillon, id: brouillon.id, plan: null } : null,
    mesures, joursSansNouvelles, dernierMouvement,
  };
}
