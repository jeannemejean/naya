/**
 * Poller Unipile — acceptation d'invitation LinkedIn.
 *
 * SÉCURITÉ : ce poller ne fait QUE lire l'état de connexion Unipile et écrire un timestamp
 * (`leads.linkedinConnectedAt`). Il n'envoie jamais rien. Ce timestamp est le signal utilisé
 * par le moteur de décision pour les branches `if_invite_accepted` / `if_invite_not_accepted`
 * (Task 7 du plan Outreach).
 *
 * GARDE DE RISQUE — DEUX RONDES DE REVUE :
 *  - post-commit 261835e (Important 1) : « arrêt total » sur restriction veut dire arrêt
 *    total, pas seulement à l'ENVOI — un compte restreint n'est plus interrogé NON PLUS en
 *    lecture.
 *  - post-commit f17af17 (Critique) : `getLeadsAwaitingInvite()` n'avait ni LIMIT ni plafond
 *    par compte, et aucun de ses appels (1 à 2 requêtes LinkedIn par lead, via
 *    `checkConnection`) n'entrait dans `linkedin_send_attempts`. Sur 100 leads en attente et
 *    une fenêtre de 9h, ça fait ~7200 consultations de profil par jour — deux ordres de
 *    grandeur au-dessus du plafond mature d'ENVOI (≤45 requêtes/jour), par un chemin que la
 *    garde ne voyait jamais.
 *
 * DÉCISION (justifiée en détail dans le rapport de tâche) : le poller tire dans le MÊME
 * budget que les envois — même table `linkedin_send_attempts`, même fonction pure
 * `decideLinkedInAction` (ramp-up, plafond hebdomadaire glissant, fenêtre ouvrée, délai
 * minimum, restriction).
 * Une seule surface de risque de restriction par compte LinkedIn ; un seul budget, pas deux
 * comptabilités indépendantes qui pourraient dériver l'une de l'autre — exactement le
 * défaut déjà corrigé côté envoi (compter les succès au lieu des tentatives). `LINKEDIN_SYNC_BATCH_LIMIT`
 * borne uniquement la taille du lot lu en base par passage (coût DB/boucle) : c'est la garde
 * partagée, pas cette limite, qui borne le nombre RÉEL de requêtes LinkedIn.
 *
 * PRIORITÉ AUX ENVOIS (16 déc. 2026) : avec son propre délai de 3 à 7 minutes, le poller
 * prenait chaque créneau avant l'envoi (15 à 25 min) et relisait toujours le même prospect —
 * 12 des 15 actions du jour. La lecture ne prend donc que ce que l'envoi laisse : le rythme de
 * l'envoi PLUS un passage resté libre, un tiers du plafond du jour au plus, et un même profil une
 * fois par jour. L'acceptation arrive d'abord par le webhook `new_relation` ; ceci la rattrape.
 *
 * Le poller respecte aussi le kill-switch global (`PROSPECTION_SENDING_ENABLED`, via
 * `masterSendingEnabled()`) : désactiver globalement la prospection arrête aussi la lecture,
 * pas seulement l'écriture.
 *
 * Résilience : toute erreur Unipile est avalée par lead (try/catch) — le lead sera retenté au
 * prochain tick (toutes les 15 min). La boucle ne doit jamais lever d'exception.
 */
import { storage } from "../storage";
import { identiteCampagne } from "./connexions/resolution";
import { identiteEnvoi } from "./connexions/portee";
import { linkedinConfigured, checkConnection } from "./linkedin";
import {
  decideLinkedInAction,
  isLinkedInRestrictionSignal,
  linkedInRampCapForDay,
  LINKEDIN_WEEKLY_WINDOW_MS,
} from "./prospection-linkedin-guard";
import { linkedinGapMs } from "./linkedin-rythme";
import { hhmmToMin, masterSendingEnabled } from "./prospection-sender";
import { fuseauUtilisatrice } from "../utils/timezone";

const SYNC_INTERVAL_MS = 15 * 60_000; // toutes les 15 minutes
const JOUR_MS = 24 * 60 * 60_000;

/** Un même profil n'est relu qu'une fois par jour. */
export const RELECTURE_MIN_MS = JOUR_MS;
/** Part du plafond du jour ouverte à la lecture : au-delà, tout le reste est gardé pour les envois. */
const PART_LECTURE = 3;

// Borne la taille du LOT lu en base par passage (coût DB/boucle, pas le budget LinkedIn —
// voir la doc de tête). 200 est généreux : la garde partagée refusera bien avant ce volume
// dès qu'un compte a épuisé son budget du jour/de la semaine.
export const LINKEDIN_SYNC_BATCH_LIMIT = 200;

/**
 * Parcourt les leads en attente d'acceptation d'invitation (enrôlés actifs, sans
 * `linkedinConnectedAt`) et stampe ceux désormais en relation 1er degré côté Unipile.
 * Chaque vérification passe par la MÊME garde de risque que l'envoi, tirant dans le MÊME
 * budget (voir la doc de tête). Renvoie le nombre de leads passés « connectés ».
 */
export async function syncLinkedInConnections(): Promise<number> {
  if (!linkedinConfigured()) return 0;
  if (!masterSendingEnabled()) {
    console.log(
      "[LinkedInSync] DRY-RUN : prospection globalement désactivée (PROSPECTION_SENDING_ENABLED) — aucune consultation LinkedIn.",
    );
    return 0;
  }

  const waiting = await storage
    .getLeadsAwaitingInvite(LINKEDIN_SYNC_BATCH_LIMIT, new Date(Date.now() - RELECTURE_MIN_MS))
    .catch((e: any) => {
      console.error("[LinkedInSync] prospects en attente illisibles :", e?.message || e);
      return [];
    });
  let updated = 0;

  const prefsCache = new Map<string, any>();
  const getPrefs = async (uid: string) => {
    if (!prefsCache.has(uid)) prefsCache.set(uid, await storage.getUserPreferences(uid));
    return prefsCache.get(uid);
  };
  // Historique PARTAGÉ avec l'envoi (même table, même fenêtre) — voir la doc de tête.
  const historyCache = new Map<string, Date[] | null>();
  // Même mécanisme que `prospection-sender.ts` (défaut Critique 1, post-commit f17af17) :
  // `prefsCache` fige le même objet pour tout le passage, donc persister une restriction
  // détectée par CE poller ne serait pas visible des leads suivants du même user sans ce Set.
  const restrictedThisPass = new Set<string>();
  // Un refus (délai, plafond, fenêtre) vaut pour le compte, pas pour un prospect : inutile de
  // reposer la question, ni de la journaliser, pour chacun des suivants.
  const refusesThisPass = new Set<string>();
  // Mode agence : le compte LinkedIn est celui du périmètre de la campagne du lead
  // (l'utilisatrice, ou le client d'un projet client) — résolu une fois par campagne.
  const identites = new Map<string, ReturnType<typeof identiteCampagne>>();

  for (const lead of waiting) {
    if (!lead.linkedinUrl) continue;
    try {
      const prefs = await getPrefs(lead.userId);
      const campaignId = lead.campaignId;
      let resolu: Awaited<ReturnType<typeof identiteCampagne>>;
      if (campaignId != null) {
        const cle = `${lead.userId}:${campaignId}`;
        if (!identites.has(cle)) identites.set(cle, identiteCampagne(lead.userId, campaignId, prefs));
        resolu = await identites.get(cle)!;
      } else {
        resolu = { portee: null, identite: identiteEnvoi(null, prefs, null) };
      }
      const { portee, identite } = resolu;
      const accountId = identite.linkedin?.accountId;
      // Compte déconnecté (webhook de statut) : pas de requête LinkedIn tant qu'il n'est pas reconnecté.
      if (!accountId || identite.linkedin?.deconnecte) continue;
      const cleCompte = `${lead.userId}|${portee ?? "utilisatrice"}`;
      if (restrictedThisPass.has(cleCompte) || refusesThisPass.has(cleCompte)) continue;

      const now = new Date();
      if (!historyCache.has(cleCompte)) {
        const since = new Date(now.getTime() - LINKEDIN_WEEKLY_WINDOW_MS);
        const ts = await storage.getLinkedInAttemptTimestampsSince(lead.userId, since, portee).catch(() => null);
        historyCache.set(cleCompte, ts);
      }
      const accountConnectedAt = identite.linkedin?.connectedAt ?? null;
      const restriction = identite.linkedin?.restriction ?? null;
      const workDayStartMin = hhmmToMin((prefs as any)?.workDayStart, 9 * 60);
      const workDayEndMin = hhmmToMin((prefs as any)?.workDayEnd, 18 * 60);
      const workDays = new Set<string>(
        ((prefs as any)?.workDays || "mon,tue,wed,thu,fri").split(",").map((d: string) => d.trim().toLowerCase()),
      );

      const historique = historyCache.get(cleCompte)!;
      if (historique && accountConnectedAt) {
        const plafondDuJour = linkedInRampCapForDay(Math.floor((now.getTime() - new Date(accountConnectedAt).getTime()) / JOUR_MS));
        const sur24h = historique.filter((d) => now.getTime() - new Date(d).getTime() < JOUR_MS).length;
        if (sur24h >= Math.floor(plafondDuJour / PART_LECTURE)) { refusesThisPass.add(cleCompte); continue; }
      }
      const derniereAction = historique?.length ? new Date(Math.max(...historique.map((d) => new Date(d).getTime()))) : null;

      const guardDecision = decideLinkedInAction({
        now,
        timezone: fuseauUtilisatrice((prefs as any)?.timezone),
        workDayStartMin, workDayEndMin, workDays,
        accountConnectedAt,
        recentSendTimestamps: historique,
        restriction,
        // Le rythme de l'envoi, plus un passage du poller : si l'envoi avait quelque chose à
        // faire partir, il a déjà pris le créneau.
        minDelayMs: derniereAction ? linkedinGapMs(derniereAction, cleCompte) + SYNC_INTERVAL_MS : 0,
      });
      if (!guardDecision.allowed) {
        refusesThisPass.add(cleCompte);
        console.log(
          `[LinkedInSync] lead ${lead.id} refusé par la garde de risque (${guardDecision.reason}) : ${guardDecision.detail}`,
        );
        continue;
      }

      const result = await checkConnection(accountId, lead.linkedinUrl);
      const attemptAt = new Date();
      try {
        await storage.recordLinkedInSendAttempt(lead.userId, lead.id, result.ok, result.ok ? null : result.error, portee);
      } catch (e: any) {
        console.error(`[LinkedInSync] échec d'enregistrement de la tentative (lead ${lead.id}) : ${String(e?.message ?? e)}`);
      }
      const hist = historyCache.get(cleCompte);
      if (hist) hist.push(attemptAt);

      if (!result.ok) {
        if (isLinkedInRestrictionSignal(result.error)) {
          restrictedThisPass.add(cleCompte);
          try {
            // Enregistrée là où vit le compte : chez l'utilisatrice, ou chez le client.
            const pause = { linkedinRestrictedAt: new Date(), linkedinRestrictedReason: result.error };
            if (portee == null) await storage.updateUserPreferences(lead.userId, pause as any);
            else await storage.upsertConnexionProjet(lead.userId, portee, pause as any);
            console.error(
              `[LinkedInSync] compte LinkedIn de l'utilisateur ${lead.userId} mis EN PAUSE (signal de restriction détecté au poll) — reprise manuelle requise.`,
            );
          } catch (e: any) {
            console.error(
              `[LinkedInSync] ÉCHEC DE PERSISTANCE de la restriction (user ${lead.userId}) — arrêt en mémoire actif pour ce passage : ${String(e?.message ?? e)}`,
            );
          }
        }
        continue;
      }

      if (result.connected) {
        await storage.setLeadLinkedinConnected(lead.id, new Date());
        updated++;
      }
    } catch (e: any) {
      // On réessaiera au prochain tick — jamais throw hors de la boucle.
      console.error(`[LinkedInSync] lead ${lead.id}:`, e?.message || e);
    }
  }

  return updated;
}

/** Démarre le poller (toutes les 15 minutes). */
export function scheduleLinkedInSync(): void {
  console.log("[LinkedInSync] Worker démarré (chaque 15 min) — poll acceptation invitations LinkedIn");
  setInterval(() => {
    syncLinkedInConnections().catch((e) => console.error("[LinkedInSync]", e?.message || e));
  }, SYNC_INTERVAL_MS);
}
