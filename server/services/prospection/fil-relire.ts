// « Relire » (spec 2027-01-02) : une personne à la fois, avec les messages qui l'atteindront. PUR :
// routes-prospection-fil.ts charge. Ce qui bloque vient de la même règle que « Programmer l'envoi ».
import type { MessageARelire, PersonneARelire, PersonneFil } from "@shared/fil-prospection";
import { lireBrief } from "./brief";
import { touchesARevoir } from "./edition-lead";
import { messagesAffichables } from "./messages-affichables";

export interface DonneesRelire {
  personnes: PersonneFil[];
  fiches: any[];
  campagne: any;
  etapes: any[];
  messages: { leadId: number; stepId: number; [champ: string]: any }[];
  /** Rangs des étapes déjà parties, par personne. */
  partis: Map<number, Set<number>>;
  maintenant: Date;
}

const CONDITIONS: Record<string, MessageARelire["condition"]> = { if_invite_accepted: "si_acceptee", if_invite_not_accepted: "si_non_acceptee" };

export function construireRelire(d: DonneesRelire): PersonneARelire[] {
  const fiches = new Map(d.fiches.map((f) => [f.id, f]));
  const textes = new Map(d.messages.map((m) => [`${m.leadId}:${m.stepId}`, m]));
  return d.personnes.flatMap((p): PersonneARelire[] => {
    const lead = fiches.get(p.id);
    if (!lead) return [];
    const partis = d.partis.get(p.id) ?? new Set<number>();
    const messageDe = (stepId: number) => textes.get(`${p.id}:${stepId}`);
    const bloquants = new Map(touchesARevoir({ lead, campaign: d.campagne, steps: d.etapes, messageDe, partis }).map((t) => [t.stepId, t.defauts]));
    const acceptee = !!lead.linkedinConnectedAt;

    const messages: MessageARelire[] = [];
    for (const [i, m] of messagesAffichables({ lead, campaign: d.campagne, steps: d.etapes }, messageDe, d.maintenant).entries()) {
      const etape = d.etapes[i], canal = m.channel === "linkedin" ? "linkedin" as const : "email" as const;
      if (partis.has(m.stepOrder) || !(canal === "linkedin" ? p.linkedin : p.email)) continue;
      const condition = CONDITIONS[etape.condition] ?? null;
      if (acceptee ? condition === "si_non_acceptee" : !p.linkedin && condition === "si_acceptee") continue;
      const c = m.defauts.find((x: any) => x?.code === "duree_corrigee" && x.avant && x.apres);
      messages.push({
        stepId: m.stepId, canal, invitation: canal === "linkedin" && m.role === "invitation" && !acceptee, sujet: m.subject, texte: m.body ?? "",
        ecrit: m.body != null, apresJours: messages.length ? etape.delayDays ?? 0 : null, condition: acceptee || !p.linkedin ? null : condition,
        defauts: m.body == null ? [] : bloquants.get(m.stepId) ?? [], correction: c ? { avant: c.avant, apres: c.apres } : null,
      });
    }
    const brief = lireBrief(lead.prospectBrief), fait = brief?.declencheur;
    return [{
      id: p.id, nom: p.nom, poste: p.poste, entreprise: p.entreprise, email: p.email, emailCherche: p.emailCherche, linkedin: p.linkedin, reprise: !!p.le, valide: p.valide, raison: p.raison,
      pourquoi: fait?.source === "campagne" ? null : brief?.raison || fait?.fait || null, messages,
    }];
  });
}
