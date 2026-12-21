// Un faux planificateur Metricool, en mémoire : les tests et l'essai local l'utilisent à la place
// du vrai (jamais importé par le code de production). Il imite ce que la spec a relevé : l'id
// change à chaque PUT, l'uuid reste ; les fichiers sont recopiés sur static.metricool.com.

export interface OptionsFaux {
  /** blogId → réseaux connectés (ce que rend /admin/simpleProfiles). */
  marques?: Record<string, { nom: string; reseaux: string[]; champs?: Record<string, unknown> }>;
  /** Refuse toute création avec ce message (400). */
  refuse?: string | null;
  /** Ne garde pas la musique (compte non relié à une page Facebook, par exemple). */
  perdMusique?: boolean;
  /** Ne garde aucun fichier. */
  perdMedias?: boolean;
  /** Refuse toute suppression (401). */
  refuseSuppression?: boolean;
  /** Le jeton n'est plus valable (401 partout). */
  jetonRefuse?: boolean;
}

export interface FauxMetricool {
  f: typeof fetch;
  /** Les posts programmés, par id. */
  posts: Map<number, any>;
  appels: Array<{ methode: string; chemin: string; corps: any }>;
  options: OptionsFaux;
  repondre(methode: string, url: string, corps: any): { statut: number; corps: any };
}

const CHAMPS_RESEAU: Record<string, string> = {
  instagram: "instagram", facebook: "facebook", linkedin: "inUserId", tiktok: "tiktok",
  youtube: "youtube", bluesky: "blueskyHandle", threads: "threadsAccountName",
  twitter: "twitter", pinterest: "pinterest", gmb: "gmb",
};

export function fauxMetricool(options: OptionsFaux = {}): FauxMetricool {
  const posts = new Map<number, any>();
  const appels: FauxMetricool["appels"] = [];
  let suivant = 900;

  function enregistrer(corps: any, id: number, uuid: string) {
    const p = JSON.parse(JSON.stringify(corps ?? {}));
    p.id = id;
    p.uuid = uuid;
    p.providers = (p.providers ?? []).map((x: any) => ({ network: x.network, status: p.draft ? "DRAFT" : "PENDING" }));
    p.media = options.perdMedias ? [] : (p.media ?? []).map((u: string, i: number) => `https://static.metricool.com/faux/${id}-${i}-${String(u).split("/").pop()}`);
    if (options.perdMusique && p.instagramData) delete p.instagramData.audioConfiguration;
    if (p.instagramData?.audioConfiguration) p.instagramData.audioConfiguration = { ...p.instagramData.audioConfiguration, audioType: "music" };
    posts.set(id, p);
    return p;
  }

  function repondre(methode: string, url: string, corps: any): { statut: number; corps: any } {
    const u = new URL(url);
    const chemin = u.pathname.replace(/^\/api/, "");
    appels.push({ methode, chemin, corps });
    if (options.jetonRefuse) return { statut: 401, corps: { message: "Unauthorized" } };
    if (methode === "GET" && chemin === "/admin/simpleProfiles") {
      return {
        statut: 200,
        corps: Object.entries(options.marques ?? {}).map(([id, m]) => ({
          id: Number(id), label: m.nom, ...Object.fromEntries(m.reseaux.map((r) => [CHAMPS_RESEAU[r] ?? r, `${r}-${id}`])), ...(m.champs ?? {}),
        })),
      };
    }
    if (chemin === "/v2/scheduler/posts" && methode === "POST") {
      if (options.refuse) return { statut: 400, corps: { message: options.refuse } };
      const id = ++suivant;
      return { statut: 200, corps: { data: enregistrer(corps, id, `uuid-${id}`) } };
    }
    if (chemin === "/v2/scheduler/posts" && methode === "GET") {
      const debut = u.searchParams.get("start") ?? "";
      const fin = u.searchParams.get("end") ?? "\uffff";
      const liste = Array.from(posts.values()).filter((p) => {
        const d = String(p.publicationDate?.dateTime ?? "");
        return d >= debut && d <= fin;
      });
      return { statut: 200, corps: { data: liste } };
    }
    const m = /^\/v2\/scheduler\/posts\/(\d+)$/.exec(chemin);
    if (m) {
      const id = Number(m[1]);
      const p = posts.get(id);
      if (methode === "DELETE") {
        if (options.refuseSuppression) return { statut: 401, corps: null };
        if (!p) return { statut: 404, corps: null };
        posts.delete(id);
        return { statut: 200, corps: { data: true } };
      }
      if (methode === "PUT") {
        if (!p) return { statut: 404, corps: null };
        if (options.refuse) return { statut: 400, corps: { message: options.refuse } };
        posts.delete(id);
        const nouvel = ++suivant;
        return { statut: 200, corps: { data: enregistrer(corps, nouvel, p.uuid) } };
      }
      if (methode === "GET") return p ? { statut: 200, corps: { data: p } } : { statut: 404, corps: null };
    }
    return { statut: 404, corps: null };
  }

  const f = (async (url: string, init: any = {}) => {
    const r = repondre(init.method ?? "GET", String(url), init.body ? JSON.parse(init.body) : null);
    return new Response(r.corps == null ? null : JSON.stringify(r.corps), { status: r.statut, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;

  return { f, posts, appels, options, repondre };
}
