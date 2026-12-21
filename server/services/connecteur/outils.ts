// Connecteur Naya (spec 2026-12-09) : ce que Claude ou ChatGPT peuvent lire et ranger dans Naya.
// Pur derrière ses dépendances. Les textes rendus sont lus par l'IA de la discussion.
import { peutAvoirScript } from "@shared/articles";
import { trouverProjet, verifierReels } from "../reels/ajout";
import { etiquette, verifierContenus, type ContenuAAjouter } from "../contenus/ajout";

export interface ReelVue {
  id: number; titre: string; jour: string | null; script: string | null; consigne: string | null; legende: string | null; publie: boolean;
}
export type SourceEchange = "claude" | "claude_code" | "chatgpt" | "codex" | "autre";
export const SOURCES: readonly SourceEchange[] = ["claude", "claude_code", "chatgpt", "codex", "autre"];

export interface DepsOutils {
  projetPerso(userId: string): Promise<{ id: number; nom: string } | null>;
  projets(userId: string): Promise<{ id: number; nom: string }[]>;
  /** Règles actives du projet et de toutes les marques (portée contenu). */
  regles(userId: string, projectId: number): Promise<{ texte: string; sens: string }[]>;
  reels(userId: string, projectId: number, de: Date, a: Date): Promise<ReelVue[]>;
  reel(userId: string, id: number): Promise<(ReelVue & { postFormat?: string | null }) | null>;
  echangesRecents(userId: string, n: number): Promise<{ corrections: string[]; refus: string[] }[]>;
  ecrireScript(userId: string, id: number, script: string): Promise<void>;
  /** Une carte Reel (reels/ajout.ts, ligneCarteReel) : une idée, jamais programmée. */
  creerReel(userId: string, projectId: number, l: { titre: string; jour: string; script: string | null }): Promise<{ id: number }>;
  /** Une carte de l'atelier, tous formats (contenus/ajout.ts, ligneCarteContenu) : jamais programmée. */
  creerContenu(userId: string, projectId: number, c: ContenuAAjouter): Promise<{ id: number }>;
  ajouterEchange(l: {
    userId: string; contentId: number; source: SourceEchange; genre: "reel" | "news" | null; script: string;
    demande: string | null; corrections: string[]; refus: string[]; resume: string | null;
  }): Promise<void>;
  proposerRegle(userId: string, a: { projetId: number | null; texte: string; sens: "suivre" | "eviter"; source: "conversation" }): Promise<{ ok: true } | { erreur: string }>;
}

export const SCRIPT_MAX = 20000;
const JOUR = 86_400_000;
const FENETRE_JOURS = 30;
const coupe = (s: unknown, n: number): string | null => {
  const t = typeof s === "string" ? s.trim() : "";
  return t ? t.slice(0, n) : null;
};
const liste = (l: unknown, n = 30, max = 500): string[] =>
  (Array.isArray(l) ? l : []).map((x) => coupe(x, max)).filter((x): x is string => !!x).slice(0, n);

const PAS_DE_PROJET = "Naya ne trouve pas ton projet perso : rien n'est lisible ni rangé.";

export async function contexte(deps: DepsOutils, userId: string, a: { reelId?: number }, maintenant: Date): Promise<string> {
  const projet = await deps.projetPerso(userId);
  if (!projet) return PAS_DE_PROJET;
  if (a.reelId != null) {
    const r = await deps.reel(userId, a.reelId);
    if (!r) return `Reel #${a.reelId} introuvable. Utilise naya_reels pour la liste.`;
    return [
      `# Reel #${r.id} — ${r.titre}`,
      `Jour : ${r.jour ?? "non daté"}${r.publie ? " (publié)" : ""}`,
      r.consigne ? `## Consigne de la carte\n${r.consigne}` : null,
      r.legende ? `## Légende\n${r.legende}` : null,
      `## Script rangé\n${r.script ?? "(aucun)"}`,
    ].filter(Boolean).join("\n\n");
  }
  const [regles, echanges, reels] = await Promise.all([
    deps.regles(userId, projet.id),
    deps.echangesRecents(userId, 10),
    deps.reels(userId, projet.id, new Date(maintenant.getTime() - FENETRE_JOURS * JOUR), new Date(maintenant.getTime() + FENETRE_JOURS * JOUR)),
  ]);
  const aujourdhui = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(maintenant);
  const aTourner = reels.filter((r) => !r.script && !r.publie && (r.jour ?? aujourdhui) >= aujourdhui);
  const scripts = reels.filter((r) => r.script).sort((x, y) => (y.jour ?? "").localeCompare(x.jour ?? "")).slice(0, 3);
  const corrections = Array.from(new Set(echanges.flatMap((e) => e.corrections))).slice(0, 20);
  const refus = Array.from(new Set(echanges.flatMap((e) => e.refus))).slice(0, 20);
  return [
    `# Contexte Naya — ${projet.nom}`,
    "Sers-t'en pour écrire le script avec elle. Quand elle a validé la version finale, range-la avec naya_ranger_reel.",
    `## Ses règles d'écriture retenues\n${regles.length ? regles.map((r) => `- ${r.sens === "eviter" ? "à éviter" : "à suivre"} : ${r.texte}`).join("\n") : "(aucune)"}`,
    `## Ce qu'elle a corrigé récemment\n${corrections.length ? corrections.map((c) => `- ${c}`).join("\n") : "(rien de rangé)"}`,
    `## Ce qu'elle a refusé récemment\n${refus.length ? refus.map((c) => `- ${c}`).join("\n") : "(rien de rangé)"}`,
    `## Reels à tourner sans script\n${aTourner.length ? aTourner.map((r) => `- #${r.id} · ${r.jour ?? "non daté"} · ${r.titre}${r.consigne ? ` — ${r.consigne.slice(0, 300)}` : ""}`).join("\n") : "(aucun)"}`,
    `## Derniers scripts validés\n${scripts.length ? scripts.map((r) => `### #${r.id} · ${r.titre}\n${r.script!.slice(0, 3000)}`).join("\n\n") : "(aucun)"}`,
  ].join("\n\n");
}

/** Les Reels du projet perso, ou du projet nommé. */
export async function listerReels(deps: DepsOutils, userId: string, maintenant: Date, nomProjet?: string): Promise<string> {
  let projet = await deps.projetPerso(userId);
  if (nomProjet?.trim()) {
    const t = trouverProjet(await deps.projets(userId), nomProjet);
    if ("erreur" in t) return t.erreur;
    projet = t.projet;
  }
  if (!projet) return PAS_DE_PROJET;
  const reels = await deps.reels(userId, projet.id, new Date(maintenant.getTime() - FENETRE_JOURS * JOUR), new Date(maintenant.getTime() + FENETRE_JOURS * JOUR));
  if (!reels.length) return "Aucun Reel entre il y a 30 jours et dans 30 jours. Pour en ajouter, utilise naya_ajouter_reels.";
  return reels.map((r) => `#${r.id} · ${r.jour ?? "non daté"} · ${r.titre} · ${r.script ? "script rangé" : "sans script"}${r.publie ? " · publié" : ""}`).join("\n");
}

export interface ArgsRanger {
  reelId?: number; nouveauReel?: { jour: string; titre: string };
  script: string; source: SourceEchange; genre?: "reel" | "news";
  demande?: string; corrections?: string[]; refus?: string[]; resume?: string; remplacer?: boolean;
}

export async function rangerReel(deps: DepsOutils, userId: string, a: ArgsRanger, _maintenant: Date): Promise<{ ok: boolean; message: string }> {
  const non = (message: string) => ({ ok: false, message });
  if ((a.reelId == null) === (a.nouveauReel == null)) return non("Donne soit reelId (un Reel existant, voir naya_reels), soit nouveauReel { jour, titre }.");
  const script = typeof a.script === "string" ? a.script.trim() : "";
  if (!script) return non("Le script est vide : rien n'a été rangé.");
  if (script.length > SCRIPT_MAX) return non(`Le script dépasse ${SCRIPT_MAX} caractères : rien n'a été rangé.`);
  const source = SOURCES.includes(a.source) ? a.source : "autre";
  const projet = await deps.projetPerso(userId);
  if (!projet) return non(PAS_DE_PROJET);

  let contentId: number;
  if (a.reelId != null) {
    const r = await deps.reel(userId, a.reelId);
    if (!r) return non(`Reel #${a.reelId} introuvable : rien n'a été rangé.`);
    if (!peutAvoirScript(r.postFormat ?? "reel")) return non(`#${a.reelId} n'est pas une vidéo : rien n'a été rangé.`);
    if (r.script && r.script.trim() !== script && a.remplacer !== true) {
      return non(`Le Reel #${r.id} a déjà un script différent. Demande-lui si elle veut le remplacer, puis rappelle avec remplacer: true.`);
    }
    await deps.ecrireScript(userId, r.id, script);
    contentId = r.id;
  } else {
    const jour = a.nouveauReel!.jour;
    const titre = coupe(a.nouveauReel!.titre, 200);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour ?? "") || new Date(`${jour}T12:00:00Z`).toISOString().slice(0, 10) !== jour) return non("Le jour doit être au format AAAA-MM-JJ : rien n'a été rangé.");
    if (!titre) return non("Le titre du nouveau Reel est vide : rien n'a été rangé.");
    contentId = (await deps.creerReel(userId, projet.id, { titre, jour, script })).id;
  }
  await deps.ajouterEchange({
    userId, contentId, source, genre: a.genre === "news" || a.genre === "reel" ? a.genre : null, script,
    demande: coupe(a.demande, 4000), corrections: liste(a.corrections), refus: liste(a.refus), resume: coupe(a.resume, 2000),
  });
  return { ok: true, message: `Rangé sur le Reel #${contentId} dans l'atelier de Naya. Si des corrections reviennent souvent, propose-les en règles avec naya_proposer_regles.` };
}

/**
 * Ajoute des cartes Reel à l'atelier d'un projet. Tout ou rien. Une carte est une idée à rédiger :
 * rien n'est programmé ni publié avant qu'elle la valide dans l'atelier.
 */
export async function ajouterReels(
  deps: DepsOutils, userId: string, a: { projet: string; reels: { titre: string; jour: string; script?: string }[] }, maintenant: Date,
): Promise<{ ok: boolean; message: string }> {
  const non = (m: string) => ({ ok: false, message: `${m} Rien n'a été ajouté.` });
  const aujourdhui = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(maintenant);
  const v = verifierReels(a.reels, aujourdhui);
  if ("erreur" in v) return non(v.erreur);
  const t = trouverProjet(await deps.projets(userId), a.projet);
  if ("erreur" in t) return non(t.erreur);
  const lignes: string[] = [];
  for (const r of v.reels) {
    const { id } = await deps.creerReel(userId, t.projet.id, r);
    lignes.push(`- #${id} · ${r.jour} · ${r.titre}${r.script ? " · script rangé" : ""}`);
  }
  const n = v.reels.length;
  return {
    ok: true,
    message: [
      `${n} Reel${n > 1 ? "s ajoutés" : " ajouté"} à l'atelier du projet « ${t.projet.nom} » :`,
      ...lignes,
      "Rien n'est programmé ni publié : chaque carte attend qu'elle la valide dans l'atelier. Pour y ranger un script validé : naya_ranger_reel avec reelId.",
    ].join("\n"),
  };
}

export async function ajouterContenus(
  deps: DepsOutils, userId: string, a: { projet: string; contenus: unknown[] }, maintenant: Date,
): Promise<{ ok: boolean; message: string }> {
  const non = (m: string) => ({ ok: false, message: `${m} Rien n'a été ajouté.` });
  const v = verifierContenus(a.contenus, maintenant);
  if ("erreur" in v) return non(v.erreur);
  const t = trouverProjet(await deps.projets(userId), a.projet, "les contenus");
  if ("erreur" in t) return non(t.erreur);
  const lignes: string[] = [];
  for (const c of v.contenus) {
    const { id } = await deps.creerContenu(userId, t.projet.id, c);
    lignes.push(`- #${id} · ${c.jour} ${c.heure} · ${etiquette(c)} · ${c.titre} · ${c.texte ? "texte en place" : "à écrire"}`);
  }
  const n = v.contenus.length;
  return {
    ok: true,
    message: [
      `${n} contenu${n > 1 ? "s ajoutés" : " ajouté"} à l'atelier du projet « ${t.projet.nom} » :`,
      ...lignes,
      "Rien n'est programmé ni publié : chaque carte attend qu'elle la valide dans l'atelier, où elle ajoute aussi les visuels.",
    ].join("\n"),
  };
}

export const MAX_REGLES = 5;

export async function proposerRegles(
  deps: DepsOutils, userId: string, a: { regles: { texte: string; sens: "suivre" | "eviter"; toutesMarques?: boolean }[] },
): Promise<string> {
  const projet = await deps.projetPerso(userId);
  if (!projet) return PAS_DE_PROJET;
  const lignes: string[] = [];
  let ok = 0;
  for (const r of (a.regles ?? []).slice(0, MAX_REGLES)) {
    const texte = coupe(r.texte, 200);
    if (!texte || (r.sens !== "suivre" && r.sens !== "eviter")) { lignes.push(`- ignorée (vide ou sens inconnu)`); continue; }
    const res = await deps.proposerRegle(userId, { projetId: r.toutesMarques ? null : projet.id, texte, sens: r.sens, source: "conversation" });
    if ("ok" in res) { ok++; lignes.push(`- proposée : ${texte}`); } else lignes.push(`- non proposée (${res.erreur}) : ${texte}`);
  }
  return [
    `${ok} règle${ok > 1 ? "s" : ""} proposée${ok > 1 ? "s" : ""}. Elles attendent son accord dans Naya (atelier, « Ce que Naya a retenu ») : rien n'est appliqué avant son oui.`,
    ...lignes,
  ].join("\n");
}
