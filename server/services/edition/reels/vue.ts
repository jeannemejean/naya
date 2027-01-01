// Les Reels de L'édito : ce que l'écran montre (PUR).
import { nomSujet, type ReelsVue, type ReelVue } from "@shared/edition";
import type { MorceauMc } from "@shared/envoi-metricool";
import type { ReelEdito, SujetEdition } from "@shared/schema";
import { parisTodayString } from "../../../utils/timezone";
import { proposerMorceau, type TopInstagram } from "../../metricool/envoi/musique";
import { vueSujet } from "../ecran";
import { enCours, rangReel, vueReel } from "./etats";
import { assezLoin, jourSemaine, minuteParis, premiereHeure, prochainPassage } from "./horaires";
import { rienCommence } from "./taches";

/** À 8 h, Claude aurait dû commencer. */
const ENCART_MIN = 8 * 60;
/** Naya lit une demande, et réécrit s'il le faut, avant que Claude puisse la prendre. */
const LECTURE_DEMANDE_MS = 10 * 60_000;

export interface Proposition { depart?: Date; musique?: MorceauMc }
interface Libre { maintenant: Date; occupees: Date[]; top: TopInstagram; recentes: ReadonlySet<string> }

/**
 * L'heure et la musique que Naya propose à chaque Reel à regarder, dans l'ordre de l'écran. Une heure choisie puis passée ne vaut plus. La validation
 * refait ce calcul : ce qui est affiché est ce qui part.
 */
export function propositions(liste: ReelEdito[], a: Libre): Map<number, Proposition> {
  const heures = [...a.occupees, ...liste.flatMap((r) => r.prevuLe ?? [])];
  const prises = new Set([...Array.from(a.recentes), ...liste.flatMap((r) => r.envoiMetricool?.musique?.audioId ?? [])]);
  return new Map(liste.map((r) => {
    const p: Proposition = {};
    if (!assezLoin(r.prevuLe, a.maintenant)) { p.depart = premiereHeure(a.maintenant, heures); heures.push(p.depart); }
    const m = r.envoiMetricool?.musique === undefined ? proposerMorceau(a.top, prises) : null;
    if (m) { p.musique = m; prises.add(m.audioId); }
    return [r.id, p];
  }));
}

/** Les Reels à regarder et les départs ratés, dans l'ordre de l'écran : les jours d'avant, puis ceux du jour par rang. */
export const ordreARegarder = (l: { r: ReelEdito; s: Pick<SujetEdition, "jour" | "rang" | "etat"> }[]): ReelEdito[] =>
  l.filter((x) => (x.r.etat === "a_regarder" && x.s.etat === "a_relire") || (x.r.etat === "valide" && x.r.postStatus === "failed")).sort((x, y) => x.s.jour.localeCompare(y.s.jour) || x.s.rang - y.s.rang).map((x) => x.r);

export function vueReels(a: Libre & {
  /** Le jour montré, et les jours réglés. */
  jour: string; jours: number[]; sujets: SujetEdition[]; reels: ReelEdito[];
  /** Les Reels ouverts de tous les jours ; ceux du jour montré sont écartés ici. */
  avant: { s: SujetEdition; r: ReelEdito }[];
  videos: ReadonlyMap<number, string>; direct: boolean;
}): { par: Map<number, ReelVue>; reels: ReelsVue } {
  const auj = parisTodayString(a.maintenant), cJour = a.jour === auj;
  const ceux = a.reels.flatMap((r) => { const s = a.sujets.find((x) => x.id === r.sujetId); return s ? [{ s, r }] : []; });
  const avant = !cJour ? [] : a.avant.filter(({ s, r }) => !ceux.some((x) => x.r.id === r.id) && (s.etat === "a_relire" || s.etat === "valide") && enCours(r, auj));
  const proposees = propositions(ordreARegarder([...avant, ...ceux]), a);
  const voir = (r: ReelEdito): ReelVue => {
    const p = proposees.get(r.id);
    const v = vueReel(r, { maintenant: a.maintenant, video: r.mediaId ? a.videos.get(r.mediaId) ?? null : null, propose: p?.depart ?? null });
    return p?.musique ? { ...v, musique: { titre: p.musique.titre, artiste: p.musique.artiste, audioId: p.musique.audioId } } : v;
  };
  const vivants = ceux.filter((x) => x.s.etat === "a_relire" || x.s.etat === "valide").map((x) => x.r);
  return {
    par: new Map(ceux.map(({ s, r }) => [s.id, voir(r)])),
    reels: {
      avant: avant.map(({ s, r }) => vueSujet(s, voir(r))).sort((x, y) => rangReel(x.reel!.affichage) - rangReel(y.reel!.affichage) || x.jour.localeCompare(y.jour) || x.rang - y.rang),
      cedes: a.sujets.filter((s) => s.etat === "sans_sources").map((s) => ({ id: s.id, nom: nomSujet(s), raison: a.reels.find((r) => r.sujetId === s.id)?.raison ?? null })),
      pasCommence: cJour && a.jours.includes(jourSemaine(a.maintenant)) && minuteParis(a.maintenant) >= ENCART_MIN && rienCommence(vivants),
      prochainPassage: prochainPassage(a.maintenant, a.jours).toISOString(), passageDemande: prochainPassage(new Date(a.maintenant.getTime() + LECTURE_DEMANDE_MS), a.jours).toISOString(), direct: a.direct,
    },
  };
}
