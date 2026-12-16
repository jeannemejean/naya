/**
 * Géométrie horizontale d'une tâche dans la grille horaire, en CSS relatif.
 *
 * Pourquoi cette fonction existe, et pourquoi elle ne mesure rien.
 *
 * La largeur venait d'une lecture du DOM faite PENDANT le rendu :
 *
 *     columnWidth={gridRefs.current[date]?.clientWidth || 120}
 *
 * Une ref n'est attachée qu'APRÈS le rendu. Au premier passage elle valait donc `null` et le
 * repli à 120 px s'appliquait : les tâches étaient peintes étroites et collées à gauche, puis
 * sautaient à leur vraie largeur au rendu suivant.
 *
 * Passer par un ResizeObserver n'y changerait rien : lui aussi ne mesure qu'après la première
 * peinture. La seule façon de supprimer le saut est de ne pas mesurer — le navigateur connaît
 * déjà la largeur du parent, on le laisse faire le calcul. Bénéfice secondaire : la grille
 * suit un redimensionnement de fenêtre sans code ni écouteur.
 */

/** Marge entre le bord de la colonne et la première lane. */
export const GRID_LANE_INSET_PX = 3;

/** Espace laissé à droite de chaque tâche pour séparer deux lanes voisines. */
export const GRID_LANE_GAP_PX = 2;

export interface LaneGeometry {
  /** Valeur CSS de `left`. */
  left: string;
  /** Valeur CSS de `width`. */
  width: string;
}

/**
 * `lane` est l'indice de la colonne de chevauchement, `totalLanes` leur nombre.
 * `fullWidth` correspond à la vue Jour, où une tâche occupe toute la colonne.
 *
 * `totalLanes <= 1` est ramené au cas pleine largeur : sans ce garde, `totalLanes = 0`
 * produirait une division par zéro, donc une déclaration CSS invalide que le navigateur
 * ignore en silence — la tâche prendrait une largeur arbitraire sans la moindre erreur.
 */
export function laneGeometry(lane: number, totalLanes: number, fullWidth: boolean): LaneGeometry {
  const inset = GRID_LANE_INSET_PX;
  const gap = GRID_LANE_GAP_PX;
  const utile = `100% - ${inset * 2}px`;

  if (fullWidth || totalLanes <= 1) {
    return { left: `${inset}px`, width: `calc(100% - ${inset * 2 + gap}px)` };
  }

  return {
    left: lane === 0 ? `${inset}px` : `calc(${inset}px + (${utile}) * ${lane} / ${totalLanes})`,
    width: `calc((${utile}) / ${totalLanes} - ${gap}px)`,
  };
}

/**
 * Minute de la journée à placer en haut de la grille quand elle s'ouvre. Si aujourd'hui est à
 * l'écran : une heure avant maintenant (sans jamais cacher le début de la journée de travail tant
 * qu'elle n'a pas commencé). Sinon : une demi-heure avant le début du travail.
 */
export function minuteDOuverture(o: {
  aujourdHuiVisible: boolean; maintenantMin: number; debutTravailMin: number; debutGrilleMin: number;
}): number {
  const avantTravail = o.debutTravailMin - 30;
  const cible = o.aujourdHuiVisible ? Math.max(avantTravail, o.maintenantMin - 60) : avantTravail;
  return Math.max(o.debutGrilleMin, cible);
}

/**
 * Étirer une tâche : suit la souris sur toute la page jusqu'au relâchement. `apercu` reçoit chaque
 * nouvelle durée (au quart d'heure), `fin` une seule fois la durée à enregistrer, ou null si elle
 * n'a pas changé. Enregistrer pendant le geste envoyait une écriture par pixel de souris.
 */
export function suivreRedimension(page: EventTarget, { departY, duree, pxParMinute, apercu, fin }: {
  departY: number; duree: number; pxParMinute: number;
  apercu: (minutes: number) => void; fin: (minutes: number | null) => void;
}): void {
  let derniere = duree;
  const bouger = (e: Event) => {
    const minutes = duree + ((e as MouseEvent).clientY - departY) / pxParMinute;
    const auQuart = Math.max(15, Math.round(minutes / 15) * 15);
    if (auQuart === derniere) return;
    derniere = auQuart;
    apercu(auQuart);
  };
  const lacher = () => {
    page.removeEventListener("mousemove", bouger);
    page.removeEventListener("mouseup", lacher);
    fin(derniere === duree ? null : derniere);
  };
  page.addEventListener("mousemove", bouger);
  page.addEventListener("mouseup", lacher);
}
