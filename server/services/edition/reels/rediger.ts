// Les Reels de L'édito : du dossier au texte vérifié. Une écriture, un contrôle par le code, une relecture
// par l'IA ; une seule réécriture ; ce qui reste douteux est retiré. Si trop s'en va, le sujet est abandonné.
import { z } from "zod/v4";
import type { DossierReel, EcritReel } from "@shared/edition";
import type { ImageIa } from "../../ai/types";
import { echapper } from "../trier";
import { controler, phrases, unites, type Defaut } from "./controle";
import { DONNEES_SOURCES, type SujetReel } from "./dossier";
import type { ExempleReel } from "./exemples";
import { lieu, lireEcrit, promptTexte, type SortieTexte } from "./texte";

export const SCHEMA_RELECTURE = z.object({ phrases: z.array(z.object({ n: z.int(), verdict: z.enum(["tenue", "douteuse"]), raison: z.string() })) });
export type SortieRelecture = z.infer<typeof SCHEMA_RELECTURE>;

export interface DepsRedaction {
  ecrire(prompt: string, images: ImageIa[]): Promise<SortieTexte>;
  relire(prompt: string, images: ImageIa[]): Promise<SortieRelecture>;
}
export interface EntreeRedaction { sujet: SujetReel; dossier: DossierReel; images: ImageIa[]; jour: string; exemples: ExempleReel[]; demandes: string[] }

export function promptRelecture(e: EcritReel, d: DossierReel, sujet: SujetReel, jour: string): string {
  return [
    `Nous sommes le ${jour}. Ce texte sera publié sous le nom de l'agence JMD. Une erreur de fait serait une faute. Relis chaque phrase face au dossier et aux images, comme une vérificatrice qui n'a pas écrit le texte.`,
    "douteuse : la phrase affirme quelque chose que le dossier et les images ne disent pas, ou disent autrement ; elle nomme quelqu'un sur une photo sans preuve ; elle donne pour fait ce qui est seulement annoncé ; elle attribue une intention ou une parole ; elle compte, date ou décrit de travers ; ou sa plaisanterie peut être prise pour une information.",
    "tenue : tout le reste. Un goût de JMD, une question, une image évidente ou une plaisanterie qui ne trompe personne sont tenus. Ne juge pas le style.",
    "Regarde vraiment les images pour chaque chose décrite : le nombre, la couleur, le côté, le geste. Si une phrase décrit une photo et qu'aucune image ne la montre, elle est douteuse.",
    "Rends chaque phrase, par son numéro. raison : vide si elle est tenue ; sinon ce qui est faux ou manque, en une phrase courte, avec ce que dit le dossier.",
    DONNEES_SOURCES, "", "LE SUJET, déjà vérifié : ces noms et ces dates peuvent être repris tels quels",
    `marque : ${echapper(sujet.marque)}`, `campagne : ${echapper(sujet.campagne)}`, ...(sujet.dates ? [`dates : ${echapper(sujet.dates)}`] : []),
    ...d.sources.map((s) => `source ${s.n}, ${echapper(s.editeur)} : ${echapper(s.titre)}`),
    "", "LE DOSSIER",
    ...d.faits.map((f) => `${f.n}. ${echapper(f.fait)} (${f.image ? `vu sur l'image ${f.image}` : `source ${f.source} : « ${echapper(f.extrait)} »`})`),
    "", "LES PHRASES", ...unites(e).map((u, i) => `P${i + 1} | ${lieu(u.ou)} | ${echapper(u.phrase)}`),
  ].join("\n");
}

/** Sans cette phrase. Null : le Reel ne tient plus sans elle. */
function retirer(e: EcritReel, d: Defaut): EcritReel | null {
  const sans = (t: string) => phrases(t).filter((p) => p !== d.phrase).join(" ");
  if (!d.phrase || d.ou === "titre" || d.phrase === e.texte.fin.formule) return null;
  if (d.ou === "sousTitre") return { ...e, texte: { ...e.texte, sousTitre: "" } };
  if (d.ou === "fin") return { ...e, texte: { ...e.texte, fin: { ...e.texte.fin, lignes: e.texte.fin.lignes.filter((l) => l !== d.phrase) } } };
  if (d.ou === "legende") return { ...e, legende: e.legende.split("\n\n").map(sans).filter(Boolean).join("\n\n") };
  // La page reste vide le temps de traiter les autres : les rangs ne bougent pas.
  return { ...e, texte: { ...e.texte, pages: e.texte.pages.map((p, i) => (i === d.ou ? sans(p) : p)) } };
}

export async function redigerReel(d: DepsRedaction, a: EntreeRedaction): Promise<{ ecrit: EcritReel; reserves: Defaut[] } | { abandon: string }> {
  const juger = async (e: EcritReel): Promise<Defaut[]> => {
    const code = controler(e, a.dossier, a.sujet, a.jour);
    const u = unites(e);
    const relues = (await d.relire(promptRelecture(e, a.dossier, a.sujet, a.jour), a.images)).phrases.filter((p) => p.verdict === "douteuse" && u[p.n - 1])
      .map((p): Defaut => ({ ...u[p.n - 1], raison: p.raison.trim() || "à vérifier", grave: true }));
    return [...code, ...relues];
  };
  /** Retire ce qui est grave et phrase par phrase ; null s'il ne reste pas un Reel. */
  const nettoyer = (e: EcritReel, defauts: Defaut[]): { ecrit: EcritReel; reserves: Defaut[] } | null => {
    let r: EcritReel | null = e;
    for (const x of defauts.filter((y) => y.grave && y.phrase)) { r = retirer(r, x); if (!r) return null; }
    const ecrit: EcritReel = { ...r, texte: { ...r.texte, pages: r.texte.pages.filter(Boolean) } };
    const reste = controler(ecrit, a.dossier, a.sujet, a.jour);
    return reste.some((x) => x.grave) ? null : { ecrit, reserves: reste };
  };

  const premier = lireEcrit(await d.ecrire(promptTexte(a), a.images), a.dossier.comptes);
  const defauts1 = await juger(premier);
  if (!defauts1.length) return { ecrit: premier, reserves: [] };
  const second = lireEcrit(await d.ecrire(promptTexte({ ...a, avant: { ecrit: premier, defauts: defauts1 } }), a.images), a.dossier.comptes);
  const defauts2 = await juger(second);
  return nettoyer(second, defauts2) ?? nettoyer(premier, defauts1) ?? { abandon: "Trop de phrases ne se vérifient pas sur ce sujet." };
}
