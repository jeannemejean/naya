/**
 * Chantier D : les tics d'écriture d'IA que Jeanne ne veut jamais lire (PUR). Un premier passage
 * par règles ; l'article qui en contient est réécrit une fois, puis les restes sont signalés.
 */
export type Tic = { code: "triade" | "pas_mais" | "ce_nest_pas" | "questions" | "formule"; extrait: string };

const CE_NEST_PAS = /\b(ce n['’]est pas|ce n['’]était pas)\b[^.!?]{0,120}?[,;:—–-]\s*(c['’]est|c['’]était)\b[^.!?]*/gi;
// Le tic contrastif seulement (« pas seulement / pas que X, mais Y ») : une négation suivie d'un « mais » est du français normal.
const PAS_MAIS = /\bpas (?:seulement|uniquement|juste|que)\b[^.!?]{1,60}?,? mais\b[^.!?]*/gi;
const TRIADE = /\b([\p{L}'’-]{4,}), ([\p{L}'’-]{4,}) et ([\p{L}'’-]{4,})\b/gu;
const FORMULE = /^(En somme|Au final|En définitive|En conclusion|Finalement)\b.*$/gim;
const PUCE = /^\s*(?:[-*•]|\d+[.)])\s+\S/;

const court = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 160);

export function ticsIA(texte: string): Tic[] {
  const out: Tic[] = [];
  for (const m of texte.matchAll(CE_NEST_PAS)) out.push({ code: "ce_nest_pas", extrait: court(m[0]) });
  for (const m of texte.matchAll(PAS_MAIS)) out.push({ code: "pas_mais", extrait: court(m[0]) });

  // Listes à puces d'exactement trois éléments.
  const lignes = texte.split("\n");
  let groupe: string[] = [];
  const fermer = () => { if (groupe.length === 3) out.push({ code: "triade", extrait: court(groupe.join(" / ")) }); groupe = []; };
  for (const l of lignes) { if (PUCE.test(l)) groupe.push(l.trim()); else fermer(); }
  fermer();

  // « X, Y et Z » : deux passent (« mode, beauté et lifestyle »), trois font le tic.
  const triades = [...texte.matchAll(TRIADE)];
  if (triades.length >= 3) for (const m of triades) out.push({ code: "triade", extrait: court(m[0]) });

  // Deux questions de suite.
  const phrases = texte.split(/(?<=[.!?…])\s+/).map((p) => p.trim()).filter(Boolean);
  for (let i = 1; i < phrases.length; i++) {
    if (phrases[i - 1].endsWith("?") && phrases[i].endsWith("?")) { out.push({ code: "questions", extrait: court(`${phrases[i - 1]} ${phrases[i]}`) }); i++; }
  }
  for (const m of texte.matchAll(FORMULE)) out.push({ code: "formule", extrait: court(m[0]) });
  return out;
}
