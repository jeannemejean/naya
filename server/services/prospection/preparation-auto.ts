// Préparation automatique (demande de Jeanne, 15 déc.) : dès qu'un prospect arrive dans une
// campagne (recherche automatique, ajout à la main, Claude, Lead Finder), Naya le prépare
// (audit, brief) et écrit TOUS les messages de sa séquence. L'utilisatrice n'a plus qu'à valider.
// Rien ne part : la validation reste obligatoire avant tout envoi.
//
// Garde-fous : la limite LinkedIn de la semaine (LINKEDIN_WEEKLY_LIMIT) n'est jamais dépassée,
// ceux qui dépassent attendent la semaine suivante ; un prospect dont la préparation a échoué
// n'est réessayé qu'après 24 h, une rédaction ratée après une heure ; jamais deux préparations en même temps sur une campagne ;
// accès actif et budget IA du mois vérifiés (mêmes règles que les actions à la main).
import { storage } from "../../storage";
import { enrichProspects } from "../prospection-pipeline";
import {
  hasProspectionEnrichment, getLinkedInRequestsThisWeek, LinkedInWeeklyLimitError, ProspectionAccessError,
} from "../prospection-access";
import { LINKEDIN_WEEKLY_LIMIT } from "../prospection-config";
import { gardeDepense } from "../routines/garde";
import { messageHorsLangue } from "@shared/language";
import { langueDuProspect } from "@shared/langue-prospect";
import { salonsDeRetenue } from "../salons/retenue-deps";
import { corrigerDurees } from "./durees";
import { chercherEmailPourLead, emailFinderActif, noterAdresseIntrouvable } from "../email-finder";
import { ecrireSequence } from "./ecrire-sequence";
import { briefActionnable, briefPerime, lireBrief } from "./brief";
import { etapeApresEnrichissement } from "../prospection-validation";
import { synchroniserValidationsProspection } from "../prospection-verification";
import { estLeadTest } from "@shared/mode-test";
import type { EtatEnrichissement } from "../routines/sourcing-resume";
import { arretDemande, passage } from "../../arret-propre";
import { MAX_TROP_PROCHE_CONSECUTIFS } from "../sequence-distinct";

const DELAI_REESSAI_MS = 24 * 3600_000;
/** Rédaction ratée (IA indisponible) : nouvel essai après une heure, sans nouvelle collecte. */
const DELAI_REPRISE_MS = 3600_000;
/** Au-delà, un prospect enrichi sans message n'est plus un incident : on ne dépense pas pour lui. */
const FENETRE_REPRISE_MS = 7 * 24 * 3600_000;
export const INTERVALLE_PREPARATION_MS = 5 * 60_000;

/** Dernier essai de préparation par prospect (mémoire du processus). */
const essais = new Map<number, number>();
/** Prospects à valider dont la séquence a déjà été complétée depuis le démarrage. */
const completes = new Set<number>();
/** Dernière écriture de séquence essayée par prospect. */
const ecritures = new Map<number, number>();
/** Essais où un message restait trop proche d'un précédent (il n'est alors pas gardé). */
const tropProches = new Map<number, number>();
/** Recherches d'adresse en panne : combien, et la dernière. */
const pannesAdresse = new Map<number, { n: number; le: number }>();
/** Personnes dont les messages ont été relus à la recherche d'une durée à dater. */
const dates = new Set<number>();
const enCours = new Set<number>();

export function _reinitialiser() {
  essais.clear(); completes.clear(); ecritures.clear(); tropProches.clear(); pannesAdresse.clear(); dates.clear(); enCours.clear();
}

/** Jeanne vient de garder ou de rajouter ces personnes : leurs messages s'écrivent au prochain passage, sans délai. */
export function relancerEcriture(leadIds: number[]): void {
  for (const id of leadIds) { completes.delete(id); ecritures.delete(id); tropProches.delete(id); essais.delete(id); dates.delete(id); }
}

type LeadMin = {
  id: number; stage?: string | null; enriched?: boolean | null; archivedAt?: Date | null;
  tags?: string[] | null; linkedinUrl?: string | null; validatedAt?: Date | null;
};

/** Les prospects à préparer maintenant, dans la limite LinkedIn restante. PUR. */
export function choisirAPreparer(
  leads: LeadMin[], placesLinkedIn: number, maintenant: Date, derniersEssais: Map<number, number>,
): { ids: number[]; enAttenteLimite: number } {
  const neufs = leads.filter((l) => (l.stage === "identified" || !l.stage) && !l.enriched && !l.archivedAt && !estLeadTest(l)
    && !(maintenant.getTime() - (derniersEssais.get(l.id) ?? -Infinity) < DELAI_REESSAI_MS));
  // Limite atteinte : l'enrichissement refuse tout, même un prospect sans LinkedIn.
  if (placesLinkedIn <= 0) return { ids: [], enAttenteLimite: neufs.length };
  const ids: number[] = [];
  let places = placesLinkedIn, enAttenteLimite = 0;
  for (const l of neufs) {
    if (l.linkedinUrl) {
      if (places <= 0) { enAttenteLimite++; continue; }
      places--;
    }
    ids.push(l.id);
  }
  return { ids, enAttenteLimite };
}

/**
 * Préparé sans aucun message parce que l'IA a échoué (rédaction, ou brief jamais écrit). Un brief
 * sans déclencheur n'en fait pas partie : c'est à l'utilisatrice de le compléter. PUR.
 */
export function redactionARefaire(l: any, maintenant: Date): boolean {
  if ((l.stage && l.stage !== "identified") || !l.enriched || l.linkedinMessage || l.emailMessage) return false;
  const brief = lireBrief(l.prospectBrief);
  // Gardée ou rajoutée par Jeanne : sa décision rouvre la fenêtre, même si le profil est lu depuis longtemps.
  const decidee = ["note", "campagne"].includes(brief?.declencheur?.source ?? "") ? Date.parse(brief!.genereLe) || 0 : 0;
  const depuis = Math.max(decidee, l.enrichedAt ? new Date(l.enrichedAt).getTime() : 0);
  if (!depuis || maintenant.getTime() - depuis > FENETRE_REPRISE_MS) return false;
  return !brief || briefActionnable(brief);
}

/** Une recherche dure jusqu'à une minute : quelques-unes à la fois, le reste au passage suivant. */
export const ADRESSES_PAR_PASSAGE = 12;
const ADRESSES_EN_MEME_TEMPS = 4;
const PANNES_MAX = 3;

/**
 * L'adresse e-mail fait partie de la préparation (demande de Jeanne, 2 janv. 2027) : une seule
 * recherche par personne lue, avant qu'elle arrive dans « À toi ». Une personne déjà validée est
 * laissée tranquille : son envoi est décidé avec ce qu'on savait d'elle.
 */
export async function rechercherAdresses(userId: string, leads: any[], maintenant: Date): Promise<void> {
  if (!emailFinderActif(userId)) return;
  const file = leads.filter((l) => {
    if (l.email || l.validatedAt || l.archivedAt || estLeadTest(l) || l.enrichedProfile?.rechercheEmail) return false;
    if (l.stage !== "messages_ready" && !(l.enriched && (!l.stage || l.stage === "identified"))) return false;
    const panne = pannesAdresse.get(l.id);
    return !panne || maintenant.getTime() - panne.le >= DELAI_REPRISE_MS;
  }).slice(0, ADRESSES_PAR_PASSAGE);

  const chercher = async (l: any) => {
    let message: string;
    try {
      const r = await chercherEmailPourLead(userId, l.id, { auto: true });
      if (r.statut === "trouve") l.email = r.email;
      if (r.statut !== "erreur") return void pannesAdresse.delete(l.id);
      message = r.message;
    } catch (e: any) {
      message = e?.message ?? String(e);
    }
    const n = (pannesAdresse.get(l.id)?.n ?? 0) + 1;
    pannesAdresse.set(l.id, { n, le: maintenant.getTime() });
    console.warn(`[prospection/preparation] adresse du prospect ${l.id}, essai ${n} : ${message}`);
    if (n >= PANNES_MAX) await noterAdresseIntrouvable(userId, l.id, "panne").catch((e: any) => console.error("[prospection/preparation] adresse :", e?.message));
  };
  await Promise.all(Array.from({ length: ADRESSES_EN_MEME_TEMPS }, async () => {
    for (let l = file.shift(); l && !arretDemande(); l = file.shift()) await chercher(l);
  }));
}

/**
 * « Who's Next is three weeks away », écrit le 26 décembre et lu le 4 janvier : la date remplace la
 * durée, et Relire le dit. Ni les textes écrits à la main, ni ceux qu'elle a déjà validés.
 */
export async function daterLesMessages(userId: string, campaign: any, leads: any[]): Promise<void> {
  const aLire = leads.filter((l) => l.stage === "messages_ready" && !l.validatedAt && !l.archivedAt && !estLeadTest(l) && !dates.has(l.id));
  if (!aLire.length) return;
  const salons = (await salonsDeRetenue(userId)).filter((s) => s.statut !== "annule" && s.statut !== "ecarte");
  if (!salons.length) return;
  const parId = new Map(aLire.map((l) => [l.id, l]));
  const messages = await storage.getMessagesEcrits([...parId.keys()]);
  for (const id of parId.keys()) dates.add(id);
  for (const m of messages) {
    const lead = parId.get(m.leadId);
    if (!lead || m.edited || !m.generatedAt) continue;
    const langue = langueDuProspect(lead, campaign).langue ?? (messageHorsLangue(m.body, "fr") ? "en" : "fr");
    const c = corrigerDurees(m.body, { ecritLe: new Date(m.generatedAt), salons, langue });
    if (!c) continue;
    // Les recherches d'adresse durent des minutes : validée entre-temps, son message ne bouge plus.
    const actuel = (await storage.getLead(m.leadId, userId)) ?? lead;
    if (actuel.validatedAt || actuel.stage !== "messages_ready") continue;
    const autres = (Array.isArray(m.defauts) ? m.defauts : []).filter((d: any) => d?.code !== "duree_relative" && d?.code !== "duree_corrigee");
    await storage.upsertLeadStepMessage({
      leadId: m.leadId, stepId: m.stepId, subject: m.subject, body: c.texte, edited: false, qualite: m.qualite,
      defauts: [...autres, { code: "duree_corrigee", raison: `« ${c.avant} » serait faux le jour de l'envoi : remplacé par « ${c.apres} ».`, avant: c.avant, apres: c.apres }],
    } as any);
    // La fiche garde une copie des premiers messages.
    const copie = (["linkedinMessage", "emailMessage"] as const).filter((champ) => lead[champ]?.trim() === m.body.trim());
    if (copie.length) await storage.updateLead(m.leadId, userId, Object.fromEntries(copie.map((champ) => [champ, c.texte])) as any);
  }
}

export interface BilanPreparationCampagne { prepares: number; etat: EtatEnrichissement; enAttenteLimite: number }

/** Prépare les nouveaux prospects d'une campagne, puis écrit toute la séquence des prospects à valider. */
export async function preparerCampagne(userId: string, campaign: any, maintenant = new Date()): Promise<BilanPreparationCampagne> {
  const rien: BilanPreparationCampagne = { prepares: 0, etat: "ok", enAttenteLimite: 0 };
  if (enCours.has(campaign.id)) return rien;
  enCours.add(campaign.id);
  try {
    if (!(await hasProspectionEnrichment(userId))) return { ...rien, etat: "plan" };
    let leads: any[] = await storage.getLeadsByCampaign(campaign.id, userId);
    const places = LINKEDIN_WEEKLY_LIMIT - (await getLinkedInRequestsThisWeek(userId, maintenant));
    const { ids, enAttenteLimite } = choisirAPreparer(leads, places, maintenant, essais);
    let prepares = 0;
    let etat: EtatEnrichissement = enAttenteLimite > 0 ? "limite" : "ok";
    if (ids.length > 0) {
      for (const id of ids) essais.set(id, maintenant.getTime());
      try {
        prepares = (await enrichProspects(userId, campaign, ids)).enriched;
      } catch (e: any) {
        if (e instanceof LinkedInWeeklyLimitError) etat = "limite";
        else if (e instanceof ProspectionAccessError) etat = "plan";
        else {
          etat = "erreur";
          console.error(`[prospection/preparation] campagne ${campaign.id} :`, e?.message);
        }
      }
      leads = await storage.getLeadsByCampaign(campaign.id, userId);
    }

    await rechercherAdresses(userId, leads, maintenant);
    await daterLesMessages(userId, campaign, leads).catch((e: any) => console.error("[prospection/preparation] dates des messages :", e?.message));

    // Tous les messages écrits avant de valider : l'enrichissement n'écrit que les premières touches.
    // Une rédaction ratée est reprise ici : sans cela, le prospect restait « préparé » sans message.
    let repris = 0;
    for (const l of leads) {
      const aRefaire = redactionARefaire(l, maintenant);
      // Un fait trop vieux depuis l'écriture : les messages sont à refaire, même complets.
      const brief = lireBrief(l.prospectBrief);
      const faits = completes.has(l.id) && (!!brief?.edite || !briefPerime(brief, maintenant));
      if ((l.stage !== "messages_ready" && !aRefaire) || l.validatedAt || l.archivedAt || estLeadTest(l) || faits) continue;
      if (maintenant.getTime() - (ecritures.get(l.id) ?? -Infinity) < DELAI_REPRISE_MS) continue;
      ecritures.set(l.id, maintenant.getTime());
      try {
        const { steps, etapes } = await ecrireSequence(userId, campaign, l, false);
        if (!etapes.some((e) => e.erreur)) {
          // Un message trop proche n'est pas gardé : la séquence n'est pas complète. Il est réécrit
          // une heure après, trois essais au plus (pas de dépense en boucle).
          const n = etapes.some((e) => e.tropProche) ? (tropProches.get(l.id) ?? 0) + 1 : 0;
          tropProches.set(l.id, n);
          if (n === 0 || n >= MAX_TROP_PROCHE_CONSECUTIFS) completes.add(l.id);
          if (n >= MAX_TROP_PROCHE_CONSECUTIFS) {
            console.warn(`[prospection/preparation] prospect ${l.id} : un message reste trop proche d'un précédent après ${n} essais, à écrire à la main`);
          }
        }
        if (!aRefaire) continue;
        const premier = (canal: string) => etapes[steps.findIndex((s) => s.channel === canal)]?.body ?? null;
        const linkedinMessage = premier("linkedin"), emailMessage = premier("email");
        if (!linkedinMessage && !emailMessage) continue;
        await storage.updateLead(l.id, userId, {
          linkedinMessage, emailMessage, stage: etapeApresEnrichissement(l.stage, true), validatedAt: null,
          ...(linkedinMessage ? { message1: linkedinMessage } : {}), ...(emailMessage ? { message2: emailMessage } : {}),
        } as any);
        repris++;
      } catch (e: any) {
        console.error(`[prospection/preparation] séquence du prospect ${l.id} :`, e?.message);
      }
    }
    if (repris > 0) {
      await synchroniserValidationsProspection(userId, undefined, { campaignId: campaign.id }).catch((e: any) =>
        console.error("[prospection/preparation] synchro tâche de validation :", e?.message));
    }
    return { prepares, etat, enAttenteLimite };
  } finally {
    enCours.delete(campaign.id);
  }
}

/** Un passage : toutes les campagnes actives ou en pause, compte par compte. */
export async function passagePreparation(maintenant = new Date()): Promise<void> {
  const campagnes: any[] = await storage.getAllProspectionCampaignsEnCours();
  const refus = new Map<string, boolean>();
  for (const c of campagnes) {
    if (arretDemande()) return; // le prochain passage reprend les campagnes restantes
    if (!refus.has(c.userId)) refus.set(c.userId, !!(await gardeDepense(c.userId)));
    if (refus.get(c.userId)) continue;
    try {
      await preparerCampagne(c.userId, c, maintenant);
    } catch (e: any) {
      console.error(`[prospection/preparation] campagne ${c.id} :`, e?.message);
    }
  }
}

let passageEnCours = false;
export function schedulePreparationProspects(): void {
  console.log("[prospection/preparation] Worker démarré (toutes les 5 min) : prépare les prospects dès leur arrivée");
  setInterval(passage("prospection/preparation", async () => {
    if (passageEnCours) return;
    passageEnCours = true;
    try { await passagePreparation(); } finally { passageEnCours = false; }
  }), INTERVALLE_PREPARATION_MS);
}
