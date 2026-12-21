// Le parcours en phrases : chaque code du moteur (shared/parcours.ts) devient une phrase courte et,
// quand il y a quelque chose à faire, un geste. PUR (t et la langue sont passés en argument).
import type { Alerte, PointParcours, RaisonVide } from "@shared/parcours";
import { nomReseau } from "@/pages/atelier/v2/CarteBoard";

export type T = (cle: string, options?: Record<string, unknown>) => string;

/** « lundi 21 décembre », ou « lun. 21 » en court. */
export function jourEnMots(jour: string, langue: string, court = false): string {
  return new Intl.DateTimeFormat(langue, court
    ? { weekday: "short", day: "numeric", timeZone: "UTC" }
    : { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${jour}T12:00:00Z`));
}

const CANAUX = ["linkedin", "email", "instagram"];
/** Ce qu'on lit sur la ligne : le titre d'un post, « 8 messages LinkedIn », le nom d'une étape. */
export function titrePoint(t: T, p: PointParcours): string {
  if (p.genre === "message") {
    const canal = CANAUX.includes(p.reseau ?? "") ? p.reseau! : "autre";
    return t(`parcours.messages.${canal}`, { count: p.nombre });
  }
  if (p.genre === "etape" && p.format === "campagne_debut") return t("parcours.etapes.campagneDebut", { campagne: p.titre });
  if (p.genre === "etape" && p.format === "campagne_fin") return t("parcours.etapes.campagneFin", { campagne: p.titre });
  return p.titre || t("parcours.sansTitre");
}

export function etatEnMots(t: T, p: PointParcours): string {
  // Une story garde sa journée : son heure passée, elle reste à sortir, sans alarme.
  if (p.duJour) return p.etat === "a_toi" && p.reste ? t("parcours.duJourReste", { reste: t(`parcours.reste.${p.reste}`) }) : t("parcours.duJour");
  if (p.etat === "a_toi" && p.reste) return t(`parcours.reste.${p.reste}`);
  return t(`parcours.etats.${p.genre === "message" || p.genre === "etape" ? p.genre : "post"}.${p.etat}`, { count: p.nombre });
}

export interface PhraseAction { phrase: string; action: { texte: string; lien: string } | null }

const AVEC_ACTION = new Set(["aucune_campagne", "campagne_brouillon", "campagne_en_pause", "campagne_finie", "campagne_a_venir", "sans_budget", "budget_zero", "sans_sujet"]);

const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** `courante` : la semaine regardée est celle d'aujourd'hui (« cette semaine » au lieu de « cette semaine-là »). */
export function phraseDuVide(t: T, v: RaisonVide, langue: string, courante = false): { titre: string; suite: string | null } & PhraseAction {
  const titre = t(`parcours.vide.${v.dejaSortis > 0 ? "toutEstSorti" : "rien"}${courante ? "" : "La"}`, { projet: v.projet });
  const params = { ...v.params, ...(v.params.jour ? { jour: jourEnMots(v.params.jour, langue) } : {}), ...(v.params.n != null ? { count: v.params.n } : {}) };
  // Le rythme est tenu : ce qui attend derrière ne se dit que s'il y a quelque chose.
  const phrase = v.code === "semaine_passee" ? "" : t(`parcours.vide.raisons.${v.code}`, v.code === "rythme_tenu" ? { ...params, count: v.params.rythme } : params);
  return {
    titre, phrase,
    suite: v.prochain ? t("parcours.vide.prochain", { jour: jourEnMots(v.prochain.jour, langue), reseau: nomReseau(v.prochain.reseau ?? "") }) : null,
    action: v.lien && AVEC_ACTION.has(v.code) ? { texte: t(`parcours.vide.actions.${v.code}`), lien: v.lien } : null,
  };
}

const enHeures = (minutes: number) => {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
};

export function phraseDeLAlerte(t: T, a: Alerte, langue: string): PhraseAction {
  const p: Record<string, unknown> = { ...a.params };
  for (const k of ["jour", "echeance", "semaine"]) if (typeof p[k] === "string") p[k] = jourEnMots(p[k] as string, langue);
  if (typeof p.n === "number") p.count = p.n;
  if (typeof p.trop === "number") p.trop = enHeures(p.trop as number);
  if (a.code === "post_a_finir") p.reste = t(`parcours.alertes.reste.${a.params.reste}`);
  const cle = a.code !== "reaction" ? a.code
    : `reaction_${a.params.reaction === "commentaire" ? "commentaire" : "like"}${a.params.idee ? "_idee" : ""}`;
  return { phrase: majuscule(t(`parcours.alertes.phrases.${cle}`, p)), action: { texte: t(`parcours.alertes.actions.${a.code}`), lien: a.lien } };
}

/** « 2 sortis · 1 va sortir · 1 à finir » ; null quand il n'y a aucun post. */
export function resumeDesPosts(t: T, points: PointParcours[]): string | null {
  const n = (e: PointParcours["etat"]) => points.filter((p) => p.genre === "post" && p.etat === e).length;
  const morceaux = (["fait", "prevu", "a_toi", "passe"] as const).flatMap((e) => (n(e) > 0 ? [t(`parcours.resume.${e}`, { count: n(e) })] : []));
  return morceaux.length ? morceaux.join(" · ") : null;
}
