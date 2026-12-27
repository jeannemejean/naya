// Les chiffres du résultat d'une stratégie. Chacun vient d'une vraie source ; une source en panne se dit
// (« indisponible »), elle ne vaut jamais zéro. Aucun chiffre ne vient d'un texte d'IA.
import { ecart, jourPlus } from "@shared/strategie/jours";
import type { JourISO, Mesure } from "@shared/strategie/types";
import type { Strategie } from "@shared/schema";
import { aujourdhuiParis } from "../repack-from";
import { evenementCite } from "../fil/mouvements";
import type { Frise } from "../methodes/frise";
import { sourcesMesures } from "./mesures-deps";

/** `indisponible` : une raison courte, traduite par l'écran. `le` : le jour du chiffre, ou le dernier jour lisible. */
export type RaisonIndisponible = "agenda_non_relie" | "agenda" | "releve" | "lecture";
export type Lecture = { valeur: number | null; le: JourISO | null; indisponible: RaisonIndisponible | null };
export type MesureProposee = {
  mesure: Mesure;
  /** Le réseau d'un compte (« Instagram ») ; vide ailleurs, l'écran nomme la mesure. */
  unite: string;
  nom?: string;
  /** Le chiffre d'aujourd'hui, à garder comme départ. */
  valeur: number | null;
  parSemaine: number | null;
  conseillee: boolean;
};

export interface SourcesMesures {
  aDesProspects: (userId: string, projectId: number) => Promise<boolean>;
  signes: (userId: string, projectId: number) => Promise<number>;
  reponses: (userId: string, projectId: number, depuis: JourISO) => Promise<number>;
  messagesPartis: (userId: string, projectId: number, depuis: JourISO) => Promise<number>;
  postsPublies: (userId: string, projectId: number, depuis: JourISO) => Promise<number>;
  nomsProspects: (userId: string, projectId: number) => Promise<string[]>;
  /** null : agenda pas relié. Lève : illisible. */
  agenda: (userId: string, depuis: JourISO, maintenant: Date) => Promise<{ titre: string; at: Date }[] | null>;
  /** Relevés quotidiens lisibles, du plus ancien au plus récent. */
  releves: (userId: string, cle: string, depuis: JourISO) => Promise<{ jour: JourISO; valeur: number }[]>;
  comptes: (userId: string, projectId: number) => Promise<{ id: number; plateforme: string; nom: string }[]>;
}

/** Fenêtre du rythme actuel. */
const SEMAINES_RYTHME = 4;
const cleAbonnes = (compteId: number) => `audience_abonnes_${compteId}`;
const compteDe = (m: Mesure): number | null => (m.startsWith("abonnes:") ? Number(m.slice(8)) : null);

class AgendaNonRelie extends Error {}

async function rendezVous(userId: string, projectId: number, depuis: JourISO, maintenant: Date, s: SourcesMesures): Promise<number> {
  const evenements = await s.agenda(userId, depuis, maintenant);
  if (evenements === null) throw new AgendaNonRelie();
  const noms = await s.nomsProspects(userId, projectId);
  return evenements.filter((e) => e.at.getTime() <= maintenant.getTime() && evenementCite(e.titre, noms)).length;
}

/** Le chiffre d'une mesure, ou pourquoi il manque. Ne lève jamais. */
export async function lireMesure(
  st: Pick<Strategie, "userId" | "projectId" | "mesure" | "depart" | "poseeLe" | "releves">, maintenant: Date, s: SourcesMesures = sourcesMesures,
): Promise<Lecture> {
  const mesure = st.mesure as Mesure | null, aujourdhui = aujourdhuiParis(maintenant), depuis = st.poseeLe ?? aujourdhui;
  if (!mesure) return { valeur: null, le: null, indisponible: null };
  if (mesure === "main") {
    const r = [...((st.releves as { jour: JourISO; valeur: number }[] | null) ?? [])].sort((a, b) => a.jour.localeCompare(b.jour)).at(-1);
    return { valeur: r?.valeur ?? st.depart ?? null, le: r?.jour ?? st.poseeLe ?? null, indisponible: null };
  }
  try {
    const compteId = compteDe(mesure);
    if (compteId != null) {
      const r = (await s.releves(st.userId, cleAbonnes(compteId), jourPlus(aujourdhui, -365))).at(-1);
      return r ? { valeur: r.valeur, le: r.jour, indisponible: null } : { valeur: null, le: null, indisponible: "releve" };
    }
    const valeur = mesure === "clients" ? Math.max(0, (await s.signes(st.userId, st.projectId)) - (st.depart ?? 0))
      : mesure === "rendez_vous" ? await rendezVous(st.userId, st.projectId, depuis, maintenant, s)
        : await s.reponses(st.userId, st.projectId, depuis);
    return { valeur, le: aujourdhui, indisponible: null };
  } catch (e: any) {
    if (e instanceof AgendaNonRelie) return { valeur: null, le: null, indisponible: "agenda_non_relie" };
    console.error(`[strategie] mesure ${mesure} du projet ${st.projectId} :`, e?.message ?? e);
    const dernier = mesure === "rendez_vous"
      ? await s.releves(st.userId, "prospection_rdv_4s", jourPlus(aujourdhui, -365)).then((l) => l.at(-1)?.jour ?? null).catch(() => null) : null;
    return { valeur: null, le: dernier, indisponible: mesure === "rendez_vous" ? "agenda" : "lecture" };
  }
}

const RESEAUX: [string, string][] = [["linkedin", "LinkedIn"], ["instagram", "Instagram"], ["tiktok", "TikTok"]];
const reseau = (plateforme: string) => RESEAUX.find(([p]) => plateforme.startsWith(p))?.[1] ?? plateforme;
const arrondi = (n: number) => Math.round(n * 10) / 10;

/** Ce que Naya sait relever pour ce projet, avec le rythme actuel quand il est connu. « Autre chose » toujours en dernier. */
export async function mesuresPossibles(
  userId: string, projectId: number, maintenant: Date, s: SourcesMesures = sourcesMesures,
): Promise<MesureProposee[]> {
  const depuis = jourPlus(aujourdhuiParis(maintenant), -7 * SEMAINES_RYTHME);
  const ou = async <T,>(p: () => Promise<T>, defaut: T): Promise<T> => {
    try { return await p(); }
    catch (e: any) { if (!(e instanceof AgendaNonRelie)) console.error(`[strategie] mesures du projet ${projectId} :`, e?.message ?? e); return defaut; }
  };
  const prospects = async (): Promise<Omit<MesureProposee, "conseillee">[]> => {
    if (!(await ou(() => s.aDesProspects(userId, projectId), false))) return [];
    const [signes, rdv, reponses] = await Promise.all([
      ou<number | null>(() => s.signes(userId, projectId), null), ou<number | null>(() => rendezVous(userId, projectId, depuis, maintenant, s), null),
      ou<number | null>(() => s.reponses(userId, projectId, depuis), null),
    ]);
    return [
      ...(signes === null ? [] : [{ mesure: "clients" as Mesure, unite: "", valeur: signes, parSemaine: null }]),
      ...(rdv === null ? [] : [{ mesure: "rendez_vous" as Mesure, unite: "", valeur: 0, parSemaine: arrondi(rdv / SEMAINES_RYTHME) }]),
      ...(reponses === null ? [] : [{ mesure: "reponses" as Mesure, unite: "", valeur: 0, parSemaine: arrondi(reponses / SEMAINES_RYTHME) }]),
    ];
  };
  const audience = async (): Promise<Omit<MesureProposee, "conseillee">[]> => {
    const comptes = await ou(() => s.comptes(userId, projectId), []);
    const lignes = await Promise.all(comptes.map(async (c) => {
      const r = await ou(() => s.releves(userId, cleAbonnes(c.id), depuis), []);
      if (!r.length) return [];
      const jours = ecart(r[0].jour, r.at(-1)!.jour);
      return [{
        mesure: `abonnes:${c.id}` as Mesure, unite: reseau(c.plateforme), nom: c.nom, valeur: r.at(-1)!.valeur,
        parSemaine: jours >= 7 ? arrondi(((r.at(-1)!.valeur - r[0].valeur) * 7) / jours) : null,
      }];
    }));
    return lignes.flat();
  };
  const [p, a] = await Promise.all([prospects(), audience()]);
  const main: Omit<MesureProposee, "conseillee"> = { mesure: "main", unite: "", valeur: null, parSemaine: null };
  return [...p, ...a, main].map((m, i) => ({ ...m, conseillee: i === 0 }));
}

export type EtapeAvant = { cle: "messages" | "reponses" | "rendez_vous" | "posts"; valeur: number | null; attendu: number | null };
const PERIODES_PAR_JOUR: Record<string, number> = { jour: 1, semaine: 1 / 7, deux_semaines: 1 / 14, mois: 1 / 30 };

/**
 * Ce qui vient avant le résultat : messages partis, réponses, rendez-vous, posts. « Attendu » vient du
 * rythme du plan, depuis l'ouverture de l'étape où le geste commence (`ouvertures` : étape → jour).
 */
export async function etapesAvant(
  st: Strategie, frise: Frise, ouvertures: ReadonlyMap<number, JourISO>, maintenant: Date, s: SourcesMesures = sourcesMesures,
): Promise<EtapeAvant[]> {
  const aujourdhui = aujourdhuiParis(maintenant), depuis = st.poseeLe ?? aujourdhui;
  const gestes = [...new Map(frise.phases.flatMap((p) => p.leviers).map((l) => [l.id, l])).values()];
  const du = (module: string) => gestes.filter((l) => l.module === module && l.cadence);
  const attendu = (module: string): number | null => {
    const n = Math.round(du(module).reduce((total, l) => {
      const ouverte = ouvertures.get(l.phaseDebut);
      return ouverte ? total + l.cadence!.min * PERIODES_PAR_JOUR[l.cadence!.par] * Math.max(0, ecart(ouverte, aujourdhui)) : total;
    }, 0));
    return n > 0 ? n : null;
  };
  const prospection = ["clients", "rendez_vous", "reponses"].includes(st.mesure ?? "");
  const lire = async (cle: EtapeAvant["cle"], p: () => Promise<number>, n: number | null = null): Promise<EtapeAvant> => {
    try { return { cle, valeur: await p(), attendu: n }; }
    catch (e: any) {
      if (!(e instanceof AgendaNonRelie)) console.error(`[strategie] ${cle} du projet ${st.projectId} :`, e?.message ?? e);
      return { cle, valeur: null, attendu: n };
    }
  };
  return Promise.all([
    ...(prospection || du("prospection").length ? [lire("messages", () => s.messagesPartis(st.userId, st.projectId, depuis), attendu("prospection"))] : []),
    ...(st.mesure === "clients" || st.mesure === "rendez_vous" ? [lire("reponses", () => s.reponses(st.userId, st.projectId, depuis))] : []),
    ...(st.mesure === "clients" ? [lire("rendez_vous", () => rendezVous(st.userId, st.projectId, depuis, maintenant, s))] : []),
    ...(du("campagnes").length ? [lire("posts", () => s.postsPublies(st.userId, st.projectId, depuis), attendu("campagnes"))] : []),
  ]);
}
