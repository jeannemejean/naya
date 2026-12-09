/**
 * Lot 2 des campagnes (spec 2026-12-09) : avant d'écrire la semaine suivante, relire l'accueil des
 * posts publiés du projet (4 semaines) et retoucher les pièces de la semaine. Une lecture par
 * campagne et par lundi. Toute panne laisse la campagne telle quelle : l'écriture continue.
 */
import type { LectureCampagne } from "@shared/lecture-campagne";
import type { StatPostMc } from "../../metricool/client";
import type { CampagneSemaine } from "../budget/ecrire-semaine";
import { semaineDeCampagne, type PiecePlan } from "../budget/pieces";
import { appliquerRelecture, indexDeLaSemaine, piecesPlusTard } from "./appliquer";
import { lireRelecture, promptRelecture } from "./ia";
import {
  apparierParJourEtTexte, apparierStat, assezDeRecul, ligneReception, mesure, signauxDuPost, trierParValeur,
  type MessageRecu, type PostPublie,
} from "./signaux";

export const FENETRE_LECTURE_JOURS = 28;

export type InfoCampagne = {
  nom: string; objectif: string; coreMessage: string | null; phases: unknown; messagingFramework: unknown; lectures: LectureCampagne[];
};

export interface DepsRelecture {
  campagne(campaignId: number): Promise<InfoCampagne | null>;
  postsPublies(userId: string, projectId: number, depuis: Date): Promise<PostPublie[]>;
  stats(userId: string, projectId: number, maintenant: Date): Promise<StatPostMc[] | "illisible" | "non_connecte">;
  messages(userId: string, contentIds: number[]): Promise<(MessageRecu & { contentId: number })[]>;
  engagement(userId: string, depuis: Date): Promise<{ posts: { cle: string; texte: string; publieLe: string | null }[]; personnes: { postCle: string | null; statut: string }[] }>;
  formes(userId: string, projectId: number): Promise<string[]>;
  ecrire(userId: string, projectId: number, prompt: string): Promise<string>;
  /** Plan et lecture ensemble ; false si le plan a changé depuis `avant` ou si ce lundi est déjà lu. */
  enregistrer(campaignId: number, plan: PiecePlan[], lecture: LectureCampagne, avant: PiecePlan[]): Promise<boolean>;
  /** Titres des posts programmés de la campagne : leurs pièces ont déjà un post (lot 1). */
  titresPrevus(userId: string, campaignId: number): Promise<Set<string>>;
}

const tableau = (v: unknown): any[] => (Array.isArray(v) ? v : []);

function etapeDe(phases: unknown, numero: number) {
  const p = tableau(phases).find((x) => Number(x?.number) === numero);
  return p ? { numero, nom: String(p.name ?? ""), objectif: String(p.objective ?? "") } : null;
}

export async function relireSemaine(
  userId: string, c: CampagneSemaine, lundi: string, maintenant: Date, deps: DepsRelecture,
): Promise<CampagneSemaine> {
  const info = await deps.campagne(c.id);
  if (!info || info.lectures.some((l) => l.lundi === lundi)) return c;
  const semaine = semaineDeCampagne(c.startDate, lundi);
  // Une pièce qui a déjà un post (créé avant le budget) n'est ni retouchée ni avancée : le lot 1 la saute.
  const titres = await deps.titresPrevus(userId, c.id);
  const exclus = new Set(c.contentPlan.flatMap((p, i) => (titres.has(p.angle) ? [i] : [])));
  const index = indexDeLaSemaine(c.contentPlan, semaine, exclus);
  if (index.length === 0) return c;

  const depuis = new Date(maintenant.getTime() - FENETRE_LECTURE_JOURS * 86400000);
  const [posts, stats, engagement] = await Promise.all([
    deps.postsPublies(userId, c.projectId, depuis),
    deps.stats(userId, c.projectId, maintenant).catch(() => "illisible" as const),
    deps.engagement(userId, depuis).catch(() => ({ posts: [], personnes: [] })),
  ]);
  const messages = posts.length ? await deps.messages(userId, posts.map((p) => p.id)) : [];
  const listeStats = Array.isArray(stats) ? stats : [];

  const lus = posts.map((post) => {
    const eng = post.plateforme.toLowerCase() === "linkedin" ? apparierParJourEtTexte(post, engagement.posts) : null;
    return {
      post,
      s: signauxDuPost({
        stat: apparierStat(post, listeStats),
        messages: messages.filter((m) => m.contentId === post.id),
        personnes: eng ? engagement.personnes.filter((p) => p.postCle === eng.cle) : [],
      }),
    };
  }).filter((x) => mesure(x.s));
  const metricool: LectureCampagne["metricool"] = Array.isArray(stats) ? "ok" : stats;

  if (!assezDeRecul(lus.length)) {
    await deps.enregistrer(c.id, c.contentPlan, { lundi, texte: "", changements: [], postsLus: lus.length, metricool, sansRecul: true }, c.contentPlan);
    return c;
  }

  const premiere = c.contentPlan[index[0]];
  const formes = await deps.formes(userId, c.projectId).catch(() => [] as string[]);
  const formats = Array.from(new Set(c.contentPlan.map((p) => p.format).filter(Boolean)));
  const prompt = promptRelecture({
    campagne: {
      nom: info.nom, objectif: info.objectif,
      messageCentral: info.coreMessage ?? ((info.messagingFramework as any)?.coreMessage ?? null),
      etape: etapeDe(c.phases ?? info.phases, premiere.phase),
      messagesCles: tableau((info.messagingFramework as any)?.proofPoints).map(String).slice(0, 5),
    },
    semaine,
    pieces: index.map((i) => ({ index: i, piece: c.contentPlan[i] })),
    plusTard: index.flatMap((i) => piecesPlusTard(c.contentPlan, semaine, i, exclus).slice(0, 3).map((j) => ({ pour: i, index: j, piece: c.contentPlan[j] }))),
    receptions: trierParValeur(lus).slice(0, 15).map((x) => ligneReception(x.post, x.s)),
    metricool, formes, formats,
  });

  const reponse = lireRelecture(await deps.ecrire(userId, c.projectId, prompt));
  if (!reponse) return c;
  const { plan, changements } = appliquerRelecture(c.contentPlan, semaine, reponse, { formes, exclus });
  const lecture: LectureCampagne = { lundi, texte: reponse.lecture.slice(0, 600), changements, postsLus: lus.length, metricool };
  if (!(await deps.enregistrer(c.id, plan, lecture, c.contentPlan))) return c;
  return { ...c, contentPlan: plan };
}
