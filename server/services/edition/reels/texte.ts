// Les Reels de L'édito : la consigne d'écriture et la lecture de ce que l'IA rend (PUR).
import { z } from "zod/v4";
import type { DossierReel, EcritReel, TexteReel } from "@shared/edition";
import { mots } from "../memoire";
import { echapper } from "../trier";
import { PAGES_MAX, PAGES_MIN, type Defaut, type Endroit } from "./controle";
import { DONNEES_SOURCES, type SujetReel } from "./dossier";
import type { ExempleReel } from "./exemples";

const DEMANDES_MAX = 20;
const MAISON = ["#ReadingRoom", "#AgenceJMD"];

export const SCHEMA_TEXTE = z.object({
  /** Écrit en premier : il oblige à choisir un seul détail avant d'écrire. */
  detail: z.string(),
  titre: z.string(), sous_titre: z.string(), pages: z.array(z.string()), fin_formule: z.string(), fin_lignes: z.array(z.string()),
  legende: z.string(), comptes: z.array(z.object({ nom: z.string(), compte: z.string() })), mots_cles: z.array(z.string()),
});
export type SortieTexte = z.infer<typeof SCHEMA_TEXTE>;

const propre = (t: string): string => t.replace(/\s*[—–]\s+|\s+[—–]\s*/g, ", ").replace(/'/g, "’").replace(/[ \t\u00a0]+/g, " ").trim();
const capitales = (t: string): string => propre(t).toLocaleUpperCase("fr");
const litteral = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Ce nom, entier, et pas déjà dans un compte. */
const nomSeul = (nom: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}@._])${litteral(nom)}(?![\\p{L}\\p{N}])`, "u");

/** Un texte prêt à monter : capitales, apostrophes, pages vides retirées. */
export const propreTexte = (t: TexteReel): TexteReel => ({
  titre: capitales(t.titre), sousTitre: propre(t.sousTitre), pages: t.pages.map((p) => propre(p.replace(/\s+/g, " "))).filter(Boolean),
  fin: { formule: capitales(t.fin.formule), lignes: t.fin.lignes.map(capitales).filter(Boolean) },
});

export function lireEcrit(s: SortieTexte, comptesVus: string[] = []): EcritReel {
  const vus = new Set(comptesVus.map((c) => c.replace(/^@/, "").toLowerCase()));
  const proposes = s.comptes.map((c) => ({ nom: propre(c.nom), compte: c.compte.replace(/^@/, "").trim().toLowerCase() })).filter((c) => c.nom && /^[a-z0-9._]{1,30}$/.test(c.compte));
  let legende = s.legende.split(/\n+/).map((l) => propre(l.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, " "))).filter(Boolean).join("\n\n");
  for (const c of proposes) legende = legende.replace(new RegExp(`@${litteral(c.compte)}(?![\\w])`, "gi"), c.nom);
  const cles = s.mots_cles.map((m) => `#${m.replace(/^#/, "").replace(/[^\p{L}\p{N}]/gu, "")}`).filter((m) => m.length > 1 && !MAISON.some((x) => x.toLowerCase() === m.toLowerCase()));
  return {
    texte: propreTexte({
      titre: s.titre, sousTitre: s.sous_titre, pages: s.pages, fin: { formule: s.fin_formule, lignes: [...s.fin_lignes.filter((l) => l.trim().toUpperCase() !== "JMD"), "JMD"] },
    }),
    legende, motsCles: [...Array.from(new Set(cles)).slice(0, 3), ...MAISON],
    comptes: proposes.filter((c) => nomSeul(c.nom).test(legende)).map((c) => ({ ...c, vu: vus.has(c.compte) })),
  };
}

/** La légende publiée : la première mention de chaque marque devient son compte, puis les mots-clés. */
export function legendeFinale(e: EcritReel): string {
  const corps = e.comptes.reduce((t, c) => t.replace(nomSeul(c.nom), () => `@${c.compte}`), e.legende);
  return `${corps}\n\n${e.motsCles.join(" ")}`;
}

const montrer = (e: { titre: string; sousTitre: string; pages: string[]; fin: { formule: string; lignes: string[] }; legende: string }): string => [
  `couverture : ${e.titre}${e.sousTitre ? ` | ${e.sousTitre}` : ""}`, ...e.pages.map((p, i) => `page ${i + 1} : ${p}`), `fin : ${e.fin.formule} | ${e.fin.lignes.join(" / ")}`, `légende : ${e.legende}`,
].join("\n");

const LIEU: Record<Exclude<Endroit, number>, string> = { titre: "titre", sousTitre: "petite ligne", fin: "fin", legende: "légende" };
export const lieu = (ou: Endroit): string => (typeof ou === "number" ? `page ${ou + 1}` : LIEU[ou]);

/** Un changement demandé sur un texte déjà lu. */
export interface Reprise { ecrit: EcritReel; demande: string }

export function promptTexte(a: {
  sujet: SujetReel; dossier: DossierReel; jour: string; exemples: ExempleReel[]; demandes: string[]; reprise?: Reprise; avant?: { ecrit: EcritReel; defauts: Defaut[] };
}): string {
  const marque = new Set(mots(a.sujet.marque));
  // Un exemple de la même marque serait recopié.
  const exemples = a.exemples.filter((e) => !mots(`${e.sousTitre} ${e.pages[0]} ${e.motsCles.join(" ")}`).some((m) => m.length > 2 && marque.has(m)));
  const demandes = a.demandes.slice(-DEMANDES_MAX);
  return [
    `Nous sommes le ${a.jour}. Écris le Reel de la Reading room sur ce sujet, puis sa légende Instagram. Le Reel est muet : des pages de magazine qui se tournent, une photo et quelques mots par page.`,
    "", `marque : ${echapper(a.sujet.marque)}`, `campagne : ${echapper(a.sujet.campagne)}`, `piste de lecture (à suivre ou à laisser, jamais à recopier) : ${echapper(a.sujet.mecanisme)}`,
    "", "COMMENT ÉCRIRE",
    "- Un seul détail, petit et vrai, que personne n'avait remarqué. Choisis-le d'abord (champ `detail`), de préférence visible sur une image. Tout le Reel tourne autour de lui. Le reste du dossier attendra.",
    "- Raconte ce qu'on voit, dans l'ordre où l'œil le trouve : qui fait quoi, avec quel objet, où. Des noms, des gestes, des chiffres. Quelqu'un qui n'a pas vu la campagne doit la voir.",
    "- Une phrase courte, puis une plus courte. Le sourire vient de deux faits posés côte à côte, dits très sérieusement. Ne l'explique jamais.",
    "- La page au « nous » est un goût ou un choix de JMD, concret et un peu de mauvaise foi : ce que nous garderions, couperions, porterions, achèterions. Jamais une leçon, un conseil à une marque, une idée générale sur l'époque.",
    "- Interdits : « ce n'est pas X, c'est Y », « derrière X, il y a Y », les questions en série, les listes de trois, les tirets longs, et le vocabulaire du commentaire (univers, codes, récit, satire, décalage, tension, mise en scène, interroge, révèle, incarne, dispositif).",
    "- Jamais « je ». JMD parle au « nous », et parfois du lecteur avec « vous » ou « on ».",
    "", "LES FAITS",
    "- Rien en dehors du dossier : ni nom, ni date, ni chiffre, ni intention prêtée à quelqu'un. Un fait absent du dossier ne s'écrit pas, même s'il est connu.",
    "- Ce qui est annoncé s'écrit au futur ou avec « prévu », « annoncé ». Ce qui est vu sur une photo se décrit, sans dire qui c'est si le dossier ne le dit pas.",
    "- Une plaisanterie ne doit pas pouvoir passer pour une information.",
    "", "CE QUE TU RENDS",
    "- titre : 1 à 5 mots, avec sa ponctuation. Il intrigue et se comprend à la fin. Pas le nom de la marque.",
    "- sous_titre : la marque et son partenaire ou le lieu, ou vide.",
    `- pages : ${PAGES_MIN} à ${PAGES_MAX} pages d'une ou deux phrases courtes (trois si elles sont minuscules), 50 à 85 mots en tout. La première dit qui, quoi, où. Une page peut tenir en trois mots. La dernière est celle au « nous ».`,
    "- fin_formule : 1 à 4 mots qui répondent au titre, comme un clin d'œil.",
    "- fin_lignes : 1 à 3 lignes courtes : la marque, la campagne, la date ou le lieu utile. Pas de phrase, pas d'adresse de site.",
    "- legende : 60 à 130 mots, en petits paragraphes. La première ligne reprend le titre en minuscules. Puis la même histoire en phrases entières, avec un ou deux faits que le Reel ne dit pas, et pour finir ce que nous en pensons. Écris les marques par leur nom, sans @ ni mot-clé. Ne renvoie vers aucun site.",
    `- comptes : pour chaque marque nommée dans la légende, son nom tel que tu l'as écrit et son compte Instagram, si tu le connais. Comptes vus sur les pages lues : ${a.dossier.comptes.length ? a.dossier.comptes.map(echapper).join(", ") : "aucun"}. Un doute : ne le donne pas.`,
    "- mots_cles : 2 ou 3, la marque et le sujet. Les deux de la maison sont ajoutés ensuite.",
    "", `LE TON : ${exemples.length} Reels publiés en décembre. Prends leur façon de regarder, pas leurs phrases ni leurs plaisanteries.`, "",
    ...exemples.map((e) => `${montrer({ ...e, legende: e.legende.replace(/@/g, "") })}\n`),
    ...(demandes.length ? ["CE QUE JEANNE A FAIT CHANGER SUR LES REELS D'AVANT (à appliquer d'office) :", ...demandes.map((d) => `- ${d}`), ""] : []),
    "LE DOSSIER", DONNEES_SOURCES, "Chaque fait a été retrouvé dans sa source.",
    ...a.dossier.sources.map((s) => `<source n="${s.n}" site="${echapper(s.editeur)}" nature="${s.nature}">${echapper(s.titre)}</source>`),
    ...a.dossier.faits.map((f) => `${f.n}. ${echapper(f.fait)} (${f.image ? `vu sur l'image ${f.image}` : `lu dans la source ${f.source} : « ${echapper(f.extrait)} »`})`),
    ...(a.reprise ? [
      "", "LA VERSION EN PLACE, déjà lue par Jeanne", montrer({ ...a.reprise.ecrit.texte, legende: a.reprise.ecrit.legende }), `mots-clés : ${a.reprise.ecrit.motsCles.join(" ")}`,
      "", "CE QUE JEANNE DEMANDE DE CHANGER", echapper(a.reprise.demande),
      "Fais ce changement et lui seul. Tout le reste revient mot pour mot, y compris les comptes et les mots-clés ; la légende ne bouge que si la demande la touche ou si elle raconte ce qui vient de changer. Ce que Jeanne affirme est vrai et peut s'écrire. Sa demande passe avant les longueurs et les règles de forme ci-dessus.",
    ] : []),
    ...(a.avant ? [
      "", a.reprise ? "TA PREMIÈRE VERSION DE CE CHANGEMENT" : "TA PREMIÈRE VERSION", montrer({ ...a.avant.ecrit.texte, legende: a.avant.ecrit.legende }),
      "", "CE QUI NE VA PAS. Corrige ces points et garde le reste, sauf si une phrase ne tient plus :",
      ...[...a.avant.defauts].sort((x, y) => Number(y.grave) - Number(x.grave)).map((d) => `- ${lieu(d.ou)}${d.phrase ? `, « ${echapper(d.phrase)} »` : ""} : ${d.raison}`),
    ] : []),
  ].join("\n");
}
