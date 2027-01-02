// Les accès réels du fil : lectures (fil-vue.ts) et écritures de programmer.ts, trier.ts et rajouter.ts.
// Aucune règle ici : elles sont dans ces fichiers, testées sans base.
import { and, eq, gt, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { campaignSequenceSteps, leadSequenceState, leadStepMessages, outreachMessages, outreachStepSends, prospectionSalves, salons } from "@shared/schema";
import { langueDuProspect } from "@shared/langue-prospect";
import { dernierJour } from "@shared/salons";
import type { DepartFil, VueFil } from "@shared/fil-prospection";
import { db } from "../../db";
import { storage } from "../../storage";
import { requetesDuFil } from "../../lectures-prospects";
import { fuseauUtilisatrice } from "../../utils/timezone";
import { emailFinderActif } from "../email-finder";
import { salonsActifsPour } from "../fil/interrupteur";
import { hhmmToMin, localNow } from "../prospection-sender";
import { RAISON_VALIDATION_MANQUANTE } from "../prospection-validation";
import { aujourdhuiParis, synchroniserValidationsProspection } from "../prospection-verification";
import { gardeDepense } from "../routines/garde";
import { estRaisonSalon } from "../salons/retenue";
import { lireGarde } from "../sequence-distinct";
import { roleDeTouche } from "../sequence-message";
import { cloreProspect } from "../suites/clore";
import { creneauxLibres, rythmeDe } from "./creneaux";
import { accepterMessagesARevoir, messagesARevoir, tracerValidation } from "./edition-lead";
import { construireFil } from "./fil-vue";
import { preparerCampagne, relancerEcriture } from "./preparation-auto";
import { sortieDeSequence, type DepsProgrammer } from "./programmer";
import type { DepsRajouter } from "./rajouter";
import { contexteDeCampagne, type DepsTri } from "./trier";

/** Les salons qu'une campagne annonce, encore à venir. */
async function salonsAVenir(userId: string) {
  if (!salonsActifsPour(userId)) return [];
  const aujourdhui = aujourdhuiParis();
  const lignes = await db.select({ nom: salons.nom, debut: salons.debut, fin: salons.fin, jours: salons.jours, campagnes: salons.campagnes })
    .from(salons).where(and(eq(salons.userId, userId), inArray(salons.statut, ["suivi", "propose"])));
  return lignes.filter((s) => dernierJour(s) >= aujourdhui);
}

export async function lireFil(userId: string, campagnes: { id: number }[], campagneId?: number): Promise<VueFil> {
  const q = requetesDuFil(userId, campagneId);
  const [lignes, etapes, messages, sequences, touches, envois, aTraiter, aVenir] = await Promise.all([
    q.lignes, q.etapes, q.messages, q.sequences, q.touches, q.envois, q.aTraiter, salonsAVenir(userId),
  ]);
  const deSalon = new Set(aVenir.flatMap((s) => s.campagnes.map((c) => c.id)));
  return construireFil({
    maintenant: new Date(), rechercheOuverte: emailFinderActif(userId),
    campagnes: campagnes.map((c) => ({ id: c.id, salon: deSalon.has(c.id) })),
    lignes, etapes, messages, sequences, envois, aTraiter: aTraiter.map((c) => c.leadId),
    touches: touches.map((t) => ({ leadId: t.leadId, canal: t.platform === "linkedin" ? "linkedin" as const : "email" as const })),
  });
}

/** La synchro relit tout le compte : elle suit son cours, l'écran n'attend pas. */
const synchroniser = async (userId: string, campaignId: number) => {
  synchroniserValidationsProspection(userId, undefined, { campaignId })
    .catch((e: any) => console.error("[fil] synchro tâche de validation :", e?.message ?? e));
};

const JOUR_MS = 86_400_000;

export const depsProgrammer: DepsProgrammer = {
  maintenant: () => new Date(),
  // Mêmes heures et mêmes jours que le robot d'envoi.
  async horaires(userId) {
    const prefs = await storage.getUserPreferences(userId);
    const { nowMin, dayAbbr } = localNow(fuseauUtilisatrice(prefs?.timezone));
    return {
      nowMin, jour: dayAbbr, debutMin: hhmmToMin(prefs?.workDayStart, 9 * 60), finMin: hhmmToMin(prefs?.workDayEnd, 18 * 60),
      joursOuvres: new Set((prefs?.workDays || "mon,tue,wed,thu,fri").split(",").map((d) => d.trim().toLowerCase())),
    };
  },
  async depart(userId, campagneId) {
    const premier = sql<Date>`min(${outreachStepSends.sentAt})`.mapWith(outreachStepSends.sentAt);
    const [salves, prevus, faits, etapes] = await Promise.all([
      db.select({ id: prospectionSalves.id, parJour: prospectionSalves.parJour }).from(prospectionSalves)
        .where(and(eq(prospectionSalves.userId, userId), eq(prospectionSalves.campaignId, campagneId))),
      db.select({ le: leadSequenceState.nextRunAt }).from(leadSequenceState).where(and(
        eq(leadSequenceState.userId, userId), eq(leadSequenceState.campaignId, campagneId), eq(leadSequenceState.status, "active"),
        isNull(leadSequenceState.lastStepSentAt), isNotNull(leadSequenceState.nextRunAt),
      )),
      // Un premier message déjà parti aujourd'hui compte dans le rythme du jour.
      db.select({ le: premier }).from(outreachStepSends)
        .where(and(eq(outreachStepSends.userId, userId), eq(outreachStepSends.campaignId, campagneId), eq(outreachStepSends.status, "sent")))
        .groupBy(outreachStepSends.leadId).having(gt(premier, new Date(Date.now() - JOUR_MS))),
      storage.getSequenceSteps(campagneId),
    ]);
    return { salves, occupes: [...prevus, ...faits].flatMap((x) => (x.le ? [new Date(x.le)] : [])), etapes };
  },
  lead: (userId, id) => storage.getLead(id, userId),
  etat: (leadId) => storage.getLeadSequenceState(leadId),
  desinscrit: (userId, leadId) => storage.isLeadUnsubscribed(leadId, userId),
  ontRepondu: (userId, projectId) => storage.prospectsAyantRepondu(userId, projectId),
  messagesARevoir,
  accepterMessages: accepterMessagesARevoir,
  async valider(userId, leadId) {
    const lead = await storage.updateLead(leadId, userId, { validatedAt: new Date() } as any);
    if (lead) await tracerValidation(userId, lead);
  },
  devalider: (userId, leadId) => storage.updateLead(leadId, userId, { validatedAt: null } as any),
  rendreAccord: (userId, leadId, le) => storage.updateLead(leadId, userId, { validatedAt: le } as any),
  async reprendre(_userId, lead) {
    const garde = lireGarde(lead), etat = await storage.getLeadSequenceState(lead.id);
    await storage.updateLeadSequenceState(lead.id, { status: "active", nextRunAt: (etat?.status === "active" && etat.nextRunAt) || new Date() } as any);
    // `accord` : ce message de salon a été revu, le robot ne le retient pas une seconde fois.
    await storage.setLeadSequenceGuard(lead.id, {
      tropProcheConsecutifs: garde?.tropProcheConsecutifs ?? 0, stepId: garde?.stepId ?? null, attention: null,
      ...(estRaisonSalon(garde?.attention) ? { accord: garde!.attention } : {}),
    } as any);
  },
  creerSalve: (userId, campagneId, parJour) => storage.creerSalve(userId, campagneId, parJour),
  supprimerSalve: (userId, id) => storage.supprimerSalve(id, userId),
  async dejaPartis(leadId, campagneId) {
    return new Set((await storage.getEnvoisEtapes([leadId], campagneId)).map((e) => e.stepOrder));
  },
  async enroler(userId, campagneId, leadId, { salveId, le, ancre, publicVerifie }) {
    // `enrollLead` ajoute le délai de la première étape, pour les salves : ici, `le` est la date promise.
    const raison = publicVerifie ? (await storage.getLead(leadId, userId))?.exclusionRaison ?? null : null;
    const delai = ((await storage.getSequenceSteps(campagneId))[0]?.delayDays ?? 0) * JOUR_MS;
    if (!(await storage.enrollLead(leadId, campagneId, userId, { salveId, nextRunAt: new Date(le.getTime() - delai) }))) return false;
    if (ancre) await storage.updateLeadSequenceState(leadId, { delayAnchorAt: ancre } as any);
    // `enrollLead` fait oublier la sortie : la raison reste, pour tenir après « Annuler » puis « Programmer ».
    if (publicVerifie) await storage.updateLead(leadId, userId, { relationVerifieeAt: new Date(), exclusionRaison: raison } as any);
    return true;
  },
  async retirer(userId, leadId, accordLe) {
    const sortie = await db.transaction(async (tx) => {
      const sien = and(eq(leadSequenceState.leadId, leadId), eq(leadSequenceState.userId, userId));
      const [etat] = await tx.select().from(leadSequenceState).where(sien).for("update");
      const envois = !etat ? [] : await tx.select({ status: outreachStepSends.status, sentAt: outreachStepSends.sentAt }).from(outreachStepSends)
        .where(and(eq(outreachStepSends.leadId, leadId), eq(outreachStepSends.campaignId, etat.campaignId)));
      const sortie = sortieDeSequence(etat, envois, accordLe);
      if (sortie === "pause") await tx.update(leadSequenceState).set({ status: "paused", nextRunAt: null, updatedAt: new Date() }).where(sien);
      if (sortie === "efface") await tx.delete(leadSequenceState).where(sien);
      return sortie;
    });
    // La raison que note le robot : valider au téléphone relance la suite (prospection-validation.ts).
    if (sortie === "pause") await storage.setLeadSequenceGuard(leadId, { tropProcheConsecutifs: 0, stepId: null, attention: RAISON_VALIDATION_MANQUANTE });
    return sortie !== "parti";
  },
  synchroniser,
};

const tri: DepsTri = {
  maintenant: () => new Date(),
  lead: depsProgrammer.lead,
  async contexte(userId, campagne, lead) {
    const siens = (await salonsAVenir(userId)).filter((s) => s.campagnes.some((c) => c.id === campagne.id));
    return contexteDeCampagne(campagne, siens, langueDuProspect(lead, campagne).langue ?? "fr");
  },
  enregistrer: (userId, leadId, patch) => storage.updateLead(leadId, userId, patch as any),
  ecarter: cloreProspect,
  relancer(leadIds, campagne, userId) {
    relancerEcriture(leadIds);
    // Budget IA du mois dépassé, ou préparation déjà en cours : le prochain passage s'en charge.
    void (async () => { if (!(await gardeDepense(userId))) await preparerCampagne(userId, campagne); })()
      .catch((e: any) => console.error("[fil] écriture des messages :", e?.message ?? e));
  },
};
export const depsTri = tri;

const etapesAvecRole = async (campagneId: number) => {
  const steps: any[] = await storage.getSequenceSteps(campagneId);
  return steps.map((s, i) => ({ ...s, invitation: s.channel === "linkedin" && roleDeTouche(steps, i) === "invitation" }));
};

export const depsRajouter: DepsRajouter = {
  ...tri,
  async campagne(userId, id) {
    const c = await storage.getProspectionCampaign(id);
    return c?.userId === userId ? c : null;
  },
  desinscrit: depsProgrammer.desinscrit,
  async envois(leadId, campagneId) {
    const [envois, etapes] = await Promise.all([storage.getStepSendsForLead(leadId), etapesAvecRole(campagneId)]);
    return envois.filter((e) => e.campaignId === campagneId).map((e) => ({
      stepOrder: e.stepOrder, canal: e.channel, status: e.status, invitation: !!etapes.find((s) => s.stepOrder === e.stepOrder)?.invitation,
    }));
  },
  async messages(leadId, campagneId) {
    return db.select({ stepId: leadStepMessages.stepId, stepOrder: campaignSequenceSteps.stepOrder, canal: campaignSequenceSteps.channel, edited: leadStepMessages.edited })
      .from(leadStepMessages).innerJoin(campaignSequenceSteps, eq(campaignSequenceSteps.id, leadStepMessages.stepId))
      .where(and(eq(leadStepMessages.leadId, leadId), eq(campaignSequenceSteps.campaignId, campagneId)));
  },
  async recommencer(userId, leadId, { campagneId, etapesARouvrir, messagesAOublier }) {
    await db.transaction(async (tx) => {
      // Une désinscription est définitive : sa ligne reste, quoi qu'il arrive.
      await tx.delete(leadSequenceState).where(and(eq(leadSequenceState.leadId, leadId), eq(leadSequenceState.userId, userId), ne(leadSequenceState.status, "unsubscribed")));
      await tx.delete(outreachMessages).where(and(
        eq(outreachMessages.leadId, leadId), eq(outreachMessages.userId, userId), eq(outreachMessages.platform, "linkedin"), isNull(outreachMessages.sentAt),
      ));
      if (etapesARouvrir.length) await tx.delete(outreachStepSends).where(and(
        eq(outreachStepSends.leadId, leadId), eq(outreachStepSends.campaignId, campagneId),
        inArray(outreachStepSends.stepOrder, etapesARouvrir), ne(outreachStepSends.status, "claimed"),
      ));
      if (messagesAOublier.length) await tx.delete(leadStepMessages).where(and(eq(leadStepMessages.leadId, leadId), inArray(leadStepMessages.stepId, messagesAOublier)));
    });
    await storage.setLeadSequenceGuard(leadId, null);
  },
  synchroniser,
};

/** Le rythme de la campagne et les dates des `nombre` prochains premiers messages. */
export async function prochainsDeparts(userId: string, campagneId: number, nombre: number): Promise<DepartFil> {
  const [depart, horaires] = await Promise.all([depsProgrammer.depart(userId, campagneId), depsProgrammer.horaires(userId)]);
  const parJour = rythmeDe(depart.salves);
  const creneaux = creneauxLibres({ ...horaires, nombre: Math.max(1, nombre), parJour, occupes: depart.occupes, maintenant: new Date() });
  return { parJour, creneaux: creneaux.map((d) => d.toISOString()), ...(depart.etapes.length ? {} : { sansSequence: true }) };
}
