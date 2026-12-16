// Le dossier du projet : ce qui vient de se passer, pour que l'équipe reparte de là au lieu de
// recommencer. PUR. Court exprès : il est relu à chaque plan et à chaque conversation.
import type { CleInformation } from "@shared/equipe";
import { INFORMATIONS, type Manque } from "./informations";

export interface Dossier {
  faites: { titre: string; le: string; resultat: string | null }[];
  bloquees: { titre: string; reports: number }[];
  refusees: { titre: string; raison: string }[];
  campagnes: { nom: string; objectif: string | null; fin: string | null }[];
  prospection: { enCours: number; attendent: { nom: string; etape: string }[] };
  publications: { parues: number; prevues: number };
  reponses: { cle: string; intitule: string; texte: string; le: string }[];
}

const MAX = { faites: 8, bloquees: 4, refusees: 5, campagnes: 3, attendent: 5, reponses: 14 };
const court = (t: string, n: number) => {
  const p = t.replace(/\s+/g, " ").trim();
  return p.length > n ? `${p.slice(0, n - 1).trimEnd()}…` : p;
};

/** Ce qu'elle a répondu : des faits, datés, qui priment sur les champs plus anciens. */
export function blocReponses(reponses: Dossier["reponses"]): string {
  if (!reponses.length) return "";
  return [
    "## Ce qu'elle t'a répondu (ses mots, datés : ça prime sur toute information plus ancienne)",
    ...reponses.slice(0, MAX.reponses).map((r) => `- ${r.intitule} (${r.le}) : ${court(r.texte, 320)}`),
    "Ne lui redemande jamais une de ces informations.",
  ].join("\n");
}

/** Ce qui vient de se passer sur le projet. Vide quand il ne s'est rien passé. */
export function blocDossier(d: Dossier): string {
  const l: string[] = [];
  if (d.faites.length) {
    l.push("Fait ces deux dernières semaines :");
    for (const f of d.faites.slice(0, MAX.faites)) l.push(`- ${court(f.titre, 110)} (${f.le})${f.resultat ? ` → ce que ça a donné : ${court(f.resultat, 260)}` : ""}`);
  }
  if (d.bloquees.length) {
    l.push("Repoussé encore et encore (la tâche est mal posée ou il manque quelque chose : change d'angle, ne la repropose pas telle quelle) :");
    for (const b of d.bloquees.slice(0, MAX.bloquees)) l.push(`- ${court(b.titre, 110)} (${b.reports} fois)`);
  }
  if (d.refusees.length) {
    l.push("Refusé par elle (ni la même, ni une variante) :");
    for (const r of d.refusees.slice(0, MAX.refusees)) l.push(`- ${court(r.titre, 110)}${r.raison ? ` : ${court(r.raison, 120)}` : ""}`);
  }
  if (d.campagnes.length) {
    l.push(`Campagnes en cours (leurs posts et leurs tâches sont déjà gérés) : ${d.campagnes.slice(0, MAX.campagnes).map((c) => `« ${court(c.nom, 60)} »${c.fin ? ` jusqu'au ${c.fin}` : ""}`).join(", ")}.`);
  }
  if (d.publications.parues || d.publications.prevues) {
    l.push(`Publications : ${d.publications.parues} parue${d.publications.parues > 1 ? "s" : ""} sur 14 jours, ${d.publications.prevues} à venir sur 14 jours.`);
  }
  if (d.prospection.enCours) l.push(`Prospection : ${d.prospection.enCours} contact${d.prospection.enCours > 1 ? "s" : ""} en cours.`);
  if (d.prospection.attendent.length) {
    l.push(`En discussion avec elle, à ne pas laisser refroidir : ${d.prospection.attendent.slice(0, MAX.attendent).map((a) => `${court(a.nom, 50)} (${a.etape})`).join(", ")}.`);
  }
  return l.length ? ["## Ce qui vient de se passer", ...l].join("\n") : "";
}

/** Tous ses projets en quelques lignes : quand aucun projet n'est ouvert, Naya voit quand même l'ensemble. */
export interface ProjetResume {
  nom: string; priorite: string | null; statut: string | null; note: string | null;
  objectifs: { titre: string; cible: string | null; actuel: string | null; echeance: string | null; urgence: string }[];
}
export function blocTousLesProjets(projets: ProjetResume[]): string {
  if (!projets.length) return "";
  const PRIORITE: Record<string, string> = { primary: "prioritaire", secondary: "secondaire", background: "en fond" };
  const STATUT: Record<string, string> = { paused: "en pause", incubating: "en gestation" };
  return [
    "## Tous ses projets (aucun n'est ouvert en particulier)",
    ...projets.slice(0, 10).flatMap((p) => [
      `- ${p.nom} (${[PRIORITE[p.priorite ?? ""], STATUT[p.statut ?? ""]].filter(Boolean).join(", ") || "actif"})${p.note ? ` : ${court(p.note, 180)}` : ""}`,
      ...p.objectifs.slice(0, 3).map((o) =>
        `  · objectif « ${court(o.titre, 100)} »${o.cible ? `, vise ${court(o.cible, 60)}` : ""}${o.actuel ? `, en est à ${court(o.actuel, 60)}` : ""}${o.echeance ? `, pour le ${o.echeance}` : ", sans date"} ${o.urgence}`),
    ]),
    "Quand elle parle sans nommer de projet, déduis lequel de ce qu'elle dit ; s'il y a un vrai doute, demande-le en une question.",
  ].join("\n");
}

/** Pour la conversation : ce qui manque, à demander seulement si ça change la réponse. */
export function blocManquesConversation(liste: Manque[]): string {
  if (!liste.length) return "";
  return [
    "## Ce que tu ne sais pas encore de ce projet",
    ...liste.slice(0, 4).map((m) => `- ${m.nom}${m.objectif ? ` « ${m.objectif} »` : ""}`),
    "Ne l'invente pas. Si ta réponse en dépend vraiment, pose UNE question courte, dis à quoi elle sert, et range ce qu'elle te répond. Sinon, réponds sans en parler.",
  ].join("\n");
}

/** Le nom lisible d'une clé de réponse (« objectif_actuel:o12 » → son intitulé). */
export const intituleDe = (type: string): string => INFORMATIONS[type.split(":")[0] as CleInformation]?.nom ?? "réponse";
