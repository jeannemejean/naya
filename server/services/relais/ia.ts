/**
 * Chantier B : les consignes données à l'IA pour un relais (évaluer un post et poser la question ;
 * écrire le relais depuis la réponse orale) et la lecture de ses réponses. PUR.
 */
export const STORY_MAX = 120;
export const LINKEDIN_MAX = 1300;

export function promptEvaluation(post: { texte: string; forme: string | null; reseau: string }, contexte: string): string {
  return [
    "A company just published this post. Its founder may relay it on her personal LinkedIn, reshared with her own opinion on top.",
    `POST (${post.reseau}${post.forme ? `, form: ${post.forme}` : ""}):`,
    post.texte.slice(0, 3000),
    "",
    `ABOUT HER: ${contexte}`,
    "",
    "1. Score 0-10: how much HER personal opinion could make this post travel (it takes a stand, she can add tension, nuance or lived experience; plain approval scores low; purely informative or commercial posts score low).",
    "2. Write ONE question to ask her (tutoiement), answerable out loud in 30 seconds, precise about THIS post (name its idea).",
    "   Never a generic question: never \"what do you think\" / \"qu'en penses-tu\".",
    "3. One short reason saying why this post is worth relaying.",
    "",
    'Return ONLY: { "score": 7, "raison": "…", "question": "…" }',
  ].join("\n");
}

export function promptRelais(post: { texte: string }, question: string, reponse: string): string {
  return [
    "Write her LinkedIn reshare comment and 2-3 Instagram story texts from her spoken answer.",
    `THE COMPANY POST (shown below her comment, do not summarise it):\n${post.texte.slice(0, 2000)}`,
    `THE QUESTION SHE WAS ASKED: ${question}`,
    `HER SPOKEN ANSWER (transcribed):\n${reponse}`,
    "",
    "Rules:",
    "- Keep her own words: cut, reorder, tighten. Do not rewrite her into a brand voice.",
    "- First person, in the language of her answer, her personal voice (context above). Never corporate, no marketing jargon, no hollow phrases, no em dash.",
    `- LinkedIn comment: at most ${LINKEDIN_MAX} characters, a strong first line taken from what she said.`,
    `- Stories: 2 or 3 very short texts (max ${STORY_MAX} characters each) from her answer, to paste over the reshared post.`,
    "- Never invent facts, clients, figures or quotes she did not say.",
    "",
    'Return ONLY: { "linkedin": "…", "stories": ["…", "…"] }',
  ].join("\n");
}

function json(texte: string): any {
  const t = (texte ?? "").trim().replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/, "").trim();
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  try { return JSON.parse(a >= 0 && b > a ? t.slice(a, b + 1) : t); } catch { return null; }
}
const sansTiret = (s: string) => s.replace(/\s*—\s*/g, ", ").replace(/\s*–\s*/g, ", ");
const couper = (s: string, max: number) => (s.length <= max ? s : s.slice(0, max - 1).trimEnd() + "…");

export function lireEvaluation(texte: string): { score: number; raison: string | null; question: string } | null {
  const o = json(texte);
  const question = typeof o?.question === "string" ? o.question.trim() : "";
  const score = Number(o?.score);
  if (!question || !Number.isFinite(score)) return null;
  const raison = typeof o?.raison === "string" && o.raison.trim() ? o.raison.trim() : null;
  return { score: Math.max(0, Math.min(10, Math.round(score))), raison, question };
}

export function lireRelais(texte: string): { linkedin: string; stories: string[] } | null {
  const o = json(texte);
  const linkedin = typeof o?.linkedin === "string" ? sansTiret(o.linkedin.trim()) : "";
  if (!linkedin) return null;
  const stories = (Array.isArray(o?.stories) ? o.stories : [])
    .filter((x: unknown): x is string => typeof x === "string" && !!x.trim())
    .map((x: string) => couper(sansTiret(x.trim()), STORY_MAX)).slice(0, 3);
  return { linkedin: couper(linkedin, LINKEDIN_MAX), stories };
}
