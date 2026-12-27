// Les façons d'atteindre un but, et le plan de celle qui est choisie (spec 2026-12-27, « Façons »).
// L'IA propose et rédige ; les jours, les durées et les comptes viennent du code.
import { z } from "zod";
import { jourPlus } from "@shared/strategie/jours";
import type { Brouillon, Facon, ItemPhoto, JourISO, Mesure, Verdict } from "@shared/strategie/types";
import type { ApercuPlan } from "@shared/strategie/vue";
import { jsonDe } from "../fil/json-ia";
import { BIBLIOTHEQUE } from "../methodes/bibliotheque";
import type { Frise, Reglage } from "../methodes/frise";
import { friseDuPlan, methodeDuPlan, reglagesDeFacon, type ObjectifAPlanifier, type OptionsPlan, type PlanPrepare } from "../methodes/preparer";
import type { Famille } from "../methodes/types";
import { aujourdhuiParis } from "../repack-from";
import { depsFacons } from "./facons-deps";
import { photoDuPlan } from "./photo";
import { etapesDuPlan } from "./plan-lu";
import { reglagesPourTemps } from "./temps";

export type LeconPassee = { but: string; facon: string | null; verdict: Verdict | null; lecon: string };
export interface DepsFacons {
  iaBloquee: (userId: string) => Promise<boolean>;
  /** Le type de but, quand la mesure ne le dit pas. */
  famille: (o: { userId: string; projectId: number; titre: string }) => Promise<Famille | null>;
  demander: (o: { userId: string; projectId: number; consigne: string; focus: string }) => Promise<string>;
  /** Des stratégies conclues du projet, la plus récente d'abord. */
  lecons: (userId: string, projectId: number) => Promise<LeconPassee[]>;
  preparer: (o: ObjectifAPlanifier, maintenant: Date, options: OptionsPlan) => Promise<PlanPrepare | { erreur: string }>;
  /** Jours travaillés de la semaine, sans les vacances. */
  ouvre: (userId: string) => Promise<(iso: string) => boolean>;
  vacances: (userId: string, depuis: JourISO) => Promise<ReadonlySet<JourISO>>;
  etapesOuvertes: (userId: string, goalId: number) => Promise<number>;
}

const NB_FACONS = 3, ESSAIS = 2, NB_LECONS = 3, HEURES_DEFAUT = 5;
const VERDICT: Record<Verdict, string> = { reussie: "réussie", partie: "réussie en partie", echouee: "échouée", arretee: "arrêtée avant la fin" };
const jourLong = (j: JourISO) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${j}T12:00:00Z`));

const DES_PROSPECTS = new Set<string>(["clients", "rendez_vous", "reponses"]);
async function familleDe(userId: string, projectId: number, b: Brouillon, deps: DepsFacons): Promise<Famille | null> {
  if (b.mesure && DES_PROSPECTS.has(b.mesure)) return "premier_client";
  if (b.mesure?.startsWith("abonnes:")) return "audience";
  return deps.famille({ userId, projectId, titre: b.but }).catch(() => null);
}

const NOMS: Record<string, string> = { clients: "clients signés", rendez_vous: "rendez-vous obtenus", reponses: "réponses de prospects" };
const nomMesure = (m: Mesure | null, unite: string) => (!m ? "" : m.startsWith("abonnes:") ? `abonnés ${unite}` : NOMS[m] ?? unite);
/** PURE : « 3 clients signés avant le 30 avril 2027 (départ : 0) ». */
export function butChiffre(b: Brouillon): string {
  return [`${b.cible ?? "?"} ${nomMesure(b.mesure, b.unite)}`.trim(), b.echeance ? `avant le ${jourLong(b.echeance)}` : "", b.depart !== null ? `(départ : ${b.depart})` : ""].filter(Boolean).join(" ");
}

const signature = (...t: (string | null)[]) => t.map((x) => (x ?? "").trim()).join("|");
/** Ce qui rend des façons périmées : le but et ce qu'on mesure, pas le nombre ni la date. */
export const faconsPour = (b: Brouillon): string => signature(b.but, b.mesure, b.unite);

const texte = (max: number) => z.string().transform((s) => s.trim().replace(/[\s.]+$/, "").slice(0, max));
const PROPOSITION = z.object({ titre: texte(80).pipe(z.string().min(3)), complement: texte(120).catch(""), detail: z.string().trim().max(400).catch("") });

function lireFacons(brut: string, prises: readonly string[]): Facon[] {
  const l = (jsonDe(brut) as { facons?: unknown } | undefined)?.facons, vues = new Set(prises.map((t) => t.toLowerCase()));
  return (Array.isArray(l) ? l : []).flatMap((x) => {
    const p = PROPOSITION.safeParse(x);
    if (!p.success || vues.has(p.data.titre.toLowerCase())) return [];
    vues.add(p.data.titre.toLowerCase());
    return [{ ...p.data, source: "naya" as const, noeuds: null }];
  });
}

/** Trois façons : la documentée d'abord quand le but est de signer des clients, les autres écrites par Naya. */
export async function proposerFacons(userId: string, b: Brouillon, projectId: number, deps: DepsFacons = depsFacons): Promise<Facon[] | { erreur: "indisponible" | "ia_bloquee" }> {
  const bloquee = await deps.iaBloquee(userId);
  const famille = await familleDe(userId, projectId, b, deps);
  const documentees: Facon[] = BIBLIOTHEQUE.filter((m) => m.famille === famille).flatMap((m) => m.facons ?? [])
    .slice(0, 1).map((f) => ({ titre: f.titre, complement: f.complement, detail: f.detail, source: "methode", noeuds: f.noeuds }));
  if (bloquee) return documentees.length ? documentees : { erreur: "ia_bloquee" };

  const n = NB_FACONS - documentees.length, lecons = (await deps.lecons(userId, projectId).catch(() => [])).slice(0, NB_LECONS);
  const consigne = [
    `Propose ${n} façons différentes d'atteindre ce but. La personne en choisira UNE et s'y tiendra jusqu'à la date.`,
    "", `BUT : ${b.but}`, `CHIFFRE : ${butChiffre(b)}`,
    ...(documentees.length ? ["", "DÉJÀ PROPOSÉE, à ne pas répéter :", ...documentees.map((f) => `- ${f.titre}, ${f.complement}`)] : []),
    ...(lecons.length ? ["", "CE QUE SES STRATÉGIES PASSÉES ONT APPRIS (tiens-en compte) :",
      ...lecons.map((l) => `- ${l.but}${l.facon ? `, avec « ${l.facon} »` : ""} : ${l.verdict ? VERDICT[l.verdict] : "conclue"}. ${l.lecon}`)] : []),
    "", "Chaque façon est un pari net, faisable par une personne seule en 3 à 8 heures par semaine, tiré de SON contexte (métier, réseaux, ressources). Pas de mélange de canaux. La plus prometteuse d'abord.",
    'Réponds UNIQUEMENT par un objet JSON : { "facons": [{ "titre", "complement", "detail" }] }.',
    "- titre : 3 à 8 mots, commence par un verbe à l'infinitif, sans point.",
    "- complement : un groupe nominal qui se lit après « avec » (ex. « deux Reels par semaine sur les vitrines »), 12 mots au plus.",
    "- detail : une phrase courte, en « tu » : pourquoi cette façon lui va. Aucun chiffre que le contexte ne donne pas.",
    "Mots interdits : levier, moteur, pipeline, KPI, phase, jalon.",
  ].join("\n");
  let trouvees: Facon[] = [];
  for (let i = 0; i < ESSAIS && trouvees.length < n; i++) {
    try {
      const l = lireFacons(await deps.demander({ userId, projectId, consigne, focus: b.but }), documentees.map((f) => f.titre));
      if (l.length > trouvees.length) trouvees = l;
    } catch (e: any) {
      console.warn("[strategie] façons indisponibles :", e?.message ?? e);
    }
  }
  const facons = [...documentees, ...trouvees.slice(0, n)];
  return facons.length ? facons : { erreur: "indisponible" };
}

/** PURE : la façon choisie, ou null. */
export function faconChoisie(b: Brouillon): Facon | null {
  if (b.choix === "toi") return b.idee.trim() ? { titre: b.idee.trim(), complement: "", source: "toi", noeuds: null } : null;
  return b.choix === null ? null : b.facons[b.choix] ?? null;
}

/** PURE : ce qui rend un plan périmé : le but, ou la façon. */
export function signaturePlan(b: Brouillon): string | null {
  const f = faconChoisie(b);
  return f && signature(faconsPour(b), f.source, f.titre, f.complement);
}

export type PlanDeFacon = {
  plan: PlanPrepare; photo: ItemPhoto[]; minutes: number; depasse: boolean; tropCourte: JourISO | null; remplace: number;
  /** La façon et le but de ce plan : à garder dans le brouillon. */
  pour: string; retirees: string[]; etapes: ApercuPlan["etapes"]; outils: ApercuPlan["outils"];
};

/** PURE : ce que Naya fait elle-même chaque semaine (messages, posts) : pas des tâches, mais la personne doit le savoir. */
function outilsDe(frise: Frise): ApercuPlan["outils"] {
  return frise.phases.flatMap((p) => p.leviers.filter((l) => l.module && l.cadence && l.phaseDebut === p.numero))
    .map((l) => ({ noeud: l.id, nom: l.nom, n: l.cadence!.min, par: l.cadence!.par, unite: l.cadence!.unite, etape: l.phaseDebut }));
}

/**
 * Le plan de la façon choisie. L'IA n'est appelée que si le but ou la façon a changé ; retirer une tâche,
 * changer la date ou les heures se recalcule.
 */
export async function preparerPlanDeFacon(
  userId: string, b: Brouillon, projectId: number, maintenant: Date, deps: DepsFacons = depsFacons,
): Promise<PlanDeFacon | { erreur: "facon_manque" | "date_manque" | "indisponible" | "ia_bloquee" }> {
  const facon = faconChoisie(b), aujourdhui = aujourdhuiParis(maintenant), heures = b.heures ?? HEURES_DEFAUT;
  if (!facon) return { erreur: "facon_manque" };
  if (!b.echeance) return { erreur: "date_manque" };
  const pour = signaturePlan(b)!, garde = !!b.plan && b.planPour === pour;
  let brut = b.plan as PlanPrepare | null;
  if (!garde) {
    const famille = facon.source === "methode" ? "premier_client" : await familleDe(userId, projectId, b, deps);
    const p = await deps.preparer({
      userId, projectId, objectifId: b.goalId ?? 0, titre: b.but, description: butChiffre(b), dueDate: new Date(`${b.echeance}T12:00:00Z`),
    }, maintenant, { facon, famille, heures, sansAjouts: true });
    if ("erreur" in p) return { erreur: p.erreur === "ia_indisponible" ? "ia_bloquee" : "indisponible" };
    brut = p;
  }
  const methode = methodeDuPlan(brut!);
  if (!methode) return { erreur: "indisponible" };

  // Rien n'est gardé d'un calcul à l'autre : remettre une tâche ou des heures rend le plan d'avant.
  const gestes = new Set(methode.leviers.map((l) => l.id)), connus = new Set([...gestes, ...methode.etapes.map((e) => e.id)]);
  const retirees = garde ? b.retirees.filter((r) => connus.has(r)) : [];
  const base: Reglage[] = reglagesDeFacon(methode, facon), eteints = new Set(base.map((r) => r.id));
  for (const id of retirees) if (gestes.has(id) && !eteints.has(id)) base.push({ id, actif: false });
  const sansTemps: PlanPrepare = { ...brut!, echeance: b.echeance, echeanceProposee: false, aujourdhui, reglages: base, retirees: retirees.filter((r) => !gestes.has(r)) };
  const temps = reglagesPourTemps(friseDuPlan(sansTemps), heures, base);
  const plan: PlanPrepare = { ...sansTemps, reglages: temps.reglages }, frise = friseDuPlan(plan);

  const [ouvre, vacances, remplace] = await Promise.all([
    deps.ouvre(userId), deps.vacances(userId, aujourdhui).catch(() => new Set<JourISO>()), b.goalId ? deps.etapesOuvertes(userId, b.goalId) : 0,
  ]);
  const photo = photoDuPlan(frise, ouvre), bientot = jourPlus(aujourdhui, 14), jours = new Map(photo.map((i) => [i.cle, i.jour]));
  const etapes = etapesDuPlan({ phases: frise.phases, jalons: [], etapes: [], photo, placees: new Map(), vacances, aujourdhui }).map((e) => ({
    ...e, taches: e.taches.map((t) => (jours.get(t.cle)! < bientot && !vacances.has(jours.get(t.cle)!) ? { ...t, quand: { jour: jours.get(t.cle)! } } : t)),
  }));
  return {
    plan, photo, minutes: temps.minutes, depasse: temps.depasse, tropCourte: frise.tropCourte ? frise.echeanceMinimale : null, remplace, pour, retirees, etapes, outils: outilsDe(frise),
  };
}
