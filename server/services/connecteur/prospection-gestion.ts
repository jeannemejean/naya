// Connecteur : Claude gère toute la prospection (demande de Jeanne, 14 déc. 2026).
//
// Chaque fonction traduit les arguments d'un outil en appels des routes de l'écran (pont.ts) et
// leurs réponses en texte pour Claude. Aucune logique métier ici : les effets (séquence arrêtée,
// compteur de validation, apprentissage) sont ceux de la route. Envoyer, valider, inscrire,
// ouvrir une salve et supprimer passent par l'accord en deux temps (confirmation.ts).
import type { Appeler } from "./pont";
import { codeAccord, verifierAccord } from "./confirmation";
import { ETAPES_PROSPECT } from "../prospection-validation";

export interface DepsGestion { appeler: Appeler; secret: () => string; maintenant: () => Date }
export type Resultat = { ok: boolean; message: string };

/** Miroir de RAISONS_ECART (prospection/regles-apprises.ts, qui tire la base) ; la route revérifie. */
export const RAISONS_ECART = ["trop_long", "pas_mon_ton", "faux", "hors_sujet", "autre"] as const;
export const MAX_SUPPRESSION = 100;

const ok = (message: string): Resultat => ({ ok: true, message });
const ko = (message: string): Resultat => ({ ok: false, message });
const sansAccent = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const jour = (d: unknown) => (d ? String(d).slice(0, 16).replace("T", " ") : "?");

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
  return ok([
    `${filtres.length} prospect(s)${filtres.length > limite ? ` (les ${limite} premiers ; affine avec campagneId, etape ou recherche)` : ""}. Détail d'un prospect (messages, séquence, discussion) : naya_prospects avec prospectId.`,
    ...vus.map(ligneProspect),
  ].join("\n"));
}

async function detail(d: DepsGestion, userId: string, l: any): Promise<string> {
  const [msgs, seq, convs] = await Promise.all([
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
  if (reussi(msgs.statut) && Array.isArray(msgs.corps)) {
    blocs.push("## Messages de séquence (etapeId pour naya_message_sequence)\n" + (msgs.corps.length ? msgs.corps.map((m: any) =>
      `- étape ${m.stepOrder} (id ${m.stepId}) · ${m.channel} · ${m.role ?? "?"}${m.edited ? " · écrit avec elle" : ""}\n`
      + (m.body == null ? "  (pas encore rédigé : Naya l'écrira)" : `${m.subject ? `  Objet : ${m.subject}\n` : ""}  ${m.body}`)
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
const COLONNES: Record<string, string> = {
  nom: "name", entreprise: "company", poste: "role", secteur: "sector", email: "email", linkedin: "linkedinUrl", notes: "notes", etape: "stage",
};

export async function modifierProspect(
  d: DepsGestion, userId: string,
  a: { prospectId: number; nom?: string; entreprise?: string; poste?: string; secteur?: string; email?: string; linkedin?: string; notes?: string; etape?: string; brief?: Record<string, unknown>; campagneId?: number; archiver?: boolean },
): Promise<Resultat> {
  if (a.etape !== undefined && !(ETAPES_PROSPECT as readonly string[]).includes(a.etape)) {
    return ko(`Étape inconnue « ${a.etape} ». Étapes : ${ETAPES_PROSPECT.join(", ")}. Rien n'a été modifié.`);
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
  a: { prospectId: number; etapeId: number; action: "reecrire" | "ecarter"; objet?: string; texte?: string; raison?: string; precision?: string },
): Promise<Resultat> {
  const base = `/api/leads/${a.prospectId}/step-messages/${a.etapeId}`;
  if (a.action === "reecrire") {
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
