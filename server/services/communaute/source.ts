// Communauté (chantier 4) : choix de la source par utilisatrice. Sous COMMUNAUTE_METRICOOL_USERS, les
// comptes Instagram sont lus et servis par l'Inbox Metricool (accès que Meta ne donne pas en Standard).
// Une instance par tour : chaque marque n'est lue qu'une fois, puis partagée entre relevé et envoi.
import { communauteActivePour } from "../fil/interrupteur";
import type { CompteCommunaute, SourceReleve } from "./releve";
import { choisirMarque, ecrivainMetricool, lecteurMetricool, type CxMc, type Ecrivain, type LecteurMetricool, type MarqueMcInbox } from "./metricool-inbox";

/** Une page LinkedIn d'entreprise lue par Metricool : son compte Communauté a l'identifiant −blogId. */
export interface PageLinkedinMc { id: number; blogId: string; nom: string; projectId: number | null; self: string; nomPage?: string | null }
export const idPageLinkedin = (blogId: string) => -Number(blogId);

export function metricoolCommunautePour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.COMMUNAUTE_METRICOOL_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return communauteActivePour(userId, env) && ids.includes(userId);
}

export function sourcesMetricool(o: { lire: () => Promise<(CxMc & { marques: MarqueMcInbox[] }) | null>; f?: typeof fetch }) {
  let pret: Promise<{ cx: CxMc; marques: MarqueMcInbox[]; lecteurs: Map<string, LecteurMetricool>; selfs: Map<string, string> } | null> | null = null;
  const charger = () => (pret ??= (async () => {
    const cx = await o.lire();
    if (!cx) return null;
    const lecteurs = new Map<string, LecteurMetricool>();
    const selfs = new Map<string, string>();
    for (const m of cx.marques) {
      const l = lecteurMetricool(cx, m, o.f);
      lecteurs.set(m.blogId, l);
      // Lit les fils et conversations une fois : l'identifiant Instagram de la marque en sort.
      try {
        await l.conversationsDepuis(new Date(0), "");
        await l.mediasRecents("", new Date(0), "");
      } catch (e) {
        console.log(`[communaute] Metricool, marque ${m.nom} illisible : ${(e as Error).message}`);
      }
      const s = l.selfId();
      if (s) selfs.set(m.blogId, s);
    }
    return { cx, marques: cx.marques, lecteurs, selfs };
  })());
  const marqueDe = async (compte: CompteCommunaute) => {
    const c = await charger();
    if (!c) return null;
    const m = choisirMarque(c.marques, c.selfs, compte);
    return m ? { c, m } : null;
  };
  // Pages LinkedIn : une lecture LINKEDIN par marque, gardée pour le tour.
  let pages: Promise<{ page: PageLinkedinMc; lecteur: LecteurMetricool }[]> | null = null;
  const lesPages = () => (pages ??= (async () => {
    const c = await charger();
    if (!c) return [];
    const sortie: { page: PageLinkedinMc; lecteur: LecteurMetricool }[] = [];
    for (const m of c.marques) {
      const l = lecteurMetricool(c.cx, m, o.f, "LINKEDIN");
      try {
        await l.mediasRecents("", new Date(0), "");
      } catch (e) {
        console.log(`[communaute] Metricool, LinkedIn de ${m.nom} illisible : ${(e as Error).message}`);
        continue;
      }
      const self = l.selfId();
      // Seule une page d'entreprise compte (un profil personnel n'a pas de commentaires d'Inbox).
      if (self && self.startsWith("urn:li:organization:")) {
        sortie.push({ page: { id: idPageLinkedin(m.blogId), blogId: m.blogId, nom: m.nom, projectId: m.projectId ?? null, self, nomPage: l.selfNom() }, lecteur: l });
      }
    }
    return sortie;
  })());
  const pageDe = async (compte: CompteCommunaute) => (compte.id < 0 ? (await lesPages()).find((p) => p.page.id === compte.id) ?? null : null);

  return {
    async pagesLinkedin(): Promise<PageLinkedinMc[]> {
      return (await lesPages()).map((p) => p.page);
    },
    async lecteurPour(compte: CompteCommunaute): Promise<SourceReleve | null> {
      if (compte.id < 0) return ((await pageDe(compte))?.lecteur as SourceReleve) ?? null;
      const r = await marqueDe(compte);
      return r ? (r.c.lecteurs.get(r.m.blogId) as SourceReleve) : null;
    },
    async ecrivainPour(compte: CompteCommunaute): Promise<Ecrivain | null> {
      if (compte.id < 0) {
        const p = await pageDe(compte);
        const c = await charger();
        const m = p && c ? c.marques.find((x) => x.blogId === p.page.blogId) : undefined;
        return p && c && m ? ecrivainMetricool(c.cx, m, o.f, "LINKEDIN") : null;
      }
      const r = await marqueDe(compte);
      return r ? ecrivainMetricool(r.c.cx, r.m, o.f) : null;
    },
  };
}

export type SourcesMetricool = ReturnType<typeof sourcesMetricool>;

/** Les sources réelles d'une utilisatrice pour un tour (null hors interrupteur). */
export function sourcesDuTour(userId: string): ReturnType<typeof sourcesMetricool> | null {
  if (!metricoolCommunautePour(userId)) return null;
  return sourcesMetricool({
    lire: async () => {
      const { lireConnexionMetricool } = await import("../metricool/store");
      return lireConnexionMetricool(userId);
    },
  });
}
