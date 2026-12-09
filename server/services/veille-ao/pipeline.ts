// Veille AO : un passage complet pour une utilisatrice.
// Collecte (BOAMP puis TED) → délais → dédoublonnage → rafraîchissement des lignes connues →
// qualification IA des seuls nouveaux (plafonnée) → insertion. Une source qui échoue n'arrête
// pas l'autre ; une qualification qui échoue n'est pas insérée (elle sera retentée au passage
// suivant, la fenêtre couvrant plusieurs jours).
import type { FaitsVeille, LigneVeilleAO } from "../appels-offres-store";
import { joursAvant, estPasse } from "@shared/appels-offres";
import type { ModificationAO } from "@shared/appels-offres";
import { collecterBoamp, collecterModifications, collecterTed, type Fetch, type FenetreVeille } from "./sources";
import { classer, versLigneSuivie, type Existant } from "./dedupe";
import { rattacher, suivisDe, type ModificationBoamp } from "./modifications";
import { DELAI_MIN_JOURS, jourParis, ligneQualifiee, type Qualification } from "./qualification";
import type { AvisCollecte, SourceVeilleAO } from "./mapping";
import { passagesEnCours } from "./etat";

/** Champs factuels qu'un nouveau passage peut rafraîchir sur une ligne existante. */
export type FaitsVeilleAO = FaitsVeille;

export interface DepsVeilleAO {
  fetch: Fetch;
  existants(userId: string): Promise<Existant[]>;
  inserer(userId: string, lignes: LigneVeilleAO[]): Promise<unknown>;
  /** `seulementVides` : ne remplit que les champs vides (lignes importées de Notion). */
  rafraichir(userId: string, id: number, faits: FaitsVeilleAO, opts?: { seulementVides?: boolean }): Promise<unknown>;
  /** Extrait compact du contexte réel de l'utilisatrice (offres, positionnement). */
  contexte(userId: string): Promise<string>;
  qualifier(userId: string, avis: AvisCollecte, contexte: string): Promise<{ valeur: Qualification; coutEur: number }>;
  estBloquee(userId: string): Promise<boolean>;
  /**
   * Rectificatifs (spec 2026-12-09) : applique la modification à la ligne `id` (historique, n° lié,
   * nouvelle date limite). null si déjà appliquée. Absent : pas de suivi des modifications.
   */
  modifier?(userId: string, id: number, m: ModificationBoamp): Promise<LigneModifiee | null>;
  /** Tâche pour prévenir Jeanne d'une modification sur un avis qu'elle travaille. */
  prevenir?(userId: string, l: LigneModifiee): Promise<unknown>;
}

export interface LigneModifiee { id: number; statut: string; objet: string; projectId: number | null; modif: ModificationAO }

/** On ne dérange Jeanne que pour un avis qu'elle travaille ; les autres le montrent dans la page. */
export const prevenirSi = (statut: string): boolean => ["premier_jet_pret", "en_redaction", "depose"].includes(statut);

/** Jours de parution relus par le suivi des modifications. */
export const JOURS_SUIVI = 7;

export interface OptionsVeilleAO {
  maintenant?: Date;
  /** Jours de publication relus à chaque passage (rattrape un passage manqué). */
  joursFenetre?: number;
  plafondIA?: number;
  concurrence?: number;
  sources?: SourceVeilleAO[];
}

export interface BilanVeilleAO {
  examines: number;
  nouveaux: number;
  rafraichis: number;
  doublons: number;
  horsDelai: number;
  echecsQualification: number;
  reportesPlafond: number;
  /** Avis dont la qualification a déjà échoué ECHECS_MAX fois : plus retentés (pas refacturés). */
  abandonnes: number;
  iaBloquee: boolean;
  coutEur: number;
  erreursSources: string[];
  /** Lignes modifiées par un rectificatif, une annulation ou une attribution. */
  modifies: number;
  /** Les avis insérés (pour le journal et le rapport). */
  inseres: Array<{ sourceId: string; source: string; objet: string; score: string }>;
}

export const PLAFOND_IA = 40;
export const ECHECS_MAX = 2;

export const DUREE_ECHECS_MS = 3 * 86_400_000;

// Échecs DÉFINITIFS de qualification par avis (« source:id »), en mémoire du processus : un avis
// que le modèle ne sait pas qualifier (sortie invalide ou tronquée) n'est pas refacturé à chaque
// passage. Les erreurs passagères (réseau, délai, 429, 5xx, surcharge) ne comptent pas. Une
// entrée expire au bout de 3 jours ; un redémarrage efface tout.
const echecs = new Map<string, { n: number; depuis: number }>();
export function _reinitialiserEchecs(): void { echecs.clear(); }

/** Vrai pour une sortie du modèle invalide (schéma, non-JSON) ou tronquée ; faux pour le reste. */
export function echecDefinitif(e: unknown): boolean {
  const m = String((e as any)?.message ?? e ?? "");
  return /^(structure_invalide|CAMPAIGN_TRUNCATED)/.test(m);
}

function nbEchecs(cle: string, maintenant: number): number {
  const e = echecs.get(cle);
  if (!e) return 0;
  if (maintenant - e.depuis > DUREE_ECHECS_MS) { echecs.delete(cle); return 0; }
  return e.n;
}

/** Faits non vides seulement : un passage ne blanchit jamais une valeur déjà connue. */
export function faitsDe(a: AvisCollecte): FaitsVeilleAO {
  const f: FaitsVeilleAO = {};
  if (a.dateLimite) f.dateLimite = a.dateLimite;
  if (a.procedure) f.procedure = a.procedure;
  if (a.departement) f.departement = a.departement;
  if (a.montantEstimeHt) f.montantEstimeHt = a.montantEstimeHt;
  if (a.lienDce) f.lienDce = a.lienDce;
  if (a.suivi?.dossier) f.dossier = a.suivi.dossier;
  return f;
}

async function parLots<T>(elements: T[], n: number, f: (x: T) => Promise<void>): Promise<void> {
  let i = 0;
  const ouvrier = async () => { while (i < elements.length) { const x = elements[i++]; await f(x); } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, elements.length)) }, ouvrier));
}

/** Vrai si le passage est allé au bout (pas d'erreur de passage, seulement d'éventuelles sources). */
export const passageAbouti = (b: BilanVeilleAO | null): boolean =>
  !!b && !b.erreursSources.some((e) => e.startsWith("passage:"));

export function fenetre(maintenant: Date, jours: number): FenetreVeille {
  return { depuis: jourParis(new Date(maintenant.getTime() - jours * 86_400_000)), aujourdhui: jourParis(maintenant) };
}

export async function passageVeilleAO(userId: string, deps: DepsVeilleAO, o: OptionsVeilleAO = {}): Promise<BilanVeilleAO> {
  const maintenant = o.maintenant ?? new Date();
  const plafond = o.plafondIA ?? PLAFOND_IA;
  const sources = o.sources ?? ["boamp", "ted"];
  const f = fenetre(maintenant, o.joursFenetre ?? 3);
  const bilan: BilanVeilleAO = {
    examines: 0, nouveaux: 0, rafraichis: 0, doublons: 0, horsDelai: 0, echecsQualification: 0,
    reportesPlafond: 0, abandonnes: 0, iaBloquee: false, coutEur: 0, erreursSources: [], inseres: [], modifies: 0,
  };

  // BOAMP d'abord : un avis repris sur TED est alors reconnu comme doublon (même objet).
  const collectes: AvisCollecte[] = [];
  for (const s of sources) {
    try {
      collectes.push(...(s === "boamp" ? await collecterBoamp(deps.fetch, f) : await collecterTed(deps.fetch, f)));
    } catch (e: any) {
      bilan.erreursSources.push(`${s}: ${String(e?.message ?? e).slice(0, 120)}`);
    }
  }
  bilan.examines = collectes.length;

  // Délais (consignes) : passé ou moins de 6 jours, écarté sans appel IA ; sans date, gardé.
  const jouables = collectes.filter((a) => {
    const j = joursAvant(a.dateLimite, maintenant);
    const ok = !estPasse(a.dateLimite, maintenant) && (j == null || j >= DELAI_MIN_JOURS);
    if (!ok) bilan.horsDelai++;
    return ok;
  });

  const existants = await deps.existants(userId);
  const { nouveaux, aRafraichir, doublons, modifications } = classer(jouables, existants, maintenant, { suivre: !!deps.modifier });
  bilan.doublons = doublons.length;

  for (const { id, source, avis } of aRafraichir) {
    const faits = faitsDe(avis);
    if (Object.keys(faits).length === 0) continue;
    // Ligne importée de Notion : ce que Jeanne y a vérifié prime, on ne fait que compléter.
    try { await deps.rafraichir(userId, id, faits, { seulementVides: source === "notion_import" }); bilan.rafraichis++; } catch (e: any) {
      console.error(`[veille-ao] rafraîchissement ${avis.sourceId} :`, e?.message ?? e);
    }
  }

  // Qualification et insertion des nouveaux ; les modifications viennent après (un rectificatif
  // d'un avis inséré à l'instant se rattache à sa ligne toute neuve).
  await (async () => {
    const cleAvis = (a: AvisCollecte) => `${a.source}:${a.sourceId}`;
    const aQualifier = nouveaux.filter((a) => nbEchecs(cleAvis(a), maintenant.getTime()) < ECHECS_MAX);
    bilan.abandonnes = nouveaux.length - aQualifier.length;
    if (aQualifier.length === 0) return;
    if (await deps.estBloquee(userId)) {
      bilan.iaBloquee = true;
      bilan.reportesPlafond = aQualifier.length;
      return;
    }

    // Les plus proches de leur date limite d'abord ; au-delà du plafond, au passage suivant.
    const temps = (a: AvisCollecte) => a.dateLimite?.getTime() ?? Number.POSITIVE_INFINITY;
    const ordonnes = [...aQualifier].sort((a, b) => temps(a) - temps(b));
    const choisis = ordonnes.slice(0, plafond);
    bilan.reportesPlafond = ordonnes.length - choisis.length;

    // Lu une fois par passage ; sans lui la qualification tourne quand même (profil du prompt).
    const contexte = await deps.contexte(userId).catch((e: any) => {
      console.error("[veille-ao] contexte :", e?.message ?? e);
      return "";
    });

    await parLots(choisis, o.concurrence ?? 4, async (avis) => {
      let ligne: LigneVeilleAO;
      // Le budget peut être atteint en cours de passage : revérifié avant chaque appel.
      if (bilan.iaBloquee || await deps.estBloquee(userId).catch(() => true)) {
        bilan.iaBloquee = true;
        bilan.reportesPlafond++;
        return;
      }
      try {
        const { valeur, coutEur } = await deps.qualifier(userId, avis, contexte);
        bilan.coutEur += coutEur;
        ligne = { ...(ligneQualifiee(avis, valeur, maintenant) as LigneVeilleAO), ...(avis.suivi?.dossier ? { dossier: avis.suivi.dossier } : {}) };
      } catch (e: any) {
        bilan.echecsQualification++;
        if (echecDefinitif(e)) {
          const avant = echecs.get(cleAvis(avis));
          const n = nbEchecs(cleAvis(avis), maintenant.getTime());
          echecs.set(cleAvis(avis), { n: n + 1, depuis: n > 0 && avant ? avant.depuis : maintenant.getTime() });
        }
        console.error(`[veille-ao] qualification ${avis.source} ${avis.sourceId} :`, String(e?.message ?? e).slice(0, 200));
        return;
      }
      try {
        await deps.inserer(userId, [ligne]);
        bilan.nouveaux++;
        bilan.inseres.push({ sourceId: avis.sourceId, source: avis.source, objet: avis.objet, score: String(ligne.scoreAdequation) });
      } catch (e: any) {
        console.error(`[veille-ao] insertion ${avis.sourceId} :`, e?.message ?? e);
      }
    });
  })();

  if (deps.modifier) await appliquerModifications(userId, deps, modifications, sources, maintenant, bilan);
  return bilan;
}

/**
 * Rectificatifs (spec 2026-12-09) : celles de la collecte et celles du suivi dédié (rectificatifs
 * FNSimple, annulations, attributions, que le filtre de la veille ne voit pas), sur des lignes
 * relues après les insertions, une fois chacune, du plus ancien avis au plus récent.
 */
async function appliquerModifications(
  userId: string, deps: DepsVeilleAO, collectees: AvisCollecte[], sources: SourceVeilleAO[], maintenant: Date, bilan: BilanVeilleAO,
): Promise<void> {
  const modifier = deps.modifier!.bind(deps);
  let suivies: ReturnType<typeof versLigneSuivie>[];
  try {
    suivies = (await deps.existants(userId)).map(versLigneSuivie);
  } catch (e: any) {
    bilan.erreursSources.push(`suivi: ${String(e?.message ?? e).slice(0, 120)}`);
    return;
  }
  const parAvis = new Map<string, ModificationBoamp>();
  for (const a of collectees) if (a.suivi) parAvis.set(a.suivi.avisId, a.suivi);
  if (sources.includes("boamp")) {
    const { numeros, dossiers } = suivisDe(suivies, maintenant);
    if (numeros.length || dossiers.length) {
      try {
        const depuis = fenetre(maintenant, JOURS_SUIVI).depuis;
        for (const m of await collecterModifications(deps.fetch, numeros, dossiers, depuis)) if (!parAvis.has(m.avisId)) parAvis.set(m.avisId, m);
      } catch (e: any) {
        bilan.erreursSources.push(`suivi: ${String(e?.message ?? e).slice(0, 120)}`);
      }
    }
  }
  const ordre = Array.from(parAvis.values()).sort((a, b) => (a.publieLe ?? "").localeCompare(b.publieLe ?? ""));
  for (const m of ordre) {
    const cible = rattacher(m, suivies);
    if (!cible) continue;
    try {
      const l = await modifier(userId, cible.id, m);
      if (!l) continue;
      cible.avisLies = [...cible.avisLies, m.avisId];
      bilan.modifies++;
      if (deps.prevenir && prevenirSi(l.statut)) {
        await deps.prevenir(userId, l).catch((e: any) => console.error(`[veille-ao] tâche modification ${m.avisId} :`, e?.message ?? e));
      }
    } catch (e: any) {
      console.error(`[veille-ao] modification ${m.avisId} :`, e?.message ?? e);
    }
  }
}

// ─── Un seul passage à la fois par utilisatrice ──────────────────────────────

const enCours = passagesEnCours;

/** null si un passage est déjà en cours pour elle ; sinon le bilan. Ne lève jamais. */
export async function lancerVeilleAO(userId: string, deps: DepsVeilleAO, o: OptionsVeilleAO = {}): Promise<BilanVeilleAO | null> {
  if (enCours.has(userId)) return null;
  enCours.add(userId);
  try {
    return await passageVeilleAO(userId, deps, o);
  } catch (e: any) {
    console.error(`[veille-ao] passage ${userId} :`, e?.message ?? e);
    return {
      examines: 0, nouveaux: 0, rafraichis: 0, doublons: 0, horsDelai: 0, echecsQualification: 0, reportesPlafond: 0, abandonnes: 0,
      iaBloquee: false, coutEur: 0, erreursSources: [`passage: ${String(e?.message ?? e).slice(0, 120)}`], inseres: [], modifies: 0,
    };
  } finally {
    enCours.delete(userId);
  }
}
