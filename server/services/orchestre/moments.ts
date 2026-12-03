/**
 * Ranger une journée (spec 2026-12-02 §4, lot d). PUR : aucune base, aucune horloge.
 *  - le critique d'abord, sur son meilleur moment ;
 *  - chaque nature de travail à son moment préféré (profil de journée) ; une tâche sans moment
 *    préféré garde son créneau s'il est libre, et ne bouge que pour laisser la place ;
 *  - les tâches de même nature, ou du même groupe, d'affilée (avec la respiration habituelle entre
 *    elles : le re-tassage l'impose de toute façon).
 * Rend les nouveaux débuts (minutes depuis minuit) ; une tâche absente ne bouge pas. Le re-tassage
 * habituel passe ensuite : il reste le seul garant de l'absence de chevauchement.
 */
import { fenetreDu, type Nature, type ProfilJournee } from "@shared/profil-journee";

export interface ARanger {
  id: number; duree: number; nature: Nature | null; critique: boolean;
  groupe: string | null; rang: number; debutActuel: number | null;
}
export interface Journee {
  debut: number; fin: number; dejeunerDebut: number; dejeunerFin: number; dejeuner: boolean;
  /** Début minimal (aujourd'hui : maintenant + marge). */
  plancher: number;
  respiration: number;
  /**
   * Ce que le rangement ne possède pas : rendez-vous, créneaux réguliers, tâches faites, heures
   * choisies… `souple` : une tâche flexible que le re-tassage replace ; il exige alors une
   * respiration AVANT elle aussi (sinon il la décale, même épinglée).
   */
  occupees: { start: number; end: number; souple?: boolean }[];
}

type Bloc = { membres: ARanger[]; rang: number; nature: Nature | null; critique: boolean };

function blocsDe(taches: ARanger[]): Bloc[] {
  const parCle = new Map<string, ARanger[]>();
  for (const t of [...taches].sort((a, b) => a.rang - b.rang || a.id - b.id)) {
    const cle = t.groupe ?? (t.nature ? `nature:${t.nature}` : `seul:${t.id}`);
    parCle.set(cle, [...(parCle.get(cle) ?? []), t]);
  }
  return [...parCle.values()].map((m) => ({
    membres: m, rang: m[0].rang, nature: m[0].nature, critique: m.some((x) => x.critique),
  })).sort((a, b) => a.rang - b.rang || a.membres[0].id - b.membres[0].id);
}

export function rangerJournee(taches: ARanger[], j: Journee, profil: ProfilJournee): Map<number, number> {
  const pris: { start: number; end: number; souple?: boolean }[] = [
    ...j.occupees.filter((o) => o.end > o.start),
    ...(j.dejeuner ? [{ start: j.dejeunerDebut, end: j.dejeunerFin }] : []),
  ];
  const bas = Math.max(j.plancher, j.debut);
  /** [s, s+duree) gêne p ? Devant une tâche flexible, la respiration de la tâche posée compte aussi. */
  const gene = (s: number, duree: number, p: { start: number; end: number; souple?: boolean }) =>
    s < p.end && s + duree + (p.souple ? j.respiration : 0) > p.start;
  /** Premier début libre pour `duree` dans [lo, hi], ou null. */
  const trou = (duree: number, lo: number, hi: number): number | null => {
    let s = Math.max(lo, bas);
    for (let garde = 0; garde <= pris.length + 1; garde++) {
      if (s + duree > Math.min(hi, j.fin)) return null;
      const genants = pris.filter((p) => gene(s, duree, p));
      if (genants.length === 0) return s;
      s = Math.max(...genants.map((p) => p.end));
    }
    return null;
  };
  const moment = (n: Nature | null) => (n ? profil[n] ?? "indifferent" : "indifferent");
  const debuts = new Map<number, number>();
  /** Fenêtre du moment préféré, puis toute la journée. */
  const chercher = (duree: number, n: Nature | null): number | null => {
    const f = fenetreDu(moment(n), j);
    return trou(duree, f.debut, f.fin) ?? trou(duree, j.debut, j.fin);
  };
  const poser = (bloc: Bloc) => {
    const total = bloc.membres.reduce((s, m) => s + m.duree, 0) + j.respiration * (bloc.membres.length - 1);
    const s = chercher(total, bloc.nature);
    if (s != null) {
      let c = s;
      for (const m of bloc.membres) { debuts.set(m.id, c); c += m.duree + j.respiration; }
      pris.push({ start: s, end: c, souple: true });
      return;
    }
    for (const m of bloc.membres) {
      const x = chercher(m.duree, m.nature);
      if (x == null) continue;
      debuts.set(m.id, x);
      pris.push({ start: x, end: x + m.duree + j.respiration, souple: true });
    }
  };

  /** Une tâche sans moment préféré dont le créneau est libre reste où elle est (pas de remue-ménage). */
  const libre = (s: number, duree: number) =>
    s >= bas && s + duree <= j.fin && !pris.some((p) => gene(s, duree, p));
  const garderEnPlace = (bloc: Bloc): boolean => {
    if (!bloc.membres.every((m) => m.debutActuel != null && libre(m.debutActuel, m.duree))) return false;
    for (const m of bloc.membres) {
      debuts.set(m.id, m.debutActuel!);
      pris.push({ start: m.debutActuel!, end: m.debutActuel! + m.duree + j.respiration, souple: true });
    }
    return true;
  };

  const blocs = blocsDe(taches);
  const faits = new Set<Bloc>();
  const passe = (garder: (b: Bloc) => boolean, enPlace = false) => {
    for (const b of blocs) if (!faits.has(b) && garder(b)) { faits.add(b); if (!enPlace || !garderEnPlace(b)) poser(b); }
  };
  passe((b) => b.critique);
  passe((b) => moment(b.nature) !== "indifferent");
  passe(() => true, true);

  for (const t of taches) if (debuts.get(t.id) === t.debutActuel) debuts.delete(t.id);
  return debuts;
}
