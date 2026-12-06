// « Tes envies » : à la fin d'un essai, Naya compare l'engagement de ses posts à la moyenne du projet
// et le passe « en bilan ». La décision (garder / adapter / arrêter) reste à l'utilisatrice.
import type { Mesure } from "../atelier/ce-qui-marche";
import { bilanDu, bilanEssai, type BilanEssai } from "./pur";

const plus = (j: string, n: number) => new Date(Date.parse(j + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

export interface DepsBilans {
  enCours(userId: string): Promise<{ id: number; projectId: number; lundiDebut: string | null; semaines: number }[]>;
  postsDe(userId: string, essaiId: number): Promise<{ publishedAt: string | null; scheduledFor: string }[]>;
  /** Mesures des 30 derniers jours du projet (avec essaiId rapproché) ; lève si Metricool est illisible. */
  mesuresProjet(userId: string, projectId: number): Promise<Mesure[]>;
  passerEnBilan(userId: string, essaiId: number, bilan: BilanEssai): Promise<boolean>;
}

export async function passerBilansEssais(userId: string, aujourdhui: string, deps: DepsBilans): Promise<number> {
  let n = 0;
  for (const e of await deps.enCours(userId)) {
    if (!e.lundiDebut) continue;
    const posts = await deps.postsDe(userId, e.id);
    if (!bilanDu({ lundiDebut: e.lundiDebut, semaines: e.semaines }, posts, aujourdhui)) continue;
    // Metricool illisible : on réessaie le lendemain ; 3 semaines après la fin prévue, bilan sans chiffres.
    let mesures: Mesure[];
    try { mesures = await deps.mesuresProjet(userId, e.projectId); }
    catch (err: any) {
      console.error(`[essais] mesures illisibles (user=${userId}, essai ${e.id}) :`, err?.message ?? err);
      if (aujourdhui < plus(e.lundiDebut, 7 * e.semaines + 21)) continue;
      mesures = [];
    }
    const bilan = bilanEssai(mesures.filter((m) => m.essaiId === e.id), mesures.filter((m) => m.essaiId !== e.id),
      posts.filter((p) => p.publishedAt).length, e.semaines);
    if (await deps.passerEnBilan(userId, e.id, bilan)) n++;
  }
  return n;
}
