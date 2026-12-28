// Les vraies sources du parcours. Tout porte le userId ; aucune écriture, aucun envoi.
import { and, eq, gte, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import { db } from "../../db";
import { campaigns, campaignSequenceSteps, content, engagementPersonnes, leads, leadSequenceState, outreachMessages, projects, prospectionCampaigns } from "@shared/schema";
import { estLeadTest } from "@shared/mode-test";
import type { MessageSource, PostSource } from "@shared/parcours";
import { storage } from "../../storage";
import { budgetValide } from "../campagne/budget/budget";
import type { PiecePlan } from "../campagne/budget/pieces";
import { engagementActifPour } from "../engagement/interrupteur";
import { budgetProductionActifPour } from "../fil/interrupteur";
import { deriveMilestoneDate } from "../milestone-dates";
import { estValide } from "../prospection-validation";
import { construireAFaire } from "../prospection/a-faire";
import { depsRelais } from "../relais/matin";
import { accueilsEnAttente } from "../suites/accueil-client";
import { depsAccueil } from "../suites/accueil-client-deps";
import { suitesAVenir } from "../suites/sequences";
import { depsSequences } from "../suites/sequences-deps";
import { tachesVideoParPost } from "../atelier/chiffres";
import type { DepsParcours, EtapeLue, ProspectionLue } from "./charger";

const JOUR = 86_400_000;
// Bornes élargies d'un jour : le jour exact est celui de Paris, calculé ensuite.
const avant = (jour: string) => new Date(Date.parse(`${jour}T00:00:00Z`) - JOUR);
const apres = (jour: string) => new Date(Date.parse(`${jour}T00:00:00Z`) + 2 * JOUR);

const champsPost = {
  id: content.id, title: content.title, consigne: content.consigne, platform: content.platform, postFormat: content.postFormat,
  scheduledFor: content.scheduledFor, publishedAt: content.publishedAt, postStatus: content.postStatus, contentStatus: content.contentStatus,
  autoPost: content.autoPost, campaignId: content.campaignId, projectId: content.projectId, body: content.body,
  tendanceProjetId: content.tendanceProjetId, essaiId: content.essaiId, salonId: content.salonId, origine: content.origine, sourceId: content.sourceId,
};

async function avecVideos(userId: string, posts: PostSource[]): Promise<PostSource[]> {
  // Seuls les posts encore à sortir ont un tournage ou un montage qui compte.
  const ids = posts.filter((p) => !p.publishedAt).map((p) => p.id);
  const { tachesVideo } = await import("../atelier/v2-deps");
  const videos = tachesVideoParPost(await tachesVideo(userId, ids));
  return posts.map((p) => ({ ...p, ...(videos.get(p.id) ?? {}) }));
}

async function lireProspection(userId: string, du: string, au: string, maintenant: Date): Promise<ProspectionLue> {
  const [lesCampagnes, lesLeads, etats, etapes, envoyes, aTraiter] = await Promise.all([
    storage.getProspectionCampaigns(userId),
    storage.getLeads(userId),
    db.select().from(leadSequenceState).where(eq(leadSequenceState.userId, userId)),
    db.select({ campaignId: campaignSequenceSteps.campaignId, ordre: campaignSequenceSteps.stepOrder, canal: campaignSequenceSteps.channel })
      .from(campaignSequenceSteps).where(eq(campaignSequenceSteps.userId, userId)),
    db.select({ le: outreachMessages.sentAt, canal: outreachMessages.platform, leadId: outreachMessages.leadId, projectId: outreachMessages.projectId })
      .from(outreachMessages)
      .where(and(eq(outreachMessages.userId, userId), isNotNull(outreachMessages.sentAt), gte(outreachMessages.sentAt, avant(du)), lt(outreachMessages.sentAt, apres(au)))),
    storage.listerConversationsInbox(userId, { statut: "a_traiter" }),
  ]);
  const parLead = new Map(lesLeads.map((l) => [l.id, l]));
  const campagnesParId = new Map(lesCampagnes.map((c) => [c.id, c]));
  const etatParLead = new Map(etats.map((e) => [e.leadId, e]));
  const aRepondre = new Set(aTraiter.map((c) => c.leadId));
  const { comptes } = construireAFaire({
    campagnes: lesCampagnes.map((c) => ({ id: c.id, nom: c.name, active: c.status === "active" })),
    prospects: lesLeads.map((l) => ({
      id: l.id, campagneId: l.prospectionCampaignId ?? null, stage: l.stage ?? null, validatedAt: l.validatedAt ?? null,
      archivedAt: l.archivedAt ?? null, test: estLeadTest(l), sequence: etatParLead.get(l.id)?.status ?? null,
      conversationATraiter: aRepondre.has(l.id),
    })),
    linkedinAEnvoyer: [], salves: [],
  });

  const canalDe = new Map(etapes.map((e) => [`${e.campaignId}|${e.ordre}`, e.canal]));
  const messages: MessageSource[] = [];
  for (const m of envoyes) {
    const lead = parLead.get(m.leadId);
    if (lead && estLeadTest(lead)) continue;
    messages.push({ le: m.le!, canal: m.canal, envoye: true, campagneId: lead?.prospectionCampaignId ?? null, projectId: m.projectId ?? lead?.projectId ?? null });
  }
  for (const e of etats) {
    // Seul ce qui partira vraiment : séquence active, campagne active, prospect validé par l'utilisatrice.
    const c = campagnesParId.get(e.campaignId);
    const lead = parLead.get(e.leadId);
    if (e.status !== "active" || !e.nextRunAt || c?.status !== "active" || !lead || estLeadTest(lead) || !estValide(lead.validatedAt)) continue;
    const canal = canalDe.get(`${e.campaignId}|${e.currentStep + 1}`);
    if (!canal) continue;
    messages.push({ le: e.nextRunAt < maintenant ? maintenant : e.nextRunAt, canal, envoye: false, campagneId: c.id, projectId: c.projectId ?? null });
  }

  return {
    messages,
    campagnes: lesCampagnes.map((c) => {
      const n = comptes[c.id];
      return {
        campagneId: c.id, nom: c.name, projectId: c.projectId ?? null, active: c.status === "active",
        aValider: n?.a_valider ?? 0, prets: n?.prets ?? 0, enCours: n?.en_cours ?? 0, ontRepondu: n?.ont_repondu ?? 0,
        envoiOuvert: etats.some((e) => e.campaignId === c.id && e.status === "active" && e.salveId != null),
      };
    }),
  };
}

export const depsParcours: DepsParcours = {
  async projets(userId) {
    const l = await db.select({ id: projects.id, nom: projects.name, budget: projects.budgetProduction }).from(projects).where(eq(projects.userId, userId));
    return l.map((p) => ({ id: p.id, nom: p.nom, budget: budgetValide(p.budget) ? p.budget : null }));
  },

  async campagnes(userId) {
    const [cs, pros, poses] = await Promise.all([
      db.select({
        id: campaigns.id, nom: campaigns.name, projectId: campaigns.projectId, statut: campaigns.status, debut: campaigns.startDate, fin: campaigns.endDate,
        contentPlan: campaigns.contentPlan, channels: campaigns.channels, lie: campaigns.linkedProspectionCampaignId,
      }).from(campaigns).where(eq(campaigns.userId, userId)),
      db.select({ id: prospectionCampaigns.id, lie: prospectionCampaigns.linkedCampaignId }).from(prospectionCampaigns).where(eq(prospectionCampaigns.userId, userId)),
      // Corbeille comprise, comme l'écriture de la semaine : un post jeté ne redevient pas un sujet à écrire.
      db.select({ campagneId: content.campaignId, titre: content.title }).from(content)
        .where(and(eq(content.userId, userId), isNotNull(content.campaignId), isNotNull(content.scheduledFor))),
    ]);
    const titres = new Map<number, Set<string>>();
    for (const p of poses) titres.set(p.campagneId!, (titres.get(p.campagneId!) ?? new Set<string>()).add(p.titre ?? ""));
    return cs.map((c) => ({
      id: c.id, nom: c.nom, projectId: c.projectId ?? null, statut: c.statut ?? "draft",
      debut: c.debut ? String(c.debut).slice(0, 10) : null, fin: c.fin ? String(c.fin).slice(0, 10) : null,
      contentPlan: (Array.isArray(c.contentPlan) ? c.contentPlan : []) as PiecePlan[], channels: c.channels,
      prospectionId: c.lie ?? pros.find((p) => p.lie === c.id)?.id ?? null,
      titresPrevus: titres.get(c.id),
    }));
  },

  async posts(userId, du, au) {
    const l = await db.select(champsPost).from(content).where(and(
      eq(content.userId, userId), isNull(content.supprimeLe),
      or(and(gte(content.scheduledFor, avant(du)), lt(content.scheduledFor, apres(au))), and(gte(content.publishedAt, avant(du)), lt(content.publishedAt, apres(au)))),
    ));
    return avecVideos(userId, l as PostSource[]);
  },

  async postsDeCampagne(userId, campagneId) {
    const l = await db.select(champsPost).from(content)
      .where(and(eq(content.userId, userId), eq(content.campaignId, campagneId), isNull(content.supprimeLe)));
    return avecVideos(userId, l as PostSource[]);
  },

  prospection: lireProspection,

  async etapes(userId, projectId) {
    const jalons = await storage.getMilestones(projectId, userId);
    const ids = jalons.map((m) => m.id);
    if (ids.length === 0) return [];
    const [conditions, stats] = await Promise.all([storage.getConditionsDeJalons(ids), storage.getMilestoneTaskStats(userId, ids)]);
    return jalons.flatMap((m): EtapeLue[] => {
      const duree = (conditions.get(m.id) ?? []).find((c: any) => c.conditionType === "duration_elapsed" && c.requiredDays != null);
      const jour = deriveMilestoneDate({
        status: m.status, targetDate: m.targetDate, completedAt: m.completedAt, activatedAt: m.activatedAt,
        durationDays: duree?.requiredDays ?? null, linkedTaskDates: (stats as any)[m.id]?.dates ?? [],
      });
      return jour ? [{ id: m.id, titre: m.title, statut: m.status, jour, projectId }] : [];
    });
  },

  async reactions(userId, depuis) {
    const l = await db.select({
      leadId: engagementPersonnes.leadId, nom: leads.name, reaction: engagementPersonnes.reaction, idee: engagementPersonnes.postIdee,
      le: engagementPersonnes.updatedAt, projectId: leads.projectId, campagneId: leads.prospectionCampaignId, stage: leads.stage, sequence: leadSequenceState.status,
    }).from(engagementPersonnes)
      .innerJoin(leads, and(eq(leads.id, engagementPersonnes.leadId), isNull(leads.archivedAt)))
      .leftJoin(leadSequenceState, eq(leadSequenceState.leadId, leads.id))
      .where(and(eq(engagementPersonnes.userId, userId), eq(leads.userId, userId), eq(engagementPersonnes.statut, "prospect"), gte(engagementPersonnes.updatedAt, avant(depuis))));
    return l.map((r) => ({
      leadId: r.leadId!, nom: r.nom, reaction: r.reaction, idee: r.idee, le: r.le!.toISOString(), projectId: r.projectId, campagneId: r.campagneId,
      // Une discussion ouverte, une proposition, un « non » : la réaction n'appelle plus un premier message.
      aRepondu: r.sequence === "stopped_replied" || ["in_discussion", "proposal_sent", "signed", "no_follow"].includes(r.stage ?? ""),
    }));
  },

  async reponses(userId) {
    return (await storage.listerConversationsInbox(userId, { statut: "a_traiter" }))
      .map((c) => ({ conversationId: c.id, nom: c.leadName, projectId: c.projectId, campagneId: c.campaignId }));
  },

  async signes(userId) {
    const enAttente = await accueilsEnAttente(userId, new Date(), depsAccueil);
    const fiches = await Promise.all(enAttente.map((a) => storage.getLead(a.leadId, userId)));
    return enAttente.map((a, i) => ({ leadId: a.leadId, nom: a.nom, projectId: fiches[i]?.projectId ?? null, campagneId: fiches[i]?.prospectionCampaignId ?? null }));
  },

  async suites(userId) {
    const n = new Map<number, number>();
    for (const s of await suitesAVenir(userId, {}, depsSequences)) if (s.campagneId != null) n.set(s.campagneId, (n.get(s.campagneId) ?? 0) + 1);
    return n;
  },

  async risques(userId, lundi, maintenant) {
    const { calculerBilanSemaine } = await import("../orchestre/revue-semaine-run");
    return (await calculerBilanSemaine(userId, lundi, maintenant)).risques;
  },

  async personnes(userId, projectId, depuis) {
    if (!engagementActifPour(userId) || projectId == null) return { suivi: false, personnes: 0, prospects: 0 };
    // Le relevé range tout sous l'entreprise, compte personnel compris. Le projet personnel retrouve les
    // siennes par son compte ; l'entreprise garde tout, ses posts étant relayés sur ce compte.
    const paires = await depsRelais.paires(userId);
    const entreprises = paires.filter((p) => p.personnel === projectId).map((p) => p.entreprise);
    if (entreprises.length === 0 && !paires.some((p) => p.entreprise === projectId)) return { suivi: false, personnes: 0, prospects: 0 };
    const l = await db.select({ leadId: engagementPersonnes.leadId }).from(engagementPersonnes).where(and(
      eq(engagementPersonnes.userId, userId),
      ...(entreprises.length > 0
        ? [inArray(engagementPersonnes.projectId, entreprises), eq(engagementPersonnes.compte, "perso")]
        : [eq(engagementPersonnes.projectId, projectId)]),
      // « ancien » : déjà là au premier relevé, « abonne » compris ; ce n'est pas une réaction à cette campagne.
      inArray(engagementPersonnes.reaction, ["like", "commentaire"]),
      ...(depuis ? [gte(engagementPersonnes.createdAt, avant(depuis))] : []),
    ));
    return { suivi: true, personnes: l.length, prospects: l.filter((x) => x.leadId != null).length };
  },

  budgetActif: (userId) => budgetProductionActifPour(userId),
};
