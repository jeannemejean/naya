/**
 * Chantier C : qui est derrière un compte Instagram qui a commenté ? La bio, le site, puis la
 * personne nommée et son profil LinkedIn. Sans personne fiable : null (« introuvable »).
 */
import { extractLinkedInLead, type SerpResult } from "../serp";
import { lireQuiDerriere, promptQuiDerriere } from "./ia";
import { normaliserNom } from "./regles";

export interface DepsIg {
  profilIg(url: string): Promise<{ biography?: string; raw: any } | null>;
  page(url: string): Promise<string | null>;
  ia(prompt: string): Promise<string>;
  chercher(requete: string): Promise<SerpResult[]>;
  usage(type: string): Promise<void>;
}

export type IdentiteIg = { nom: string; titre: string | null; marque: string; linkedinUrl: string; providerId: string | null };

/** Le nom trouvé sur LinkedIn porte chaque mot du nom cherché. */
function memePersonne(trouve: string, cherche: string): boolean {
  const t = new Set(normaliserNom(trouve).split(" "));
  const mots = normaliserNom(cherche).split(" ").filter((m) => m.length > 1);
  return mots.length > 0 && mots.every((m) => t.has(m));
}

export async function identifierInstagram(handle: string, deps: DepsIg): Promise<IdentiteIg | null> {
  const h = handle.replace(/^@/, "").trim();
  if (!h) return null;
  const profil = await deps.profilIg(`https://www.instagram.com/${h}/`);
  await deps.usage("bright_data_instagram");
  if (!profil) return null;
  const externe = typeof profil.raw?.external_url === "string" && /^https?:\/\//.test(profil.raw.external_url) ? profil.raw.external_url : null;
  let site: string | null = null;
  if (externe) {
    site = await deps.page(externe);
    await deps.usage("bright_data_web_scrape");
  }
  const qui = lireQuiDerriere(await deps.ia(promptQuiDerriere(h, profil.biography ?? "", site)));
  await deps.usage("claude_audit");
  if (!qui?.personne || !qui.marque) return null;
  const resultats = await deps.chercher(`site:linkedin.com/in "${qui.personne}" "${qui.marque}"`);
  for (const r of resultats) {
    const lead = extractLinkedInLead(r);
    if (lead && memePersonne(lead.name, qui.personne)) {
      return { nom: qui.personne, titre: qui.role, marque: qui.marque, linkedinUrl: lead.linkedinUrl, providerId: null };
    }
  }
  return null;
}
