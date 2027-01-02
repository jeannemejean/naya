// Recherche d'adresse e-mail d'un prospect via Icypeas (https://api-doc.icypeas.com).
// Choisi le 11 déc. 2026 : ≈ 0,02 $ par adresse trouvée, crédits sans expiration,
// vérification incluse. Test sur 16 contacts anglais : 15 trouvés.
//
// Les crédits sont ceux du compte Icypeas de l'utilisatrice qui a posé la clé : la recherche
// n'est donc ouverte qu'aux comptes listés dans EMAIL_FINDER_USERS (jamais aux autres
// utilisateurs, qui consommeraient ses crédits).
import { storage } from "../storage";
import { lirePosteEtEntreprise, ressembleAUnPoste } from "./prospection-entreprises";

const API = "https://app.icypeas.com/api";

export type Fiabilite = "verifie" | "probable";
export interface EmailTrouve { email: string; fiabilite: Fiabilite }
export type IssueRecherche =
  | { statut: "trouve"; email: string; fiabilite: Fiabilite; domaine: string }
  | { statut: "introuvable"; domaine: string }
  | { statut: "erreur"; message: string };

export function emailFinderActif(userId: string, env = process.env): boolean {
  if (!env.ICYPEAS_API_KEY) return false;
  return (env.EMAIL_FINDER_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean).includes(userId);
}

/** « Jade Holland Cooper » → prénom « Jade », nom « Holland Cooper ». */
export function decouperNom(nom: string): { prenom: string; nom: string } | null {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  if (mots.length < 2) return null;
  return { prenom: mots[0], nom: mots.slice(1).join(" ") };
}

/** Une marque écrite à la place du nom (« alison lush jewellery design »). */
const MOTS_DE_MARQUE = /\b(?:design|designs|studio|studios|jewell?ery|agency|agence|collection|collections|official|ltd|limited)\b/i;

/** Le nom à chercher, ou null : un nom abrégé (« Grant A. »), un poste ou une marque à sa place. PURE. */
export function nomPourRecherche(brut: string | null | undefined): string | null {
  const nom = (brut ?? "").replace(/\([^)]*\)/g, " ").split(/[,|]/)[0].replace(/[^\p{L}\p{M}'’.\- ]/gu, " ").replace(/\s+/g, " ").trim();
  const mots = nom.split(" ").filter(Boolean);
  if (mots.length < 2 || mots.length > 5 || ressembleAUnPoste(nom) || POSTE_ANGLAIS.test(nom) || MOTS_DE_MARQUE.test(nom)) return null;
  // « Grant A. », « Rach L J. » : LinkedIn cache le nom de famille, la recherche tomberait à côté.
  return mots[mots.length - 1].replace(/\W/g, "").length <= 1 ? null : nom;
}

/** Postes anglais que `ressembleAUnPoste` ne connaît pas : « Brand Director », « Fashion Buyer ». */
const POSTE_ANGLAIS = /\b(?:director|buyer|stylist|specialist|officer|advis[eo]r|strategist|merchandiser|executive|editor|merchandising)\b/i;
const PAS_UNE_MARQUE = /^(?:stealth\b.*|confidenti(?:al|el(?:le)?)|n\/?a|none|aucune?|-+)$/i;

/** Le nom de marque porté par un texte libre (« Brand Director at DELSEY PARIS »), ou null. */
function marqueDans(texte: unknown): string | null {
  if (typeof texte !== "string") return null;
  const t = texte.trim();
  // Un titre coupé par Google finit par des points de suspension : le nom n'est pas entier.
  if (!t || /(?:\.\.\.|…)$/.test(t)) return null;
  const marque = lirePosteEtEntreprise(null, t).company?.split("/")[0].trim() ?? "";
  return !marque || ressembleAUnPoste(marque) || POSTE_ANGLAIS.test(marque) || PAS_UNE_MARQUE.test(marque) ? null : marque;
}

export interface FicheAChercher {
  name?: string | null; company?: string | null; role?: string | null;
  notes?: string | null; strategicNotes?: string | null; enrichedProfile?: any;
}

/** La marque de la personne : sa fiche, sinon son profil LinkedIn, sinon son poste (« Founder at X »). PURE. */
export function marquePourRecherche(lead: FicheAChercher): string | null {
  const li = lead.enrichedProfile?.linkedin;
  const poste = typeof lead.role === "string" && /\s(?:chez|at|@)\s/i.test(lead.role) ? lead.role : null;
  for (const texte of [lead.company, li?.company, li?.raw?.current_company?.name, poste]) {
    const marque = marqueDans(texte);
    if (marque) return marque;
  }
  return null;
}

const lettres = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Nettoie un site saisi à la main : « https://www.aspiga.com/blogs » → « aspiga.com ». */
export function normaliserDomaine(saisie: string): string {
  const s = saisie.trim().toLowerCase();
  try {
    const host = new URL(/^[a-z]+:\/\//.test(s) ? s : `https://${s}`).hostname;
    return host.replace(/^www\./, "");
  } catch {
    return s;
  }
}

const SITES_TIERS = /(linkedin|instagram|facebook|twitter|x\.com|tiktok|youtube|google|wikipedia|medium)\./;

/**
 * Domaine le plus sûr pour chercher : un site cité dans les notes du prospect dont le nom
 * ressemble à celui de la marque (ex. « universalworks.com » pour Universal Works) ;
 * sinon le nom de la marque, qu'Icypeas sait aussi résoudre (moins bien).
 */
export function domainePourRecherche(lead: FicheAChercher): string | null {
  const marque = marquePourRecherche(lead) ?? "";
  const cle = lettres(marque);
  const texte = `${lead.notes ?? ""}\n${lead.strategicNotes ?? ""}`;
  if (cle.length >= 3) {
    for (const m of texte.matchAll(/https?:\/\/[^\s;,)"']+/gi)) {
      const host = normaliserDomaine(m[0]);
      if (SITES_TIERS.test(host)) continue;
      const label = lettres(host.split(".")[0]);
      if (label.length >= 3 && (label.includes(cle) || cle.includes(label))) return host;
    }
  }
  return marque || null;
}

/** Lit le résultat d'une recherche Icypeas terminée. `null` = rien d'exploitable. */
export function lireResultat(item: any): EmailTrouve | null {
  const emails: any[] = item?.results?.emails ?? [];
  const sur = emails.find((e) => e?.certainty === "ultra_sure" || e?.certainty === "sure");
  const choisi = sur ?? emails.find((e) => e?.certainty === "probable");
  if (!choisi?.email) return null;
  return { email: String(choisi.email).toLowerCase(), fiabilite: sur ? "verifie" : "probable" };
}

const EN_COURS = new Set(["NONE", "SCHEDULED", "IN_PROGRESS"]);

export async function chercherIcypeas(
  q: { prenom: string; nom: string; domaine: string },
  deps: { fetch?: typeof fetch; cle?: string; attendre?: (ms: number) => Promise<void> } = {},
): Promise<IssueRecherche> {
  const f = deps.fetch ?? fetch;
  const cle = deps.cle ?? process.env.ICYPEAS_API_KEY ?? "";
  const attendre = deps.attendre ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const headers = { Authorization: cle, "Content-Type": "application/json" };
  const lance = await f(`${API}/email-search`, {
    method: "POST", headers,
    body: JSON.stringify({ firstname: q.prenom, lastname: q.nom, domainOrCompany: q.domaine }),
  });
  const j: any = await lance.json().catch(() => ({}));
  const id = j?.item?._id;
  if (!lance.ok || !j?.success || !id) {
    return { statut: "erreur", message: `icypeas_${lance.status} ${JSON.stringify(j).slice(0, 150)}` };
  }
  for (let essai = 0; essai < 12; essai++) {
    await attendre(essai === 0 ? 4000 : 5000);
    const r = await f(`${API}/bulk-single-searchs/read`, { method: "POST", headers, body: JSON.stringify({ mode: "single", id }) });
    const lu: any = await r.json().catch(() => ({}));
    const item = lu?.items?.[0];
    if (!item || EN_COURS.has(item.status)) continue;
    const trouve = lireResultat(item);
    return trouve ? { statut: "trouve", ...trouve, domaine: q.domaine } : { statut: "introuvable", domaine: q.domaine };
  }
  return { statut: "erreur", message: "icypeas_delai_depasse" };
}

const dateFr = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });

/**
 * Note qu'aucune adresse ne sera trouvée (recherche impossible, ou service en panne trop longtemps) :
 * sans trace, la personne attendrait indéfiniment dans « Naya prépare ».
 */
export async function noterAdresseIntrouvable(userId: string, leadId: number, raison: "nom_ou_marque_manquant" | "panne"): Promise<void> {
  const lead: any = await storage.getLead(leadId, userId);
  const profil = lead?.enrichedProfile && typeof lead.enrichedProfile === "object" ? lead.enrichedProfile : {};
  if (!lead || lead.email || profil.rechercheEmail) return;
  await storage.updateLead(leadId, userId, {
    enrichedProfile: { ...profil, rechercheEmail: { statut: "introuvable", raison, le: new Date().toISOString() } },
  } as any);
}

/** Un message est revenu de cette adresse : « Rajouter » ne la reprendra pas. */
export async function noterAdresseRefusee(userId: string, leadId: number, adresse: string): Promise<void> {
  const lead: any = await storage.getLead(leadId, userId);
  if (!lead) return;
  const profil = lead.enrichedProfile && typeof lead.enrichedProfile === "object" ? lead.enrichedProfile : {};
  await storage.updateLead(leadId, userId, { enrichedProfile: { ...profil, adresseRefusee: adresse.trim().toLowerCase() } } as any);
}

/**
 * Cherche l'adresse d'un prospect et la range sur sa fiche (adresse + note de fiabilité).
 * `auto` : appel déclenché par la validation — ne relance pas une recherche déjà faite.
 */
export async function chercherEmailPourLead(
  userId: string,
  leadId: number,
  opts: { domaine?: string | null; auto?: boolean } = {},
  deps: Parameters<typeof chercherIcypeas>[1] = {},
): Promise<IssueRecherche | { statut: "ignore"; raison: string }> {
  if (!emailFinderActif(userId)) return { statut: "ignore", raison: "inactif" };
  const lead: any = await storage.getLead(leadId, userId);
  if (!lead) return { statut: "ignore", raison: "introuvable" };
  if (lead.email && opts.auto) return { statut: "ignore", raison: "deja_un_email" };
  const profil = (lead.enrichedProfile && typeof lead.enrichedProfile === "object") ? lead.enrichedProfile : {};
  if (opts.auto && profil.rechercheEmail) return { statut: "ignore", raison: "deja_cherche" };
  const propre = nomPourRecherche(lead.name);
  const nom = propre ? decouperNom(propre) : null;
  const domaine = opts.domaine?.trim() ? normaliserDomaine(opts.domaine) : domainePourRecherche(lead);
  if (!nom || !domaine) {
    if (opts.auto) await noterAdresseIntrouvable(userId, leadId, "nom_ou_marque_manquant");
    return { statut: "ignore", raison: "nom_ou_marque_manquant" };
  }

  const issue = await chercherIcypeas({ ...nom, domaine }, deps);
  if (issue.statut === "erreur") {
    console.warn(`[email-finder] lead ${leadId} : ${issue.message}`);
    return issue;
  }
  const maintenant = new Date();
  // La recherche dure jusqu'à une minute : la fiche est relue pour n'effacer ni une note, ni une
  // adresse écrite à la main, ni un état posé entre-temps.
  const actuel: any = (await storage.getLead(leadId, userId)) ?? lead;
  const rechercheEmail = { statut: issue.statut, domaine, le: maintenant.toISOString(), ...(issue.statut === "trouve" ? { fiabilite: issue.fiabilite } : {}) };
  const ligne = issue.statut === "trouve"
    ? `E-mail trouvé par Icypeas le ${dateFr(maintenant)} (${issue.fiabilite === "verifie" ? "vérifié" : "probable, serveur qui accepte tout"}).`
    : `Aucun e-mail trouvé par Icypeas le ${dateFr(maintenant)} (recherche sur ${domaine}).`;
  await storage.updateLead(leadId, userId, {
    ...(issue.statut === "trouve" && (actuel.email ?? null) === (lead.email ?? null) ? { email: issue.email } : {}),
    enrichedProfile: { ...(actuel.enrichedProfile && typeof actuel.enrichedProfile === "object" ? actuel.enrichedProfile : {}), rechercheEmail },
    notes: actuel.notes ? `${actuel.notes}\n${ligne}` : ligne,
  } as any);
  return issue;
}
