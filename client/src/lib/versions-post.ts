// Un même post sur plusieurs réseaux : les appels au serveur (server/routes-versions-post.ts) et
// les phrases que l'écran en dit.
import type { QueryClient } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import type { Content } from "@shared/schema";
import type { ResultatValider } from "@/pages/atelier/api";
import { regleFormat, texteMaxReseau, type ProblemeFormat, type Reseau } from "@shared/formats-reseaux";
import type { Changement, VersionsVue } from "@shared/versions-post";

export interface VersionReprise {
  id: number; reseau: Reseau; nom: string; format: string; texte: boolean; visuels: number; commentaire: boolean;
  changements: Changement[]; aRevoir: ProblemeFormat[];
}
export type VersionsLues = VersionsVue | { post: null; versions: []; possibles: [] };
export interface ReseauPossible { reseau: Reseau; nom: string }

export const cleVersions = (postId: number) => ["/api/content", postId, "versions"];

async function appel<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method, credentials: "include",
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message || `http_${res.status}`);
  return data as T;
}

export const lireVersions = (id: number) => appel<VersionsLues>("GET", `/api/content/${id}/versions`);
/** Remplit `cible` avec le post `id` ; `texte` : ce qui est à l'écran, même pas encore enregistré. */
export const reprendreVersion = (id: number, cible: number, o: { texte?: string; remplacer?: boolean } = {}) =>
  appel<VersionReprise>("POST", `/api/content/${id}/versions/${cible}/reprendre`, o);
export const ajouterVersions = (id: number, reseaux: string[], texte?: string) =>
  appel<{ crees: VersionReprise[]; refuses: Reseau[] }>("POST", `/api/content/${id}/versions`, { reseaux, ...(texte ? { texte } : {}) });
export const lireReseauxDuProjet = async (projectId: number | null) =>
  (await appel<{ reseaux: ReseauPossible[] }>("GET", `/api/content/reseaux-du-projet${projectId ? `?projectId=${projectId}` : ""}`)).reseaux;

/** Le post tel que l'écran vient de le relire : jamais la copie périmée d'une liste qui n'est plus affichée. */
export function postCharge(client: QueryClient, id: number): Content | undefined {
  for (const [, donnees] of client.getQueriesData<unknown>({ queryKey: ["/api/content"], type: "active" })) {
    const trouve = Array.isArray(donnees) ? (donnees as Content[]).find((p) => p?.id === id && "platform" in p) : undefined;
    if (trouve) return trouve;
  }
  return undefined;
}

/** « Jeudi 31 décembre, 19 h » ; en anglais, « Thursday 31 December, 19:00 ». Toujours l'heure de Paris. */
export function quandVersion(iso: string, langue: string): string {
  const en = langue.startsWith("en");
  const d = new Date(iso);
  const options = { timeZone: "Europe/Paris" } as const;
  const jour = new Intl.DateTimeFormat(en ? "en-GB" : "fr-FR", { ...options, weekday: "long", day: "numeric", month: "long" }).format(d).replace(",", "");
  const [h, m] = new Intl.DateTimeFormat("en-GB", { ...options, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d).split(":");
  const heure = en ? `${h}:${m}` : `${Number(h)} h${m === "00" ? "" : ` ${m}`}`;
  return `${jour.charAt(0).toUpperCase()}${jour.slice(1)}, ${heure}`;
}

export const liste = (noms: string[], langue: string) =>
  new Intl.ListFormat(langue.startsWith("en") ? "en-GB" : "fr-FR", { type: "conjunction" }).format(noms);

/** « Texte et 9 visuels repris. « dans le document » est devenu « dans le carrousel ». », puis ce qui reste à revoir. */
export function phrasesReprise(t: TFunction, r: VersionReprise): string[] {
  const p: string[] = [];
  if (r.texte && r.visuels) p.push(t("versionsPost.repris.texteEtVisuels", { count: r.visuels }));
  else if (r.texte) p.push(t("versionsPost.repris.texte"));
  else if (r.visuels) p.push(t("versionsPost.repris.visuels", { count: r.visuels }));
  if (r.commentaire) p.push(t("versionsPost.repris.commentaire"));
  for (const c of r.changements) p.push(t("versionsPost.repris.devenu", { avant: c.avant, apres: c.apres }));
  for (const x of r.aRevoir) {
    p.push(t(`versionsPost.aRevoir.${x}`, {
      reseau: r.nom, texteMax: texteMaxReseau(r.reseau), max: regleFormat(r.reseau, r.format)?.max ?? "",
    }));
  }
  return p;
}

export interface ResultatVersion { nom: string; resultat: ResultatValider | null }

const valide = (r: ResultatValider | null) =>
  !!r && (r.statut === "programme" || r.statut === "a_publier_soi_meme" || (r.statut === "metricool" && r.envoi !== "echec" && r.envoi !== "incomplet"));

/** Après « Valider les 2 posts » : où en est chaque réseau, refus compris. */
export function bilanValidation(t: TFunction, resultats: ResultatVersion[]): { titre: string; texte: string; ok: boolean } {
  const n = resultats.filter((r) => valide(r.resultat)).length;
  const ok = n === resultats.length;
  const etat = ({ resultat: r }: ResultatVersion): string => {
    if (!r) return t("atelier.erreurs.inconnue");
    if (r.statut === "manques") return r.manques.map((m) => t(`atelier.manques.${m}`)).join(" ");
    if (r.statut === "refus_metricool") return r.message;
    if (r.statut === "metricool") return r.envoi === "echec" || r.envoi === "incomplet" ? r.message || t("atelier.erreurs.inconnue") : t(`versionsPost.valide.${r.envoi}`);
    return t(`versionsPost.valide.${r.statut}`);
  };
  return {
    ok, titre: ok ? t("versionsPost.valide.titre", { count: n }) : t("versionsPost.valide.titreSur", { count: n, total: resultats.length }),
    texte: resultats.map((r) => t("versionsPost.valide.ligne", { reseau: r.nom, etat: etat(r).replace(/\.$/, "") })).join(" "),
  };
}
