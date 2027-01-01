// Les Reels de L'édito : ce que dit la carte, et combien de temps elle attend (PUR).
import { plusJours } from "@shared/atelier";
import type { AffichageReel, EcritReel, ReelVue } from "@shared/edition";
import type { ReelEdito } from "@shared/schema";
import { parisTodayString } from "../../../utils/timezone";

/** Deux jours de travail après l'arrivée de la vidéo, un Reel jamais validé sort de la liste. */
const ATTENTE_JOURS = 2;

export const demandeEnCours = (r: Pick<ReelEdito, "demandes">) => [...r.demandes].reverse().find((d) => !d.faite) ?? null;
/** Claude l'a pris, et sa réservation tient encore. */
export const reserve = (r: Pick<ReelEdito, "etat" | "reserveJusqua">, maintenant: Date): boolean => r.etat === "en_montage" && !!r.reserveJusqua && r.reserveJusqua > maintenant;

/** La vidéo en place montre le texte actuel. */
export const videoAJour = (r: Pick<ReelEdito, "mediaId" | "versionVideo" | "versionTexte">): boolean => !!r.mediaId && r.versionVideo === r.versionTexte;

export function affichage(r: ReelEdito, maintenant: Date): AffichageReel {
  switch (r.etat) {
    case "a_ecrire": return "texte_en_cours";
    case "a_reprendre": return "reprise_texte";
    case "a_regarder": case "publie": case "arrete": return r.etat;
    case "a_monter": case "en_montage":
      if (reserve(r, maintenant)) return "montage";
      return r.mediaId || demandeEnCours(r) ? "refaire" : "texte_pret";
    case "valide":
      if (r.postStatus === "failed") return "rate";
      if (r.postStatus === "uploading") return "envoi";
      // Un brouillon ne part jamais seul, même son heure passée.
      if (r.envoiMetricool?.brouillon !== false) return "en_brouillon";
      return r.prevuLe && r.prevuLe <= maintenant ? "parti" : "programme";
  }
}

const RANGS: Record<AffichageReel, number> = {
  a_regarder: 0, rate: 0, reprise_texte: 1, refaire: 1, montage: 1, texte_pret: 1, texte_en_cours: 1, envoi: 2, programme: 2, en_brouillon: 2, parti: 2, publie: 3, arrete: 4,
};
export const rangReel = (a: AffichageReel): number => RANGS[a];

/** Jamais validé depuis trop longtemps. Un changement demandé l'y garde jusqu'à la nouvelle vidéo. */
export function perime(r: ReelEdito, jour: string): boolean {
  if (r.etat === "valide" || r.etat === "publie" || demandeEnCours(r)) return false;
  let travail = 0;
  for (let j = plusJours(r.videoLe ? parisTodayString(r.videoLe) : r.jour, 1); j <= jour && travail <= ATTENTE_JOURS; j = plusJours(j, 1)) {
    const d = new Date(`${j}T12:00:00Z`).getUTCDay();
    if (d !== 0 && d !== 6) travail++;
  }
  return travail > ATTENTE_JOURS;
}

/** Encore à l'écran les jours suivants. */
export const enCours = (r: ReelEdito, jour: string): boolean => {
  if (r.etat === "publie" || r.etat === "arrete") return false;
  // Un brouillon que Jeanne n'a pas publié dans Metricool ne reste pas là pour toujours.
  if (r.etat === "valide") return !r.prevuLe || jour <= plusJours(parisTodayString(r.prevuLe), ATTENTE_JOURS);
  return !perime(r, jour);
};

/** Les comptes identifiés : son choix, sinon ceux qui existent vraiment. */
export const identifications = (r: Pick<ReelEdito, "envoiMetricool" | "comptes">): string[] =>
  r.envoiMetricool?.identifications ?? r.comptes.filter((c) => c.vu).map((c) => c.compte);

export function vueReel(r: ReelEdito, a: { maintenant: Date; video: string | null; propose: Date | null }): ReelVue {
  const dit = affichage(r, a.maintenant);
  const m = r.envoiMetricool?.musique;
  const depart = r.prevuLe ?? a.propose;
  return {
    id: r.id, affichage: dit, raison: dit === "rate" ? r.lastError : r.raison, texte: r.texte, legende: r.legende,
    video: a.video ? { url: a.video, dureeS: r.dureeS } : null, images: r.images,
    identifications: identifications(r), aVerifier: r.comptes.filter((c) => !c.vu).map((c) => c.compte),
    ...(m === undefined ? {} : { musique: m && { titre: m.titre, artiste: m.artiste } }),
    depart: depart && { le: depart.toISOString(), choisi: !!r.prevuLe }, publieLe: r.publieLe?.toISOString() ?? null,
    demande: demandeEnCours(r)?.texte ?? null,
  };
}

/** Partout dans la légende, ce compte devient autre chose. */
export const remplacerCompte = (t: string, compte: string, par: string): string => t.replace(new RegExp(`@${compte.replace(/\./g, "\\.")}(?![\\w.]*\\w)`, "gi"), () => par);

/** Le texte et la légende tels que Naya les écrit : les comptes redeviennent des noms, les mots-clés à part. */
export function ecritDuReel(r: Pick<ReelEdito, "texte" | "legende" | "comptes">): EcritReel {
  const blocs = r.legende.split("\n\n");
  const cles = /^(#[\p{L}\p{N}_]+\s*)+$/u.test(blocs[blocs.length - 1].trim()) ? blocs.pop()!.trim().split(/\s+/) : [];
  const legende = r.comptes.reduce((t, c) => remplacerCompte(t, c.compte, c.nom), blocs.join("\n\n"));
  return { texte: r.texte!, legende, motsCles: cles, comptes: r.comptes };
}
