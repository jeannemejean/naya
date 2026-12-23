// L'édito : les recherches qui complètent le tour des magazines (PUR). Le 23 déc. 2026, un tiers des
// sujets publiés, souvent les plus singuliers, venait d'ailleurs que des magazines.
import type { SerpOptions } from "../serp";
import { ecart, type SujetMemoire } from "./memoire";

export interface Recherche { requete: string; opts: SerpOptions; anticipation: boolean }
export const RECHERCHES_MAX = 15;

const r = (requete: string, pays: string, langue: string): Recherche => ({ requete, anticipation: false, opts: { vertical: "news", freshness: "week", pays, langue } });

const TOUJOURS: Recherche[] = [
  r("marque de mode dévoile sa campagne", "fr", "fr"),
  r("marque de beauté campagne égérie dévoilée", "fr", "fr"),
  r("nommé directeur artistique maison de mode", "fr", "fr"),
  r("fashion brand teases upcoming campaign", "us", "en"),
  r("beauty brand unveils campaign with ambassador", "us", "en"),
  r("appointed creative director fashion house", "gb", "en"),
  r("lifestyle brand campaign outdoor activation", "gb", "en"),
];
// Le reste du monde, quatre recherches par jour, à tour de rôle : les dix passent en trois matins.
const MONDE: Recherche[] = [
  r("ブランド 新キャンペーン ビジュアル 公開 ファッション", "jp", "ja"),
  r("Lagos fashion brand campaign", "ng", "en"),
  r("campagna moda nuovo volto brand", "it", "it"),
  r("뷰티 브랜드 캠페인 앰버서더 공개", "kr", "ko"),
  r("fashion brand campaign film India", "in", "en"),
  r("campaña marca de moda nueva imagen", "es", "es"),
  r("campanha marca de beleza nova embaixadora", "br", "pt"),
  r("Dubai fashion beauty campaign launch", "ae", "en"),
  r("Australian fashion beauty brand campaign", "au", "en"),
  r("campaña marca belleza embajadora México", "mx", "es"),
];
const PAR_JOUR = 4;

export function requetesDuJour(jour: string, dues: SujetMemoire[]): Recherche[] {
  const n = Math.floor(Date.parse(`${jour}T00:00:00Z`) / 86_400_000);
  const monde = Array.from({ length: PAR_JOUR }, (_, i) => MONDE[(n * PAR_JOUR + i) % MONDE.length]);
  // Une relance qui vient d'arriver passe tout de suite ; les plus anciennes tournent, pour que chacune ait son jour.
  const places = RECHERCHES_MAX - TOUJOURS.length - PAR_JOUR;
  const fraiches = dues.filter((d) => ecart(jour, d.relance ?? "2000-01-01") <= 3);
  const anciennes = dues.filter((d) => !fraiches.includes(d));
  const debut = anciennes.length ? (n * places) % anciennes.length : 0;
  const suivies = [...fraiches, ...anciennes.slice(debut), ...anciennes.slice(0, debut)].slice(0, places).map((d): Recherche => ({
    anticipation: true, opts: { vertical: "news", freshness: "week" },
    requete: `${d.marque} ${d.campagne}`.replace(/[^\p{L}\p{N}’'&-]+/gu, " ").trim().split(" ").filter((m, i, l) => l.indexOf(m) === i).slice(0, 8).join(" "),
  }));
  return [...TOUJOURS, ...monde, ...suivies];
}
