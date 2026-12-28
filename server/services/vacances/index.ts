// Vacances : poser une période, la retirer. Les journées deviennent « off » (day_availability, note
// « vacances ») ; le re-tassage (storage.fixOverlappingTasks) fait passer le travail après le retour, ou
// avant le départ quand une échéance tombe pendant.
// Ce qui se répète (créneaux réguliers, répétitions du plan) est rangé au lieu de s'empiler au retour.
// Chaque tâche touchée garde sa place d'avant dans `actionData.vacances` : retirer la remet.
import {
  controlerVacances, estJourDeVacances, jourEnVacances, jourRendu, joursEntre, periodesVacances, salonDuJour, vacancesEnCours,
  type JourDispo, type RefusVacances, type Vacances,
} from "@shared/vacances";
import { estTachePerso } from "@shared/vie-perso";
import { estTachePublier } from "../campagne/production";
import { echeanceFixe } from "../orchestre/contrainte";

export interface TacheVacances {
  id: number; title: string; source?: string | null; completed?: boolean | null; archivedAt?: unknown;
  ritualId?: number | null; pourquoi?: string | null; actionData?: unknown;
  scheduledDate: string | null; scheduledTime?: string | null; scheduledEndTime?: string | null;
  contentId?: number | null; taskType?: string | null; dueDate?: Date | string | null; createdAt?: Date | string | null;
}
/** La place d'avant les vacances. `rangee` : rangée, pas déplacée. `choisi` : son `jourChoisi` d'alors. */
interface PlaceAvant { date: string; heure: string | null; fin: string | null; choisi: string | null; rangee?: true }

export interface DepsVacances {
  aujourdhui(maintenant: Date): string;
  jours(userId: string, debut: string, fin: string): Promise<JourDispo[]>;
  /** Toutes les journées d'un coup : une panne n'en écrit pas la moitié. `vider` : le jour n'a plus de réglage. */
  ecrireJours(userId: string, poser: JourDispo[], vider: string[]): Promise<void>;
  /** Le premier jour travaillé à partir de `jour`, vacances exclues. */
  premierJourTravaille(userId: string, jour: string): Promise<string>;
  /** Tâches non archivées prévues entre ces dates. */
  taches(userId: string, debut: string, fin: string): Promise<TacheVacances[]>;
  /** Tâches qui portent une place d'avant les vacances, rangées comprises. */
  marquees(userId: string): Promise<TacheVacances[]>;
  modifier(userId: string, id: number, patch: Record<string, unknown>): Promise<unknown>;
  retasser(userId: string, depuis: string): Promise<unknown>;
  /** Les répétitions du plan jamais créées à cause de ces vacances. */
  reposerRepetitions(userId: string, p: Vacances, maintenant: Date): Promise<unknown>;
  /** Posts programmés entre ces dates et pas encore publiés. */
  posts(userId: string, debut: string, fin: string): Promise<number>;
  /** Le jour de publication de ces posts. */
  joursDesPosts(userId: string, ids: number[]): Promise<Map<number, string>>;
  /** Jamais en même temps qu'une reprise des tâches. null : une reprise est en cours. */
  seul<T>(userId: string, fn: () => Promise<T>): Promise<{ valeur: T } | null>;
}

/** `avancees` : faites avant le départ. `echeances` : les titres de celles qui passeront après leur échéance. */
export type BilanVacances = {
  ok: true; periodes: Vacances[]; deplacees: number; avancees: number; rangees: number; posts: number; echeances: string[];
};
export type RefusPose = { ok: false; raison: RefusVacances | "occupe" | "introuvable" };

const texte = (v: unknown): string | null => (typeof v === "string" ? v : null);
const objet = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
export function placeAvant(t: Pick<TacheVacances, "actionData">): PlaceAvant | null {
  const v = objet(objet(t.actionData).vacances);
  return typeof v.date === "string" ? { date: v.date, heure: texte(v.heure), fin: texte(v.fin), choisi: texte(v.choisi), ...(v.rangee === true ? { rangee: true as const } : {}) } : null;
}
const jourChoisi = (t: Pick<TacheVacances, "actionData">) => texte(objet(t.actionData).jourChoisi);
const sansMarque = (t: TacheVacances) => { const { vacances: _v, ...reste } = objet(t.actionData); return reste; };

/** PURE. Ce qui revient tout seul la semaine d'après : créneau régulier, ou répétition du plan à son nom générique. */
export function seRepete(t: TacheVacances): boolean {
  if (t.ritualId != null) return true;
  if (t.source !== "plan_rebours" || !/^[^|]+\|\d{4}-\d{2}-\d{2}$/.test(String(objet(t.actionData).cle ?? ""))) return false;
  const nom = /^Levier du plan : (.+)$/.exec(t.pourquoi ?? "")?.[1] ?? /^Critique : « (.+) » bloque d'autres leviers\.$/.exec(t.pourquoi ?? "")?.[1];
  return !!nom && t.title.replace(/ \(\d+\/\d+\)$/, "") === nom.replace(/ \(\d+\/\d+\)$/, "");
}

/** Ce que des vacances ne touchent pas : la vie perso, et « Publier », tenue par l'heure du post. */
const horsVacances = (t: TacheVacances) => !!t.completed || !!t.archivedAt || !t.scheduledDate || estTachePerso(t) || estTachePublier(t.title);

/** `toutes` : jours fermés, salons compris. `vacances` : ce qui se montre et se retire comme des vacances. */
const periodes = async (d: DepsVacances, userId: string, aujourdhui: string): Promise<{ toutes: Vacances[]; vacances: Vacances[] }> => {
  const l = await d.jours(userId, decaler(aujourdhui, -60), decaler(aujourdhui, 400));
  const aVenir = (jours: JourDispo[]) => periodesVacances(jours).filter((p) => p.fin >= aujourdhui);
  return { toutes: aVenir(l), vacances: aVenir(l.filter((j) => salonDuJour(j) === null)) };
};
const decaler = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Les vacances en cours et à venir. */
export const vacancesDe = async (d: DepsVacances, userId: string, maintenant: Date) => (await periodes(d, userId, d.aujourdhui(maintenant))).vacances;

/** `salonId` : ce sont des jours de salon, pas des vacances. */
export async function poserVacances(d: DepsVacances, userId: string, demande: unknown, maintenant: Date, salonId?: number): Promise<BilanVacances | RefusPose> {
  const aujourdhui = d.aujourdhui(maintenant);
  const c = controlerVacances(demande, { aujourdhui });
  if (!c.ok) return c;
  const { debut, fin } = c.periode;
  const r = await d.seul(userId, async (): Promise<BilanVacances> => {
    const avant = (await d.taches(userId, debut, fin)).filter((t) => !horsVacances(t));
    const reglages = new Map((await d.jours(userId, debut, fin)).map((j) => [j.date, j]));
    await d.ecrireJours(userId, joursEntre(c.periode).map((j) => jourEnVacances(j, reglages.get(j), salonId)), []);
    const { toutes: actuelles, vacances } = await periodes(d, userId, aujourdhui);
    // Déjà déplacée par des vacances en cours ou à venir (prolongées, ou la semaine d'avant) : la toute
    // première place compte. Remise ailleurs par elle depuis, ou marque d'anciennes vacances : celle d'aujourd'hui.
    const place = (t: TacheVacances): PlaceAvant => {
      const premiere = placeAvant(t);
      return premiere && vacancesEnCours(actuelles, premiere.date) && premiere.choisi === jourChoisi(t) ? premiere
        : { date: t.scheduledDate!, heure: t.scheduledTime ?? null, fin: t.scheduledEndTime ?? null, choisi: jourChoisi(t) };
    };
    const repetees = avant.filter(seRepete);
    for (const t of repetees) await d.modifier(userId, t.id, { archivedAt: maintenant, actionData: { ...objet(t.actionData), vacances: { ...place(t), rangee: true } } });
    // La marque avant le re-tassage : s'il échoue, celui du matin finit le travail et « Retirer » sait encore tout remettre.
    const autres = avant.filter((t) => !seRepete(t));
    for (const t of autres) await d.modifier(userId, t.id, { actionData: { ...objet(t.actionData), vacances: place(t) } });
    await d.retasser(userId, aujourdhui);

    const apres = new Map((await d.marquees(userId)).map((t) => [t.id, t.scheduledDate]));
    const jourPost = await d.joursDesPosts(userId, autres.flatMap((t) => (t.contentId != null ? [t.contentId] : [])));
    const ou = (t: TacheVacances) => apres.get(t.id) ?? t.scheduledDate!;
    const manquee = (t: TacheVacances) => {
      const e = echeanceFixe(t, { aujourdhui, jourPost: t.contentId != null ? jourPost.get(t.contentId) : null });
      return !!e && t.scheduledDate! <= e && e < ou(t);
    };
    const avancees = autres.filter((t) => ou(t) < debut).length;
    return {
      ok: true, periodes: vacances, deplacees: autres.length - avancees, avancees, rangees: repetees.length,
      posts: await d.posts(userId, debut, fin), echeances: autres.filter(manquee).map((t) => t.title),
    };
  });
  return r ? r.valeur : { ok: false, raison: "occupe" };
}

/** Rend les jours de `p` (à partir d'aujourd'hui) : ce que les vacances en avaient déplacé ou rangé reprend sa place. */
async function rendre(d: DepsVacances, userId: string, p: Vacances, maintenant: Date, entiere: boolean, reglage?: string): Promise<BilanVacances> {
  const aujourdhui = d.aujourdhui(maintenant);
  const reste = { debut: p.debut < aujourdhui ? aujourdhui : p.debut, fin: p.fin };
  const jours = (await d.jours(userId, reste.debut, reste.fin)).filter(estJourDeVacances);
  // Le réglage choisi (« Demi-journée AM ») s'écrit avant le re-tassage : ce qui revient se range dans la bonne moitié.
  const rendu = (j: JourDispo): JourDispo | null => (reglage ? { date: j.date, dayType: reglage, notes: null } : jourRendu(j));
  await d.ecrireJours(userId, jours.flatMap((j) => rendu(j) ?? []), jours.filter((j) => !rendu(j)).map((j) => j.date));
  const { toutes: restantes, vacances } = await periodes(d, userId, aujourdhui);
  const reprise = await d.premierJourTravaille(userId, aujourdhui);
  let deplacees = 0, rangees = 0;
  for (const t of await d.marquees(userId)) {
    const place = placeAvant(t);
    if (!place || place.date > p.fin) continue;
    // Faite, rangée ou remise ailleurs par elle entre-temps : son choix compte, elle ne bouge plus.
    const encoreLa = !t.completed && (place.rangee ? !!t.archivedAt : !t.archivedAt && jourChoisi(t) === place.choisi);
    if (place.date < p.debut) {
      // Déplacée par d'autres vacances juste avant, puis poussée au-delà de celles-ci : le re-tassage la ramène à leur retour.
      if (entiere && encoreLa && !place.rangee && t.scheduledDate! > p.fin && vacancesEnCours(restantes, place.date)) {
        await d.modifier(userId, t.id, { scheduledDate: place.date, scheduledTime: null, scheduledEndTime: null });
      }
      continue;
    }
    // Son jour est déjà passé (retour plus tôt que prévu) : elle se fait dès la reprise ; une répétition passée reste rangée.
    const passee = place.date < aujourdhui;
    const revient = encoreLa && !(passee && place.rangee);
    await d.modifier(userId, t.id, {
      actionData: sansMarque(t),
      ...(!revient ? {} : passee ? { scheduledDate: reprise, scheduledTime: null, scheduledEndTime: null }
        : { scheduledDate: place.date, scheduledTime: place.heure, scheduledEndTime: place.fin, ...(place.rangee ? { archivedAt: null } : {}) }),
    });
    if (revient) place.rangee ? rangees++ : deplacees++;
  }
  // Un plan illisible ne doit pas empêcher le reste de reprendre sa place : son passage du matin continue.
  await d.reposerRepetitions(userId, reste, maintenant).catch((e: any) => console.error("[vacances] répétitions du plan :", e?.message ?? e));
  await d.retasser(userId, aujourdhui);
  return { ok: true, periodes: vacances, deplacees, avancees: 0, rangees, posts: 0, echeances: [] };
}

/** Retire une période, ou ce qu'il en reste. */
export async function retirerVacances(d: DepsVacances, userId: string, debut: string, maintenant: Date): Promise<BilanVacances | RefusPose> {
  const r = await d.seul(userId, async (): Promise<BilanVacances | RefusPose> => {
    const p = (await periodes(d, userId, d.aujourdhui(maintenant))).vacances.find((x) => x.debut === debut);
    return p ? rendre(d, userId, p, maintenant, true) : { ok: false, raison: "introuvable" };
  });
  return r ? r.valeur : { ok: false, raison: "occupe" };
}

/** Un seul jour cesse d'être en vacances : `reglage`, celui du jour dans le Planning. Un jour passé : rien à rendre. */
export async function rendreJour(d: DepsVacances, userId: string, jour: string, maintenant: Date, reglage?: string): Promise<BilanVacances | RefusPose | null> {
  if (jour < d.aujourdhui(maintenant)) return null;
  const r = await d.seul(userId, () => rendre(d, userId, { debut: jour, fin: jour }, maintenant, false, reglage));
  return r ? r.valeur : { ok: false, raison: "occupe" };
}
