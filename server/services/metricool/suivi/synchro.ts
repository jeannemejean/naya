// Posts programmés hors de Naya (Metricool) : cœur PUR de la synchronisation. À chaque tour, à
// partir des lignes externes déjà en base et des posts lus dans Metricool, décide quoi insérer,
// mettre à jour, mettre à la corbeille, quels posts Naya restaurer, et combien de Reels d'essai
// de news par jour. Aucune E/S ici : le planificateur exécute le plan.
import type { PostPlanifieMc } from "../client";
import { jourParis } from "../../communaute/pur";

export interface LigneExterne { id: number; metricoolRef: string; texte: string; scheduledFor: string; postStatus: string; sourceId: number | null; remplaceContentId: number | null; rapprochement: string | null; supprimeLe: string | null; /** Avait perdu sa date dans Naya (daterLignes) : à réécrire. */ dateRetrouvee?: true }
/** Telle que lue en base : sa date a pu être effacée dans Naya. */
export type LigneLue = Omit<LigneExterne, "scheduledFor" | "dateRetrouvee"> & { scheduledFor: string | null };

export interface PlanSynchro {
  /** Ordre chronologique : une source vient toujours avant ses déclinaisons. */
  inserer: Array<{ ref: string; post: PostPlanifieMc; sourceRef: string | null /* ref de la ligne source si déclinaison (nouvelle ou déjà en base) */ }>;
  mettreAJour: Array<{ id: number; post: PostPlanifieMc }>;
  corbeille: number[];        // lignes externes disparues de Metricool (futures)
  restaurer: number[];        // posts Naya à restaurer (remplacés par une ligne mise à la corbeille)
  revenir: number[];          // lignes externes à la corbeille revenues dans Metricool (à venir) : à restaurer
  recorbeille: number[];      // posts Naya vivants et à venir qu'une ligne revenue remplaçait : à remettre à la corbeille
  essais: Array<{ jour: string /* AAAA-MM-JJ Paris */; nombre: number }>;
}

/** Écart maximal entre deux versions d'un même post publiées sous deux ids Metricool. */
const ECART_DECLINAISON_MS = 48 * 3600 * 1000;

const refDe = (p: PostPlanifieMc): string => `${p.id}:${p.reseau}`;
const reseauDeRef = (ref: string): string => ref.slice(ref.lastIndexOf(":") + 1);
const idDeRef = (ref: string): string => ref.slice(0, ref.lastIndexOf(":"));
const instant = (iso: string): number => new Date(iso).getTime();

/** Statut Metricool → `postStatus` de Naya. */
export function statutNaya(statut: string): string {
  if (statut === "PUBLISHED") return "posted";
  if (statut === "ERROR") return "failed";
  return "pending";
}

/** Première phrase, normalisée : coupée au premier . ! ? ou saut de ligne, minuscules, espaces resserrés. */
export function premierePhrase(texte: string): string {
  return texte.trim().split(/[.!?\n]/, 1)[0].toLowerCase().replace(/\s+/g, " ").trim();
}

/** Une famille (source + déclinaisons) connue pendant le tour, candidate au rattachement. */
interface Famille { ref: string; phrase: string; instant: number; reseaux: Set<string> }

/**
 * Une ligne externe sans date reprend celle de Metricool, qui fait foi, et sera réécrite : sans
 * ça, un post retiré du calendrier avant d'être relu n'était plus jamais noté publié. Absente de
 * la lecture, on n'en sait rien : elle est laissée de côté.
 */
export function daterLignes(lignes: LigneLue[], lus: PostPlanifieMc[]): LigneExterne[] {
  const dates = new Map(lus.map((p) => [refDe(p), p.prevuLe]));
  return lignes.flatMap((l): LigneExterne[] => {
    if (l.scheduledFor) return [l as LigneExterne];
    const prevuLe = dates.get(l.metricoolRef);
    return prevuLe ? [{ ...l, scheduledFor: prevuLe, dateRetrouvee: true }] : [];
  });
}

const PLAN_VIDE = (): PlanSynchro => ({ inserer: [], mettreAJour: [], corbeille: [], restaurer: [], revenir: [], recorbeille: [], essais: [] });

/**
 * `lus` à null = lecture Metricool refusée ou illisible : rien ne change (jamais de corbeille
 * ni de restauration sur une panne). `finFenetre` = fin de la fenêtre lue : une ligne datée après
 * n'a pas pu être lue, elle n'est donc jamais jugée disparue.
 */
export function planifierSynchro(
  existantes: LigneExterne[],
  lus: PostPlanifieMc[] | null,
  maintenant: Date,
  finFenetre: Date,
  naya: Map<number, { supprimeLe: string | null; scheduledFor: string }>,
): PlanSynchro {
  const plan = PLAN_VIDE();
  if (lus == null) return plan;

  const parRef = new Map(existantes.map(l => [l.metricoolRef, l]));
  const parId = new Map(existantes.map(l => [l.id, l]));

  // Reels d'essai de news : seulement comptés, par jour de Paris (un id compte une fois).
  const essaisParJour = new Map<string, Set<string>>();
  for (const p of lus) {
    if (!p.essaiNews) continue;
    const jour = jourParis(new Date(p.prevuLe));
    if (!essaisParJour.has(jour)) essaisParJour.set(jour, new Set());
    essaisParJour.get(jour)!.add(p.id);
  }
  plan.essais = Array.from(essaisParJour, ([jour, ids]) => ({ jour, nombre: ids.size })).sort((a, b) => a.jour.localeCompare(b.jour));

  const utiles = lus.filter(p => !p.essaiNews);

  // Posts connus : mise à jour si texte, date ou statut a changé. Une ligne à la corbeille
  // revenue dans Metricool (à venir) en ressort, et le post Naya qu'elle remplaçait, s'il est
  // vivant et à venir, y retourne. Une ligne à la corbeille passée n'est plus touchée.
  for (const p of utiles) {
    const l = parRef.get(refDe(p));
    if (!l) continue;
    if (l.supprimeLe != null) {
      if (instant(p.prevuLe) < maintenant.getTime() || plan.revenir.includes(l.id)) continue;
      plan.revenir.push(l.id);
      const remplace = l.remplaceContentId != null ? naya.get(l.remplaceContentId) : undefined;
      if (remplace && remplace.supprimeLe == null && instant(remplace.scheduledFor) >= maintenant.getTime() && !plan.recorbeille.includes(l.remplaceContentId!)) {
        plan.recorbeille.push(l.remplaceContentId!);
      }
    }
    if (l.dateRetrouvee || l.texte !== p.texte || instant(l.scheduledFor) !== instant(p.prevuLe) || l.postStatus !== statutNaya(p.statut)) {
      plan.mettreAJour.push({ id: l.id, post: p });
    }
  }

  // Disparus de Metricool : seulement les lignes à venir et dans la fenêtre lue ; le post Naya qu'elles remplaçaient
  // revient s'il est encore à la corbeille et encore à venir.
  const refsLues = new Set(lus.map(refDe));
  for (const l of existantes) {
    if (l.supprimeLe != null || refsLues.has(l.metricoolRef)) continue;
    if (instant(l.scheduledFor) < maintenant.getTime() || instant(l.scheduledFor) > finFenetre.getTime()) continue;
    plan.corbeille.push(l.id);
    const remplace = l.remplaceContentId != null ? naya.get(l.remplaceContentId) : undefined;
    if (remplace && remplace.supprimeLe != null && instant(remplace.scheduledFor) >= maintenant.getTime()) {
      plan.restaurer.push(l.remplaceContentId!);
    }
  }

  // Familles déjà en base (sources vivantes) : candidates au rattachement des nouveaux posts.
  const familles = new Map<string, Famille>();
  for (const l of existantes) {
    if (l.sourceId != null || l.supprimeLe != null) continue;
    familles.set(l.metricoolRef, { ref: l.metricoolRef, phrase: premierePhrase(l.texte), instant: instant(l.scheduledFor), reseaux: new Set([reseauDeRef(l.metricoolRef)]) });
  }
  for (const l of existantes) {
    if (l.sourceId == null || l.supprimeLe != null) continue;
    const source = parId.get(l.sourceId);
    if (source) familles.get(source.metricoolRef)?.reseaux.add(reseauDeRef(l.metricoolRef));
  }

  // Racine de famille d'un id déjà en base (source, ou la source d'une de ses déclinaisons).
  const racineConnue = (id: string): string | null => {
    let declinaison: LigneExterne | null = null;
    for (const l of existantes) {
      if (l.supprimeLe != null || idDeRef(l.metricoolRef) !== id) continue;
      if (l.sourceId == null) return l.metricoolRef;
      declinaison ??= l;
    }
    const source = declinaison?.sourceId != null ? parId.get(declinaison.sourceId) : undefined;
    return source?.metricoolRef ?? null;
  };

  // Nouveaux posts, groupés par id Metricool (ordre des réseaux conservé), traités par date.
  const groupes = new Map<string, PostPlanifieMc[]>();
  for (const p of utiles) {
    if (parRef.has(refDe(p))) continue;
    if (!groupes.has(p.id)) groupes.set(p.id, []);
    groupes.get(p.id)!.push(p);
  }
  const ordonnes = Array.from(groupes.values()).sort((a, b) => instant(a[0].prevuLe) - instant(b[0].prevuLe));

  for (const groupe of ordonnes) {
    const tete = groupe[0];
    const reseauxGroupe = groupe.map(p => p.reseau);
    let racine = racineConnue(tete.id);

    // Même post publié sous un autre id (Metricool sépare parfois les réseaux) : même première
    // phrase, autre réseau, daté avant et à moins de 48 h. Le plus proche l'emporte.
    if (racine == null) {
      const phrase = premierePhrase(tete.texte);
      const t = instant(tete.prevuLe);
      let meilleure: Famille | null = null;
      if (phrase !== "") {
        for (const f of familles.values()) {
          if (f.phrase !== phrase || f.instant > t || t - f.instant > ECART_DECLINAISON_MS) continue;
          if (reseauxGroupe.some(r => f.reseaux.has(r))) continue;
          if (!meilleure || f.instant > meilleure.instant) meilleure = f;
        }
      }
      racine = meilleure?.ref ?? null;
    }

    const sourceGroupe = racine ?? refDe(tete);
    for (const p of groupe) {
      const ref = refDe(p);
      plan.inserer.push({ ref, post: p, sourceRef: ref === sourceGroupe ? null : sourceGroupe });
    }

    if (racine == null) {
      familles.set(sourceGroupe, { ref: sourceGroupe, phrase: premierePhrase(tete.texte), instant: instant(tete.prevuLe), reseaux: new Set(reseauxGroupe) });
    } else {
      const f = familles.get(racine);
      if (f) for (const r of reseauxGroupe) f.reseaux.add(r);
    }
  }

  return plan;
}
