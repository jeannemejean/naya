// Envoi à Metricool (spec § 4) : le filet, toutes les 2 minutes. Relit les posts envoyés par Naya
// et non publiés, et rattrape ce qu'un autre chemin a pu changer : retrait d'un post dévalidé ou
// à la corbeille, mise à jour d'un post modifié, échec d'un envoi interrompu (jamais renvoyé seul).
// Il envoie aussi les posts validés qui attendaient le client (lot 8), dès qu'il les a validés.
import { etatPost } from "@shared/atelier";
import { estEnvoyeParNaya, storyALaMain } from "@shared/envoi-metricool";

export const MESSAGE_INTERROMPU = "Envoi interrompu : vérifie dans Metricool qu'il n'y est pas en double.";
export const MESSAGE_CLIENT_TROP_TARD = "Le client ne l'a pas validé à temps : il n'est pas parti dans Metricool.";
const INTERROMPU_MS = 15 * 60_000;
/** Comme l'envoi (MARGE_ENVOI_MS) : plus près de son heure, un post ne part plus. */
const MARGE_MS = 5 * 60_000;

export interface DepsRattrapage {
  maintenant(): Date;
  /** Envoyés par Naya et non publiés, plus les envois en cours (`uploading` avec une trace d'envoi). */
  postsASuivre(userId: string): Promise<any[]>;
  /** Le post attend-il encore le client (« à valider » ou « refusé », validation active) ? */
  attendClient(userId: string, post: any): Promise<boolean>;
  /** Envoie un post qui attendait le client : un refus ou un manque le met en échec, avec une tâche. */
  envoyer(userId: string, post: any): Promise<unknown>;
  retirer(userId: string, post: any): Promise<unknown>;
  mettreAJour(userId: string, post: any): Promise<unknown>;
  majPost(id: number, userId: string, patch: Record<string, unknown>): Promise<unknown>;
  signaler(userId: string, post: any, message: string): Promise<void>;
  /** Une story que le client a validée après son heure, encore dans sa journée : à publier soi-même (tâche « Publier »). */
  aLaMain(userId: string, post: any): Promise<unknown>;
}

export async function passageRattrapage(deps: DepsRattrapage, userId: string): Promise<{ retires: number; misAJour: number; interrompus: number; envoyes: number; aLaMain: number }> {
  const bilan = { retires: 0, misAJour: 0, interrompus: 0, envoyes: 0, aLaMain: 0 };
  const maintenant = deps.maintenant().getTime();
  for (const p of await deps.postsASuivre(userId)) {
    try {
      if (p.postStatus === "uploading") {
        if (new Date(p.updatedAt ?? 0).getTime() < maintenant - INTERROMPU_MS) {
          await deps.majPost(p.id, userId, { postStatus: "failed", lastError: MESSAGE_INTERROMPU });
          await deps.signaler(userId, p, MESSAGE_INTERROMPU);
          bilan.interrompus++;
        }
        continue;
      }
      const etat = etatPost(p);
      if (!estEnvoyeParNaya(p) && p.envoiMetricool?.attendClient === true) {
        if (p.postStatus !== "pending") continue;
        if (p.supprimeLe || etat !== "valide") {
          await deps.majPost(p.id, userId, { envoiMetricool: { ...p.envoiMetricool, attendClient: false } });
        } else if (!p.scheduledFor || new Date(p.scheduledFor).getTime() <= maintenant + MARGE_MS) {
          // Une story garde sa journée : elle attend le client jusqu'à minuit, puis se publie à la
          // main (Metricool ne programme pas une heure passée). Après minuit, l'échec d'avant.
          if (storyALaMain(p, new Date(maintenant))) {
            if (!(await deps.attendClient(userId, p))) {
              await deps.aLaMain(userId, p);
              bilan.aLaMain++;
            }
            continue;
          }
          await deps.majPost(p.id, userId, { postStatus: "failed", lastError: MESSAGE_CLIENT_TROP_TARD });
          await deps.signaler(userId, p, MESSAGE_CLIENT_TROP_TARD);
        } else if (!(await deps.attendClient(userId, p))) {
          await deps.envoyer(userId, p);
          bilan.envoyes++;
        }
        continue;
      }
      if (p.supprimeLe || etat === "brouillon" || etat === "a_rediger") {
        await deps.retirer(userId, p);
        bilan.retires++;
      } else if (etat === "valide" && (p.postStatus === "pending" || (p.postStatus === "failed" && await deps.attendClient(userId, p)))) {
        // Un envoi en échec n'est jamais renvoyé seul ; mais s'il attend le client, il sort de Metricool.
        await deps.mettreAJour(userId, p);
        bilan.misAJour++;
      }
    } catch (e: any) {
      console.error(`[metricool/envoi] rattrapage du post ${p?.id} :`, e?.message ?? e);
    }
  }
  return bilan;
}
