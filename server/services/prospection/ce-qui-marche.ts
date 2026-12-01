/**
 * Ce qui marche chez ce client (1er déc. 2026). Naya apprenait déjà des corrections de
 * l'utilisatrice ; elle apprend ici des RÉPONSES des prospects.
 *  - À l'envoi, l'accroche du message est notée (source du déclencheur, son âge, type de
 *    proposition, rôle de la touche) sur la ligne `outreach_messages`.
 *  - À la réponse, sa tonalité (positive, neutre, negative) est classée.
 *  - Le bilan, par projet, compare les accroches. Il n'entre dans la consigne de rédaction
 *    qu'au-delà de MIN_ENVOIS envois, groupes d'au moins MIN_GROUPE, et toujours comme une
 *    tendance : il oriente le choix de l'angle, il n'autorise jamais à inventer un déclencheur.
 */
import { callClaudeWithContext, CLAUDE_MODELS } from "../claude";
import { dateDuDeclencheur, type BriefProspect } from "./brief";

export interface Accroche { source: string | null; ageJours: number | null; proposition: string | null; role: string | null }
export type Tonalite = "positive" | "neutre" | "negative";

export const MIN_ENVOIS = 20;
export const MIN_GROUPE = 5;
const JOUR_MS = 86_400_000;

/** PURE : l'accroche d'un message au moment où il part. */
export function accrocheDuBrief(brief: BriefProspect | null | undefined, role: string | null, now: Date): Accroche {
  const d = brief?.declencheur ?? null;
  const date = d ? dateDuDeclencheur(d.date, now) : null;
  return {
    source: d?.source ?? null,
    ageJours: date ? Math.max(0, Math.round((now.getTime() - date.getTime()) / JOUR_MS)) : null,
    proposition: brief?.proposition?.type ?? null,
    role: role ?? null,
  };
}

/** PURE : le mot rendu par le classement → tonalité, ou null si illisible. */
export function lireTonalite(raw: string | null | undefined): Tonalite | null {
  const s = (raw ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/\bpositi/.test(s)) return "positive";
  if (/\bnegati/.test(s)) return "negative";
  if (/\bneutre|\bneutral/.test(s)) return "neutre";
  return null;
}

/** Classe la réponse d'un prospect. Au mieux : null si l'IA est indisponible. */
export async function classerTonalite(args: { userId: string; projectId: number | null; texte: string }): Promise<Tonalite | null> {
  const texte = args.texte.trim().slice(0, 2000);
  if (!texte) return null;
  const prompt = [
    "Voici la réponse d'un prospect à un message de prospection. Classe-la en UN mot :",
    "- positive : intérêt, question sur l'offre, accepte d'échanger ou de recevoir quelque chose ;",
    "- neutre : pas maintenant, renvoie vers quelqu'un d'autre, remerciement sans suite claire ;",
    "- negative : refus, pas intéressé, demande de ne plus écrire.",
    "Réponds uniquement par positive, neutre ou negative.",
    "", "RÉPONSE :", texte,
  ].join("\n");
  try {
    const raw = await callClaudeWithContext({
      userId: args.userId, projectId: args.projectId, userMessage: prompt,
      model: CLAUDE_MODELS.fast, max_tokens: 5, temperature: 0, destinataire: "tiers",
    });
    return lireTonalite(raw);
  } catch (e: any) {
    console.warn("[prospection/ce-qui-marche] classement indisponible :", e?.message);
    return null;
  }
}

export interface Groupe { cle: string; envoyes: number; reponses: number; positives: number }
export interface Bilan { total: number; parSource: Groupe[]; parProposition: Groupe[]; parFraicheur: Groupe[] }
export interface LigneEnvoi { accroche: Accroche | null; responseReceived: boolean | null; reponseTonalite: string | null }

function fraicheur(age: number | null): string {
  if (age == null) return "inconnue";
  return age < 14 ? "moins_14j" : age <= 60 ? "14_60j" : "plus_60j";
}

/** PURE : bilan des envois dont l'accroche est connue. */
export function bilanAccroches(rows: LigneEnvoi[]): Bilan {
  const maps = { parSource: new Map<string, Groupe>(), parProposition: new Map<string, Groupe>(), parFraicheur: new Map<string, Groupe>() };
  let total = 0;
  const ajouter = (m: Map<string, Groupe>, cle: string, r: LigneEnvoi) => {
    const g = m.get(cle) ?? { cle, envoyes: 0, reponses: 0, positives: 0 };
    g.envoyes++;
    if (r.responseReceived) g.reponses++;
    if (r.reponseTonalite === "positive") g.positives++;
    m.set(cle, g);
  };
  for (const r of rows) {
    if (!r.accroche) continue;
    total++;
    ajouter(maps.parSource, r.accroche.source ?? "inconnue", r);
    ajouter(maps.parProposition, r.accroche.proposition ?? "inconnue", r);
    ajouter(maps.parFraicheur, fraicheur(r.accroche.ageJours), r);
  }
  const trier = (m: Map<string, Groupe>) => [...m.values()].sort((a, b) => b.envoyes - a.envoyes);
  return { total, parSource: trier(maps.parSource), parProposition: trier(maps.parProposition), parFraicheur: trier(maps.parFraicheur) };
}

const LIBELLES: Record<string, string> = {
  actualite: "actualité de la marque", post: "post récent", profil: "profil", observation: "observation de leur compte",
  site: "leur site", note: "note de l'utilisatrice",
  preuve: "un projet déjà réalisé", idee: "une idée pour eux", echange: "un simple échange",
  moins_14j: "fait de moins de 14 jours", "14_60j": "fait de 14 à 60 jours", plus_60j: "fait de plus de 60 jours",
};

function ligneDimension(titre: string, groupes: Groupe[]): string | null {
  const g = groupes.filter((x) => x.cle !== "inconnue" && x.envoyes >= MIN_GROUPE && LIBELLES[x.cle]);
  if (g.length < 2) return null;
  const taux = (x: Groupe) => x.positives / x.envoyes;
  const tries = [...g].sort((a, b) => taux(b) - taux(a));
  return `- ${titre} : ${tries.map((x) => `${LIBELLES[x.cle]} : ${x.positives} sur ${x.envoyes}`).join(" ; ")}.`;
}

/** PURE : consigne de rédaction tirée du bilan, ou "" si les données sont trop maigres. */
export function blocCeQuiMarche(b: Bilan): string {
  if (b.total < MIN_ENVOIS) return "";
  const lignes = [
    ligneDimension("Accroche", b.parSource),
    ligneDimension("Proposition", b.parProposition),
    ligneDimension("Fraîcheur du fait", b.parFraicheur),
  ].filter(Boolean) as string[];
  if (!lignes.length) return "";
  return [
    `CE QUI OBTIENT DES RÉPONSES POSITIVES CHEZ CE CLIENT (sur ${b.total} messages envoyés ; une tendance, pas une loi) :`,
    ...lignes,
    "Quand le brief offre le choix, privilégie l'angle qui obtient le plus de réponses positives. N'invente jamais un déclencheur ni une proposition pour autant.",
  ].join("\n");
}
