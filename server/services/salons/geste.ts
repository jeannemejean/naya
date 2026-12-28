// Ses gestes sur un salon : valider la suite, changer de jour, ne plus y aller, y retourner. Rien n'est créé
// avant son accord, rien n'est supprimé, rien de validé ne part avec un ancien jour. Spec 2026-12-28.
import {
  dernierJour, plusJours, premierJour,
  type ChangementSalon, type GenreSalon, type LigneMessages, type LignePost, type LigneSuite, type RoleSalon, type SignalSalon, type StatutSalon, type Suite,
} from "@shared/salons";
import { jourTravailleApres } from "./suite";

export interface FicheSalon {
  id: number; nom: string; genre: GenreSalon; debut: string; fin: string; jours: string[]; statut: StatutSalon;
  campagnes: { id: number; extrait: string }[]; suite: Suite | null; signal: SignalSalon | null; changement: ChangementSalon | null;
}

export interface DepsGeste {
  maintenant(): Date;
  aujourdhui(): string;
  estTravaille(userId: string): Promise<(iso: string) => boolean>;
  fiche(userId: string, id: number): Promise<FicheSalon | undefined>;
  majFiche(userId: string, id: number, patch: Partial<FicheSalon> & { valideLe?: Date }): Promise<unknown>;
  creerPost(userId: string, salonId: number, l: LignePost): Promise<number>;
  lierPost(userId: string, id: number, salonId: number, role: RoleSalon): Promise<boolean>;
  // Ces quatre gestes dévalident un post validé. Ils rendent un message si un envoi déjà fait à Metricool n'a pas pu être retiré.
  /** Le post ne parle plus de ce salon ; validé, il redevient « à relire ». Son texte reste. */
  delierPost(userId: string, id: number): Promise<string | void>;
  /** `libre` : ni validé, ni en cours d'envoi. null : introuvable ou à la corbeille. */
  etatPost(userId: string, id: number): Promise<{ jour: string | null; publie: boolean; libre: boolean } | null>;
  /** Garde son heure ; validé, il redevient « à relire ». */
  deplacerPost(userId: string, id: number, jour: string): Promise<string | void>;
  relirePost(userId: string, id: number): Promise<string | void>;
  rangerPost(userId: string, id: number): Promise<string | void>;
  restaurerPost(userId: string, id: number): Promise<unknown>;
  placerAteliers(userId: string, ids: number[]): Promise<unknown>;
  fermerJours(userId: string, jours: string[], salonId: number): Promise<unknown>;
  rendreJours(userId: string, jours: string[], salonId: number): Promise<unknown>;
  creerTache(userId: string, f: FicheSalon, l: LigneMessages): Promise<number | null>;
  /** Faux : ce jour la refuse, elle n'a pas bougé. */
  deplacerTache(userId: string, id: number, jour: string): Promise<boolean>;
  rangerTache(userId: string, id: number, rangee: boolean): Promise<unknown>;
  /** Les premiers messages déjà validés qui annoncent l'ancien jour redemandent son accord. Combien. */
  relireMessages(userId: string, f: FicheSalon): Promise<number>;
  /** Un seul geste à la fois. null : un autre est en cours. */
  seul<T>(userId: string, fn: () => Promise<T>): Promise<{ valeur: T } | null>;
}

export type RefusGeste = { ok: false; raison: "introuvable" | "pas_prete" | "dates" | "occupe" };
/** `messages` : premiers messages à revalider. `alertes` : ce qu'elle doit vérifier elle-même, ailleurs. */
export type Bilan = { ok: true; messages: number; alertes?: string[] };
const bilan = (messages: number, dits: (string | void)[]): Bilan => {
  const alertes = Array.from(new Set(dits.filter((m): m is string => !!m)));
  return { ok: true, messages, ...(alertes.length ? { alertes } : {}) };
};

const JOURS_MAX = 30;
const dateReelle = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && plusJours(v, 0) === v;
const maxi = (a: string, b: string) => (a > b ? a : b);

async function geste<T>(d: DepsGeste, userId: string, id: number, fn: (f: FicheSalon) => Promise<T | RefusGeste>): Promise<T | RefusGeste> {
  const r = await d.seul(userId, async (): Promise<T | RefusGeste> => {
    const f = await d.fiche(userId, id);
    return f ? fn(f) : { ok: false, raison: "introuvable" };
  });
  return r ? r.valeur : { ok: false, raison: "occupe" };
}

/** PURE. Proposée il y a plusieurs jours : une annonce ne se pose jamais dans le passé, ni le jour du salon. */
export function rafraichir(suite: Suite, jours: string[], aujourdhui: string): Suite {
  const demain = plusJours(aujourdhui, 1), premier = [...jours].sort()[0];
  return {
    lignes: suite.lignes.flatMap((l): LigneSuite[] => {
      if (l.genre !== "post" || l.contentId !== null || l.jour >= demain) return [l];
      return l.role === "annonce" && premier && demain >= premier ? [] : [{ ...l, jour: demain, remplace: null }];
    }),
  };
}

/** `gardees` : les clés des lignes laissées cochées. Reprend où une panne l'avait laissée, sans doublon. */
export const validerSuite = (d: DepsGeste, userId: string, id: number, gardees: string[]) => geste<{ ok: true }>(d, userId, id, async (f) => {
  if (f.statut === "suivi") return { ok: true };
  if (f.statut !== "propose" || !f.jours.length || !f.suite) return { ok: false, raison: "pas_prete" };
  const lignes = rafraichir(f.suite, f.jours, d.aujourdhui()).lignes.filter((l) => gardees.includes(l.cle));
  // Chaque création est notée aussitôt sur la fiche : c'est ce qui évite les doublons après une panne.
  const noter = async (cle: string, patch: Partial<LignePost> | Partial<LigneMessages>) => {
    const i = lignes.findIndex((l) => l.cle === cle);
    lignes[i] = { ...lignes[i], ...patch } as LigneSuite;
    f.suite = { lignes: f.suite!.lignes.map((l) => (l.cle === cle ? lignes[i] : l)) };
    await d.majFiche(userId, id, { suite: f.suite });
  };
  const crees: number[] = [];
  for (const l of [...lignes]) {
    if (l.genre === "post") {
      if (l.repris) { await d.lierPost(userId, l.contentId!, id, l.role); continue; }
      if (l.contentId === null) {
        const cede = l.remplace && await d.etatPost(userId, l.remplace.id);
        if (cede?.libre && !cede.publie) await d.deplacerPost(userId, l.remplace!.id, l.remplace!.vers);
        await noter(l.cle, { contentId: await d.creerPost(userId, id, l) });
      }
      crees.push((lignes.find((x) => x.cle === l.cle) as LignePost).contentId!);
    } else if (l.genre === "messages" && l.tacheId === null) {
      await noter(l.cle, { tacheId: await d.creerTache(userId, f, l) });
    }
  }
  await d.fermerJours(userId, aFermer(lignes, d.aujourdhui()), id);
  if (crees.length) await d.placerAteliers(userId, crees);
  await d.majFiche(userId, id, { statut: "suivi", suite: { lignes }, valideLe: d.maintenant() });
  return { ok: true };
});

const aFermer = (lignes: LigneSuite[], aujourdhui: string) =>
  lignes.flatMap((l) => (l.genre === "jour" && !l.visite && l.jour >= aujourdhui ? [l.jour] : []));

/** Elle ira un autre jour. Pas encore validé : la suite se refait. Suivi : tout ce qui existe déjà suit. */
export const changerJours = (d: DepsGeste, userId: string, id: number, demandes: unknown) => geste<Bilan>(d, userId, id, async (f) => {
  const aujourdhui = d.aujourdhui();
  const jours = Array.isArray(demandes) ? Array.from(new Set(demandes)).sort() : [];
  if (!jours.length || jours.length > JOURS_MAX || !jours.every(dateReelle) || jours[0] < aujourdhui) return { ok: false, raison: "dates" };
  if (f.statut === "annule" || f.statut === "ecarte") return { ok: false, raison: "pas_prete" };
  if (jours.join() === [...f.jours].sort().join()) {
    if (f.signal) await d.majFiche(userId, id, { signal: null });
    return { ok: true, messages: 0 };
  }
  const dates = { jours, debut: [f.debut, jours[0]].sort()[0], fin: maxi(f.fin, jours[jours.length - 1]), signal: null };
  const anciens = Array.from(new Set([...(f.changement?.anciens ?? []), ...f.jours])).filter((j) => !jours.includes(j)).sort();
  const changement: ChangementSalon | null = anciens.length ? { genre: "jour", le: d.maintenant().toISOString(), anciens } : null;
  if (f.statut === "propose") {
    await d.majFiche(userId, id, { ...dates, suite: null, changement });
    // Rien n'est encore en place, mais des messages prêts annoncent peut-être déjà l'ancien jour.
    return { ok: true, messages: changement ? await d.relireMessages(userId, { ...f, ...dates, changement }) : 0 };
  }

  const avant = { premier: premierJour(f), dernier: dernierJour(f) };
  const apres = { premier: jours[0], dernier: jours[jours.length - 1] };
  const estTravaille = await d.estTravaille(userId);
  const reprise = jourTravailleApres(apres.dernier, estTravaille);
  const ecart = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
  const demain = plusJours(aujourdhui, 1);
  const lignes: LigneSuite[] = [];
  const dits: (string | void)[] = [];
  for (const l of f.suite?.lignes ?? []) {
    if (l.genre === "jour") continue;
    if (l.genre === "messages") {
      const jour = l.jour <= apres.dernier || l.jour === jourTravailleApres(avant.dernier, estTravaille) ? reprise : l.jour;
      const bouge = l.tacheId !== null && jour !== l.jour && await d.deplacerTache(userId, l.tacheId, jour);
      lignes.push(bouge || l.tacheId === null ? { ...l, jour } : l);
      continue;
    }
    const p = l.contentId !== null ? await d.etatPost(userId, l.contentId) : null;
    if (!p || p.publie) { lignes.push(l); continue; }
    const actuel = p.jour ?? l.jour;
    let jour = actuel;
    if (l.role === "annonce" && actuel >= apres.premier) jour = plusJours(apres.premier, -1);
    if (l.role === "jour") jour = [plusJours(apres.premier, Math.max(0, ecart(avant.premier, actuel))), apres.dernier].sort()[0];
    if (l.role === "apres" && actuel <= reprise) {
      jour = jourTravailleApres(plusJours(maxi(plusJours(actuel, Math.max(0, ecart(avant.dernier, apres.dernier))), plusJours(reprise, 1)), -1), estTravaille);
    }
    // Plus le temps d'annoncer : le post créé par Naya est rangé, celui qu'elle avait prévu lui reste.
    if (l.role === "annonce" && jour < demain && jour !== actuel) {
      dits.push(await (l.repris ? d.delierPost(userId, l.contentId!) : d.rangerPost(userId, l.contentId!)));
      continue;
    }
    if (jour !== actuel) dits.push(await d.deplacerPost(userId, l.contentId!, jour));
    else if (!p.libre) dits.push(await d.relirePost(userId, l.contentId!));
    lignes.push({ ...l, jour });
  }
  const restent = (f.suite?.lignes ?? []).filter((l) => l.genre === "jour" && jours.includes(l.jour));
  for (const jour of jours) lignes.push(restent.find((l) => l.jour === jour) ?? { cle: `jour-${jour}`, genre: "jour", jour, visite: null });
  // La visite posée l'ancien jour suit au nouveau quand il l'accepte ; sinon la journée se ferme.
  const visites = (f.suite?.lignes ?? []).flatMap((l) => (l.genre === "jour" && l.visite && !jours.includes(l.jour) ? [l.visite] : []));
  for (const l of lignes) {
    if (l.genre !== "jour" || l.visite || restent.includes(l) || !visites.length) continue;
    const v = visites.shift()!;
    if (await d.deplacerTache(userId, v.id, l.jour)) l.visite = v;
  }
  await d.rendreJours(userId, f.jours.filter((j) => !jours.includes(j) && j >= aujourdhui), id);
  await d.fermerJours(userId, aFermer(lignes, aujourdhui), id);
  const nouvelle: FicheSalon = {
    ...f, ...dates, suite: { lignes: lignes.sort((a, b) => (a.jour < b.jour ? -1 : a.jour > b.jour ? 1 : 0)) },
    changement,
  };
  await d.majFiche(userId, id, { ...dates, suite: nouvelle.suite, changement: nouvelle.changement });
  return bilan(await d.relireMessages(userId, nouvelle), dits);
});

/** Elle n'y va plus. Une proposition est seulement écartée. */
export const annuler = (d: DepsGeste, userId: string, id: number) => geste<Bilan>(d, userId, id, async (f) => {
  if (f.statut === "annule" || f.statut === "ecarte") return { ok: true, messages: 0 };
  if (f.statut === "propose") {
    await d.majFiche(userId, id, { statut: "ecarte", signal: null });
    return { ok: true, messages: 0 };
  }
  // Le statut d'abord : dès cet instant, aucun message qui nomme ce salon ne part.
  const changement: ChangementSalon = { genre: "annulation", le: d.maintenant().toISOString(), anciens: Array.from(new Set([...(f.changement?.anciens ?? []), ...f.jours])).sort() };
  await d.majFiche(userId, id, { statut: "annule", changement, signal: null });
  const dits: (string | void)[] = [];
  for (const l of f.suite?.lignes ?? []) {
    if (l.genre === "messages" && l.tacheId !== null && !l.repris) await d.rangerTache(userId, l.tacheId, true);
    if (l.genre !== "post" || l.contentId === null) continue;
    const p = await d.etatPost(userId, l.contentId);
    if (!p || p.publie) continue;
    dits.push(await (l.repris ? d.delierPost(userId, l.contentId) : d.rangerPost(userId, l.contentId)));
  }
  await d.rendreJours(userId, f.jours.filter((j) => j >= d.aujourdhui()), id);
  return bilan(await d.relireMessages(userId, { ...f, statut: "annule", changement }), dits);
});

/** « Finalement, j'y vais » : défait l'annulation. */
export const revenir = (d: DepsGeste, userId: string, id: number) => geste<{ ok: true }>(d, userId, id, async (f) => {
  if (f.statut === "ecarte") { await d.majFiche(userId, id, { statut: "propose" }); return { ok: true }; }
  if (f.statut !== "annule") return { ok: true };
  for (const l of f.suite?.lignes ?? []) {
    if (l.genre === "messages" && l.tacheId !== null && !l.repris) await d.rangerTache(userId, l.tacheId, false);
    if (l.genre !== "post" || l.contentId === null) continue;
    if (l.repris) await d.lierPost(userId, l.contentId, id, l.role); else await d.restaurerPost(userId, l.contentId);
  }
  await d.fermerJours(userId, aFermer(f.suite?.lignes ?? [], d.aujourdhui()), id);
  const anciens = (f.changement?.anciens ?? []).filter((j) => !f.jours.includes(j));
  await d.majFiche(userId, id, { statut: "suivi", changement: anciens.length ? { genre: "jour", le: f.changement!.le, anciens } : null });
  return { ok: true };
});
