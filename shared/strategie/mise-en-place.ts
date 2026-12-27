// PUR. « 16 tâches faites sur 20 prévues à ce jour » : la mise en place d'une stratégie, comparée à la
// photo du plan prise à la pose. Les dates actuelles des tâches ne servent pas : la reprise les déplace
// chaque nuit, elles ne seraient jamais en retard.
import { ecart, jourPlus, lundiDe } from "./jours";
import type { ItemPhoto, JourISO } from "./types";

export type TacheDuPlan = { cle: string; noeud: string; faite: boolean; faiteLe: JourISO | null; retiree: boolean };

export type MiseEnPlace = {
  faites: number;
  total: number;
  /** Celles dont le jour est passé : une tâche d'aujourd'hui n'est pas en retard. */
  prevues: number;
  /** Prévues, pas faites, dans une étape que la personne a close : elle les a laissées, elles ne sont pas en retard. */
  laissees: number;
  retard: number;
  /** Parmi les tâches prévues et pas faites, celles d'une étape pas encore ouverte. */
  bloquees: number;
  /** Tâches faites pour ce but, hors du plan. */
  aCote: number;
  /** Cumulées, une ligne par semaine. */
  semaines: { lundi: JourISO; faites: number; prevues: number }[];
  /** Ce qui sera prévu à la fin de chaque semaine suivante, jusqu'à la dernière tâche. */
  aVenir: { lundi: JourISO; prevues: number }[];
};

const RE_REPETITION = /^[^|]+\|\d{4}-\d{2}-\d{2}$/;
/** Une répétition d'un geste régulier (`relances|2027-01-12`), par opposition à une tâche faite une fois. */
export const estRepetition = (cle: string): boolean => RE_REPETITION.test(cle) && !cle.startsWith("dec|") && !cle.startsWith("couche|");

/** Les périodes de vacances d'un ensemble de jours, dans l'ordre : premier jour et durée. */
function periodes(vacances: ReadonlySet<JourISO>): { debut: JourISO; jours: number }[] {
  const res: { debut: JourISO; jours: number }[] = [];
  for (const j of [...vacances].sort()) {
    const d = res.at(-1);
    if (d && ecart(d.debut, j) === d.jours) d.jours++;
    else res.push({ debut: j, jours: 1 });
  }
  return res;
}

/** Le jour où chaque tâche est vraiment attendue : une tâche faite une fois glisse de la durée des vacances, une répétition tombée dedans disparaît. */
export function joursEffectifs(photo: ItemPhoto[], vacances: ReadonlySet<JourISO>): Map<string, JourISO> {
  const actifs = photo.filter((i) => !i.retiree);
  const premier = actifs.reduce<JourISO | null>((m, i) => (!m || i.jour < m ? i.jour : m), null);
  const blocs = periodes(new Set([...vacances].filter((j) => premier && j >= premier)));
  const res = new Map<string, JourISO>();
  for (const i of actifs) {
    if (estRepetition(i.cle)) {
      if (!vacances.has(i.jour)) res.set(i.cle, i.jour);
      continue;
    }
    let jour = i.jour;
    for (const b of blocs) if (b.debut <= jour) jour = jourPlus(jour, b.jours);
    res.set(i.cle, jour);
  }
  return res;
}

export function miseEnPlace(o: {
  photo: ItemPhoto[]; taches: TacheDuPlan[]; aCote: number; aujourdhui: JourISO; vacances: ReadonlySet<JourISO>; etapeOuverte: number; laissees?: number;
}): MiseEnPlace {
  const jours = joursEffectifs(o.photo, o.vacances);
  const items = o.photo.filter((i) => jours.has(i.cle)).map((i) => ({ ...i, jour: jours.get(i.cle)! }));
  if (!items.length) return { faites: 0, total: 0, prevues: 0, laissees: 0, retard: 0, bloquees: 0, aCote: o.aCote, semaines: [], aVenir: [] };

  const uniques = new Set(items.filter((i) => !estRepetition(i.cle)).map((i) => i.cle));
  const parGeste = new Map<string, number>();
  for (const i of items) if (estRepetition(i.cle)) parGeste.set(i.noeud, (parGeste.get(i.noeud) ?? 0) + 1);
  const faitesListe = o.taches.filter((t) => t.faite);

  /** Ce qui était coché à la fin d'un jour (null : tout). Les répétitions comptent par nombre, plafonné au prévu. */
  const faitesAu = (jour: JourISO | null) => {
    const t = faitesListe.filter((x) => jour === null || (x.faiteLe !== null && x.faiteLe <= jour));
    let n = new Set(t.filter((x) => uniques.has(x.cle)).map((x) => x.cle)).size;
    for (const [noeud, prevu] of parGeste) n += Math.min(prevu, t.filter((x) => x.noeud === noeud && estRepetition(x.cle)).length);
    return n;
  };
  const prevuesAvant = (jour: JourISO) => items.filter((i) => i.jour < jour).length;

  const faites = faitesAu(null), prevues = prevuesAvant(o.aujourdhui);
  const cochees = new Set(faitesListe.map((t) => t.cle));
  const bloquees = items.filter((i) => i.jour < o.aujourdhui && i.etape > o.etapeOuverte && !cochees.has(i.cle)).length;

  const semaines: MiseEnPlace["semaines"] = [];
  const premier = items.reduce((m, i) => (i.jour < m ? i.jour : m), items[0].jour);
  for (let lundi = lundiDe(premier); lundi <= o.aujourdhui && premier <= o.aujourdhui; lundi = jourPlus(lundi, 7)) {
    const suivant = jourPlus(lundi, 7);
    const enCours = suivant > o.aujourdhui;
    semaines.push({ lundi, faites: enCours ? faites : faitesAu(jourPlus(lundi, 6)), prevues: enCours ? prevues : prevuesAvant(suivant) });
  }
  const aVenir: MiseEnPlace["aVenir"] = [];
  const dernier = items.reduce((m, i) => (i.jour > m ? i.jour : m), items[0].jour);
  for (let lundi = jourPlus(lundiDe(o.aujourdhui), 7); lundi <= dernier; lundi = jourPlus(lundi, 7)) aVenir.push({ lundi, prevues: prevuesAvant(jourPlus(lundi, 7)) });
  const laissees = o.laissees ?? 0;
  return { faites, total: items.length, prevues, laissees, retard: Math.max(0, prevues - laissees - faites), bloquees, aCote: o.aCote, semaines, aVenir };
}
