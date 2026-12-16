// Le fil d'un prospect tel que l'IA le lit : une DONNÉE encadrée et neutralisée, jamais une
// consigne. Pur : partagé par la réponse proposée, la relance, le brief et les suites.
export interface ElementFil { de: "nous" | "prospect"; canal: string; date: Date; sujet?: string | null; corps: string }

/** Neutralise toute balise qui fermerait l'encadrement des données. */
export const neutraliser = (t: string) => t.replace(/<\s*\/?\s*(fil|message|phrase)\b[^>]*>/gi, "[balise retirée]");

/** Le fil, du plus ancien au plus récent. */
export function filEncadre(fil: ElementFil[]): string {
  return [...fil].sort((x, y) => x.date.getTime() - y.date.getTime()).map((m) => {
    const qui = m.de === "nous" ? "NOUS" : "PROSPECT";
    const sujet = m.sujet ? `Objet : ${neutraliser(m.sujet)}\n` : "";
    return `<message de="${qui}" canal="${m.canal}" date="${m.date.toISOString().slice(0, 10)}">\n${sujet}${neutraliser(m.corps)}\n</message>`;
  }).join("\n");
}
