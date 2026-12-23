// Trouver des blocs HTML ou XML en un seul passage (PUR). Une expression du type `<p>[\s\S]*?</p>`
// relit toute la suite pour chaque balise jamais fermée : 4 Mo de page piégée ou mal formée
// bloqueraient le serveur plusieurs minutes. Ici, chaque position n'est lue qu'une fois.

export interface Bloc { nom: string; ouverture: string; contenu: string; debut: number; fin: number }

/** Les blocs `<nom …>…</nom>`, sans imbrication, dans l'ordre. Une balise jamais fermée est ignorée. */
export function* blocs(texte: string, noms: string[]): Generator<Bloc> {
  const liste = noms.join("|");
  const fermetures = new Map<string, { debut: number; fin: number }[]>();
  for (const m of texte.matchAll(new RegExp(`</(${liste})\\s*>`, "gi"))) {
    const nom = m[1].toLowerCase();
    if (!fermetures.has(nom)) fermetures.set(nom, []);
    fermetures.get(nom)!.push({ debut: m.index, fin: m.index + m[0].length });
  }
  const rangs = new Map<string, number>();
  const ouvre = new RegExp(`<(${liste})(?=[\\s>/])`, "gi");
  let chevron = -1;
  for (let m = ouvre.exec(texte); m; m = ouvre.exec(texte)) {
    if (chevron < ouvre.lastIndex) chevron = texte.indexOf(">", ouvre.lastIndex);
    if (chevron < 0) return;
    if (texte[chevron - 1] === "/") continue;
    const nom = m[1].toLowerCase(), l = fermetures.get(nom) ?? [];
    let k = rangs.get(nom) ?? 0;
    while (k < l.length && l[k].debut <= chevron) k++;
    rangs.set(nom, k);
    if (k >= l.length) continue;
    yield { nom, ouverture: texte.slice(m.index, chevron + 1), contenu: texte.slice(chevron + 1, l[k].debut), debut: m.index, fin: l[k].fin };
    ouvre.lastIndex = l[k].fin;
  }
}

/** Le contenu du premier bloc de ce nom, ou vide. */
export function premier(texte: string, nom: string): string {
  for (const b of blocs(texte, [nom])) return b.contenu;
  return "";
}

/** Le texte sans ces blocs ni leur contenu. */
export function retirer(texte: string, noms: string[]): string {
  const morceaux: string[] = [];
  let i = 0;
  for (const b of blocs(texte, noms)) {
    morceaux.push(texte.slice(i, b.debut));
    i = b.fin;
  }
  return [...morceaux, texte.slice(i)].join(" ");
}

export function sansCommentaires(texte: string): string {
  const morceaux: string[] = [];
  let i = 0;
  for (let d = texte.indexOf("<!--"); d >= 0; d = texte.indexOf("<!--", i)) {
    const f = texte.indexOf("-->", d + 4);
    if (f < 0) break;
    morceaux.push(texte.slice(i, d));
    i = f + 3;
  }
  return [...morceaux, texte.slice(i)].join(" ");
}

/** Une balise seule ne traverse jamais un autre « < » : la recherche s'arrête là. */
export const balisesSeules = (texte: string, nom: string): string[] => Array.from(texte.matchAll(new RegExp(`<${nom}\\s[^<>]*>`, "gi")), (m) => m[0]);

export function attribut(balise: string, nom: string): string | null {
  const m = balise.match(new RegExp(`\\s${nom}=(?:"([^"]+)"|'([^']+)')`, "i"));
  return m?.[1] ?? m?.[2] ?? null;
}
