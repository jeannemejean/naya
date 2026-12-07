// Communauté (chantier 4) : choix de la source par utilisatrice. Sous COMMUNAUTE_METRICOOL_USERS, les
// comptes Instagram sont lus et servis par l'Inbox Metricool (accès que Meta ne donne pas en Standard).
// Une instance par tour : chaque marque n'est lue qu'une fois, puis partagée entre relevé et envoi.
import { communauteActivePour } from "../fil/interrupteur";
import type { CompteCommunaute, SourceReleve } from "./releve";
import { choisirMarque, ecrivainMetricool, lecteurMetricool, type CxMc, type Ecrivain, type LecteurMetricool, type MarqueMcInbox } from "./metricool-inbox";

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
  return {
    async lecteurPour(compte: CompteCommunaute): Promise<SourceReleve | null> {
      const r = await marqueDe(compte);
      return r ? (r.c.lecteurs.get(r.m.blogId) as SourceReleve) : null;
    },
    async ecrivainPour(compte: CompteCommunaute): Promise<Ecrivain | null> {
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
