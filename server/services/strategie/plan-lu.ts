// PUR. Ce que les écrans montrent d'un plan posé : ses étapes, ses tâches avec leur jour ou leur semaine, et
// celles en retard. Les comptes par étape s'additionnent exactement à la mise en place.
import { ecart, jourPlus, lundiDe } from "@shared/strategie/jours";
import { estRepetition, joursEffectifs, type TacheDuPlan } from "@shared/strategie/mise-en-place";
import type { ItemPhoto, JourISO } from "@shared/strategie/types";
import type { EtapeVue, TacheVue } from "@shared/strategie/vue";
import type { TachePlacee } from "../fil/plan-placement-deps";

export type EtapeReelle = { id: number; title: string; status: string; order: number | null; completedAt?: Date | string | null };
export type Jalon = { phase: number; milestoneId: number };
type PhaseLue = { numero: number; debut: JourISO; fin: JourISO; etapes?: { titre: string }[] };
type Placees = ReadonlyMap<string, TachePlacee>;

const FINIES = new Set(["completed", "skipped"]), OUVERTES = new Set(["active", "unlocked"]);
const noeudDe = (cle: string) => cle.split("|")[0];

/** Le numéro de l'étape en cours ; toutes finies ou la suite bloquée : la dernière finie ; aucune : 0. */
export function etapeOuverte(jalons: Jalon[], etapes: EtapeReelle[]): number {
  const statut = new Map(etapes.map((e) => [e.id, e.status]));
  const numeros = (s: ReadonlySet<string>) => jalons.filter((j) => s.has(statut.get(j.milestoneId) ?? "")).map((j) => j.phase).sort((a, b) => a - b);
  return numeros(OUVERTES)[0] ?? numeros(FINIES).at(-1) ?? 0;
}

/** La date de fin que « Décaler la suite » propose : celle que la reprise suggère, sinon la fin plus le retard de l'étape ouverte. */
export function dateProposee(o: { echeance: JourISO; suggeree: JourISO | null; phases: PhaseLue[]; ouverte: number; aujourdhui: JourISO }): JourISO {
  if (o.suggeree && o.suggeree > o.echeance && o.suggeree > o.aujourdhui) return o.suggeree;
  const fin = o.phases.find((p) => p.numero === o.ouverte)?.fin ?? o.aujourdhui;
  const base = o.echeance > o.aujourdhui ? o.echeance : o.aujourdhui;
  return jourPlus(base, 7 * Math.max(1, Math.ceil(ecart(fin, o.aujourdhui) / 7)));
}

/** Les tâches du plan, comme la mise en place les compte. */
export const tachesDuCompte = (placees: Placees): TacheDuPlan[] =>
  [...placees].map(([cle, t]) => ({ cle, noeud: noeudDe(cle), faite: t.completed, faiteLe: t.completedAt, retiree: false }));

/** Ce qu'il faut pour lire un plan posé. */
export type PlanLu = {
  phases: PhaseLue[]; jalons: Jalon[]; etapes: EtapeReelle[]; photo: ItemPhoto[]; placees: Placees; vacances: ReadonlySet<JourISO>; aujourdhui: JourISO;
};
/** `jour` : le jour prévu. `etape` : celle où la tâche se lit. */
type Entree = { item: ItemPhoto; jour: JourISO; placee?: TachePlacee; cle: string; etape: number };

const etapesFinies = (o: PlanLu): Set<number> => {
  const statut = new Map(o.etapes.map((e) => [e.id, e.status]));
  return new Set(o.jalons.filter((j) => FINIES.has(statut.get(j.milestoneId) ?? "")).map((j) => j.phase));
};

/** Chaque tâche de la photo avec celle qui existe vraiment. Les répétitions vont par rang : leurs dates bougent quand une étape s'ouvre plus tôt. */
function entrees(o: PlanLu): Entree[] {
  const jours = joursEffectifs(o.photo, o.vacances), ouverte = etapeOuverte(o.jalons, o.etapes), derniere = o.phases.at(-1)?.numero ?? 0;
  /** Une répétition se lit dans l'étape où elle tombe ; encore à faire, jamais dans une étape déjà passée. */
  const etapeDe = (item: ItemPhoto, jour: JourISO, t?: TachePlacee): number => {
    if (!estRepetition(item.cle)) return item.etape;
    const parDate = Math.max(item.etape, o.phases.find((p) => jour <= p.fin)?.numero ?? derniere);
    if (!t) return Math.max(parDate, ouverte);
    return t.completed || t.archivee ? Math.min(parDate, ouverte || parDate) : Math.max(item.etape, ouverte);
  };
  const items = o.photo.filter((i) => jours.has(i.cle)).map((item) => ({ item, jour: jours.get(item.cle)! }));
  const res = items.filter((x) => !estRepetition(x.item.cle)).map((x) => ({ ...x, placee: o.placees.get(x.item.cle), cle: x.item.cle, etape: x.item.etape }));
  const parNoeud = new Map<string, typeof items>();
  for (const x of items) if (estRepetition(x.item.cle)) parNoeud.set(x.item.noeud, [...(parNoeud.get(x.item.noeud) ?? []), x]);
  for (const [noeud, prevues] of parNoeud) {
    prevues.sort((a, b) => a.jour.localeCompare(b.jour));
    let creees = [...o.placees].filter(([cle]) => estRepetition(cle) && noeudDe(cle) === noeud).sort(([a], [b]) => a.localeCompare(b));
    // Plus de créées que de prévues : les cochées comptent d'abord.
    const trop = creees.length - prevues.length;
    if (trop > 0) {
      const enTrop = new Set([...creees.filter(([, t]) => !t.completed), ...creees.filter(([, t]) => t.completed).reverse()].slice(0, trop).map(([cle]) => cle));
      creees = creees.filter(([cle]) => !enTrop.has(cle));
    }
    prevues.forEach((x, k) => res.push({ ...x, placee: creees[k]?.[1], cle: creees[k]?.[0] ?? x.item.cle, etape: etapeDe(x.item, x.jour, creees[k]?.[1]) }));
  }
  return res;
}

export type TacheEnRetard = {
  cle: string; id: number; titre: string; jour: JourISO | null; archivee: boolean; jourChoisi: JourISO | null;
  /** Le jour prévu par le plan. */
  prevue: JourISO;
  /** Faux : la reprise de la nuit lui a déjà redonné un jour, ou la personne lui en a choisi un à venir. */
  aReplacer: boolean;
};

/** Les tâches créées, pas cochées, dont le jour prévu est passé, dans une étape encore ouverte. */
export function tachesEnRetard(o: PlanLu): TacheEnRetard[] {
  const finies = etapesFinies(o);
  return entrees(o).filter((e) => e.placee && !e.placee.completed && e.jour < o.aujourdhui && !finies.has(e.etape)).map(({ cle, placee, jour: prevue }) => {
    const t = placee!, jour = t.suite?.jour ?? t.jour ?? null, archivee = !!t.archivee;
    return {
      cle, id: t.suite?.id ?? t.id, titre: t.suite?.titre ?? t.titre, jour, archivee, jourChoisi: t.jourChoisi ?? null, prevue,
      aReplacer: (archivee || !jour || jour < o.aujourdhui) && !(t.jourChoisi && t.jourChoisi >= o.aujourdhui),
    };
  });
}

/** Prévues, pas faites, dans une étape que la personne a close. */
export function tachesLaissees(o: PlanLu): number {
  const finies = etapesFinies(o);
  return entrees(o).filter((e) => !e.placee?.completed && e.jour < o.aujourdhui && finies.has(e.etape)).length;
}

export function etapesDuPlan(o: PlanLu): EtapeVue[] {
  const ouverte = etapeOuverte(o.jalons, o.etapes), finies = etapesFinies(o), derniere = o.phases.at(-1)?.numero ?? 0;
  const reelles = new Map(o.etapes.map((e) => [e.id, e]));
  const tache = (e: Entree): { tri: JourISO; vue: TacheVue } => {
    const t = e.placee;
    if (t?.completed) {
      const jour = t.completedAt ?? t.jour ?? e.jour;
      return { tri: jour, vue: { id: t.id, titre: t.titre, quand: { jour }, faite: true, cle: e.cle } };
    }
    const actuel = t && !t.archivee ? t.suite?.jour ?? t.jour ?? null : null;
    const retard = e.jour < o.aujourdhui && !finies.has(e.etape) && !(actuel && actuel >= o.aujourdhui) ? { retard: true as const } : {};
    if (!t) return { tri: e.jour, vue: { id: null, titre: e.item.titre, quand: { semaine: lundiDe(e.jour) }, faite: false, cle: e.cle, ...retard } };
    const jour = actuel ?? e.jour, heure = t.archivee ? null : t.suite ? t.suite.heure : t.heure;
    return {
      tri: jour,
      vue: { id: t.suite?.id ?? t.id, titre: t.suite?.titre ?? t.titre, quand: { jour, ...(heure ? { heure } : {}) }, faite: false, cle: e.cle, ...retard },
    };
  };

  const parEtape = new Map<number, { tri: JourISO; vue: TacheVue }[]>();
  for (const e of entrees(o)) {
    const n = Math.min(e.etape, derniere);
    parEtape.set(n, [...(parEtape.get(n) ?? []), tache(e)]);
  }
  return o.phases.map((p) => {
    const reelle = reelles.get(o.jalons.find((j) => j.phase === p.numero)?.milestoneId ?? -1);
    const taches = (parEtape.get(p.numero) ?? []).sort((a, b) => a.tri.localeCompare(b.tri) || a.vue.cle.localeCompare(b.vue.cle)).map((x) => x.vue);
    return {
      id: reelle?.id ?? null, numero: p.numero, titre: titreCourt(reelle?.title ?? (p.etapes ?? []).map((e) => e.titre).join(" · ")), du: p.debut, au: p.fin,
      statut: finies.has(p.numero) ? "faite" as const : p.numero === ouverte ? "en_cours" as const : "a_venir" as const,
      faites: taches.filter((t) => t.faite).length, total: taches.length, taches,
    };
  });
}

/** La plus proche encore à faire dans le planning. */
/** PURE. Une étape nommée par plusieurs tâches (« A (détail) · B (détail) ») : les détails se lisent sur les tâches. */
export function titreCourt(titre: string): string {
  const parties = titre.split(" · ");
  return parties.length < 2 ? titre : parties.map((p) => p.replace(/\s*\([^()]*\)/g, "").trim() || p).join(" · ");
}

export function prochaineTache(etapes: EtapeVue[], aujourdhui: JourISO): { titre: string; jour: JourISO; heure?: string } | null {
  const cle = (t: TacheVue) => `${t.quand.jour} ${t.quand.heure ?? "99"}`;
  const t = etapes.flatMap((e) => e.taches).filter((x) => !x.faite && x.id !== null && x.quand.jour && x.quand.jour >= aujourdhui && !x.retard)
    .sort((a, b) => cle(a).localeCompare(cle(b)))[0];
  return t ? { titre: t.titre, jour: t.quand.jour!, ...(t.quand.heure ? { heure: t.quand.heure } : {}) } : null;
}

/** Les tâches cochées pour ce but qui ne sont pas dans le plan : quotidiennes, ou nées d'une autre tâche. */
export function compterACote(cochees: { actionData: unknown }[], planId: number | null, photo: ItemPhoto[]): number {
  const cles = new Set(photo.map((i) => i.cle)), gestes = new Set(photo.filter((i) => estRepetition(i.cle)).map((i) => i.noeud));
  return cochees.filter(({ actionData }) => {
    const m = (actionData && typeof actionData === "object" ? actionData : {}) as {
      planId?: number; cle?: string; partieDe?: unknown; clesAbsorbees?: { planId?: number }[];
    };
    if (planId === null) return true;
    if (m.clesAbsorbees?.some((c) => c.planId === planId)) return false;
    if (m.planId !== planId) return true;
    if (m.partieDe) return false;
    return !(typeof m.cle === "string" && (cles.has(m.cle) || (estRepetition(m.cle) && gestes.has(noeudDe(m.cle)))));
  }).length;
}
