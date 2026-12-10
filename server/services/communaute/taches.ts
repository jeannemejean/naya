// Communauté (chantier 4) : les tâches de la journée tirées de l'état des messages. Une tâche par
// message important ou privé, UNE tâche groupée par compte et par jour pour le reste, et la revue
// quotidienne des réponses de Naya pendant le rodage. Idempotent : relancé à chaque tour.
import type { InsertTask, MessageCommunaute, ReglageCommunaute } from "@shared/schema";
import { enRodage, finFenetre, jourParis } from "./pur";

const A_TRAITER = ["a_toi", "a_verifier"];
const RAISON_MAX = 60;
const URGENT_AVANT_H = 3;

export interface TacheVue { id: number; title: string; completed: boolean; scheduledDate?: string | null; urgent?: boolean; createdAt?: Date | null }

export interface DepsTaches {
  comptes(userId: string): Promise<{ id: number; accountName: string; projectId: number | null }[]>;
  reglage(compte: { id: number; userId: string; projectId: number | null }): Promise<ReglageCommunaute>;
  majReglage(compteId: number, patch: Partial<ReglageCommunaute>): Promise<void>;
  /** Les messages du compte à traiter ou porteurs d'une tâche encore à suivre. */
  messagesDuCompte(userId: string, compteId: number): Promise<MessageCommunaute[]>;
  tache(id: number): Promise<TacheVue | null>;
  createTask(t: InsertTask): Promise<{ id: number }>;
  updateTask(id: number, patch: Partial<InsertTask>): Promise<void>;
  completeTask(id: number): Promise<void>;
  majMessage(id: number, patch: Partial<MessageCommunaute>): Promise<void>;
  reponsesAutoEnvoyeesDuJour(compteId: number, jour: string): Promise<number>;
  now(): Date;
}

const heureMinuteParis = (d: Date) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

const aSaTache = (m: MessageCommunaute) => m.important || m.type === "message_prive";

function titreMessage(m: MessageCommunaute, compte: string): string {
  const raison = (m.raison ?? "").trim();
  const court = raison.length > RAISON_MAX ? `${raison.slice(0, RAISON_MAX - 1).trimEnd()}…` : raison;
  const avant = m.type === "message_prive" ? ` avant ${heureMinuteParis(finFenetre(m.recuLe))}` : "";
  // Un nom LinkedIn (« Prénom Nom ») n'est pas un identifiant : pas d'@.
  const qui = /\s/.test(m.auteurHandle) ? m.auteurHandle : `@${m.auteurHandle}`;
  return `Répondre à ${qui} (${compte})${court ? ` — ${court}` : ""}${avant}`;
}

const titreGroupe = (n: number, compte: string) => `Répondre à ${n} message${n > 1 ? "s" : ""} — ${compte}`;

async function cocherSiOuverte(deps: DepsTaches, id: number | null): Promise<void> {
  if (id == null) return;
  const t = await deps.tache(id);
  if (t && !t.completed) await deps.completeTask(id);
}

export async function synchroniserTaches(deps: DepsTaches, userId: string): Promise<void> {
  const maintenant = deps.now();
  const jour = jourParis(maintenant);
  for (const compte of await deps.comptes(userId)) {
    const reglage = await deps.reglage({ ...compte, userId });
    const projectId = reglage.projectId ?? compte.projectId ?? null;
    const messages = await deps.messagesDuCompte(userId, compte.id);
    const aTraiter = messages.filter((m) => A_TRAITER.includes(m.statut));

    // 1. Une tâche par message important ou privé.
    for (const m of aTraiter.filter(aSaTache)) {
      const urgent = m.type === "message_prive" && finFenetre(m.recuLe).getTime() - maintenant.getTime() <= URGENT_AVANT_H * 3600_000;
      if (m.tacheId == null) {
        const t = await deps.createTask({
          userId, projectId, title: titreMessage(m, compte.accountName), type: "content", category: "engagement",
          scheduledDate: jour, estimatedDuration: 10, source: "communaute", urgent,
          actionData: { lien: `/communaute?message=${m.id}` },
        } as InsertTask);
        await deps.majMessage(m.id, { tacheId: t.id });
        m.tacheId = t.id;
      } else if (urgent) {
        const t = await deps.tache(m.tacheId);
        if (t && !t.completed && !t.urgent) await deps.updateTask(m.tacheId, { urgent: true });
      }
    }

    // 2. Les tâches de messages qui ne sont plus à traiter sont cochées.
    for (const m of messages) {
      if (m.tacheId != null && !A_TRAITER.includes(m.statut)) await cocherSiOuverte(deps, m.tacheId);
    }

    // 3. Une tâche groupée par compte et par jour pour les autres.
    const autres = aTraiter.filter((m) => !aSaTache(m)).length;
    let groupe = reglage.tacheGroupeeId != null ? await deps.tache(reglage.tacheGroupeeId) : null;
    if (groupe && reglage.tacheGroupeeDate !== jour) {
      if (!groupe.completed) await deps.completeTask(groupe.id);
      groupe = null;
    }
    if (autres === 0) {
      if (groupe && !groupe.completed) await deps.completeTask(groupe.id);
    } else if (!groupe || groupe.completed) {
      const t = await deps.createTask({
        userId, projectId, title: titreGroupe(autres, compte.accountName), type: "content", category: "engagement",
        scheduledDate: jour, estimatedDuration: Math.min(60, 5 + autres * 2), source: "communaute",
        actionData: { lien: `/communaute?compte=${compte.id}` },
      } as InsertTask);
      await deps.majReglage(compte.id, { tacheGroupeeId: t.id, tacheGroupeeDate: jour });
    } else if (groupe.title !== titreGroupe(autres, compte.accountName)) {
      await deps.updateTask(groupe.id, { title: titreGroupe(autres, compte.accountName) });
    }

    // 4. Pendant le rodage : la revue des réponses de Naya, une par jour. Reconnue par son jour de
    // CRÉATION : le planning la déplace parfois à un autre jour (le 8 déc. 2026, chaque déplacement
    // en avait créé une nouvelle). Celle d'un jour passé encore ouverte est cochée.
    const revue = reglage.tacheRevueId != null ? await deps.tache(reglage.tacheRevueId) : null;
    const revueDuJour = revue && revue.createdAt != null && jourParis(new Date(revue.createdAt)) === jour ? revue : null;
    const vueAujourdhui = reglage.revueVueLe != null && jourParis(reglage.revueVueLe) === jour;
    if (revue && !revue.completed && (!revueDuJour || vueAujourdhui)) await deps.completeTask(revue.id);
    if (!revueDuJour && enRodage(reglage.rodageJusqua, maintenant) && !vueAujourdhui) {
      const n = await deps.reponsesAutoEnvoyeesDuJour(compte.id, jour);
      if (n > 0) {
        const t = await deps.createTask({
          userId, projectId, title: `Jeter un œil aux réponses de Naya (${n})`, type: "content", category: "engagement",
          scheduledDate: jour, scheduledTime: "17:30", estimatedDuration: 5, source: "communaute",
          actionData: { lien: "/communaute?onglet=journal" },
        } as InsertTask);
        await deps.majReglage(compte.id, { tacheRevueId: t.id });
      }
    }
  }
}
