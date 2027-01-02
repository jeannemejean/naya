// « Programmer l'envoi » (spec 2027-01-02) : valider et lancer ne font plus qu'un geste. Le clic de
// Jeanne est la décision humaine qu'exige prospection-validation.ts ; aucun minuteur n'appelle ce
// fichier. Un refus ne laisse jamais une personne validée sans date. Accès injectés : testé sans base.
import { estLeadTest } from "@shared/mode-test";
import type { AcceptationEnvoi, BilanProgrammation, RefusProgrammation } from "@shared/fil-prospection";
import { memeEntreprise } from "../prospection-entreprises";
import { estValide, peutReprendreSequence, ETAPE_EN_ATTENTE_DE_VALIDATION } from "../prospection-validation";
import { estRaisonSalon } from "../salons/retenue";
import { lireGarde } from "../sequence-distinct";
import { creneauxLibres, premierDepart, rythmeDe, type EntreeCreneaux, type EtapeSequence } from "./creneaux";

type Etat = { status: string; nextRunAt: Date | null; lastStepSentAt: Date | null };
type Defaut = { code: string; raison: string };

export interface DepsProgrammer {
  maintenant(): Date;
  horaires(userId: string): Promise<Pick<EntreeCreneaux, "nowMin" | "jour" | "debutMin" | "finMin" | "joursOuvres">>;
  /** Rythmes choisis, premiers départs prévus ou faits aujourd'hui, étapes de la séquence. */
  depart(userId: string, campagneId: number): Promise<{ salves: { id: number; parJour: number }[]; occupes: Date[]; etapes: EtapeSequence[] }>;
  lead(userId: string, id: number): Promise<any>;
  etat(leadId: number): Promise<Etat | null | undefined>;
  desinscrit(userId: string, leadId: number): Promise<boolean>;
  ontRepondu(userId: string, projectId: number | null): Promise<{ company: string | null; email: string | null }[]>;
  messagesARevoir(userId: string, lead: any): Promise<{ stepId: number; canal: string; defauts: Defaut[] }[]>;
  accepterMessages(userId: string, lead: any): Promise<unknown>;
  valider(userId: string, leadId: number): Promise<unknown>;
  devalider(userId: string, leadId: number): Promise<unknown>;
  /** Relance une séquence déjà commencée que le robot retenait. */
  reprendre(userId: string, lead: any): Promise<unknown>;
  creerSalve(userId: string, campagneId: number, parJour: number): Promise<{ id: number; parJour: number }>;
  supprimerSalve(userId: string, id: number): Promise<unknown>;
  /** Rangs des étapes déjà parties vers cette personne. */
  dejaPartis(leadId: number, campagneId: number): Promise<ReadonlySet<number>>;
  /**
   * `ancre` : d'où court le délai de la première étape, pour qu'elle parte bien à `le`. `publicVerifie` :
   * la règle du public (relations LinkedIn) l'avait sortie, Jeanne l'a rajoutée, sa décision l'emporte.
   */
  enroler(userId: string, campagneId: number, leadId: number, o: { salveId: number; le: Date; ancre: Date | null; publicVerifie: boolean }): Promise<boolean>;
  /** Rend un accord retiré à tort, à sa date d'origine. */
  rendreAccord(userId: string, leadId: number, le: Date): Promise<unknown>;
  /** Arrête la séquence comme le dit `sortieDeSequence` ; faux si c'est trop tard. */
  retirer(userId: string, leadId: number, accordLe: Date | null): Promise<boolean>;
  synchroniser(userId: string, campagneId: number): Promise<unknown>;
}

export type IssueProgrammation = ({ ok: true } & BilanProgrammation) | { ok: false; raison: "campagne_en_pause" | "sans_sequence" | "sans_jour" };

const JOUR_MS = 86_400_000;

/**
 * Ce que devient la séquence d'une personne quand Jeanne annule. Trop tard (« parti ») seulement si un
 * message est parti DEPUIS son accord, ou part en ce moment : ceux d'avant ne sont pas annulés, leur
 * suite s'arrête (« pause »). Rien n'est jamais parti : la séquence s'efface.
 */
export function sortieDeSequence(
  etat: Etat | null | undefined, envois: { status: string; sentAt: Date | null }[], accordLe: Date | null,
): "absente" | "efface" | "pause" | "parti" {
  if (!etat) return "absente";
  if (!["active", "paused"].includes(etat.status) || envois.some((e) => e.status === "claimed")) return "parti";
  const partis = [etat.lastStepSentAt, ...envois.map((e) => (e.status === "sent" ? e.sentAt ?? new Date(0) : null))].filter((d) => d != null);
  if (accordLe && partis.some((d) => d.getTime() >= accordLe.getTime())) return "parti";
  return partis.length ? "pause" : "efface";
}

/** Une campagne à la fois : deux clics rapprochés prendraient le même créneau. */
const files = new Map<string, Promise<unknown>>();
function aLaSuite<T>(cle: string, travail: () => Promise<T>): Promise<T> {
  const suite = (files.get(cle) ?? Promise.resolve()).catch(() => {}).then(travail);
  files.set(cle, suite);
  void suite.catch(() => {}).finally(() => { if (files.get(cle) === suite) files.delete(cle); });
  return suite;
}

export function programmer(
  userId: string, campagne: { id: number; projectId?: number | null; status?: string | null }, leadIds: number[],
  o: { accepter?: readonly AcceptationEnvoi[] }, deps: DepsProgrammer,
): Promise<IssueProgrammation> {
  return aLaSuite(`c${campagne.id}`, async () => {
    if (campagne.status !== "active") return { ok: false, raison: "campagne_en_pause" };
    const [depart, horaires, repondus] = await Promise.all([
      deps.depart(userId, campagne.id), deps.horaires(userId), deps.ontRepondu(userId, campagne.projectId ?? null),
    ]);
    if (!depart.etapes.length) return { ok: false, raison: "sans_sequence" };

    const ids = [...new Set(leadIds)], accepte = new Set(o.accepter);
    const parJour = rythmeDe(depart.salves);
    const creneaux = creneauxLibres({ ...horaires, nombre: ids.length, parJour, occupes: depart.occupes, maintenant: deps.maintenant() });
    if (ids.length && !creneaux.length) return { ok: false, raison: "sans_jour" };

    const bilan: BilanProgrammation = { programmes: [], refus: [] };
    const refuser = (leadId: number, raison: RefusProgrammation, defauts?: Defaut[]) => { bilan.refus.push({ leadId, raison, ...(defauts ? { defauts } : {}) }); };
    let salve = depart.salves.reduce<{ id: number; parJour: number } | null>((a, s) => (!a || s.id > a.id ? s : a), null);
    let salveNeuve = false, inscrits = 0, change = false;

    for (const leadId of ids) {
      const lead = await deps.lead(userId, leadId);
      if (!lead || lead.prospectionCampaignId !== campagne.id || lead.archivedAt || estLeadTest(lead)) { refuser(leadId, "introuvable"); continue; }
      const etat = await deps.etat(leadId);
      const valide = estValide(lead.validatedAt ?? null);
      const enCours = !!etat && ["active", "awaiting_linkedin"].includes(etat.status);
      const premier = premierDepart(depart.etapes, { email: !!lead.email, linkedin: !!lead.linkedinUrl, connecte: !!lead.linkedinConnectedAt }, await deps.dejaPartis(leadId, campagne.id));
      const attend = premier?.recul === null ? { attend: true as const } : {};
      if (enCours && valide) {
        // Second clic sur la même personne : même réponse que le premier.
        if (!etat!.lastStepSentAt && etat!.nextRunAt) bilan.programmes.push({ leadId, le: etat!.nextRunAt.toISOString(), ...attend });
        else refuser(leadId, "deja_en_route");
        continue;
      }
      if (await deps.desinscrit(userId, leadId)) { refuser(leadId, "desinscrit"); continue; }
      if (!premier) { refuser(leadId, "sans_canal"); continue; }
      // Déjà commencée, arrêtée faute d'accord ou par un message de salon : elle repart où elle en était.
      const aReprendre = enCours || (!!etat?.lastStepSentAt && etat.status === "paused" && (!valide || estRaisonSalon(lireGarde(lead)?.attention)));
      if (!aReprendre && lead.stage !== ETAPE_EN_ATTENTE_DE_VALIDATION && !peutReprendreSequence(lead, etat)) { refuser(leadId, "pas_prete"); continue; }
      if (!accepte.has("collegue_a_repondu") && repondus.some((r) => memeEntreprise(lead, r))) { refuser(leadId, "collegue_a_repondu"); continue; }
      const aRevoir = await deps.messagesARevoir(userId, lead);
      if (aRevoir.length) {
        if (!accepte.has("a_revoir")) { refuser(leadId, "a_revoir", aRevoir.flatMap((m) => m.defauts)); continue; }
        await deps.accepterMessages(userId, lead);
      }

      if (aReprendre) {
        // Même déjà validée : l'accord date de ce clic, et « Annuler » sait ce qui est parti depuis.
        await deps.valider(userId, leadId);
        await deps.reprendre(userId, lead);
        change = true;
        bilan.programmes.push({ leadId, le: ((enCours && etat!.nextRunAt) || deps.maintenant()).toISOString() });
        continue;
      }

      if (!salve) { salve = await deps.creerSalve(userId, campagne.id, parJour); salveNeuve = true; }
      if (!valide) await deps.valider(userId, leadId);
      const le = creneaux[inscrits];
      // Sans adresse, l'e-mail est sauté et l'invitation attendrait encore son délai.
      const ancre = le && premier.recul !== null ? new Date(le.getTime() - premier.recul * JOUR_MS) : null;
      const inscrit = !!le && await deps.enroler(userId, campagne.id, leadId, { salveId: salve.id, le, ancre, publicVerifie: !!lead.exclusionRaison }).catch((e: any) => {
        console.error(`[prospection/programmer] prospect ${leadId} :`, e?.message);
        return false;
      });
      if (!inscrit) {
        if (!valide) await deps.devalider(userId, leadId);
        refuser(leadId, "echec");
        continue;
      }
      inscrits++; change = true;
      bilan.programmes.push({ leadId, le: le.toISOString(), ...attend });
    }
    if (salveNeuve && inscrits === 0) await deps.supprimerSalve(userId, salve!.id);
    if (change) await deps.synchroniser(userId, campagne.id);
    return { ok: true, ...bilan };
  });
}

/** « Annuler » et « Ne pas envoyer » : la personne revient dans « À toi » tant que rien n'est parti. */
export async function deprogrammer(userId: string, leadIds: number[], deps: DepsProgrammer): Promise<{ retires: number[]; partis: number[] }> {
  const bilan = { retires: [] as number[], partis: [] as number[] };
  const campagnes = new Set<number>();
  for (const leadId of new Set(leadIds)) {
    const lead = await deps.lead(userId, leadId);
    if (!lead) continue;
    const accordLe = estValide(lead.validatedAt ?? null) ? lead.validatedAt as Date : null;
    // L'accord d'abord : le robot le relit juste avant d'envoyer (prospection-sender.ts).
    await deps.devalider(userId, leadId);
    if (await deps.retirer(userId, leadId, accordLe)) {
      bilan.retires.push(leadId);
      if (lead.prospectionCampaignId) campagnes.add(lead.prospectionCampaignId);
    } else {
      if (accordLe) await deps.rendreAccord(userId, leadId, accordLe);
      bilan.partis.push(leadId);
    }
  }
  for (const c of campagnes) await deps.synchroniser(userId, c);
  return bilan;
}
