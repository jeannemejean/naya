// La vue du fil : ce que l'accueil et la campagne affichent, à partir de lectures légères
// (lectures-prospects.ts). PUR : l'étape vient d'etapes.ts, l'avis de tri de trier.ts.
import { estLeadTest } from "@shared/mode-test";
import type { CanalFil, MotifFil, PersonneFil, VueFil } from "@shared/fil-prospection";
import { marquePourRecherche } from "../email-finder";
import { estValide, RAISON_VALIDATION_MANQUANTE } from "../prospection-validation";
import { briefPerime, lireBrief } from "./brief";
import { premierDepart, type EtapeSequence } from "./creneaux";
import { compterFil, etapeDuFil } from "./etapes";
import { redactionARefaire } from "./preparation-auto";
import { propositionDeTri } from "./trier";

export interface LigneFil {
  id: number; campagneId: number | null; nom: string; poste: string | null; entreprise: string | null;
  marqueLinkedin: string | null; posteLinkedin: string | null;
  email: string | null; linkedinUrl: string | null;
  stage: string | null; validatedAt: Date | null; archivedAt: Date | null; tags: string[] | null;
  enriched: boolean | null; enrichedAt: Date | null; connecteLe: Date | null;
  rechercheEmail: unknown; attention: string | null;
  briefPresent: boolean; declencheur: unknown; briefEdite: boolean | null; briefGenereLe: string | null; briefRaison: string | null;
  verdict: string | null; confiance: string | null; verdictRaison: string | null; exclusionRaison: string | null;
  /** Un premier message est écrit sur la fiche. */
  messageFiche: boolean;
}

export interface DonneesFil {
  maintenant: Date;
  rechercheOuverte: boolean;
  campagnes: { id: number; salon: boolean }[];
  lignes: LigneFil[];
  etapes: (EtapeSequence & { campagneId: number })[];
  messages: { leadId: number; n: number; edites: number }[];
  sequences: { leadId: number; status: string; nextRunAt: Date | null; lastStepSentAt: Date | null }[];
  /** Dernier message vraiment parti, et pas revenu, vers chaque personne. */
  touches: { leadId: number; canal: CanalFil }[];
  /** Étapes de la campagne déjà parties : après « Rajouter », elles ne repartent pas. */
  envois: { leadId: number; stepOrder: number }[];
  aTraiter: number[];
}

/** L'ordre des listes : ce qui attend Jeanne d'abord, du plus pressé au moins pressé. */
const ORDRE: MotifFil[] = [
  "reponse", "linkedin", "relire", "trier", "profil", "recherche_email", "redaction",
  "programme", "invitation", "envoye", "pause", "conversation", "signe", "sans_reponse", "jamais_joint", "ecarte", "desinscrit",
];

export function construireFil(d: DonneesFil): VueFil {
  const campagnes = new Map(d.campagnes.map((c) => [c.id, c]));
  const messages = new Map(d.messages.map((m) => [m.leadId, m]));
  const sequences = new Map(d.sequences.map((s) => [s.leadId, s]));
  const touches = new Map(d.touches.map((t) => [t.leadId, t.canal]));
  const aTraiter = new Set(d.aTraiter);
  const partis = new Map<number, Set<number>>();
  for (const e of d.envois) partis.set(e.leadId, (partis.get(e.leadId) ?? new Set()).add(e.stepOrder));

  const personnes = d.lignes.flatMap((l): PersonneFil[] => {
    const campagne = l.campagneId == null ? undefined : campagnes.get(l.campagneId);
    if (!campagne) return [];
    const brief = l.briefPresent ? lireBrief({ declencheur: l.declencheur, angles: [], edite: l.briefEdite, genereLe: l.briefGenereLe, raison: l.briefRaison }) : null;
    const m = messages.get(l.id) ?? { n: 0, edites: 0 };
    const sequence = sequences.get(l.id) ?? null;
    // Écrits sur un fait trop vieux, ils seront réécrits avant tout envoi : rien à relire encore.
    const aReecrire = !!brief && !brief.edite && briefPerime(brief, d.maintenant);
    const etape = etapeDuFil({
      stage: l.stage, validatedAt: l.validatedAt, archivedAt: l.archivedAt, test: estLeadTest(l), enrichi: !!l.enriched,
      emailConnu: !!l.email, emailCherche: !!l.rechercheEmail,
      briefSansRaison: !!brief && !brief.declencheur, messages: aReecrire ? m.edites : m.n, messagesEdites: m.edites > 0,
      redactionPrevue: redactionARefaire({
        stage: l.stage, enriched: l.enriched, enrichedAt: l.enrichedAt, linkedinMessage: l.messageFiche, prospectBrief: brief,
      }, d.maintenant),
      connecte: !!l.connecteLe, sequence, attention: l.attention, conversationATraiter: aTraiter.has(l.id),
      linkedinAEnvoyer: sequence?.status === "awaiting_linkedin", touche: touches.has(l.id), dernierCanal: touches.get(l.id) ?? null,
    }, { maintenant: d.maintenant, rechercheOuverte: d.rechercheOuverte });
    if (!etape) return [];

    const fiche = { company: l.entreprise, role: l.poste, enrichedProfile: { linkedin: { company: l.marqueLinkedin } } };
    const marque = marquePourRecherche(fiche as any);
    const connecte = !!l.connecteLe;
    let programme = etape.motif === "programme" && sequence?.nextRunAt;
    const premier = programme
      ? premierDepart(d.etapes.filter((e) => e.campagneId === campagne.id), { email: !!l.email, linkedin: !!l.linkedinUrl, connecte }, partis.get(l.id)) : null;
    // L'invitation d'avant « Rajouter » décide de la suite : une date serait fausse.
    if (premier?.recul === null) { programme = null; etape.motif = "invitation"; }
    const trier = etape.motif === "trier";
    return [{
      id: l.id, nom: l.nom, poste: l.poste ?? l.posteLinkedin, entreprise: l.entreprise ?? marque, campagneId: campagne.id, ...etape,
      canal: programme && premier ? (premier.etape.channel === "linkedin" ? "linkedin" : "email") : etape.motif === "invitation" ? "linkedin" : touches.get(l.id) ?? null,
      le: (programme ? sequence!.nextRunAt! : sequence?.lastStepSentAt)?.toISOString() ?? null,
      email: l.email, emailCherche: !!l.rechercheEmail, linkedin: !!l.linkedinUrl, connecte, valide: estValide(l.validatedAt),
      raison: trier ? l.verdictRaison : etape.motif === "ecarte" ? l.exclusionRaison : ["relire", "pause"].includes(etape.motif) && l.attention !== RAISON_VALIDATION_MANQUANTE ? l.attention : null,
      avis: trier ? propositionDeTri({ verdict: l.verdict, confiance: l.confiance, marque, salon: campagne.salon }) : null,
    }];
  });

  const rang = (p: PersonneFil) => ORDRE.indexOf(p.motif);
  personnes.sort((a, b) => rang(a) - rang(b)
    || (a.motif === "programme" ? (a.le ?? "").localeCompare(b.le ?? "") : (b.le ?? "").localeCompare(a.le ?? "")) || a.id - b.id);
  return { comptes: compterFil(personnes), personnes };
}
