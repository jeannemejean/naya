// Branchement en base et agenda des chiffres d'une stratégie (mesures.ts reste testable). Toute lecture porte
// le userId. Un prospect sans projet compte pour le projet principal.
import { and, asc, count, countDistinct, eq, gte, isNotNull, isNull, notInArray, or, sql, type SQL } from "drizzle-orm";
import { content, inboxConversations, inboxMessages, indicateursReleves, leads, outreachMessages, projects, socialAccounts } from "@shared/schema";
import type { JourISO } from "@shared/strategie/types";
import { db } from "../../db";
import { wallClockToInstant } from "../../utils/timezone";
import { sourcesIndicateurs } from "../fil/indicateurs-deps";
import type { SourcesMesures } from "./mesures";

export const minuit = (j: JourISO) => wallClockToInstant("Europe/Paris", j, "00:00");
/** Prospect de ce projet, ou sans projet quand c'est le principal. */
export const duProjet = (projectId: number, principal: boolean): SQL =>
  (principal ? or(eq(leads.projectId, projectId), isNull(leads.projectId)) : eq(leads.projectId, projectId))!;

/** Un client signé puis rangé reste un client signé : pas de filtre sur l'archive. */
export const requeteSignes = (userId: string, projectId: number, principal: boolean) =>
  db.select({ n: countDistinct(leads.id) }).from(leads).where(and(eq(leads.userId, userId), eq(leads.stage, "signed"), duProjet(projectId, principal)));

/** Prospects qui ont répondu depuis ce jour (un par prospect). */
export const requeteReponsesDuProjet = (userId: string, projectId: number, principal: boolean, depuis: JourISO) =>
  db.select({ n: countDistinct(inboxConversations.leadId) }).from(inboxMessages)
    .innerJoin(inboxConversations, eq(inboxConversations.id, inboxMessages.conversationId))
    .innerJoin(leads, eq(leads.id, inboxConversations.leadId))
    .where(and(eq(inboxConversations.userId, userId), eq(inboxMessages.sens, "entrant"), eq(inboxMessages.nature, "reponse"),
      gte(inboxMessages.sentAt, minuit(depuis)), duProjet(projectId, principal)));

export const requeteMessagesPartis = (userId: string, projectId: number, principal: boolean, depuis: JourISO) =>
  db.select({ n: count() }).from(outreachMessages).innerJoin(leads, eq(leads.id, outreachMessages.leadId))
    .where(and(eq(outreachMessages.userId, userId), gte(outreachMessages.sentAt, minuit(depuis)), duProjet(projectId, principal)));

export async function principal(userId: string, projectId: number): Promise<boolean> {
  const l = await db.select({ id: projects.id, isPrimary: projects.isPrimary, priorite: projects.priorityLevel }).from(projects)
    .where(eq(projects.userId, userId)).orderBy(asc(projects.id));
  return (l.find((p) => p.isPrimary) ?? l.find((p) => p.priorite === "primary") ?? l[0])?.id === projectId;
}
const nombre = async (q: PromiseLike<{ n: number }[]>) => Number((await q)[0]?.n ?? 0);

/** L'agenda est lent et sert plusieurs fois par page : gardé cinq minutes. Un échec n'est pas gardé. */
const DUREE_AGENDA = 5 * 60_000;
const agendas = new Map<string, { quand: number; lecture: Promise<{ titre: string; at: Date }[] | null> }>();
/** Au-delà, la page s'affiche sans ce chiffre. */
const ATTENTE_AGENDA = 4000;

export const sourcesMesures: SourcesMesures = {
  async aDesProspects(userId, projectId) {
    const l = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.userId, userId), duProjet(projectId, await principal(userId, projectId)))).limit(1);
    return l.length > 0;
  },
  signes: async (userId, projectId) => nombre(requeteSignes(userId, projectId, await principal(userId, projectId))),
  reponses: async (userId, projectId, depuis) => nombre(requeteReponsesDuProjet(userId, projectId, await principal(userId, projectId), depuis)),
  messagesPartis: async (userId, projectId, depuis) => nombre(requeteMessagesPartis(userId, projectId, await principal(userId, projectId), depuis)),
  postsPublies: (userId, projectId, depuis) => nombre(db.select({ n: count() }).from(content)
    .where(and(eq(content.userId, userId), eq(content.projectId, projectId), gte(content.publishedAt, minuit(depuis)), isNull(content.supprimeLe)))),
  async nomsProspects(userId, projectId) {
    // Les stades « jamais contacté » : leurs noms ne désignent pas un rendez-vous.
    const l = await db.select({ name: leads.name, company: leads.company }).from(leads)
      .where(and(eq(leads.userId, userId), duProjet(projectId, await principal(userId, projectId)), isNotNull(leads.stage), notInArray(leads.stage, ["identified", "messages_ready"])));
    return [...new Set(l.flatMap((r) => [r.name, r.company ?? ""]).map((n) => n.trim()).filter(Boolean))];
  },
  async agenda(userId, depuis, maintenant) {
    const cle = `${userId}|${depuis}`, garde = agendas.get(cle);
    const lecture = garde && maintenant.getTime() - garde.quand < DUREE_AGENDA ? garde.lecture : sourcesIndicateurs.agenda(userId, minuit(depuis), maintenant);
    if (lecture !== garde?.lecture) {
      for (const [k, v] of agendas) if (maintenant.getTime() - v.quand >= DUREE_AGENDA) agendas.delete(k);
      agendas.set(cle, { quand: maintenant.getTime(), lecture });
      lecture.catch(() => { if (agendas.get(cle)?.lecture === lecture) agendas.delete(cle); });
    }
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const trop = new Promise<never>((_, refuser) => { minuteur = setTimeout(() => refuser(new Error("agenda trop lent")), ATTENTE_AGENDA); });
    return Promise.race([lecture, trop]).finally(() => clearTimeout(minuteur));
  },
  async releves(userId, cle, depuis) {
    const l = await db.select({ jour: indicateursReleves.releveLe, valeur: indicateursReleves.valeur }).from(indicateursReleves)
      .where(and(eq(indicateursReleves.userId, userId), eq(indicateursReleves.cle, cle), gte(indicateursReleves.releveLe, depuis),
        isNull(indicateursReleves.indisponible), isNotNull(indicateursReleves.valeur))).orderBy(asc(indicateursReleves.releveLe));
    return l.map((r) => ({ jour: r.jour, valeur: r.valeur! }));
  },
  async comptes(userId, projectId) {
    const [p] = await db.select({ genre: projects.projectKind }).from(projects).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
    return db.select({ id: socialAccounts.id, plateforme: socialAccounts.platform, nom: socialAccounts.accountName }).from(socialAccounts)
      .where(and(eq(socialAccounts.userId, userId), eq(socialAccounts.isActive, true),
        // Un client a ses propres comptes ; tous les autres projets partagent ceux de la personne.
        p?.genre === "client" ? eq(socialAccounts.projectId, projectId) : isNull(socialAccounts.projectId),
        or(eq(socialAccounts.platform, "instagram"), eq(socialAccounts.platform, "linkedin"), sql`${socialAccounts.platform} like 'linkedin_page_%'`)))
      .orderBy(asc(socialAccounts.id));
  },
};
