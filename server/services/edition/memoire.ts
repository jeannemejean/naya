// L'édito : la mémoire des sujets (PUR). Ce qui empêche de reprendre une campagne ou une idée.
//  - `valide` et `importe` : la campagne ne revient pas, l'idée se repose 7 jours ;
//  - `ecarte` : la campagne se repose 30 jours, l'idée reste libre ;
//  - `a_relire` : proposée et pas encore relue, la campagne ne revient pas avant 7 jours ; l'idée reste libre ;
//  - `sans_sources` : pas assez de pages ou de photos pour un Reel, la campagne se repose 3 jours ;
//  - un remplaçant jamais montré ne bloque rien.
import type { EtatSujet } from "@shared/edition";

export interface SujetMemoire {
  jour: string;
  etat: EtatSujet;
  marque: string;
  campagne: string;
  mecanisme: string;
  these?: string;
  stade?: string | null;
  /** Titre de l'article déjà publié : il nomme souvent la marque quand la campagne ne la nomme pas. */
  titre?: string | null;
  /** Pourquoi Jeanne l'a écarté, quand elle l'a dit. */
  raison?: string | null;
  /** AAAA-MM-JJ : une anticipation à revoir ce jour-là. */
  relance?: string | null;
}

const IDEE_JOURS = 7;
const ECART_JOURS = 30;
const PROPOSE_JOURS = 7;
const SANS_SOURCES_JOURS = 3;

export function mots(t: string): string[] {
  return (t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/['’`]s\b/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(/\s+/).filter(Boolean);
}

export const cleCampagne = (marque: string, campagne: string): string => mots(`${marque} ${campagne}`).join(" ");

// Des mots que deux campagnes sans rapport partagent : ils ne prouvent rien.
const COMMUNS = new Set(("le la les l un une des du de d au aux a en et ou par pour avec sur sous dans son sa ses ce cette qui que the a an of and or for with by at in on to from its new "
  + "campagne campaign collection collections capsule collaboration collab film teaser affiche affichage lancement launch annonce ambassadeur ambassadrice ambassador egerie nouvelle nouveau nouveaux "
  + "noel christmas holiday holidays fete fetes hiver winter ete summer printemps spring automne fall autumn saison season pre prefall croisiere cruise resort "
  + "homme femme men women man woman mode fashion beaute beauty parfum fragrance paris london tokyo new york jour jours an ans ouverture boutique store pop up popup edition limitee limited official presents x "
  + "we all our your you is are be it my me us as not more nous vous notre votre bien plus tout tous faire savoir comment quand est sont black friday monday anniversaire anniversary").split(" "));
export const distinctifs = (t: string): string[] => Array.from(new Set(mots(t))).filter((m) => !COMMUNS.has(m) && !/^\d+$/.test(m) && !/^(fw|ss|aw|pe|ah)\d\d$/.test(m) && m.length > 1);

// « Holiday 2026 » et « Campagne de Noël » : aucun mot propre, mais la même saison d'une même marque.
const SAISONS: Record<string, string> = Object.fromEntries(([
  ["fetes", "noel christmas holiday holidays fete fetes"], ["ete", "printemps spring ete summer ss pe"], ["hiver", "automne fall autumn hiver winter fw aw ah"], ["croisiere", "croisiere cruise resort"],
] as const).flatMap(([s, l]) => l.split(" ").map((m) => [m, s])));
function saisons(t: string): { saisons: Set<string>; annees: Set<string> } {
  const l = mots(t).flatMap((m) => m.match(/^(ss|pe|fw|aw|ah)(\d\d)$/)?.slice(1).map((x, i) => (i ? `20${x}` : x)) ?? [m]);
  return { saisons: new Set(l.flatMap((m) => (Object.hasOwn(SAISONS, m) ? [SAISONS[m]] : []))), annees: new Set(l.filter((m) => /^20\d\d$/.test(m))) };
}
function memeSaison(a: string, b: string): boolean {
  const [x, y] = [saisons(a), saisons(b)];
  return Array.from(x.saisons).some((s) => y.saisons.has(s)) && (!x.annees.size || !y.annees.size || Array.from(x.annees).some((n) => y.annees.has(n)));
}

export function memeCampagne(a: { marque: string; campagne: string }, b: SujetMemoire): boolean {
  const marque = distinctifs(a.marque);
  const texteB = new Set([...distinctifs(b.marque), ...distinctifs(b.campagne), ...distinctifs(b.titre ?? "")]);
  const marqueCommune = marque.length > 0 && marque.every((m) => texteB.has(m));
  const sansMarque = (l: string[]) => l.filter((m) => !marque.includes(m));
  const [ca, cb] = [sansMarque(distinctifs(a.campagne)), sansMarque([...distinctifs(b.campagne), ...distinctifs(b.titre ?? "")])];
  const cbSet = new Set(cb);
  const communs = ca.filter((m) => cbSet.has(m)).length;
  const propresB = sansMarque(distinctifs(b.campagne)).length;
  if (cleCampagne("", a.campagne) === cleCampagne("", b.campagne)) {
    // Le même nom ne suffit pas quand il est banal : « Holiday 2026 » existe chez toutes les marques.
    const marquesConnues = marque.length > 0 && distinctifs(b.marque).length > 0;
    return marqueCommune ? mots(a.campagne).length > 0 : ca.length >= (marquesConnues ? 2 : 1);
  }
  if (marqueCommune && (!ca.length || !propresB) && memeSaison(a.campagne, b.campagne)) return true;
  // Même marque : la moitié des mots propres suffit. Marque inconnue : il en faut au moins deux.
  if (marqueCommune) return communs > 0 && communs >= Math.min(ca.length, propresB || ca.length) / 2;
  return communs >= 2 && communs >= Math.min(ca.length, propresB) * 0.6;
}

export const ecart = (jour: string, avant: string): number => Math.round((Date.parse(`${jour}T12:00:00Z`) - Date.parse(`${avant}T12:00:00Z`)) / 86_400_000);

/** Le sujet déjà traité (ou écarté, ou proposé récemment) qui empêche celui-ci, ou null. */
export function campagneBloquee(s: { marque: string; campagne: string }, memoire: SujetMemoire[], jour: string): SujetMemoire | null {
  return memoire.find((m) => {
    const bloque = m.etat === "valide" || m.etat === "importe" || (m.etat === "ecarte" && ecart(jour, m.jour) <= ECART_JOURS) || (m.etat === "a_relire" && ecart(jour, m.jour) <= PROPOSE_JOURS)
      || (m.etat === "sans_sources" && ecart(jour, m.jour) <= SANS_SOURCES_JOURS);
    return bloque && memeCampagne(s, m);
  }) ?? null;
}

/** Les idées à ne pas répéter : ce qui a été publié ou validé depuis 7 jours. */
export function ideesRecentes(memoire: SujetMemoire[], jour: string): SujetMemoire[] {
  return memoire.filter((m) => (m.etat === "valide" || m.etat === "importe") && ecart(jour, m.jour) >= 0 && ecart(jour, m.jour) <= IDEE_JOURS);
}

export const recents = (memoire: SujetMemoire[], jour: string, jours: number): SujetMemoire[] =>
  memoire.filter((m) => m.etat !== "a_suivre" && ecart(jour, m.jour) >= 0 && ecart(jour, m.jour) <= jours);

export const anticipations = (memoire: SujetMemoire[]): SujetMemoire[] => memoire.filter((m) => m.etat === "a_suivre");

/** Les anticipations dont la date de relance est arrivée, la plus récente d'abord. */
export function anticipationsDues(memoire: SujetMemoire[], jour: string): SujetMemoire[] {
  return anticipations(memoire).filter((m) => !!m.relance && m.relance <= jour)
    .sort((a, b) => (b.relance ?? "").localeCompare(a.relance ?? ""));
}

/** L'anticipation que ce sujet prolonge, ou null : elle seule autorise à revenir sur une campagne. */
export function anticipationDe(s: { marque: string; campagne: string }, memoire: SujetMemoire[]): SujetMemoire | null {
  return anticipations(memoire).find((m) => memeCampagne(s, m)) ?? null;
}

/**
 * Les campagnes suivies dont la presse du jour reparle, avec la dernière fois qu'elles ont été
 * traitées : sans cette date, le modèle ne peut pas dire ce qui est nouveau.
 */
export function suiviesDuJour(memoire: SujetMemoire[], textes: string[], max = 25): { suivie: SujetMemoire; traiteeLe: string | null }[] {
  const lus = textes.map((t) => new Set(mots(t)));
  return anticipations(memoire).filter((a) => {
    const marque = distinctifs(a.marque), propres = distinctifs(a.campagne).filter((m) => !marque.includes(m));
    return lus.some((s) => (marque.length ? marque.every((m) => s.has(m)) : propres.filter((m) => s.has(m)).length >= 2));
  }).slice(0, max).map((suivie) => ({
    suivie, traiteeLe: memoire.filter((m) => (m.etat === "valide" || m.etat === "importe") && memeCampagne(suivie, m)).map((m) => m.jour).sort().at(-1) ?? null,
  }));
}
