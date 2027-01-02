// « À trier » (spec 2027-01-02) : Naya a lu la personne sans trouver de raison précise de lui écrire.
// Elle propose qui garder et qui écarter ; Jeanne valide une fois. Accès injectés : testé sans base.
import type { AvisTri } from "@shared/fil-prospection";
import { joursEntre, phraseJours } from "@shared/salons";
import { deciderBrief, lireBrief } from "./brief";

/** L'avis de Naya. Un doute penche vers « garder » : écarter est à Jeanne de le décider. PUR. */
export function propositionDeTri(p: { verdict: string | null; confiance: string | null; marque: string | null; salon: boolean }): AvisTri {
  if (p.verdict === "ecarte") return "ecarter";
  if (p.verdict !== "attention_particuliere") return "garder";
  // Campagne de salon : sans marque connue, il n'y a pas de stand à aller voir.
  return p.confiance === "basse" || (p.salon && !p.marque) ? "ecarter" : "garder";
}

const phrase = (t: string) => (/[.!?…]$/.test(t) ? t : `${t}.`);

/** Ce qu'une campagne dit d'elle-même, quand elle sert de raison d'écrire. Jamais son nom, interne. PUR. */
export function contexteDeCampagne(
  c: { name?: string | null; campaignBrief?: string | null; offer?: string | null },
  salons: { nom: string; jours: string[]; debut: string; fin: string }[], langue: "fr" | "en",
): string {
  const sujet = (c.campaignBrief?.trim() || c.offer?.trim() || (langue === "en" ? "An idea made for their brand" : "Une idée pensée pour sa marque")).replace(/\s+/g, " ").slice(0, 280);
  const dates = salons.map((s) => `${s.nom}${langue === "en" ? ":" : " :"} ${phraseJours(s.jours.length ? s.jours : joursEntre(s.debut, s.fin), langue)}.`);
  return [phrase(sujet), ...dates].join(" ").slice(0, 400);
}

export interface DepsTri {
  maintenant(): Date;
  lead(userId: string, id: number): Promise<any>;
  contexte(userId: string, campagne: any, lead: any): Promise<string>;
  enregistrer(userId: string, leadId: number, patch: Record<string, unknown>): Promise<unknown>;
  ecarter(userId: string, leadId: number): Promise<unknown>;
  /** Fait écrire leurs messages maintenant, sans attendre le prochain passage. */
  relancer(leadIds: number[], campagne: any, userId: string): void;
}

const ATTEND = new Set(["identified", "messages_ready"]);

export async function validerTri(
  userId: string, campagne: any, choix: { garder: number[]; ecarter: number[] }, deps: DepsTri,
): Promise<{ gardes: number[]; ecartes: number[] }> {
  const bilan = { gardes: [] as number[], ecartes: [] as number[] };
  const garder = new Set(choix.garder);
  const lire = async (id: number) => {
    const l = await deps.lead(userId, id);
    return l && l.prospectionCampaignId === campagne.id && !l.archivedAt && ATTEND.has(l.stage ?? "identified") ? l : null;
  };
  for (const id of new Set(choix.ecarter)) {
    if (garder.has(id) || !(await lire(id))) continue;
    await deps.ecarter(userId, id);
    bilan.ecartes.push(id);
  }
  for (const id of garder) {
    const l = await lire(id);
    if (!l) continue;
    await deps.enregistrer(userId, id, {
      prospectBrief: deciderBrief(lireBrief(l.prospectBrief), { source: "campagne", fait: await deps.contexte(userId, campagne, l) }, {
        raison: l.qualificationRaison, proteger: !l.enriched, maintenant: deps.maintenant(),
      }),
      linkedinMessage: null, emailMessage: null, validatedAt: null, stage: "identified",
    });
    bilan.gardes.push(id);
  }
  if (bilan.gardes.length) deps.relancer(bilan.gardes, campagne, userId);
  return bilan;
}
