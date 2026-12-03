/**
 * Le matin (lot e) : si les heures réelles s'écartent du profil de journée, Naya propose de le
 * corriger. Une proposition par nature ; jamais deux fois la même nature en 60 jours, qu'elle ait
 * été acceptée, refusée ou soit encore en attente.
 */
import type { Nature, ProfilJournee } from "@shared/profil-journee";
import type { PrefsJournee } from "../orchestre/rangement";
import { FENETRE_JOURS, observerMoments, propositionsDeProfil, type Cochee, type PropositionProfil } from "./moments-reels";

export interface DepsProposer {
  profil(userId: string): Promise<ProfilJournee | null>;
  prefs(userId: string): Promise<PrefsJournee>;
  cochees(userId: string, depuis: Date): Promise<Cochee[]>;
  /** Natures des propositions `corriger_profil` créées depuis `depuis`, quel que soit leur statut. */
  dejaProposees(userId: string, depuis: Date): Promise<{ nature: Nature }[]>;
  proposer(userId: string, args: PropositionProfil, maintenant: Date): Promise<unknown>;
}

const JOUR = 86_400_000;

export async function proposerCorrectionsProfil(userId: string, maintenant: Date, deps: DepsProposer): Promise<{ proposees: number }> {
  const profil = await deps.profil(userId);
  if (!profil) return { proposees: 0 };
  const depuis = new Date(maintenant.getTime() - FENETRE_JOURS * JOUR);
  const [prefs, cochees, deja] = await Promise.all([deps.prefs(userId), deps.cochees(userId, depuis), deps.dejaProposees(userId, depuis)]);
  const vues = new Set(deja.map((d) => d.nature));
  let proposees = 0;
  for (const p of propositionsDeProfil(observerMoments(cochees, prefs), profil)) {
    if (vues.has(p.nature)) continue;
    try {
      const r = await deps.proposer(userId, p, maintenant);
      if (r && typeof r === "object" && "erreur" in r) {
        console.warn(`[apprentissage] proposition « ${p.nature} » refusée : ${(r as any).erreur} user=${userId}`);
        continue;
      }
      proposees++;
    } catch (e: any) {
      console.error(`[apprentissage] proposition « ${p.nature} » :`, e?.message ?? e);
    }
  }
  return { proposees };
}
