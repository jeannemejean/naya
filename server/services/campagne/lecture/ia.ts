/**
 * Lot 2 des campagnes (spec 2026-12-09) : la consigne de relecture de la semaine et la lecture de la
 * réponse. PUR. La réponse n'est jamais appliquée telle quelle : `appliquerRelecture` la filtre.
 */
import { extraireJson } from "../../prospection-qualify-call";
import type { PiecePlan } from "../budget/pieces";
import type { ReponseRelecture, RetouchePiece } from "./appliquer";

export type EntreeRelecture = {
  campagne: {
    nom: string; objectif: string; messageCentral: string | null;
    etape: { numero: number; nom: string; objectif: string } | null; messagesCles: string[];
  };
  semaine: number;
  pieces: { index: number; piece: PiecePlan }[];
  /** Pièces plus tardives de la même étape et du même réseau, que la pièce `pour` peut céder sa place. */
  plusTard: { pour: number; index: number; piece: PiecePlan }[];
  /** Une ligne par post publié, la plus utile en premier. */
  receptions: string[];
  metricool: "ok" | "illisible" | "non_connecte";
  formes: string[];
  formats: string[];
};

const vue = (index: number, p: PiecePlan) => ({
  index, reseau: p.platform, format: p.format, sujet: p.angle, pilier: p.pillar, forme: p.forme ?? null, langue: p.langue ?? null, consigne: p.copyDirections,
});

export function promptRelecture(e: EntreeRelecture): string {
  const etape = e.campagne.etape;
  const metricool = e.metricool === "ok" ? "" : "\nLes chiffres Metricool (enregistrements, partages, vues) ne sont pas disponibles cette fois : juge sur les conversations et les commentaires.";
  return `Tu relis l'accueil des derniers posts avant d'écrire la semaine ${e.semaine} de la campagne « ${e.campagne.nom} ».

LE FIL (à ne pas casser)
- Objectif : ${e.campagne.objectif}
- Message central : ${e.campagne.messageCentral ?? "—"}
${etape ? `- Étape ${etape.numero} « ${etape.nom} » : ${etape.objectif}` : ""}
${e.campagne.messagesCles.length ? `- Messages clés : ${e.campagne.messagesCles.join(" ; ")}` : ""}

CE QU'ONT REÇU LES POSTS PUBLIÉS (4 dernières semaines, le plus utile d'abord)
${e.receptions.map((r) => `- ${r}`).join("\n")}${metricool}

LES PIÈCES PRÉVUES CETTE SEMAINE
${JSON.stringify(e.pieces.map((x) => vue(x.index, x.piece)), null, 2)}

PIÈCES PLUS TARDIVES QUI PEUVENT PRENDRE LEUR PLACE (même étape, même réseau)
${e.plusTard.length ? JSON.stringify(e.plusTard.map((x) => ({ pourLaPiece: x.pour, ...vue(x.index, x.piece) })), null, 2) : "aucune"}

COMMENT JUGER
- Ce qui compte d'abord : les conversations, les prospects et les personnes de la cible qui ont réagi. Ensuite, pour comprendre : les enregistrements et partages rapportés aux vues, et les commentaires. Jamais les vues seules.
- Peu de posts ou des écarts faibles : garde. Ne change que ce que la réception justifie clairement.
- Ne casse pas le fil pour courir après un chiffre : chaque pièce sert l'étape et le message central.

POUR CHAQUE PIÈCE, UNE DÉCISION
- "garder" : rien ne change.
- "adapter" : nouveau sujet (angle, 120 caractères au plus), format (parmi ceux déjà prévus sur le même réseau : ${e.formats.join(", ")} ; jamais une vidéo à la place d'un format sans tournage), consigne de rédaction (copyDirections) ou forme (parmi ${e.formes.join(", ") || "aucune"}). Le réseau, l'étape et la langue ne changent pas : sujet et consigne s'écrivent dans la langue de la pièce (champ "langue", sinon celle de la marque).
- "avancer" : une pièce plus tardive (son index dans "avancer") prend cette semaine ; celle-ci glisse à sa place.
- Pour "adapter" et "avancer", "pourquoi" : une phrase de 160 caractères au plus, qui cite le signal précis (quel post, quoi) et ce que la pièce apporte à l'objectif.

Réponds uniquement en JSON :
{"lecture":"2 ou 3 phrases : ce que la réception apprend, en français simple","pieces":[{"index":1,"decision":"garder"},{"index":2,"decision":"adapter","angle":"…","format":"…","copyDirections":"…","forme":"…","pourquoi":"…"},{"index":3,"decision":"avancer","avancer":7,"pourquoi":"…"}]}`;
}

const DECISIONS = new Set(["garder", "adapter", "avancer"]);
const chaine = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

export function lireRelecture(brut: string): ReponseRelecture | null {
  let o: any;
  try { o = extraireJson(brut); } catch { return null; }
  if (!o || typeof o !== "object" || !Array.isArray(o.pieces)) return null;
  const pieces: RetouchePiece[] = o.pieces.flatMap((p: any): RetouchePiece[] => {
    if (!p || typeof p.index !== "number" || !DECISIONS.has(p.decision)) return [];
    const r: RetouchePiece = { index: p.index, decision: p.decision };
    for (const k of ["angle", "format", "copyDirections", "forme", "pourquoi"] as const) {
      const v = chaine(p[k]);
      if (v) r[k] = v;
    }
    if (typeof p.avancer === "number") r.avancer = p.avancer;
    return [r];
  });
  return { lecture: chaine(o.lecture) ?? "", pieces };
}
