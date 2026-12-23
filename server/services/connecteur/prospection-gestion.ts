// Connecteur : Claude gère toute la prospection (demande de Jeanne, 14 déc. 2026).
//
// Chaque fonction traduit les arguments d'un outil en appels des routes de l'écran (pont.ts) et
// leurs réponses en texte pour Claude. Aucune logique métier ici : les effets (séquence arrêtée,
// compteur de validation, apprentissage) sont ceux de la route. Envoyer, valider, inscrire,
// ouvrir une salve et supprimer passent par l'accord en deux temps (confirmation.ts).
import type { Appeler } from "./pont";
import { codeAccord, verifierAccord } from "./confirmation";
import { createHash } from "node:crypto";
import { ETAPES_PROSPECT } from "../prospection-validation";
import { ENROLEMENT_DIRECT_MAX } from "../prospection-salves";
import { phraseLangue } from "@shared/langue-prospect";

export interface DepsGestion { appeler: Appeler; secret: () => string; maintenant: () => Date }
export type Resultat = { ok: boolean; message: string };

/** Miroir de RAISONS_ECART (prospection/regles-apprises.ts, qui tire la base) ; la route revérifie. */
export const RAISONS_ECART = ["trop_long", "pas_mon_ton", "faux", "hors_sujet", "autre"] as const;
export const MAX_SUPPRESSION = 100;

const ok = (message: string): Resultat => ({ ok: true, message });
const ko = (message: string): Resultat => ({ ok: false, message });
const sansAccent = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const jour = (d: unknown) => (d ? String(d).slice(0, 16).replace("T", " ") : "?");
// Date courte du suivi, comme à l'écran (« 12 déc. »).
const fmtCourt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });
const court = (d: unknown) => (d ? fmtCourt.format(new Date(String(d))) : "?");
const ROLES_FR: Record<string, string> = {
  invitation: "invitation", premier_message: "message après acceptation", email_ouverture: "premier e-mail", relance: "relance", cloture: "dernière relance",
};
const ETATS_FR: Record<string, string> = {
  a_valider: "à valider", prets: "prêts", en_cours: "en cours", ont_repondu: "ont répondu", termines: "terminés", ecartes: "écartés", autres: "autres",
};
const A_FAIRE_FR: Record<string, string> = {
  a_valider: "à valider", linkedin_a_envoyer: "message(s) LinkedIn à envoyer à la main", reponses_a_traiter: "réponse(s) à traiter",
  retenus_sans_validation: "séquence(s) retenue(s) faute de validation", prets_pour_salve: "prêt(s) pour une salve",
};
const ACTIONS_FR: Record<string, string> = {
  valider: "valider ses messages", linkedin_a_envoyer: "envoyer à la main le message LinkedIn préparé",
  repondre: "traiter sa réponse", invitation_acceptee: "dire si l'invitation est acceptée",
};

/** « À toi de jouer » d'une campagne, en tête de liste (même calcul que le bandeau de l'écran). */
async function enTeteCampagne(d: DepsGestion, userId: string, campagneId: number): Promise<string[]> {
  const r = await d.appeler(userId, "GET", `/api/prospection/a-faire?campagneId=${campagneId}`);
  if (!reussi(r.statut) || !r.corps) return [];
  const lignes = (r.corps.lignes ?? []).map((l: any) =>
    `À toi de jouer : ${l.nombre} ${l.type === "a_valider" ? "prospect(s) à valider" : A_FAIRE_FR[l.type] ?? l.type} (${l.prospectIds.map((i: number) => `#${i}`).join(", ")})`);
  const comptes = r.corps.comptes?.[campagneId] ?? {};
  const etats = Object.entries(comptes).filter(([, n]) => (n as number) > 0).map(([e, n]) => `${ETATS_FR[e] ?? e} ${n}`);
  return [...lignes, ...(etats.length ? [`États : ${etats.join(" · ")}`] : [])];
}
const REACTIONS_FR: Record<string, string> = { like: "a aimé", commentaire: "a commenté" };
const COMPTES_FR: Record<string, string> = {
  perso: "un post LinkedIn de l'utilisatrice", page: "un post de sa page LinkedIn d'entreprise", instagram: "un post Instagram de l'utilisatrice",
};
const reactionFr = (e: any): string => (e.reaction?.genre === "abonne"
  ? "s'est abonné(e) au compte de l'utilisatrice"
  : `${REACTIONS_FR[e.reaction?.genre] ?? "a réagi à"} ${COMPTES_FR[e.reaction?.compte] ?? "un post de l'utilisatrice"}${e.texte ? ` « ${e.texte} »` : ""}`);

/** Où on en est et le fil daté d'un prospect (GET /api/leads/:id/suivi). */
function blocSuivi(s: any): string[] {
  const fil = (s.fil ?? []).map((e: any) => {
    const role = ROLES_FR[e.role] ?? e.role ?? "";
    const cond = e.conditionAVenir === "si_acceptee" ? " (si l'invitation est acceptée)" : e.conditionAVenir === "si_non_acceptee" ? " (si l'invitation n'est pas acceptée)" : "";
    if (e.type === "reaction") return `- le ${court(e.date)}, ${reactionFr(e)}`;
    if (e.type === "recu") return `- reçu le ${court(e.date)} · ${e.texte}`;
    if (e.type === "sortant") return `- envoyé hors séquence le ${court(e.date)} · ${e.texte}`;
    if (e.type === "envoi_en_cours") return `- envoi en cours · ${role}`;
    if (e.type === "envoye") {
      return `- envoyé le ${court(e.date)} · ${role}${e.sansNote ? " (sans note)" : ""}${e.accepteeLe ? ` · acceptée le ${court(e.accepteeLe)}` : ""}${e.texte ? `\n  ${e.texte}` : ""}`;
    }
    return `- ${e.date ? `prévu le ${court(e.date)}${e.dateEstimee ? " (estimé)" : ""}` : "à venir"} · ${role} (etapeId ${e.stepId})${cond}`;
  });
  const action = s.action ? `\nCe qui l'attend : ${ACTIONS_FR[s.action.type] ?? s.action.type}` : "";
  const autres: number[] = s.langue?.autres ?? [];
  const langue = s.langue ? `\nLangue : ${phraseLangue(s.langue)}${autres.length ? ` ; pas encore dans cette langue : etapeId ${autres.join(", ")}` : ""}` : "";
  return [`## Où on en est\n${s.etat?.phrase ?? "?"}${action}${langue}`, `## Fil (le texte des messages à venir est plus bas)\n${fil.join("\n") || "(rien encore)"}`];
}

const MESSAGES: Record<string, string> = {
  not_found: "introuvable (ou pas à elle)",
  no_ids: "aucun identifiant fourni",
  invalid_campaign: "campagne invalide",
  campaign_not_found: "campagne introuvable",
  corps_requis: "le texte ne peut pas être vide (seule une invitation LinkedIn peut partir sans note)",
  raison_invalide: `raison invalide (${RAISONS_ECART.join(", ")})`,
  preuve_inconnue: "preuve inconnue ou non validée",
  envoi_en_cours: "un envoi lui part en ce moment même, réessaie dans une minute",
  lead_test: "c'est un prospect test : il ne reçoit que sa première touche",
  deja_en_sequence: "déjà en séquence",
  unsubscribed: "désinscrit : il ne peut plus être contacté",
  no_sequence_defined: "la campagne n'a pas de séquence",
  no_campaign: "le prospect n'a pas de campagne",
  campagne_inactive: "la campagne est en pause",
  salve_invalide: "nombre ou rythme invalide",
  deja_en_cours: "déjà en cours",
  chemin_refuse: "action non permise par le connecteur",
  deja_repondu: "elle a déjà répondu après ce message : c'était bien une réponse",
};

/** Un refus de route en phrase lisible. */
export function traduire(statut: number, corps: any): string {
  const code = typeof corps === "object" && corps ? (corps.raison ?? corps.message ?? corps.code) : corps;
  if (typeof code === "string" && MESSAGES[code]) return `Refusé : ${MESSAGES[code]}.`;
  if (statut === 404) return "Refusé : introuvable (ou pas à elle).";
  if (statut === 401) return "Refusé : la connexion à Naya a expiré, reconnecte le connecteur.";
  if (typeof code === "string" && code) return `Refusé (${statut}) : ${code}.`;
  return `Refusé (${statut}).`;
}
const reussi = (statut: number) => statut >= 200 && statut < 300;

// ── Accord en deux temps ──────────────────────────────────────────────────────────────────
export const PHRASE_ACCORD = "Rien n'est fait pour l'instant. Montre-lui ceci tel quel et attends son « oui » explicite ; puis rappelle avec exactement les mêmes arguments et confirmation";

/** null = accord valide, l'action peut partir ; sinon le Resultat à renvoyer (aperçu ou refus). */
export function accord(d: DepsGestion, userId: string, action: string, args: unknown, confirmation: string | undefined, apercu: string): Resultat | null {
  if (!confirmation) {
    return ok(`${apercu}\n\n${PHRASE_ACCORD} « ${codeAccord(d.secret(), userId, action, args, d.maintenant())} » (valable 10 minutes).`);
  }
  const v = verifierAccord(d.secret(), userId, action, args, confirmation, d.maintenant());
  if (v === "ok") return null;
  const pourquoi = v === "expire" ? "le code a expiré" : v === "deja_utilise" ? "ce code a déjà servi"
    : "le code ne correspond pas à ces arguments (quelque chose a changé depuis l'aperçu)";
  return ko(`Rien n'a été fait : ${pourquoi}. Rappelle sans confirmation pour obtenir un nouvel aperçu, montre-le-lui et attends son accord.`);
}

// ── Lecture ───────────────────────────────────────────────────────────────────────────────
async function tousLesProspects(d: DepsGestion, userId: string): Promise<any[] | Resultat> {
  const r = await d.appeler(userId, "GET", "/api/leads");
  if (!reussi(r.statut) || !Array.isArray(r.corps)) return ko(traduire(r.statut, r.corps));
  return r.corps;
}

function ligneProspect(l: any): string {
  const etat = [l.stage ?? "identified", l.validatedAt ? "validé" : null].filter(Boolean).join(", ");
  return `- #${l.id} · ${l.name}${l.company ? ` · ${l.company}` : ""}${l.role ? ` (${l.role})` : ""} · ${etat}${l.prospectionCampaignId ? ` · campagne #${l.prospectionCampaignId}` : ""}`;
}

export async function lireProspects(
  d: DepsGestion, userId: string,
  a: { campagneId?: number; etape?: string; recherche?: string; prospectId?: number; limite?: number },
): Promise<Resultat> {
  const tous = await tousLesProspects(d, userId);
  if (!Array.isArray(tous)) return tous;
  if (a.prospectId != null) {
    const l = tous.find((x) => x.id === a.prospectId);
    if (!l) return ko(`Prospect #${a.prospectId} introuvable. Appelle naya_prospects sans prospectId pour la liste.`);
    return ok(await detail(d, userId, l));
  }
  const q = a.recherche ? sansAccent(a.recherche) : null;
  const filtres = tous.filter((l) =>
    (a.campagneId == null || l.prospectionCampaignId === a.campagneId)
    && (!a.etape || (l.stage ?? "identified") === a.etape)
    && (!q || sansAccent(`${l.name} ${l.company ?? ""} ${l.email ?? ""}`).includes(q)));
  const limite = Math.min(Math.max(a.limite ?? 50, 1), 200);
  const vus = filtres.slice(0, limite);
  if (!vus.length) return ok("Aucun prospect ne correspond.");
  const tete = a.campagneId != null ? await enTeteCampagne(d, userId, a.campagneId) : [];
  return ok([
    ...tete,
    `${filtres.length} prospect(s)${filtres.length > limite ? ` (les ${limite} premiers ; affine avec campagneId, etape ou recherche)` : ""}. Détail d'un prospect (messages, séquence, discussion) : naya_prospects avec prospectId.`,
    ...vus.map(ligneProspect),
  ].join("\n"));
}

async function detail(d: DepsGestion, userId: string, l: any): Promise<string> {
  const [suivi, msgs, seq, convs] = await Promise.all([
    d.appeler(userId, "GET", `/api/leads/${l.id}/suivi`),
    d.appeler(userId, "GET", `/api/leads/${l.id}/step-messages`),
    d.appeler(userId, "GET", `/api/leads/${l.id}/sequence-state`),
    d.appeler(userId, "GET", "/api/reponses"),
  ]);
  const blocs: string[] = [
    `## Prospect #${l.id} · ${l.name}`,
    [
      l.company ? `Entreprise : ${l.company}` : null, l.role ? `Poste : ${l.role}` : null, l.sector ? `Secteur : ${l.sector}` : null,
      `E-mail : ${l.email ?? "(aucun)"}`, `LinkedIn : ${l.linkedinUrl ?? "(aucun)"}`,
      `Étape : ${l.stage ?? "identified"}`, `Validé : ${l.validatedAt ? `oui (${jour(l.validatedAt)})` : "non"}`,
      `Campagne : ${l.prospectionCampaignId ? `#${l.prospectionCampaignId}` : "(aucune)"}`,
      l.linkedinConnectedAt ? `Invitation LinkedIn acceptée : ${jour(l.linkedinConnectedAt)}` : null,
      l.notes ? `Notes : ${l.notes}` : null,
    ].filter(Boolean).join("\n"),
  ];
  if (reussi(suivi.statut) && suivi.corps?.etat) blocs.push(...blocSuivi(suivi.corps));
  if (reussi(msgs.statut) && Array.isArray(msgs.corps)) {
    blocs.push("## Messages de séquence (etapeId pour naya_message_sequence)\n" + (msgs.corps.length ? msgs.corps.map((m: any) =>
      `- étape ${m.stepOrder} (id ${m.stepId}) · ${m.channel} · ${m.role ?? "?"}${m.edited ? " · écrit avec elle" : ""}\n`
      + (m.body == null ? "  (pas encore rédigé : Naya l'écrira)" : m.body === "" ? "  (invitation sans note)" : `${m.subject ? `  Objet : ${m.subject}\n` : ""}  ${m.body}`)
      + (m.defauts?.length ? `\n  À revoir : ${m.defauts.map((x: any) => x?.message ?? x?.code ?? x).join(" ; ")}` : "")).join("\n") : "(aucune étape)"));
  }
  if (reussi(seq.statut)) {
    const s = seq.corps;
    blocs.push(`## Séquence\n${s ? `${s.status} · étape ${s.currentStep ?? "?"}${s.nextRunAt ? ` · prochain envoi ${jour(s.nextRunAt)}` : ""}${s.pauseReason ? ` · ${s.pauseReason}` : ""}` : "pas en séquence"}`);
  }
  if (reussi(convs.statut) && Array.isArray(convs.corps)) {
    const siennes = convs.corps.filter((c: any) => c.leadId === l.id);
    for (const c of siennes.slice(0, 3)) {
      const r = await d.appeler(userId, "GET", `/api/reponses/${c.id}`);
      if (!reussi(r.statut)) continue;
      const conv = r.corps?.conversation ?? c;
      const fil = (r.corps?.messages ?? []).map((m: any) => {
        const id = String(m.id ?? "");
        const ref = id.startsWith("inbox-") ? ` · message ${id.slice(6)}` : "";
        const qui = m.sens === "entrant" ? "Prospect" : m.nature === "nous" ? "Elle" : "Sortant";
        const relance = m.relance ? `\n  Relance : ${JSON.stringify(m.relance)}` : "";
        return `- ${jour(m.sentAt)} · ${qui} · ${m.canal ?? ""}${ref}${m.nature && m.sens === "entrant" ? ` · ${m.nature}` : ""}\n  ${m.subject ? `Objet : ${m.subject}\n  ` : ""}${m.body ?? ""}${relance}`;
      });
      blocs.push(`## Discussion #${conv.id} · ${conv.statut} · ${conv.channel ?? ""} (conversationId pour naya_discussion et naya_envoyer_reponse ; messageId = « message N »)\n${fil.join("\n") || "(vide)"}`);
    }
  }
  return blocs.join("\n\n");
}

// ── Modification ──────────────────────────────────────────────────────────────────────────
async function prospect(d: DepsGestion, userId: string, id: number): Promise<any> {
  const tous = await tousLesProspects(d, userId);
  if (!Array.isArray(tous)) return tous;
  return tous.find((l) => l.id === id) ?? ko(`Prospect #${id} introuvable.`);
}

const COLONNES: Record<string, string> = {
  nom: "name", entreprise: "company", poste: "role", secteur: "sector", email: "email", linkedin: "linkedinUrl", notes: "notes", etape: "stage",
};

export async function modifierProspect(
  d: DepsGestion, userId: string,
  a: { prospectId: number; nom?: string; entreprise?: string; poste?: string; secteur?: string; email?: string; linkedin?: string; notes?: string; etape?: string; langue?: "fr" | "en"; brief?: Record<string, unknown>; campagneId?: number; archiver?: boolean; confirmation?: string },
): Promise<Resultat> {
  if (a.etape !== undefined && !(ETAPES_PROSPECT as readonly string[]).includes(a.etape)) {
    return ko(`Étape inconnue « ${a.etape} ». Étapes : ${ETAPES_PROSPECT.join(", ")}. Rien n'a été modifié.`);
  }
  // Un prospect validé reçoit ses messages à cette adresse : la changer, c'est changer un envoi.
  if (a.email !== undefined || a.linkedin !== undefined) {
    const lead = await prospect(d, userId, a.prospectId);
    if (!("id" in lead)) return lead;
    if (lead.validatedAt) {
      const { confirmation, ...args } = a;
      const apercu = confirmation ? "" : `Prospect #${lead.id} · ${lead.name} est validé : ses messages partiront à la nouvelle adresse.
${a.email !== undefined ? `E-mail : ${lead.email ?? "(aucun)"} → ${a.email}
` : ""}${a.linkedin !== undefined ? `LinkedIn : ${lead.linkedinUrl ?? "(aucun)"} → ${a.linkedin}` : ""}`;
      const refus = accord(d, userId, "modifier_adresse", args, confirmation, apercu.trim());
      if (refus) return refus;
    }
  }
  const champs = Object.fromEntries(Object.entries(a).filter(([k, v]) => k in COLONNES && v !== undefined).map(([k, v]) => [COLONNES[k], v]));
  const faits: string[] = [];
  const echec = (quoi: string, r: { statut: number; corps: any }) =>
    ko(`${faits.length ? `Fait : ${faits.join(", ")}. ` : ""}${quoi} : ${traduire(r.statut, r.corps)}`);
  if (Object.keys(champs).length) {
    const r = await d.appeler(userId, "PATCH", `/api/leads/${a.prospectId}`, champs);
    if (!reussi(r.statut)) return echec("Fiche", r);
    faits.push("fiche mise à jour");
  }
  if (a.langue) {
    const r = await d.appeler(userId, "PATCH", `/api/leads/${a.prospectId}/langue`, { langue: a.langue });
    if (!reussi(r.statut)) return echec("Langue", r);
    const gardes = r.corps?.gardes ?? 0;
    faits.push(`${phraseLangue({ langue: a.langue, source: "choix" })}, les textes de Naya dans l'autre langue seront réécrits${gardes
      ? ` ; ${gardes} message${gardes > 1 ? "s" : ""} écrit${gardes > 1 ? "s" : ""} avec elle ${gardes > 1 ? "sont" : "est"} encore en ${a.langue === "en" ? "français" : "anglais"} : montre-lui la nouvelle version, puis naya_message_sequence` : ""}`);
  }
  if (a.brief) {
    const r = await d.appeler(userId, "PATCH", `/api/leads/${a.prospectId}/brief`, a.brief);
    if (!reussi(r.statut)) return echec("Brief", r);
    faits.push("brief mis à jour (messages non édités à réécrire)");
  }
  if (a.campagneId != null) {
    const r = await d.appeler(userId, "POST", "/api/leads/bulk-move", { ids: [a.prospectId], campaignId: a.campagneId });
    if (!reussi(r.statut)) return echec("Changement de campagne", r);
    faits.push(`déplacé vers la campagne #${a.campagneId} (séquence en cours suspendue)`);
  }
  if (a.archiver) {
    const r = await d.appeler(userId, "POST", "/api/leads/bulk-archive", { ids: [a.prospectId] });
    if (!reussi(r.statut)) return echec("Archivage", r);
    faits.push("archivé");
  }
  if (!faits.length) return ko("Rien à changer : aucun champ fourni.");
  return ok(`Prospect #${a.prospectId} : ${faits.join(", ")}.`);
}

export async function supprimerProspects(d: DepsGestion, userId: string, a: { prospectIds: number[]; confirmation?: string }): Promise<Resultat> {
  const ids = Array.from(new Set(a.prospectIds));
  if (!ids.length) return ko("Aucun prospect fourni.");
  if (ids.length > MAX_SUPPRESSION) return ko(`Au plus ${MAX_SUPPRESSION} prospects par appel. Rien n'a été supprimé.`);
  const args = { prospectIds: [...ids].sort((x, y) => x - y) };
  let apercu = "";
  if (!a.confirmation) {
    const tous = await tousLesProspects(d, userId);
    if (!Array.isArray(tous)) return tous;
    const trouves = tous.filter((l) => ids.includes(l.id));
    const absents = ids.filter((id) => !trouves.some((l) => l.id === id));
    apercu = [
      `Suppression DÉFINITIVE de ${trouves.length} prospect(s) (fiche, messages, historique ; l'archivage, lui, est réversible) :`,
      ...trouves.map(ligneProspect),
      absents.length ? `Introuvables (ignorés) : ${absents.map((i) => `#${i}`).join(", ")}` : "",
    ].filter(Boolean).join("\n");
  }
  const refus = accord(d, userId, "supprimer_prospects", args, a.confirmation, apercu);
  if (refus) return refus;
  const r = await d.appeler(userId, "POST", "/api/leads/bulk-delete", { ids });
  if (!reussi(r.statut)) return ko(traduire(r.statut, r.corps));
  const refuses = (r.corps?.refuses ?? []) as Array<{ id: number; raison: string }>;
  return ok(`${r.corps?.supprimes ?? 0} prospects supprimés.${refuses.length ? ` Non supprimés : ${refuses.map((x) => `#${x.id} (${MESSAGES[x.raison] ?? x.raison})`).join(", ")}.` : ""}`);
}

export async function messageSequence(
  d: DepsGestion, userId: string,
  a: { prospectId: number; etapeId: number; action: "reecrire" | "ecarter"; objet?: string; texte?: string; raison?: string; precision?: string; confirmation?: string },
): Promise<Resultat> {
  const base = `/api/leads/${a.prospectId}/step-messages/${a.etapeId}`;
  if (a.action === "reecrire") {
    // Prospect validé : le texte réécrit partira tel quel, sans nouvelle validation.
    const lead = await prospect(d, userId, a.prospectId);
    if (!("id" in lead)) return lead;
    if (lead.validatedAt) {
      const args = { prospectId: a.prospectId, etapeId: a.etapeId, objet: a.objet ?? null, texte: a.texte ?? "" };
      const apercu = a.confirmation ? "" : `Prospect #${lead.id} · ${lead.name} est validé : ce texte partira tel quel à l'étape ${a.etapeId}.
---
${a.objet ? `Objet : ${a.objet}
` : ""}${a.texte ?? ""}
---`;
      const refus = accord(d, userId, "reecrire", args, a.confirmation, apercu);
      if (refus) return refus;
    }
    const r = await d.appeler(userId, "PUT", base, { subject: a.objet ?? null, body: a.texte ?? "" });
    if (!reussi(r.statut)) return ko(traduire(r.statut, r.corps));
    const defauts = (r.corps?.defauts ?? []) as any[];
    return ok(`Message de l'étape ${a.etapeId} réécrit ; il partira tel quel.${defauts.length ? ` Avertissements de Naya : ${defauts.map((x) => x?.message ?? x?.code ?? x).join(" ; ")}.` : ""}`);
  }
  if (!a.raison || !(RAISONS_ECART as readonly string[]).includes(a.raison)) {
    return ko(`Raison requise parmi : ${RAISONS_ECART.join(", ")}. Rien n'a été écarté.`);
  }
  const r = await d.appeler(userId, "POST", `${base}/ecarter`, { raison: a.raison, ...(a.precision ? { texte: a.precision } : {}) });
  if (!reussi(r.statut)) return ko(traduire(r.statut, r.corps));
  return ok(`Message de l'étape ${a.etapeId} écarté : Naya le réécrira au prochain passage (et retient la raison).`);
}

// ── Séquence d'un prospect ────────────────────────────────────────────────────────────────
export async function sequenceProspect(
  d: DepsGestion, userId: string,
  a: { action: "valider" | "devalider" | "inscrire" | "retirer" | "invitation_acceptee"; prospectId?: number; prospectIds?: number[]; campagneId?: number; forcer?: boolean; confirmation?: string },
): Promise<Resultat> {
  const directs: Record<string, string> = { devalider: "unvalidate", retirer: "unenroll", invitation_acceptee: "invitation-acceptee" };
  if (directs[a.action]) {
    if (a.prospectId == null) return ko("prospectId requis.");
    if (a.action === "invitation_acceptee") {
      const apercu = a.confirmation ? "" : `Noter que le prospect #${a.prospectId} a accepté l'invitation LinkedIn : s'il est en séquence, son prochain message LinkedIn peut partir aussitôt.`;
      const refus = accord(d, userId, "invitation_acceptee", { prospectId: a.prospectId }, a.confirmation, apercu);
      if (refus) return refus;
    }
    const r = await d.appeler(userId, "POST", `/api/leads/${a.prospectId}/${directs[a.action]}`);
    if (!reussi(r.statut)) return ko(traduire(r.statut, r.corps));
    const quoi = { devalider: "n'est plus validé : rien ne lui partira tant qu'il n'est pas revalidé",
      retirer: "est retiré de la séquence (en pause) : plus rien ne lui part",
      invitation_acceptee: "a accepté l'invitation LinkedIn : la séquence peut passer aux messages" }[a.action as "devalider"];
    return ok(`Prospect #${a.prospectId} ${quoi}.`);
  }

  if (a.action === "valider") {
    if (a.prospectId == null) return ko("prospectId requis.");
    // Les textes montrés sont signés : un message réécrit entre l'aperçu et le oui invalide le code.
    const m = await d.appeler(userId, "GET", `/api/leads/${a.prospectId}/step-messages`);
    if (!reussi(m.statut) || !Array.isArray(m.corps)) return ko(traduire(m.statut, m.corps));
    const textes = createHash("sha256").update(JSON.stringify((m.corps as any[]).map((x) => [x.stepId, x.subject ?? null, x.body ?? null]))).digest("hex").slice(0, 16);
    const args = { prospectId: a.prospectId, forcer: !!a.forcer, textes };
    let apercu = "";
    if (!a.confirmation) {
      apercu = [
        `Valider le prospect #${a.prospectId} : ses messages pourront partir tels quels (s'il est déjà en séquence, elle reprend aussitôt).${a.forcer ? " Les messages « à revoir » seront acceptés tels quels." : ""}`,
        ...(m.corps as any[]).map((x) => `- étape ${x.stepOrder} · ${x.channel} · ${x.role ?? "?"}\n${x.body == null ? "  (pas encore rédigé : Naya l'écrira)" : x.body === "" ? "  (invitation sans note)" : `${x.subject ? `  Objet : ${x.subject}\n` : ""}  ${x.body}`}`),
      ].join("\n");
    }
    const refus = accord(d, userId, "valider", args, a.confirmation, apercu);
    if (refus) return refus;
    const r = await d.appeler(userId, "POST", `/api/leads/${a.prospectId}/validate`, { forcer: !!a.forcer });
    if (r.statut === 409 && r.corps?.message === "messages_a_revoir") {
      const liste = (r.corps.aRevoir ?? []).map((x: any) => `- ${x.canal ?? "?"} (etapeId ${x.stepId ?? "?"}) : ${(x.defauts ?? []).map((y: any) => y?.raison ?? y?.message ?? y?.code ?? y).join(" ; ")}`).join("\n");
      return ko(`Pas validé : des messages sont encore « à revoir ».\n${liste}\nCorrige-les avec naya_message_sequence, ou, si elle accepte ces textes tels quels, refais la demande avec forcer: true (nouvel aperçu, nouvel accord).`);
    }
    if (!reussi(r.statut)) return ko(traduire(r.statut, r.corps));
    return ok(`Prospect #${a.prospectId} validé.`);
  }

  // inscrire
  const plusieurs = a.prospectIds && a.prospectIds.length > 0;
  if (!plusieurs && a.prospectId == null) return ko("prospectId (ou prospectIds avec campagneId) requis.");
  if (plusieurs && a.campagneId == null) return ko("campagneId requis pour inscrire plusieurs prospects.");
  const ids = plusieurs ? Array.from(new Set(a.prospectIds!)) : [a.prospectId!];
  if (ids.length > ENROLEMENT_DIRECT_MAX) {
    return ko(`Au-delà de ${ENROLEMENT_DIRECT_MAX} prospects, l'inscription passe par une salve étalée : utilise naya_campagne_action avec action « salve » (nombre, parJour, prospectIds). Rien n'a été fait.`);
  }
  const args = plusieurs ? { campagneId: a.campagneId, prospectIds: [...ids].sort((x, y) => x - y) } : { prospectId: a.prospectId };
  const apercu = a.confirmation ? "" : `Mettre en séquence ${ids.length} prospect(s) (${ids.map((i) => `#${i}`).join(", ")}) : le premier message part au prochain créneau d'envoi, puis la séquence suit son cours. Seuls les prospects validés entrent.`;
  const refus = accord(d, userId, plusieurs ? "inscrire_plusieurs" : "inscrire", args, a.confirmation, apercu);
  if (refus) return refus;
  const r = plusieurs
    ? await d.appeler(userId, "POST", `/api/prospection/campaigns/${a.campagneId}/enroll`, { leadIds: ids })
    : await d.appeler(userId, "POST", `/api/leads/${a.prospectId}/enroll`, {});
  if (r.statut === 409 && r.corps?.message === "lancement_par_salve") {
    return ko(`Au-delà de ${r.corps.max ?? 5} prospects, l'inscription passe par une salve étalée : utilise naya_campagne_action avec action « salve » (nombre, parJour, prospectIds).`);
  }
  if (r.statut === 409 && r.corps?.message === "not_validated") return ko("Refusé : ce prospect n'est pas validé (ou ses messages ne sont pas prêts). Valide-le d'abord.");
  if (!reussi(r.statut)) return ko(traduire(r.statut, r.corps));
  if (plusieurs) return ok(`${r.corps?.enrolled ?? 0} prospect(s) mis en séquence ; ${r.corps?.skipped ?? 0} ignoré(s)${r.corps?.skippedNotValidated ? ` dont ${r.corps.skippedNotValidated} non validé(s)` : ""}.`);
  return ok(`Prospect #${a.prospectId} mis en séquence.`);
}

// ── Discussions (boîte Réponses) ──────────────────────────────────────────────────────────
export async function discussion(
  d: DepsGestion, userId: string,
  a: { conversationId: number; action: "proposer" | "traitee" | "pas_une_reponse" | "relance_valider" | "relance_refuser" | "relance_texte" | "relance_date" | "relance_proposer"; messageId?: number; texte?: string; date?: string; confirmation?: string },
): Promise<Resultat> {
  const base = `/api/reponses/${a.conversationId}`;
  if (a.action === "pas_une_reponse") {
    const apercu = a.confirmation ? "" : `Marquer la discussion #${a.conversationId} « pas une vraie réponse » : la séquence de ce prospect reprend là où elle était, ses relances peuvent repartir.`;
    const refus = accord(d, userId, "pas_une_reponse", { conversationId: a.conversationId }, a.confirmation, apercu);
    if (refus) return refus;
  }
  if (a.action.startsWith("relance_") && a.messageId == null) return ko("messageId requis (le « message N » du prospect dans naya_prospects).");
  const rel = `${base}/relances/${a.messageId}`;
  const plan: Record<typeof a.action, [string, unknown, string]> = {
    proposer: [`${base}/proposition`, undefined, ""],
    traitee: [`${base}/traitee`, undefined, "Discussion marquée traitée."],
    pas_une_reponse: [`${base}/pas-une-reponse`, undefined, "Marquée « pas une vraie réponse »."],
    relance_valider: [`${rel}/valider`, a.date ? { date: a.date } : {}, "Relance validée : une tâche datée est créée ; elle partira quand tu l'enverras (naya_envoyer_reponse) le jour venu."],
    relance_refuser: [`${rel}/refuser`, undefined, "Relance refusée."],
    relance_texte: [`${rel}/texte`, { texte: a.texte ?? "" }, "Texte de la relance mis à jour (brouillon, rien n'est parti)."],
    relance_date: [`${rel}/date`, { date: a.date ?? "" }, "Date de la relance déplacée (tâche comprise)."],
    relance_proposer: [`${rel}/proposition`, undefined, ""],
  };
  const [chemin, corps, phrase] = plan[a.action];
  const r = await d.appeler(userId, "POST", chemin, corps);
  if (!reussi(r.statut)) return ko(traduire(r.statut, r.corps));
  if (a.action === "proposer" || a.action === "relance_proposer") {
    return ok(`Proposition de Naya (rien n'est parti) :\n${r.corps?.texte ?? ""}`);
  }
  if (a.action === "pas_une_reponse") {
    const s = r.corps?.restaure ? " La séquence reprend là où elle était." : r.corps?.raison === "relance_prevue" ? " La séquence reste arrêtée : une relance est prévue." : r.corps?.raison ? " La séquence reste arrêtée : une autre réponse attend." : "";
    return ok(phrase + s);
  }
  return ok(phrase);
}

export async function envoyerReponse(d: DepsGestion, userId: string, a: { conversationId: number; texte: string; confirmation?: string }): Promise<Resultat> {
  const texte = (a.texte ?? "").trim();
  if (!texte) return ko("Le texte est vide. Rien n'est parti.");
  const args = { conversationId: a.conversationId, texte };
  let apercu = "";
  if (!a.confirmation) {
    const c = await d.appeler(userId, "GET", `/api/reponses/${a.conversationId}`);
    if (!reussi(c.statut)) return ko(traduire(c.statut, c.corps));
    const lead = c.corps?.lead ?? {};
    const canal = c.corps?.conversation?.channel ?? "?";
    apercu = `ENVOI à ${lead.name ?? "?"}${lead.company ? ` (${lead.company})` : ""} par ${canal}${canal === "email" && lead.email ? ` <${lead.email}>` : ""} :\n---\n${texte}\n---`;
  }
  const refus = accord(d, userId, "envoyer_reponse", args, a.confirmation, apercu);
  if (refus) return refus;
  const r = await d.appeler(userId, "POST", `/api/reponses/${a.conversationId}/envoyer`, { texte });
  if (!reussi(r.statut) || r.corps?.ok === false) return ko(`Pas envoyé. ${traduire(r.statut, r.corps)}`);
  return ok("Message envoyé.");
}

// ── Campagne ──────────────────────────────────────────────────────────────────────────────
export async function campagneAction(
  d: DepsGestion, userId: string,
  a: { campagneId: number; action: "supprimer" | "salve" | "salves" | "arreter_salve" | "routine" | "routine_maintenant"; nombre?: number; parJour?: number; prospectIds?: number[]; salveId?: number; actif?: boolean; confirmation?: string },
): Promise<Resultat> {
  const base = `/api/prospection/campaigns/${a.campagneId}`;
  if (a.action === "supprimer") {
    let apercu = "";
    if (!a.confirmation) {
      const [cs, tous] = await Promise.all([d.appeler(userId, "GET", "/api/prospection/campaigns"), tousLesProspects(d, userId)]);
      const c = Array.isArray(cs.corps) ? cs.corps.find((x: any) => x.id === a.campagneId) : null;
      if (!c) return ko(`Campagne #${a.campagneId} introuvable.`);
      const n = Array.isArray(tous) ? tous.filter((l) => l.prospectionCampaignId === a.campagneId).length : 0;
      apercu = `Suppression DÉFINITIVE de la campagne #${c.id} « ${c.name} » : sa séquence, ses messages rédigés et ses envois prévus sont effacés ; ses ${n} prospect(s) sont archivés (récupérables).`;
    }
    const refus = accord(d, userId, "supprimer_campagne", { campagneId: a.campagneId }, a.confirmation, apercu);
    if (refus) return refus;
    const r = await d.appeler(userId, "DELETE", base);
    return reussi(r.statut) ? ok(`Campagne #${a.campagneId} supprimée.`) : ko(traduire(r.statut, r.corps));
  }
  if (a.action === "salve") {
    if (!a.nombre || !a.parJour) return ko("nombre et parJour requis.");
    const ids = a.prospectIds?.length ? Array.from(new Set(a.prospectIds)) : undefined;
    const args = { campagneId: a.campagneId, nombre: a.nombre, parJour: a.parJour, ...(ids ? { prospectIds: [...ids].sort((x, y) => x - y) } : {}) };
    const apercu = a.confirmation ? "" : `Ouvrir une salve sur la campagne #${a.campagneId} : ${a.nombre} prospect(s) validé(s)${ids ? ` (${ids.map((i) => `#${i}`).join(", ")})` : " (les prochains prêts)"}, ${a.parJour} par jour ouvré, aux heures de travail. Les premiers messages partent dès le prochain créneau.`;
    const refus = accord(d, userId, "salve", args, a.confirmation, apercu);
    if (refus) return refus;
    const r = await d.appeler(userId, "POST", `${base}/salves`, { nombre: a.nombre, parJour: a.parJour, ...(ids ? { leadIds: ids } : {}) });
    if (!reussi(r.statut)) return ko(traduire(r.statut, r.corps));
    return ok(`Salve ouverte : ${r.corps?.programmes ?? 0} prospect(s) programmé(s)${r.corps?.ecartes ? `, ${r.corps.ecartes} écarté(s) (collègue d'un prospect qui a répondu, ou plus prêt)` : ""}.`);
  }
  if (a.action === "salves") {
    const r = await d.appeler(userId, "GET", `${base}/salves`);
    if (!reussi(r.statut)) return ko(traduire(r.statut, r.corps));
    const l = r.corps as any[];
    return ok(l.length ? l.map((s) => `- salve #${s.id} · ${JSON.stringify(Object.fromEntries(Object.entries(s).filter(([k]) => k !== "id" && k !== "userId")))}`).join("\n") : "Aucune salve.");
  }
  if (a.action === "arreter_salve") {
    if (a.salveId == null) return ko("salveId requis (voir action « salves »).");
    const r = await d.appeler(userId, "POST", `/api/prospection/salves/${a.salveId}/arreter`);
    return reussi(r.statut) ? ok(`Salve arrêtée : ${r.corps?.arretes ?? 0} séquence(s) mises en pause ; ce qui est parti reste parti.`) : ko(traduire(r.statut, r.corps));
  }
  if (a.action === "routine") {
    if (typeof a.actif !== "boolean") return ko("actif (true/false) requis.");
    const r = await d.appeler(userId, "PATCH", `${base}/routine`, { actif: a.actif });
    return reussi(r.statut) ? ok(`Recherche automatique de prospects ${a.actif ? "allumée" : "éteinte"} pour cette campagne.`) : ko(traduire(r.statut, r.corps));
  }
  const r = await d.appeler(userId, "POST", `${base}/routine/run`);
  return reussi(r.statut) ? ok("Recherche de prospects lancée maintenant.") : ko(traduire(r.statut, r.corps));
}
