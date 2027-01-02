// Ce qui attend le oui de Jeanne, réuni et trié (PUR). La route charge, le compagnon montre.
import type { ElementAValider, AValiderVue, PartieAValider, PostAValider, ProspectAValider, ReelAValider, SortiePost } from "@shared/a-valider";
import type { EtatPost } from "@shared/atelier";
import { nomSujet, type AffichageReel, type EditionVue, type ReelVue, type SujetVue } from "@shared/edition";
import type { CarteMetricool } from "@shared/envoi-metricool";
import { estLeadTest } from "@shared/mode-test";
import type { GenreMedia } from "@shared/programmation";
import { debutDuJourParis, estStory } from "@shared/stories-du-jour";
import { etatProspect } from "../prospection/a-faire";

/** Autant de prospects à la fois : une revue se finit. */
export const PROSPECTS_MAX = 10;
/** Un prospect validé il y a plus d'un jour n'est plus « ce que je viens d'accepter ». */
const PROSPECT_RECENT_MS = 24 * 3_600_000;

/** Un post tel que l'atelier le montre (vuePost), réduit à ce qui sert ici. */
export interface PostLu {
  id: number; title: string | null; body: string | null; platform: string; postFormat: string | null; projet: string | null; scheduledFor: Date | string | null;
  etat: EtatPost; manques: string[]; externe: boolean; medias: { id: number; url: string; genre: GenreMedia }[]; couvertureUrl: string | null;
  /** La publication a échoué : ce post ne part plus seul. */
  erreurPublication: string | null;
  /** Naya ne le publie pas seule (article, compte absent ou expiré, format que le réseau ne prend pas, ou demandé). */
  aLaMain: boolean; metricool: CarteMetricool | null;
}
export interface ProspectLu {
  id: number; name: string; company: string | null; role: string | null; campagne: string; campagneActive: boolean;
  stage: string | null; validatedAt: Date | null; archivedAt: Date | null; tags: string[] | null; sequence: string | null;
}

const A_REGARDER: AffichageReel[] = ["a_regarder", "rate"];
const PARTENT: AffichageReel[] = ["envoi", "programme", "en_brouillon"];
const REFAITS: AffichageReel[] = ["refaire", "reprise_texte"];

const sortie = (p: PostLu): SortiePost => {
  if (p.aLaMain || p.metricool?.etat === "a_la_main") return "a_la_main";
  if (p.metricool?.etat === "attente_client") return "client";
  return p.metricool?.enBrouillon ? "brouillon" : "seul";
};
const SANS_RAISON = "Il n'est pas parti, et le réseau ne dit pas pourquoi.";
/** Accepté, puis refusé : la raison ; null si rien ne le bloque. */
const blocage = (p: PostLu): string | null =>
  p.etat !== "valide" || !(p.erreurPublication || p.metricool?.etat === "echec") ? null : p.erreurPublication || p.metricool?.message || SANS_RAISON;
/** Accepté, et rien ne l'arrête. */
const partVraiment = (p: PostLu) => p.etat === "valide" && !blocage(p) && p.metricool?.etat !== "a_envoyer";
const parDepart = (a: ElementAValider, b: ElementAValider) => (a.depart ?? "9").localeCompare(b.depart ?? "9");

export function reunir(e: { maintenant: Date; edition: EditionVue | null; posts: PostLu[]; prospects: ProspectLu[]; pannes: PartieAValider[] }): AValiderVue {
  const reels = (e.edition?.reels ? [...e.edition.reels.avant, ...e.edition.sujets] : [])
    .filter((s): s is SujetVue & { reel: ReelVue } => !!s.reel && (s.etat === "a_relire" || s.etat === "valide"))
    .map((s): ReelAValider => ({ genre: "reel", id: s.reel.id, sujetId: s.id, sujet: nomSujet(s), depart: s.reel.depart?.le ?? null, reel: s.reel }));

  // Une story garde sa journée ; un post bloqué aussi, pour qu'elle le voie. Le reste doit être à venir.
  const matin = debutDuJourParis(e.maintenant), nes = e.posts.filter((p) => !p.externe && p.scheduledFor && new Date(p.scheduledFor) >= matin);
  const posts = nes.filter((p) => estStory(p.postFormat) || new Date(p.scheduledFor!) > e.maintenant);
  const enPost = (p: PostLu): PostAValider => ({
    genre: "post", id: p.id, titre: p.title ?? "", texte: p.body ?? "", reseau: p.platform, format: p.postFormat, projet: p.projet,
    depart: new Date(p.scheduledFor!).toISOString(), medias: p.medias.map(({ id, url, genre }) => ({ id, url, genre })), couverture: p.couvertureUrl, sortie: sortie(p),
  });

  const enProspect = (p: ProspectLu): ProspectAValider => ({ genre: "prospect", id: p.id, depart: null, nom: p.name, entreprise: p.company, poste: p.role, campagne: p.campagne });
  const suivis = e.prospects.filter((p) => p.campagneActive && !estLeadTest(p) && !(p.tags ?? []).includes("engagement"));
  const etat = (p: ProspectLu) => etatProspect({ ...p, conversationATraiter: false });
  const attendent = suivis.filter((p) => etat(p) === "a_valider");
  const acceptes = suivis.filter((p) => etat(p) === "prets" && e.maintenant.getTime() - p.validatedAt!.getTime() < PROSPECT_RECENT_MS);

  return {
    aVoir: [...reels.filter((r) => A_REGARDER.includes(r.reel.affichage)), ...posts.filter((p) => p.etat === "brouillon" && !p.manques.length).map(enPost),
      ...attendent.slice(0, PROSPECTS_MAX).map(enProspect)].sort(parDepart),
    prospectsEnPlus: Math.max(0, attendent.length - PROSPECTS_MAX),
    partent: [...reels.filter((r) => PARTENT.includes(r.reel.affichage)), ...posts.filter(partVraiment).map(enPost), ...acceptes.map(enProspect)].sort(parDepart),
    bloques: nes.flatMap((p) => { const raison = blocage(p); return raison ? [{ ...enPost(p), raison }] : []; }).sort(parDepart),
    refaits: reels.filter((r) => REFAITS.includes(r.reel.affichage) || (r.reel.affichage === "montage" && !!r.reel.demande)),
    passageDemande: e.edition?.reels?.passageDemande ?? null, reelsDirects: e.edition?.reels?.direct ?? false, pannes: e.pannes,
  };
}
