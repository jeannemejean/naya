// Recherche d'adresse e-mail d'un prospect via Icypeas (https://api-doc.icypeas.com).
// Choisi le 11 déc. 2026 : ≈ 0,02 $ par adresse trouvée, crédits sans expiration,
// vérification incluse. Test sur 16 contacts anglais : 15 trouvés.
//
// Les crédits sont ceux du compte Icypeas de l'utilisatrice qui a posé la clé : la recherche
// n'est donc ouverte qu'aux comptes listés dans EMAIL_FINDER_USERS (jamais aux autres
// utilisateurs, qui consommeraient ses crédits).
import { storage } from "../storage";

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
export function domainePourRecherche(lead: { company?: string | null; notes?: string | null; strategicNotes?: string | null }): string | null {
  const marque = (lead.company ?? "").split("/")[0].trim();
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
  const nom = decouperNom(lead.name ?? "");
  const domaine = opts.domaine?.trim() ? normaliserDomaine(opts.domaine) : domainePourRecherche(lead);
  if (!nom || !domaine) return { statut: "ignore", raison: "nom_ou_marque_manquant" };

  const issue = await chercherIcypeas({ ...nom, domaine }, deps);
  if (issue.statut === "erreur") {
    console.warn(`[email-finder] lead ${leadId} : ${issue.message}`);
    return issue;
  }
  const maintenant = new Date();
  // La recherche dure jusqu'à une minute : la fiche est relue pour n'effacer ni une note écrite ni
  // un état posé entre-temps.
  const actuel: any = (await storage.getLead(leadId, userId)) ?? lead;
  const rechercheEmail = { statut: issue.statut, domaine, le: maintenant.toISOString(), ...(issue.statut === "trouve" ? { fiabilite: issue.fiabilite } : {}) };
  const ligne = issue.statut === "trouve"
    ? `E-mail trouvé par Icypeas le ${dateFr(maintenant)} (${issue.fiabilite === "verifie" ? "vérifié" : "probable, serveur qui accepte tout"}).`
    : `Aucun e-mail trouvé par Icypeas le ${dateFr(maintenant)} (recherche sur ${domaine}).`;
  await storage.updateLead(leadId, userId, {
    ...(issue.statut === "trouve" ? { email: issue.email } : {}),
    enrichedProfile: { ...(actuel.enrichedProfile && typeof actuel.enrichedProfile === "object" ? actuel.enrichedProfile : {}), rechercheEmail },
    notes: actuel.notes ? `${actuel.notes}\n${ligne}` : ligne,
  } as any);
  return issue;
}
