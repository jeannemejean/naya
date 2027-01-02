// Les messages de séquence d'un prospect, tels qu'on peut les montrer. PUR : les routes chargent.
import { aReecrirePourLangue } from "@shared/langue-prospect";
import { roleDeTouche } from "../sequence-message";
import { briefActionnable, briefPerime, lireBrief } from "./brief";
import { rejuger, resteARevoir } from "./qualite";

/**
 * Un texte généré sur un brief absent ou périmé, ou dans une autre langue que celle du prospect,
 * sera réécrit avant tout envoi (generateStepMessage) : il n'est pas montré.
 */
export function messagesAffichables(
  c: { lead: any; campaign: any; steps: any[] }, messageDe: (stepId: number) => any, maintenant: Date,
) {
  const brief = lireBrief(c.lead.prospectBrief);
  const briefValable = !!brief && (brief.edite || (briefActionnable(brief) && !briefPerime(brief, maintenant)));
  return c.steps.map((s, i) => {
    const role = roleDeTouche(c.steps, i);
    const brut: any = rejuger(messageDe(s.id), { role, canal: s.channel === "linkedin" ? "linkedin" : "email", entreprise: c.lead.company });
    const m: any = brut && (brut.edited || (briefValable && !aReecrirePourLangue(brut, c.lead, c.campaign))) ? brut : null;
    return {
      stepId: s.id as number, stepOrder: s.stepOrder as number, channel: s.channel as string, role,
      subject: (m?.subject ?? null) as string | null, body: (m?.body ?? null) as string | null, edited: !!m?.edited,
      qualite: (m ? (resteARevoir(m) ? "a_revoir" : "ok") : null) as "a_revoir" | "ok" | null, defauts: m?.defauts ?? [],
    };
  });
}
