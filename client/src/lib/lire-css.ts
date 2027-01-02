// Pour les tests du style : les variables d'une règle CSS, et le remplacement des var() par leur valeur.
export type Variables = Record<string, string>;

export function variablesDe(css: string, selecteur: string): Variables {
  const sansCommentaires = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const v: Variables = {};
  for (const [, sel, corps] of sansCommentaires.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (sel.split(";").pop()!.trim() !== selecteur) continue;
    for (const [, nom, valeur] of corps.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) v[nom] = valeur.replace("!important", "").trim();
  }
  return v;
}

export function resoudre(valeur: string, v: Variables): string {
  let x = valeur;
  for (let i = 0; i < 5 && x.includes("var("); i++) x = x.replace(/var\((--[\w-]+)\)/g, (tout, nom) => v[nom] ?? tout);
  return x;
}
