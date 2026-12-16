// Lecture tolérante du JSON écrit par le modèle quand la sortie n'est PAS contrainte par un
// schéma (pour du neuf, préférer `genererStructure`, ai/structure.ts).
import { extraireObjetsComplets } from "../content-import/parse";

/** Le premier objet ou tableau JSON du texte, sans balises de code ni prose autour. `{}` si vide. */
export function isolerJson(brut: string | null | undefined): string {
  if (!brut) return "{}";
  const texte = brut.trim().replace(/^`+(?:json)?\s*/i, "").replace(/\s*`+$/, "").trim();
  const debut = texte.search(/[{[]/);
  if (debut === -1) return texte;
  let profondeur = 0;
  let dansChaine = false;
  for (let i = debut; i < texte.length; i++) {
    const c = texte[i];
    if (dansChaine) {
      if (c === "\\") i++; // caractère échappé : sauté
      else if (c === '"') dansChaine = false;
    } else if (c === '"') dansChaine = true;
    else if (c === "{" || c === "[") profondeur++;
    else if ((c === "}" || c === "]") && --profondeur === 0) return texte.slice(debut, i + 1);
  }
  return texte.slice(debut); // jamais refermé : réponse coupée, JSON.parse le dira
}

/**
 * Les objets d'une liste (tableau nu, ou tableau de la clé `cle`). Une réponse coupée par la
 * limite de longueur rend ses objets COMPLETS : en perdre un vaut mieux que de tout perdre.
 */
export function objetsDe(brut: string | null | undefined, cle?: string): Record<string, unknown>[] {
  const json = isolerJson(brut);
  const garder = (v: unknown) => (Array.isArray(v) ? v.filter((x) => !!x && typeof x === "object" && !Array.isArray(x)) : []);
  try {
    const lu = JSON.parse(json);
    return garder(cle && !Array.isArray(lu) ? lu?.[cle] : lu);
  } catch { /* coupé ou abîmé : on récupère ce qui est complet */ }
  const depart = cle ? json.search(new RegExp(`"${cle}"\\s*:\\s*\\[`)) : 0;
  const crochet = depart < 0 ? -1 : json.indexOf("[", depart);
  if (crochet < 0) return [];
  return garder(extraireObjetsComplets(json, crochet).map((o) => { try { return JSON.parse(o); } catch { return null; } }));
}

/**
 * Une liste qui en REMPLACE une autre (tableau nu ou clé `cle`) : entière, ou `null`. Jamais une
 * liste partielle, qui ferait disparaître ce que la réponse coupée n'a pas eu le temps d'écrire.
 */
export function listeComplete(brut: string | null | undefined, cle: string): Record<string, unknown>[] | null {
  try {
    const lu = JSON.parse(isolerJson(brut));
    const liste = Array.isArray(lu) ? lu : lu?.[cle];
    return Array.isArray(liste) ? liste.filter((x) => !!x && typeof x === "object") : null;
  } catch {
    return null;
  }
}
