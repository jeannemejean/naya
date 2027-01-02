// Envoi à Metricool (spec 2026-12-21-metricool-envoi § 8) : le premier allumage. Les posts déjà
// validés d'un projet relié à une marque ne partent qu'après que Jeanne a vu leur liste : jamais
// un post dont la date est passée, jamais un post qu'un post écrit dans Metricool remplace.
// La même liste sert ensuite pour tout post validé par un autre chemin que l'atelier.
import { etatPost } from "@shared/atelier";
import { estEnvoyeParNaya } from "@shared/envoi-metricool";
import type { ResultatEnvoi, Routage } from "./service";

const EN_COURS = new Set(["uploading", "posting", "processing", "posted"]);
/** Un post prévu dans moins de 10 minutes ne part plus : le temps de le relire et de l'envoyer. */
const MARGE_ALLUMAGE_MS = 10 * 60_000;

export interface DepsAllumage {
  maintenant(): Date;
  /** Posts validés des projets reliés à une marque, non publiés, jamais envoyés (interrupteur non regardé). */
  postsValides(userId: string): Promise<any[]>;
  /** Posts Naya qu'un post écrit dans Metricool remplace (« remplace ») ou remplace peut-être (« doute »). */
  dejaDansMetricool(userId: string): Promise<Map<number, "remplace" | "doute">>;
  routage(userId: string, post: any): Promise<Routage>;
  problemes(userId: string, post: any): Promise<string[]>;
  envoyer(userId: string, post: any, r: Extract<Routage, { par: "metricool" }>): Promise<ResultatEnvoi>;
}

interface Base { id: number; titre: string; reseau: string; date: string | null }
export type LigneAllumage = (Base & { partira: true }) | (Base & { partira: false; raison: string });

const RAISONS = {
  passe: "Sa date est passée : il ne part pas.",
  remplace: "Un post écrit dans Metricool le remplace déjà : il ne part pas.",
  doute: "Un post écrit dans Metricool le remplace peut-être : réponds sur sa carte, puis reviens ici.",
};

const candidat = (p: any) => etatPost(p) === "valide" && !p.supprimeLe && !estEnvoyeParNaya(p)
  && !(p.origine ?? "").startsWith("metricool") && !EN_COURS.has(p.postStatus ?? "");

async function lignes(deps: DepsAllumage, userId: string): Promise<Array<{ post: any; ligne: LigneAllumage; r: Routage }>> {
  const [posts, deja] = await Promise.all([deps.postsValides(userId), deps.dejaDansMetricool(userId)]);
  const limite = deps.maintenant().getTime() + MARGE_ALLUMAGE_MS;
  const sortie: Array<{ post: any; ligne: LigneAllumage; r: Routage }> = [];
  for (const post of posts.filter(candidat)) {
    const r = await deps.routage(userId, post);
    if (r.par === "actuel") continue;
    const base: Base = {
      id: post.id, titre: String(post.title ?? "Post"), reseau: String(post.platform ?? ""),
      date: post.scheduledFor ? new Date(post.scheduledFor).toISOString() : null,
    };
    let raison: string | null = null;
    if (base.date && new Date(base.date).getTime() < limite) raison = RAISONS.passe;
    else if (deja.has(post.id)) raison = RAISONS[deja.get(post.id)!];
    else if (r.par === "refus") raison = r.message;
    else {
      const problemes = await deps.problemes(userId, post);
      if (problemes.length) raison = problemes.join(" ");
    }
    sortie.push({ post, r, ligne: raison ? { ...base, partira: false, raison } : { ...base, partira: true } });
  }
  return sortie;
}

export async function listeAllumage(deps: DepsAllumage, userId: string): Promise<LigneAllumage[]> {
  return (await lignes(deps, userId)).map((l) => l.ligne);
}

/** N'envoie que les posts montrés à Jeanne (`ids`) qui partent encore, relus à l'instant. */
export async function envoyerAllumage(deps: DepsAllumage, userId: string, ids: number[]): Promise<{ envoyes: number; attenteClient: number; echecs: Array<{ id: number; titre: string; message: string }> }> {
  const voulus = new Set(ids);
  const bilan = { envoyes: 0, attenteClient: 0, echecs: [] as Array<{ id: number; titre: string; message: string }> };
  for (const { post, ligne, r } of await lignes(deps, userId)) {
    if (!voulus.has(ligne.id) || !ligne.partira || r.par !== "metricool") continue;
    const res = await deps.envoyer(userId, post, r);
    if ("message" in res) bilan.echecs.push({ id: ligne.id, titre: ligne.titre, message: res.message });
    else if (res.envoi === "attente_client") bilan.attenteClient++;
    else if (res.envoi !== "deja_publie") bilan.envoyes++;
  }
  return bilan;
}
