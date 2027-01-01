// Les Reels de L'édito : Naya écrit les textes seule (spec 2027-01-01). Toutes les cinq minutes, les jours
// réglés. Jusqu'à 11 h, les sujets du matin : le dossier de faits, puis au passage suivant le texte vérifié.
// Ensuite, seulement les changements demandés. Chaque étape est enregistrée quand elle réussit.
import { isDeepStrictEqual } from "node:util";
import type { DemandeReel, DossierReel, EcritReel, GenreDemande } from "@shared/edition";
import type { Edition, EditionReglages, ReelEdito, SujetEdition } from "@shared/schema";
import { passage } from "../../../arret-propre";
import { parisTodayString } from "../../../utils/timezone";
import { utilisatricesReels } from "../interrupteur";
import type { SujetReel } from "./dossier";
import { ecritDuReel, videoAJour } from "./etats";
import { jourSemaine, minuteParis } from "./horaires";
import { legendeFinale } from "./texte";

const ESSAIS_MAX = 3;
const DEBUT_MIN = 6 * 60 + 15;
/** Après 11 h, Claude ne repasse plus de la journée : un nouveau texte ne servirait à rien. */
export const FIN_TEXTES_MIN = 11 * 60;
const FIN_MIN = 20 * 60;
/** Ce que coûte à peu près un Reel encore à écrire : on n'en commence pas un qu'on ne pourrait pas finir. */
const COUT_PREVU_EUR = 0.6;

const DIT = {
  tard: "Naya n'a pas eu le temps d'écrire ce texte avant 11 h.",
  budget: "Le budget prévu pour ce matin est atteint : ce texte n'a pas été écrit.",
  panne: "Naya n'a pas réussi à écrire ce texte ce matin.",
  budgetChangement: "Le budget prévu est atteint : ce changement n'a pas été fait.",
  panneChangement: "Naya n'a pas réussi à faire ce changement. Redemande-le, ou corrige le texte toi-même.",
  rien: "Naya n'a rien changé. Dis-lui autrement ce qui doit changer.",
  impossible: (raison: string) => `Naya n'a pas pu changer le texte sans risquer une erreur : ${raison.charAt(0).toLowerCase()}${raison.slice(1)}`,
};

export interface EcritureReel { sujet: SujetReel; dossier: DossierReel; jour: string; demandes: string[]; reprise?: { ecrit: EcritReel; demande: string } }

export interface DepsReels {
  actif(userId: string): boolean;
  reglages(userId: string): Promise<EditionReglages | null>;
  enVacances(userId: string, jour: string): Promise<boolean>;
  depensePermise(userId: string): Promise<boolean>;
  editionDuJour(userId: string, projectId: number, jour: string): Promise<Edition | null>;
  edition(id: number): Promise<Edition | null>;
  sujets(editionId: number): Promise<SujetEdition[]>;
  sujet(id: number): Promise<SujetEdition | null>;
  /** Ceux qui attendent Naya : à écrire, à reprendre. */
  reels(userId: string): Promise<ReelEdito[]>;
  /** Un Reel par sujet ; celui qui existe déjà ne bouge pas. */
  creer(userId: string, projectId: number, sujets: Pick<SujetEdition, "id" | "jour">[]): Promise<void>;
  /** Faux si le Reel a bougé entre-temps (état, texte ou demande) : rien n'est alors écrit. */
  maj(r: ReelEdito, patch: Partial<ReelEdito>): Promise<boolean>;
  rangerDossier(sujetId: number, dossier: DossierReel): Promise<void>;
  /** Le sujet sort faute de sources ou de photos ; le premier remplaçant monte si `remplacer`. */
  ceder(userId: string, sujetId: number, remplacer: boolean): Promise<void>;
  /** Ses dernières demandes sur les textes, de la plus ancienne à la plus récente. */
  demandes(userId: string): Promise<string[]>;
  constituer(e: Edition, r: EditionReglages, sujet: SujetReel, jour: string, editeurs: string[]): Promise<{ dossier: DossierReel } | { manque: string }>;
  rediger(e: Edition, r: EditionReglages, a: EcritureReel): Promise<{ ecrit: EcritReel; reserves: unknown[] } | { abandon: string }>;
  classer(e: Edition, r: EditionReglages, demande: string, reel: ReelEdito): Promise<GenreDemande>;
  /** Un seul passage à la fois, y compris entre deux serveurs. Null : un autre est en cours. */
  seul<T>(userId: string, fn: () => Promise<T>): Promise<T | null>;
}

const sujetReel = (s: SujetEdition): SujetReel => ({
  marque: s.marque, campagne: s.campagne, mecanisme: s.mecanisme, these: s.these, dates: s.dates, stade: s.stade as SujetReel["stade"], sources: s.sources,
});
const editeurs = (r: EditionReglages): string[] => r.sources.filter((m) => m.type !== "instagram").map((m) => new URL(m.url).hostname.replace(/^www\./, ""));
const ecrire = (e: EcritReel) => ({ texte: e.texte, legende: legendeFinale(e), comptes: e.comptes });

/** Une étape d'un Reel du matin : le dossier, sinon le texte. */
async function avancerTexte(d: DepsReels, r: ReelEdito, s: SujetEdition, e: Edition, reglages: EditionReglages, jour: string): Promise<void> {
  const ceder = async (raison: string) => {
    await d.ceder(r.userId, s.id, true);
    await d.maj(r, { etat: "arrete", raison });
  };
  if (!s.dossier) {
    const c = await d.constituer(e, reglages, sujetReel(s), jour, editeurs(reglages));
    if ("manque" in c) return ceder(c.manque);
    await d.rangerDossier(s.id, c.dossier);
    if (r.essais) await d.maj(r, { essais: 0 });
    return;
  }
  const t = await d.rediger(e, reglages, { sujet: sujetReel(s), dossier: s.dossier, jour, demandes: await d.demandes(r.userId) });
  if ("abandon" in t) return ceder(t.abandon);
  await d.maj(r, { ...ecrire(t.ecrit), etat: "a_monter", versionTexte: r.versionTexte + 1, essais: 0, raison: null });
}

/** Les demandes que Naya n'a pas encore lues, avec leur genre ; les autres ne bougent pas. */
const lues = (r: ReelEdito, o: Partial<DemandeReel>): DemandeReel[] => r.demandes.map((x) => (x.faite || x.genre ? x : { ...x, ...o }));

async function avancerChangement(d: DepsReels, r: ReelEdito, s: SujetEdition, e: Edition, reglages: EditionReglages, jour: string): Promise<void> {
  const enPlace = videoAJour(r) ? "a_regarder" : "a_monter";
  const demande = r.demandes.filter((x) => !x.faite && !x.genre).map((x) => x.texte).join("\n");
  if (!demande) { await d.maj(r, { etat: enPlace }); return; }
  const genre = await d.classer(e, reglages, demande, r);
  const remonter = { etat: "a_monter", versionTexte: r.versionTexte + 1, essais: 0, raison: null } as const;
  // Le texte ne bouge pas : la vidéo en place reste juste, Claude peut échouer sans la perdre.
  const memeTexte = videoAJour(r) ? { versionVideo: r.versionTexte + 1 } : {};
  if (genre === "video") { await d.maj(r, { ...remonter, ...memeTexte, demandes: lues(r, { genre }) }); return; }

  if (!s.dossier) throw new Error("dossier absent");
  const passees = (await d.demandes(r.userId)).filter((x) => !demande.split("\n").includes(x));
  const t = await d.rediger(e, reglages, { sujet: sujetReel(s), dossier: s.dossier, jour, demandes: passees, reprise: { ecrit: ecritDuReel(r), demande } });
  if ("abandon" in t) {
    const raison = DIT.impossible(t.abandon);
    await d.maj(r, genre === "les_deux" ? { ...remonter, ...memeTexte, raison, demandes: lues(r, { genre: "video" }) } : { etat: enPlace, essais: 0, raison, demandes: lues(r, { genre, faite: true }) });
    return;
  }
  const neuf = ecrire(t.ecrit);
  // Seule la légende a changé : la vidéo reste, Claude n'a rien à refaire.
  if (genre === "texte" && isDeepStrictEqual(neuf.texte, r.texte)) {
    await d.maj(r, { ...neuf, etat: enPlace, essais: 0, raison: neuf.legende === r.legende ? DIT.rien : null, demandes: lues(r, { genre, faite: true }) });
    return;
  }
  await d.maj(r, { ...neuf, ...remonter, demandes: lues(r, { genre }) });
}

/** Fait avancer chaque Reel d'une étape au plus. Rend le nombre d'étapes faites ou tentées. */
export async function avancerReels(d: DepsReels, userId: string, maintenant: Date): Promise<number> {
  if (!d.actif(userId)) return 0;
  const reglages = await d.reglages(userId);
  const minute = minuteParis(maintenant), jour = parisTodayString(maintenant);
  if (!reglages || !reglages.jours.includes(jourSemaine(maintenant)) || minute < DEBUT_MIN || minute >= FIN_MIN) return 0;
  if (await d.enVacances(userId, jour)) return 0;

  const fait = await d.seul(userId, async () => {
    const tot = minute < FIN_TEXTES_MIN;
    const duJour = tot ? await d.editionDuJour(userId, reglages.projectId, jour) : null;
    if (duJour?.etape === "prete") await d.creer(userId, duJour.projectId, (await d.sujets(duJour.id)).filter((s) => s.etat === "a_relire"));

    const attend: { r: ReelEdito; s: SujetEdition }[] = [];
    for (const r of await d.reels(userId)) {
      const s = await d.sujet(r.sujetId);
      if (s?.etat === "a_relire") attend.push({ r, s });
    }
    if (!attend.length) return 0;
    const aEcrire = attend.filter((x) => x.r.etat === "a_ecrire").sort((x, y) => x.s.rang - y.s.rang);
    const changements = attend.filter((x) => x.r.etat === "a_reprendre");
    const permis = await d.depensePermise(userId);

    const travaux: (() => Promise<void>)[] = [];
    const arreter = (r: ReelEdito, raison: string) => d.maj(r, { etat: "arrete", raison });
    const places = duJour && permis ? Math.floor((reglages.plafondEur - duJour.coutEur) / COUT_PREVU_EUR) : 0;
    let n = 0;
    for (const { r, s } of aEcrire) {
      if (!duJour || r.jour !== jour) await arreter(r, DIT.tard);
      else if (n >= places) await arreter(r, DIT.budget);
      else { n++; travaux.push(() => tenter(r, () => avancerTexte(d, r, s, duJour, reglages, jour))); }
    }
    for (const { r, s } of changements) {
      const e = s.editionId ? await d.edition(s.editionId) : null;
      if (!e || !permis || e.coutEur >= reglages.plafondEur) await rendre(r, DIT.budgetChangement);
      else travaux.push(() => tenter(r, () => avancerChangement(d, r, s, e, reglages, jour)));
    }
    await Promise.all(travaux.map((t) => t()));
    return travaux.length;
  });
  return fait ?? 0;

  /** Le changement n'aura pas lieu : ce qui était en place revient, avec sa raison. */
  async function rendre(r: ReelEdito, raison: string): Promise<void> {
    await d.maj(r, { etat: videoAJour(r) ? "a_regarder" : "a_monter", essais: 0, raison, demandes: lues(r, { genre: "texte", faite: true }) });
  }
  async function tenter(r: ReelEdito, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (err: any) {
      const essais = r.essais + 1;
      console.error(`[edito/reels] Reel ${r.id}, ${r.etat}, essai ${essais} :`, err?.message ?? err);
      if (essais < ESSAIS_MAX) await d.maj(r, { essais });
      else if (r.etat === "a_reprendre") await rendre(r, DIT.panneChangement);
      else await d.maj(r, { etat: "arrete", essais, raison: DIT.panne });
    }
  }
}

async function tic(): Promise<void> {
  const utilisatrices = utilisatricesReels();
  if (!utilisatrices.length) return;
  const { depsReels } = await import("./passage-deps");
  for (const u of utilisatrices) {
    try {
      await avancerReels(depsReels, u, new Date());
    } catch (e: any) {
      console.error("[edito/reels] passage :", e?.message ?? e);
    }
  }
}

export function scheduleReelsEdito(): void {
  setInterval(passage("edito-reels", tic), 5 * 60_000);
  console.log("[edito/reels] textes des Reels : passage de 6 h 15 à 20 h Paris (EDITO_REELS_USERS)");
}
