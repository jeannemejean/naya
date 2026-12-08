// Chantier D : l'article prêt à coller, pour Substack (Markdown) et pour LinkedIn (texte simple).
export type ArticleAColler = { titre: string; sousTitre: string; corps: string };

export function texteSubstack(a: ArticleAColler): string {
  return [`# ${a.titre}`, a.sousTitre ? `*${a.sousTitre}*` : "", a.corps.trim()].filter(Boolean).join("\n\n");
}

/** LinkedIn n'interprète pas le Markdown : intertitres en lignes seules, liens en clair, puces en « • ». */
export function texteLinkedin(a: ArticleAColler): string {
  const corps = a.corps
    .replace(/^#{1,6}\s+(.+)$/gm, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_m, x, y) => x ?? y)
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1$2")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .trim();
  return [a.titre, a.sousTitre, corps].filter(Boolean).join("\n\n");
}

export type Bloc = { genre: "intertitre" | "paragraphe"; texte: string };

/** Le corps Markdown en blocs à afficher : « ## » devient un intertitre. */
export function blocsArticle(corps: string): Bloc[] {
  return corps.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean).map((b) => {
    const m = /^#{1,6}\s+(.+)$/.exec(b);
    return m && !b.includes("\n") ? { genre: "intertitre", texte: m[1].trim() } : { genre: "paragraphe", texte: b };
  });
}

/** « code — « extrait » » (noté par Naya) → le genre de tic et le passage. */
export function lireARevoir(s: string): { code: string | null; extrait: string } {
  const m = /^(\w+) — « (.*) »$/.exec(s.trim());
  return m ? { code: m[1], extrait: m[2] } : { code: null, extrait: s.trim() };
}

/** Ce qu'il faut envoyer pour le script : le texte s'il a changé depuis le dernier envoi, sinon rien. */
export function scriptAEnvoyer(courant: string, dernierEnvoye: string): string | null {
  return courant === dernierEnvoye ? null : courant;
}
