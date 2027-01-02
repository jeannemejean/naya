// « Rajouter » (demande de Jeanne, 2 janv. 2027) : quelqu'un de « Terminé » revient dans la campagne.
// Sa raison est facultative ; donnée, elle sert à écrire les messages. Rien ne part d'ici : la personne
// repasse par « Naya prépare » puis « À toi ». Accès injectés : testé sans base.
import { estLeadTest } from "@shared/mode-test";
import { RAISON_EXCLUSION } from "../campagne-public";
import { deciderBrief, lireBrief } from "./brief";
import type { DepsTri } from "./trier";

export interface DepsRajouter extends Pick<DepsTri, "maintenant" | "lead" | "contexte" | "enregistrer" | "relancer"> {
  campagne(userId: string, id: number): Promise<any>;
  desinscrit(userId: string, leadId: number): Promise<boolean>;
  envois(leadId: number, campagneId: number): Promise<{ stepOrder: number; canal: string; status: string; invitation: boolean }[]>;
  messages(leadId: number, campagneId: number): Promise<{ stepId: number; stepOrder: number; canal: string; edited: boolean }[]>;
  /** Sort de l'ancienne séquence, rouvre des étapes et oublie des textes, en une fois. */
  recommencer(userId: string, leadId: number, o: { campagneId: number; etapesARouvrir: number[]; messagesAOublier: number[] }): Promise<unknown>;
  synchroniser(userId: string, campagneId: number): Promise<unknown>;
}

export type RefusRajout = "introuvable" | "sans_campagne" | "desinscrit" | "deja_client" | "email_invalide" | "email_refusee" | "envoi_en_cours";
export type IssueRajout = { ok: true; etape: "prepare" | "a_toi" } | { ok: false; raison: RefusRajout };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function rajouter(userId: string, leadId: number, o: { raison?: string | null; email?: string | null }, deps: DepsRajouter): Promise<IssueRajout> {
  const refus = (raison: RefusRajout): IssueRajout => ({ ok: false, raison });
  const lead = await deps.lead(userId, leadId);
  if (!lead || lead.archivedAt || estLeadTest(lead)) return refus("introuvable");
  const campagne = lead.prospectionCampaignId ? await deps.campagne(userId, lead.prospectionCampaignId) : null;
  if (!campagne) return refus("sans_campagne");
  if (lead.stage === "signed") return refus("deja_client");
  const email = o.email?.trim().toLowerCase() || null;
  if (email && !EMAIL.test(email)) return refus("email_invalide");
  if (await deps.desinscrit(userId, leadId)) return refus("desinscrit");
  // L'adresse qui a refusé un message ne sert plus : une autre, ou LinkedIn seul.
  const refusee = lead.enrichedProfile?.adresseRefusee?.toLowerCase() ?? null;
  if (email && email === refusee) return refus("email_refusee");
  const perdue = !email && !!lead.email && lead.email.trim().toLowerCase() === refusee;
  if (perdue && !lead.linkedinUrl) return refus("email_refusee");

  const [envois, messages] = await Promise.all([deps.envois(leadId, campagne.id), deps.messages(leadId, campagne.id)]);
  if (envois.some((e) => e.status === "claimed")) return refus("envoi_en_cours");
  const raison = o.raison?.replace(/\s+/g, " ").trim().slice(0, 400) || null;
  const partis = envois.filter((e) => e.status === "sent");
  // L'invitation ne se renvoie pas ; les autres étapes repartent avec un texte neuf, jamais le même.
  const etapesARouvrir = envois.filter((e) => !(e.status === "sent" && e.invitation)).map((e) => e.stepOrder);
  const invitationsParties = new Set(partis.filter((e) => e.invitation).map((e) => e.stepOrder));
  const aReecrire = !!raison || partis.length > 0;
  const oublies = messages.filter((m) => !invitationsParties.has(m.stepOrder) && (etapesARouvrir.includes(m.stepOrder) || (aReecrire && !m.edited)));
  const restent = messages.filter((m) => !oublies.includes(m) && !invitationsParties.has(m.stepOrder));
  const prets = !aReecrire && restent.length > 0;

  await deps.recommencer(userId, leadId, { campagneId: campagne.id, etapesARouvrir, messagesAOublier: oublies.map((m) => m.stepId) });
  await deps.enregistrer(userId, leadId, {
    validatedAt: null,
    stage: prets ? "messages_ready" : "identified",
    ...(email ? { email } : perdue ? { email: null } : {}),
    ...(lead.exclusionRaison === RAISON_EXCLUSION.froid && !lead.linkedinConnectedAt ? { linkedinConnectedAt: deps.maintenant() } : {}),
    ...(raison ? { notes: [lead.notes?.trim(), raison].filter(Boolean).join("\n") } : {}),
    ...(prets ? {} : {
      linkedinMessage: null, emailMessage: null,
      prospectBrief: deciderBrief(
        lireBrief(lead.prospectBrief),
        raison ? { source: "note", fait: raison } : { source: "campagne", fait: await deps.contexte(userId, campagne, lead) },
        { raison: lead.qualificationRaison, proteger: !lead.enriched, maintenant: deps.maintenant() },
      ),
    }),
  });
  if (!prets) deps.relancer([leadId], campagne, userId);
  await deps.synchroniser(userId, campagne.id);
  return { ok: true, etape: prets ? "a_toi" : "prepare" };
}
