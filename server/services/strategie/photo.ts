// PUR. La photo du plan, prise à la pose : quelle tâche était prévue quel jour. C'est à elle que la mise en
// place se compare. Elle ne change que par un geste de la personne (retirer, modifier, valider une campagne).
import type { Frise } from "../methodes/frise";
import { tachesDeLaFenetre } from "../fil/plan-placement";
import { tachesDeLaCouche, type Couche } from "../cerveau/couche";
import { ecart, jourPlus } from "@shared/strategie/jours";
import { estRepetition } from "@shared/strategie/mise-en-place";
import type { ItemPhoto, JourISO } from "@shared/strategie/types";

type Ouvre = (iso: JourISO) => boolean;

const ordre = (a: ItemPhoto, b: ItemPhoto) => a.jour.localeCompare(b.jour) || a.cle.localeCompare(b.cle);

/** Le premier jour travaillé à partir de `j` (une semaine au plus). */
function jourOuvert(j: JourISO, ouvre: Ouvre): JourISO {
  for (let i = 0; i < 7; i++) if (ouvre(jourPlus(j, i))) return jourPlus(j, i);
  return j;
}

/**
 * Chaque tâche d'une étape a son jour, réparti sur la durée de l'étape, ce dont le reste dépend en premier ;
 * chaque geste régulier a ses répétitions jusqu'à la fin du plan. Ce qu'un outil de Naya fait (messages,
 * posts) n'y est pas : ce ne sont pas des tâches.
 */
export function photoDuPlan(frise: Frise, ouvre: Ouvre = () => true): ItemPhoto[] {
  const fin = frise.phases.at(-1)?.fin;
  if (!fin) return [];
  const photo: ItemPhoto[] = [];
  for (const p of frise.phases) {
    const etapes = [...p.etapes].sort((a, b) => Number(b.critique) - Number(a.critique));
    const duree = Math.max(1, ecart(p.debut, p.fin) + 1);
    etapes.forEach((e, i) => photo.push({
      noeud: e.id, cle: `${e.id}|etape`, titre: e.titre, etape: p.numero,
      jour: jourOuvert(jourPlus(p.debut, Math.floor((i * duree) / etapes.length)), ouvre),
    }));
    const nouveaux = new Map(p.leviers.filter((l) => l.phaseDebut === p.numero).map((l) => [l.id, l]));
    for (const t of tachesDeLaFenetre(frise, [{ phase: p.numero, milestoneId: 0 }], p.numero, p.debut, fin)) {
      const l = nouveaux.get(t.noeud);
      if (!l || !estRepetition(t.cle)) continue;
      if (l.cadence?.par === "jour" && !ouvre(t.date)) continue; // un geste quotidien n'existe pas ce jour-là
      photo.push({ noeud: t.noeud, cle: t.cle, titre: t.titre, etape: p.numero, jour: jourOuvert(t.date, ouvre) });
    }
  }
  return photo.sort(ordre);
}

/** Les tâches d'une campagne de prospection validée : relire, lancer, chercher. Ce que Naya fait seule n'en est pas une. */
export function photoDeLaCouche(couche: Couche | null | undefined, phases: { numero: number; fin: JourISO }[], aujourdhui: JourISO, ouvre: Ouvre = () => true): ItemPhoto[] {
  if (!couche?.campagnes?.length || !phases.length) return [];
  return tachesDeLaCouche(couche, { aujourdhui, joursTravailles: ouvre, jusqua: phases.at(-1)!.fin }).filter((t) => t.genre !== "activer_routine")
    .map((t) => ({ noeud: `couche:${t.campagneCle}`, cle: t.cle, titre: t.titre, etape: phases.find((p) => t.date <= p.fin)!.numero, jour: t.date }));
}

/**
 * La photo après un changement de date ou de rythme : seul l'avenir est réécrit. Ce qui était prévu et créé
 * avant aujourd'hui garde son jour (le retard ne s'efface pas), comme ce que `figees` tient : fait, étape close,
 * jour choisi à la main. Un geste régulier garde les fois déjà créées, par rang ; la suite reprend après elles.
 */
export function refairePhoto(o: {
  ancienne: ItemPhoto[]; frise: Frise; figees: ReadonlySet<string>; creees: ReadonlySet<string>; aujourdhui: JourISO; ouvre?: Ouvre; vacances?: ReadonlySet<JourISO>;
}): { photo: ItemPhoto[]; decalees: number; ajoutees: number; retirees: number } {
  const neuve = photoDuPlan(o.frise, o.ouvre);
  const dejaLa = new Map<string, number>();
  for (const cle of o.creees) if (estRepetition(cle)) dejaLa.set(cle.split("|")[0], (dejaLa.get(cle.split("|")[0]) ?? 0) + 1);
  const gardees: ItemPhoto[] = [], libres: ItemPhoto[] = [], reprise = new Map<string, JourISO>();
  for (const i of [...o.ancienne].sort(ordre)) {
    const repetition = estRepetition(i.cle), reste = dejaLa.get(i.noeud) ?? 0;
    if (i.ajoutee || i.retiree || (repetition && i.jour < o.aujourdhui && o.vacances?.has(i.jour))) gardees.push(i);
    else if (repetition && reste) { gardees.push(i); dejaLa.set(i.noeud, reste - 1); reprise.set(i.noeud, i.jour); }
    else if (!repetition && (o.figees.has(i.cle) || (i.jour < o.aujourdhui && o.creees.has(i.cle)))) gardees.push(i);
    else libres.push(i);
  }
  const connues = new Set(gardees.map((i) => i.cle));
  const photo = [...gardees];
  let decalees = 0, ajoutees = 0, retirees = 0;

  for (const n of neuve.filter((i) => !estRepetition(i.cle) && !connues.has(i.cle))) {
    const jour = n.jour < o.aujourdhui ? jourOuvert(o.aujourdhui, o.ouvre ?? (() => true)) : n.jour;
    const avant = libres.find((i) => i.cle === n.cle);
    if (!avant) ajoutees++;
    else if (avant.jour !== jour) decalees++;
    photo.push({ ...n, jour });
  }
  const clesNeuves = new Set(neuve.map((i) => i.cle));
  retirees += libres.filter((i) => !estRepetition(i.cle) && !clesNeuves.has(i.cle)).length;

  const gestes = new Set([...libres, ...neuve].filter((i) => estRepetition(i.cle)).map((i) => i.noeud));
  for (const noeud of gestes) {
    const de = (l: ItemPhoto[]) => l.filter((i) => i.noeud === noeud && estRepetition(i.cle)).sort(ordre);
    const avant = de(libres), prevues = de(neuve), derniere = reprise.get(noeud);
    const pas = prevues.length > 1 ? Math.min(...prevues.slice(1).map((i, k) => ecart(prevues[k].jour, i.jour))) : 1;
    // Pas deux fois la même semaine : la première nouvelle attend au moins la moitié du rythme.
    const apres = prevues.filter((i) => i.jour >= o.aujourdhui && !connues.has(i.cle) && (!derniere || (i.jour > derniere && ecart(derniere, i.jour) * 2 > pas)));
    apres.forEach((i, k) => { if (avant[k] && avant[k].jour !== i.jour) decalees++; });
    ajoutees += Math.max(0, apres.length - avant.length);
    retirees += Math.max(0, avant.length - apres.length);
    photo.push(...apres);
  }
  return { photo: photo.sort(ordre), decalees, ajoutees, retirees };
}

/**
 * Le jour où poser chaque tâche d'une étape qui vient de s'ouvrir. Ouverte en avance, ses jours avancent
 * d'autant ; ouverte en retard, rien n'est posé avant l'ouverture.
 */
export function joursDePlacement(photo: ItemPhoto[], etape: number, debutPrevu: JourISO, ouverteLe: JourISO): Map<string, JourISO> {
  const avance = Math.min(0, ecart(debutPrevu, ouverteLe));
  return new Map(photo.filter((i) => i.etape === etape && !i.retiree && i.cle.endsWith("|etape")).map((i) => {
    const jour = jourPlus(i.jour, avance);
    return [i.cle, jour < ouverteLe ? ouverteLe : jour];
  }));
}
