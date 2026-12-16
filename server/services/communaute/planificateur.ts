// Communauté (chantier 4) : le passage toutes les 5 minutes. Pour chaque utilisatrice active :
// relevé de chaque compte Instagram (15 min le jour, 1 h la nuit), envoi des réponses échues,
// fenêtres des messages privés, tâches. Les erreurs sont journalisées par compte, jamais levées.
import type { CompteCommunaute } from "./releve";
import { heureParis } from "./pur";
import { passage } from "../../arret-propre";

const MIN = 60_000;

/** Relevé dû : le jour (7 h–23 h Paris) toutes les 15 min, la nuit toutes les heures. */
export function doitRelever(maintenant: Date, dernier: Date | null): boolean {
  if (!dernier) return true;
  const h = heureParis(maintenant);
  const intervalle = h >= 7 && h < 23 ? 15 * MIN : 60 * MIN;
  return maintenant.getTime() - dernier.getTime() >= intervalle;
}

export interface DepsTour {
  utilisateurs(): string[];
  actif(userId: string): boolean;
  comptes(userId: string): Promise<CompteCommunaute[]>;
  relever(compte: CompteCommunaute): Promise<{ nouveaux: number; reportes: boolean }>;
  passerEnvois(userId: string): Promise<{ envoyes: number; abandons: number }>;
  passerFenetres(userId: string): Promise<number>;
  synchroniser(userId: string): Promise<void>;
  /** Heure du dernier relevé réussi, par compte (en mémoire : un redémarrage relève aussitôt). */
  derniers: Map<number, Date>;
}

async function auMieux<T>(quoi: string, f: () => Promise<T>): Promise<T | undefined> {
  try {
    return await f();
  } catch (e: any) {
    console.error(`[communaute] ${quoi} :`, e?.message ?? e);
    return undefined;
  }
}

export async function tourCommunaute(deps: DepsTour, maintenant: Date = new Date()): Promise<void> {
  for (const userId of deps.utilisateurs()) {
    if (!deps.actif(userId)) continue;
    const comptes = (await auMieux(`comptes (${userId})`, () => deps.comptes(userId))) ?? [];
    for (const compte of comptes) {
      if (!doitRelever(maintenant, deps.derniers.get(compte.id) ?? null)) continue;
      const r = await auMieux(`relevé (${compte.accountName})`, () => deps.relever(compte));
      if (r && !r.reportes) deps.derniers.set(compte.id, maintenant);
      if (r?.nouveaux) console.log(`[communaute] ${compte.accountName} : ${r.nouveaux} nouveau(x) message(s)`);
    }
    const e = await auMieux(`envois (${userId})`, () => deps.passerEnvois(userId));
    if (e?.envoyes || e?.abandons) console.log(`[communaute] ${e.envoyes} réponse(s) envoyée(s), ${e.abandons} abandon(s)`);
    await auMieux(`fenêtres (${userId})`, () => deps.passerFenetres(userId));
    await auMieux(`tâches (${userId})`, () => deps.synchroniser(userId));
  }
}

let tourEnCours = false;
const pagesVuesLe = new Map<string, number>();
const derniers = new Map<number, Date>();

async function tourReel(): Promise<void> {
  if (tourEnCours) return;
  tourEnCours = true;
  try {
    const [{ communauteActivePour }, { depsRelevePour, comptesCommunaute }, { releverCompte }, { depsEnvoiPour }, envoi, { depsTaches }, { synchroniserTaches }, { sourcesDuTour }] = await Promise.all([
      import("../fil/interrupteur"), import("./releve-deps"), import("./releve"), import("./envoi-deps"), import("./envoi"),
      import("./taches-deps"), import("./taches"), import("./source"),
    ]);
    // Une lecture Metricool par utilisatrice et par tour, partagée entre relevé et envoi.
    const sources = new Map<string, ReturnType<typeof sourcesDuTour>>();
    const sourcesDe = (u: string) => { if (!sources.has(u)) sources.set(u, sourcesDuTour(u)); return sources.get(u)!; };
    // Pages LinkedIn par Metricool : découvertes au plus une fois par heure, réglage créé si nouveau.
    for (const u of (process.env.COMMUNAUTE_USERS ?? "").split(",").map((x) => x.trim()).filter(Boolean)) {
      const s = communauteActivePour(u) ? sourcesDe(u) : null;
      if (!s || Date.now() - (pagesVuesLe.get(u) ?? 0) < 60 * MIN) continue;
      pagesVuesLe.set(u, Date.now());
      try {
        const { reglageDe } = await import("./releve-deps");
        for (const p of await s.pagesLinkedin()) await reglageDe({ id: p.id, userId: u, projectId: p.projectId });
      } catch (e: any) {
        console.error("[communaute] pages LinkedIn :", e?.message ?? e);
      }
    }
    await tourCommunaute({
      utilisateurs: () => (process.env.COMMUNAUTE_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
      actif: (u) => communauteActivePour(u),
      comptes: comptesCommunaute,
      relever: (c) => releverCompte(depsRelevePour(sourcesDe(c.userId)), c),
      passerEnvois: async (u) => envoi.passerEnvois(await depsEnvoiPour(u, sourcesDe(u)), u),
      passerFenetres: async (u) => envoi.passerFenetres(await depsEnvoiPour(u, sourcesDe(u)), u),
      synchroniser: (u) => synchroniserTaches(depsTaches, u),
      derniers,
    });
  } catch (e: any) {
    console.error("[communaute] tour :", e?.message ?? e);
  } finally {
    tourEnCours = false;
  }
}

export function scheduleCommunaute(): void {
  setInterval(passage("communaute", tourReel), 5 * MIN);
  setTimeout(passage("communaute", tourReel), 90_000);
  console.log("[communaute] passage planifié toutes les 5 min (relevé 15 min le jour, 1 h la nuit)");
}
