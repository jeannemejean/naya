/** Chantier C : branchements réels du relevé d'engagement (base, Unipile, Metricool, IA). */
import { and, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  clients, engagementAbonnes, engagementPersonnes, engagementPosts, leads, messagesCommunaute, prospectionCampaigns, tasks,
} from "@shared/schema";
import { depsRelais } from "../relais/matin";
import { engagementActifPour } from "./interrupteur";
import type { DepsEngagement } from "./jour";
import { LECTURES_MAX_JOUR, PAUSE_LECTURE_MS, clesDesLeads, indexerLeads, normaliserNom } from "./regles";
import { LecteurUnipile } from "./unipile";

/**
 * Réactions de prospects connus déjà relevées : des lignes d'engagement_posts marquées « reaction »
 * (comme « marqueur » pour les jours). Oubliées après 60 jours : leur post n'est plus relu depuis longtemps.
 */
const COMPTE_REACTION = "reaction";
const MEMOIRE_REACTIONS_MS = 60 * 86400000;

export const depsEngagement: DepsEngagement = {
  actif: (userId) => engagementActifPour(userId),
  aujourdhui: depsRelais.aujourdhui,
  ouvre: depsRelais.ouvre,
  paires: depsRelais.paires,

  async lecteur(userId) {
    const [{ storage }, { linkedinConfigured }] = await Promise.all([import("../../storage"), import("../linkedin")]);
    if (!linkedinConfigured()) return null;
    const prefs: any = await storage.getUserPreferences(userId).catch(() => null);
    // Compte en pause après une restriction : on ne lit rien, comme on n'envoie rien.
    if (!prefs?.linkedinUnipileAccountId || prefs.linkedinRestrictedAt) return null;
    return new LecteurUnipile({ accountId: prefs.linkedinUnipileAccountId, budget: LECTURES_MAX_JOUR, pauseMs: PAUSE_LECTURE_MS });
  },

  postsEntreprise: depsRelais.postsPublies,

  async commentairesIg(userId, entreprise, depuis) {
    const [{ depsReleve }] = await Promise.all([import("../communaute/releve-deps")]).catch(() => [{ depsReleve: null as any }]);
    const lignes = await db.select({
      handle: messagesCommunaute.auteurHandle, media: messagesCommunaute.mediaExternalId, contentId: messagesCommunaute.contentId,
    }).from(messagesCommunaute).where(and(
      eq(messagesCommunaute.userId, userId), eq(messagesCommunaute.projectId, entreprise),
      eq(messagesCommunaute.type, "commentaire"), gte(messagesCommunaute.recuLe, depuis),
      // Positif : un compte Instagram ; négatif : la page LinkedIn relevée par Metricool (lue ici par Unipile).
      sql`${messagesCommunaute.socialAccountId} > 0`,
    ));
    const propres: Set<string> = depsReleve?.idsEtHandlesPropres
      ? (await depsReleve.idsEtHandlesPropres(userId).catch(() => ({ handles: new Set<string>() }))).handles
      : new Set();
    const { legendesDe } = await import("../communaute/stockage");
    const legendes = await legendesDe(userId, lignes.map((l) => l.contentId).filter((x): x is number => x != null));
    return lignes
      .filter((l) => l.handle && !propres.has(l.handle.replace(/^@/, "").toLowerCase()))
      .map((l) => ({ handle: l.handle, postCle: `ig:${l.media ?? "inconnu"}`, texteDuPost: l.contentId != null ? legendes.get(l.contentId) ?? "" : "" }));
  },

  async postsConnus(userId, cles) {
    if (!cles.length) return new Map();
    const l = await db.select({ cle: engagementPosts.cle, forme: engagementPosts.forme, idee: engagementPosts.idee }).from(engagementPosts)
      .where(and(eq(engagementPosts.userId, userId), inArray(engagementPosts.cle, cles)));
    return new Map(l.map((x) => [x.cle, { forme: (x.forme ?? "autre") as any, idee: x.idee ?? "" }]));
  },

  async classer(userId, projectId, prompt) {
    const { callClaudeWithContext, CLAUDE_MODELS } = await import("../claude");
    return callClaudeWithContext({ userId, projectId, userMessage: prompt, model: CLAUDE_MODELS.fast, max_tokens: 1500, temperature: 0 });
  },

  async enregistrerPosts(userId, posts) {
    if (!posts.length) return;
    await db.insert(engagementPosts).values(posts.map((p) => ({
      userId, cle: p.cle, compte: p.compte, socialId: p.socialId, texte: p.texte.slice(0, 2000), forme: p.forme, idee: p.idee,
      publieLe: p.publieLe ? new Date(p.publieLe) : null,
    }))).onConflictDoNothing();
  },

  async abonnesConnus(userId) {
    const l = await db.select({ id: engagementAbonnes.providerId }).from(engagementAbonnes).where(eq(engagementAbonnes.userId, userId));
    return new Set(l.map((x) => x.id));
  },

  async ajouterAbonnes(userId, ids) {
    if (!ids.length) return;
    await db.insert(engagementAbonnes).values(ids.map((providerId) => ({ userId, providerId }))).onConflictDoNothing();
  },

  async contexte(userId) {
    const { storage } = await import("../../storage");
    const { clesBlocage } = await import("../prospection-suppression");
    const [ls, cs, vues, bloques, reactions] = await Promise.all([
      db.select({
        id: leads.id, linkedinProviderId: leads.linkedinProviderId, linkedinUrl: leads.linkedinUrl, instagramUrl: leads.instagramUrl,
        profileUrl: leads.profileUrl, name: leads.name, archivedAt: leads.archivedAt, tags: leads.tags,
      }).from(leads).where(eq(leads.userId, userId)),
      db.select({ nom: clients.name, contact: clients.contactName }).from(clients).where(eq(clients.userId, userId)),
      db.select({
        cle: engagementPersonnes.cle, statut: engagementPersonnes.statut, raison: engagementPersonnes.raison, leadId: engagementPersonnes.leadId,
        reaction: engagementPersonnes.reaction, postCle: engagementPersonnes.postCle, nom: engagementPersonnes.nom, profilUrl: engagementPersonnes.profilUrl,
      }).from(engagementPersonnes).where(eq(engagementPersonnes.userId, userId)),
      storage.getProspectsBloques(userId),
      db.select({ cle: engagementPosts.cle }).from(engagementPosts).where(and(eq(engagementPosts.userId, userId), eq(engagementPosts.compte, COMPTE_REACTION))),
    ]);
    const clesLeads = clesDesLeads(ls);
    const clientes = new Set<string>();
    for (const c of cs) for (const n of [c.nom, c.contact]) { const k = normaliserNom(n); if (k) clientes.add(k); }
    return {
      clesLeads, clientes,
      dejaVues: new Map(vues.map((v) => [v.cle, v.statut])),
      vues: new Map(vues.map(({ cle, ...v }) => [cle, v])),
      leads: indexerLeads(ls),
      reactionsVues: new Set(reactions.map((r) => r.cle)),
      bloque: (p) => clesBlocage({ linkedinProviderId: p.linkedinProviderId ?? null, linkedinUrl: p.profilUrl ?? null } as any)
        .linkedinIds.some((id) => bloques.linkedinIds.has(id)),
    };
  },

  async campagnes(userId, entreprise) {
    const l = await db.select().from(prospectionCampaigns).where(and(
      eq(prospectionCampaigns.userId, userId), eq(prospectionCampaigns.projectId, entreprise), eq(prospectionCampaigns.status, "active"),
    ));
    return l.map((c: any) => ({
      id: c.id, nom: c.name, audience: c.audience ?? null,
      cible: [c.targetSector, c.buyingSignals, c.campaignBrief, c.offer, c.marche ? `marché ${c.marche}` : null].filter(Boolean).join(" · "),
    }));
  },

  async trier(userId, entreprise, prompt) {
    const { callClaudeWithContext, CLAUDE_MODELS } = await import("../claude");
    return callClaudeWithContext({ userId, projectId: entreprise, userMessage: prompt, model: CLAUDE_MODELS.fast, max_tokens: 3000, temperature: 0 });
  },

  async identifierIg(userId, handle) {
    const [{ identifierInstagram }, bd, { serpSearchStrict }, { logProspectionUsage }, { callClaudeWithContext, CLAUDE_MODELS }] = await Promise.all([
      import("./instagram"), import("../brightdata-enrich"), import("../serp"), import("../prospection-access"), import("../claude"),
    ]);
    return identifierInstagram(handle, {
      profilIg: (url) => bd.scrapeInstagramProfile(url) as any,
      page: async (url) => (await bd.scrapeAsMarkdown(url))?.content ?? null,
      ia: (prompt) => callClaudeWithContext({ userId, userMessage: prompt, model: CLAUDE_MODELS.fast, max_tokens: 300, temperature: 0 }),
      chercher: (q) => serpSearchStrict(q, userId),
      usage: (type) => logProspectionUsage(userId, type as any, {}),
    });
  },

  async noter(userId, projectId, note) {
    const { entreprise: _e, marque: _m, identifie: _i, memeReaction, ...champs } = note as any;
    // updatedAt est la date du signal, affichée à l'écran : une réaction relue ne la rajeunit pas.
    const ligne = { ...champs, userId, projectId, ...(memeReaction ? {} : { updatedAt: new Date() }) };
    await db.insert(engagementPersonnes).values({ reseau: "linkedin", compte: "perso", reaction: "like", ...ligne })
      .onConflictDoUpdate({ target: [engagementPersonnes.userId, engagementPersonnes.cle], set: ligne });
  },

  async lier(userId, cle, patch) {
    await db.update(engagementPersonnes).set(patch).where(and(eq(engagementPersonnes.userId, userId), eq(engagementPersonnes.cle, cle)));
  },

  async retenirReactions(userId, cles) {
    if (!cles.length) return;
    await db.insert(engagementPosts).values(cles.map((cle) => ({ userId, cle, compte: COMPTE_REACTION }))).onConflictDoNothing();
    await db.delete(engagementPosts).where(and(
      eq(engagementPosts.userId, userId), eq(engagementPosts.compte, COMPTE_REACTION), lt(engagementPosts.createdAt, new Date(Date.now() - MEMOIRE_REACTIONS_MS)),
    ));
  },

  async enrichisDepuis(userId, lundi) {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(engagementPersonnes)
      .where(and(eq(engagementPersonnes.userId, userId), gte(engagementPersonnes.enrichiLe, new Date(`${lundi}T00:00:00Z`))));
    return r?.n ?? 0;
  },

  async creerLead(_userId, data) {
    const { storage } = await import("../../storage");
    const l = await storage.createLead(data as any);
    return { id: l.id };
  },

  async enrichir(userId, campagneId, leadId, idee) {
    const [{ storage }, { enrichProspects }, { redactionARefaire }] = await Promise.all([
      import("../../storage"), import("../prospection-pipeline"), import("../prospection/preparation-auto"),
    ]);
    const campagne = await storage.getProspectionCampaign(campagneId);
    if (!campagne || (campagne as any).userId !== userId) return false;
    const r = await enrichProspects(userId, campagne, [leadId], { angleNotrePost: idee ? { [leadId]: idee } : {} });
    // Une panne (IA, Bright Data) n'est pas un « non » : l'appelant la retentera un autre jour.
    if (r.failed > 0) throw new Error("enrichissement en panne");
    const lead: any = await storage.getLead(leadId, userId);
    // Même règle pour la seule rédaction : une raison d'écrire, mais aucun message écrit.
    if (lead?.prospectionCampaignId === campagneId && !lead.archivedAt && redactionARefaire(lead, new Date())) throw new Error("rédaction en panne");
    // Gardé : toujours dans la campagne (« retirer » la détache) avec au moins un message prêt.
    return !!lead && lead.prospectionCampaignId === campagneId && !lead.archivedAt && !!(lead.linkedinMessage || lead.emailMessage);
  },

  async enAttente(userId) {
    const l = await db.select({
      cle: engagementPersonnes.cle, leadId: engagementPersonnes.leadId, enrichiLe: engagementPersonnes.enrichiLe, createdAt: engagementPersonnes.createdAt,
      leadExiste: leads.id, archive: leads.archivedAt, valideLe: leads.validatedAt,
    }).from(engagementPersonnes)
      .leftJoin(leads, and(eq(leads.id, engagementPersonnes.leadId), eq(leads.userId, userId)))
      .where(and(eq(engagementPersonnes.userId, userId), eq(engagementPersonnes.statut, "en_attente")));
    return l.map((x) => ({
      cle: x.cle, leadId: x.leadId, createdAt: new Date((x.enrichiLe ?? x.createdAt ?? new Date()) as Date).toISOString(),
      valide: !!x.valideLe, vivant: x.leadExiste != null && !x.archive,
    }));
  },

  async reserverJour(userId, aujourdhui) {
    const cle = `jour:${aujourdhui}`;
    const [avant] = await db.select({ n: sql<number>`count(*)::int` }).from(engagementPosts)
      .where(and(eq(engagementPosts.userId, userId), eq(engagementPosts.compte, "marqueur")));
    const [pris] = await db.insert(engagementPosts).values({ userId, cle, compte: "marqueur" }).onConflictDoNothing().returning({ id: engagementPosts.id });
    if (!pris) return "deja";
    return (avant?.n ?? 0) === 0 ? "premier" : "suite";
  },

  // Vie privée : les personnes non retenues ne gardent ni nom, ni titre, ni lien après 90 jours ; la clé reste.
  // updatedAt ne bouge pas : c'est la date de la réaction, pas celle du ménage.
  async purgerNoms(userId, avant) {
    const r = await db.update(engagementPersonnes).set({ nom: null, titre: null, profilUrl: null })
      .where(and(eq(engagementPersonnes.userId, userId), sql`${engagementPersonnes.statut} NOT IN ('retenu', 'en_attente')`,
        sql`coalesce(${engagementPersonnes.updatedAt}, ${engagementPersonnes.createdAt}) < ${avant}`, isNotNull(engagementPersonnes.nom)))
      .returning({ id: engagementPersonnes.id });
    return r.length;
  },
  async marquer(userId, cle, statut) {
    await db.update(engagementPersonnes).set({ statut })
      .where(and(eq(engagementPersonnes.userId, userId), eq(engagementPersonnes.cle, cle)));
  },

  async archiverLead(userId, leadId) {
    await db.update(leads).set({ archivedAt: new Date() } as any).where(and(eq(leads.id, leadId), eq(leads.userId, userId)));
  },

  async revueCetteSemaine(userId, lundi) {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.source, "engagement"), isNotNull(tasks.scheduledDate), gte(tasks.scheduledDate, lundi)));
    return (r?.n ?? 0) > 0;
  },

  async creerRevue(userId, aujourdhui, _lundi, n) {
    const { creerTache } = await import("../taches/ecrire-tache");
    const { ENERGIE_DE_NATURE } = await import("@shared/profil-journee");
    await creerTache(userId, {
      title: `Les personnes qui ont réagi cette semaine (${n})`,
      type: "planning", category: "conversion", priority: 2,
      scheduledDate: aujourdhui, estimatedDuration: 20, source: "engagement",
      pourquoi: "Elles ont réagi à tes posts et entrent dans la cible : coche celles à qui tu veux écrire. Rien ne part sans toi.",
      taskEnergyType: ENERGIE_DE_NATURE.reflexion,
      actionData: { lien: "/engagement/revue" },
    });
  },

  async restriction(userId, erreur) {
    const { persisterRestrictionLinkedIn } = await import("../linkedin-restriction");
    await persisterRestrictionLinkedIn(userId, null, erreur);
  },
};
