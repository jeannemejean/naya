// « Tes envies » : à la fin d'un essai, Naya compare l'engagement de ses posts à la moyenne du projet
// et le passe « en bilan ». La décision (garder / adapter / arrêter) reste à l'utilisatrice.
import type { Mesure } from "../atelier/ce-qui-marche";
import { bilanDu, bilanEssai, type BilanEssai } from "./pur";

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
    const mesures = await deps.mesuresProjet(userId, e.projectId).catch((err) => {
      console.error(`[essais] mesures illisibles (user=${userId}, essai ${e.id}) :`, err?.message ?? err);
      return [] as Mesure[];
    });
    const bilan = bilanEssai(mesures.filter((m) => m.essaiId === e.id), mesures.filter((m) => m.essaiId !== e.id),
      posts.filter((p) => p.publishedAt).length, e.semaines);
    if (await deps.passerEnBilan(userId, e.id, bilan)) n++;
  }
  return n;
}
