// Ce que l'écran dit d'une personne et d'une campagne. Le serveur donne une étape, un motif et une
// date ; les mots sont ici, dans la langue de la personne, les mêmes sur l'accueil, la campagne et la
// fiche. PUR.
import type { TFunction } from "i18next";
import { ETAPES_FIL, type ComptesFil, type DepartFil, type EtapeFil, type PersonneARelire, type PersonneFil } from "@shared/fil-prospection";

type Langue = string | undefined;
const SIX_MOIS_MS = 183 * 86_400_000;

function jour(langue: Langue, iso: string, maintenant: Date, semaine: boolean): string {
  const d = new Date(iso), anglais = !!langue?.startsWith("en"), fuseau = { timeZone: "Europe/Paris" } as const;
  const annee = (x: Date) => x.toLocaleDateString("fr-FR", { year: "numeric", ...fuseau });
  const loin = annee(d) !== annee(maintenant) && Math.abs(d.getTime() - maintenant.getTime()) > SIX_MOIS_MS;
  const s = d.toLocaleDateString(anglais ? "en-GB" : "fr-FR", {
    ...(semaine ? { weekday: "long" } : {}), day: "numeric", month: "long", ...(loin ? { year: "numeric" } : {}), ...fuseau,
  }).replace(",", "");
  return anglais ? s : s.replace(/(^|\s)1 (?=\p{L})/u, "$11er ");
}
/** « lundi 4 janvier » */
export const jourPrevu = (langue: Langue, iso: string, maintenant = new Date()) => jour(langue, iso, maintenant, true);
/** « 14 décembre » */
export const jourPasse = (langue: Langue, iso: string, maintenant = new Date()) => jour(langue, iso, maintenant, false);

/** « LinkedIn · alba@ferry.co », « LinkedIn · adresse e-mail introuvable ». */
export function contact(t: TFunction, p: Pick<PersonneFil, "linkedin" | "email" | "emailCherche">): string {
  const adresse = p.email || (p.linkedin && p.emailCherche ? t("prospectionFil.contact.introuvable") : null);
  return [p.linkedin ? "LinkedIn" : null, adresse].filter(Boolean).join(" · ") || t("prospectionFil.contact.rien");
}

/** Raisons posées par une règle de Naya (leads.exclusion_raison) : des codes, jamais affichés tels quels. */
const EXCLUSIONS = new Set(["deja_en_relation", "pas_en_relation"]);

function dire(t: TFunction, langue: Langue, p: PersonneFil, maintenant: Date, ou: "ligne" | "fiche"): string {
  const cle = (fin: string, params = {}) => t(`prospectionFil.${ou}.${fin}`, params);
  const canal = p.canal ?? "email";
  switch (p.motif) {
    case "relire":
      if (ou === "fiche") return cle(p.valide ? "valide" : "relire");
      return [contact(t, p), p.valide ? cle("valide") : null].filter(Boolean).join(" · ");
    case "trier":
      return p.raison || cle("trier");
    case "ecarte":
      return p.raison && EXCLUSIONS.has(p.raison) ? t(`prospectionFil.exclusion.${p.raison}`) : cle("ecarte");
    case "programme": {
      // Déjà dans ses relations : un message part, il n'y a personne à inviter.
      const quoi = canal === "linkedin" && p.connecte ? "linkedinMessage" : canal;
      return p.le && new Date(p.le) > maintenant
        ? cle(`programme.${quoi}`, { jour: jourPrevu(langue, p.le, maintenant) }) : cle(`programme.${quoi}Bientot`);
    }
    case "envoye":
      return p.le ? cle(`envoye.${canal}`, { jour: jourPasse(langue, p.le, maintenant) }) : cle("envoye.sansDate");
    case "invitation": case "sans_reponse":
      return p.le ? cle(`${p.motif}.date`, { jour: jourPasse(langue, p.le, maintenant) }) : cle(`${p.motif}.sansDate`);
    default:
      return cle(p.motif);
  }
}
/** Une ligne de liste. */
export const ligne = (t: TFunction, langue: Langue, p: PersonneFil, maintenant = new Date()) => dire(t, langue, p, maintenant, "ligne");
/** La phrase en tête de sa fiche. */
export const phrase = (t: TFunction, langue: Langue, p: PersonneFil, maintenant = new Date()) => dire(t, langue, p, maintenant, "fiche");

/** « 1 réponse, 14 à relire, 5 à trier » ; vide quand rien n'attend. */
export const aFaire = (t: TFunction, c: ComptesFil): string =>
  (["reponse", "linkedin", "relire", "trier"] as const).filter((k) => c[k] > 0).map((k) => t(`prospectionFil.attend.${k}`, { count: c[k] })).join(", ");
export const quiAttend = (t: TFunction, c: ComptesFil): string =>
  [c.en_route > 0 && t("prospectionFil.attend.enRoute", { count: c.en_route }), c.prepare > 0 && t("prospectionFil.attend.prepare", { count: c.prepare })]
    .filter(Boolean).join(" · ") || t("prospectionFil.attend.personne");

// ─── Adresses ────────────────────────────────────────────────────────────────

const VUES = ["relire", "trier", "reglages"] as const;
export type VueDemandee = (typeof VUES)[number];
export type SectionReglages = "messages" | "resultats";
export interface Demande { etape: EtapeFil; vue: VueDemandee | null; section: SectionReglages | null; ids: number[]; personne: number | null }

/** Anciens filtres : tâches déjà posées dans le planning, accueil, recherche. */
const ANCIENS_FILTRES: Record<string, EtapeFil> = {
  en_preparation: "prepare", en_cours: "en_route", termines: "termine", ecartes: "termine",
};
/** Anciens onglets « Séquence » et « Résultats » : ils sont dans les réglages. */
const ANCIENS_ONGLETS: Record<string, SectionReglages> = { sequence: "messages", results: "resultats" };
const parmi = <T extends string>(v: string | null, permis: readonly T[]): T | null => ((permis as readonly string[]).includes(v ?? "") ? (v as T) : null);
const idsDe = (v: string | null) => (v ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);

export function demandeDepuisRecherche(recherche: string): Demande {
  const q = new URLSearchParams(recherche);
  const section = ANCIENS_ONGLETS[q.get("onglet") ?? ""] ?? null;
  return {
    etape: parmi(q.get("etape"), ETAPES_FIL) ?? ANCIENS_FILTRES[q.get("filtre") ?? ""] ?? "a_toi",
    vue: parmi(q.get("vue"), VUES) ?? (section ? "reglages" : null),
    section,
    ids: idsDe(q.get("ids")),
    personne: idsDe(q.get("personne"))[0] ?? null,
  };
}

export function urlCampagne(id: number, o: { etape?: EtapeFil; vue?: VueDemandee; personne?: number } = {}): string {
  const q = new URLSearchParams();
  if (o.etape && o.etape !== "a_toi") q.set("etape", o.etape);
  if (o.vue) q.set("vue", o.vue);
  if (o.personne) q.set("personne", String(o.personne));
  return `/outreach/campaigns/${id}${q.size ? `?${q}` : ""}`;
}

/** Là où s'écrivent les messages prévus de la campagne. */
export const urlMessages = (id: number) => `/outreach/campaigns/${id}?onglet=sequence`;

// ─── Relire ──────────────────────────────────────────────────────────────────

/** Le jour de départ de chacune, dans l'ordre de la liste. Null : elle repart tout de suite. Absente : plus de jour libre. */
export function datesDeDepart(personnes: Pick<PersonneARelire, "id" | "reprise">[], depart: DepartFil): Map<number, string | null> {
  const dates = new Map<number, string | null>();
  let rang = 0;
  for (const p of personnes) {
    if (p.reprise) { dates.set(p.id, null); continue; }
    const le = depart.creneaux[rang++];
    if (le) dates.set(p.id, le);
  }
  return dates;
}

/** La personne d'après, en revenant au début ; null s'il n'y a plus personne. */
export function prochainARelire(personnes: { id: number }[], apres: number): number | null {
  if (!personnes.length) return null;
  const i = personnes.findIndex((p) => p.id === apres);
  return personnes[(i + 1) % personnes.length].id;
}
