// Un emoji tient sur deux unités UTF-16. Un `.slice(0, n)` qui tombe au milieu en laisse une
// moitié seule ; JSON.stringify l'écrit `\ud83d`, et l'API refuse TOUT le corps (400 « unexpected
// end of hex escape »). Vu en production le 15 déc. 2026 : la séquence d'un prospect n'était
// jamais écrite, à cause d'un emoji coupé dans son profil.
//
// Les coupes sont partout dans le dépôt (bios, posts, extraits…). On assainit donc au seul
// endroit par lequel passent tous les appels : l'envoi du corps par le client Anthropic.

/**
 * PURE : retire les moitiés d'emoji d'un corps produit par JSON.stringify.
 * JSON.stringify n'écrit `\udXXX` QUE pour une moitié isolée (une paire entière sort telle
 * quelle) ; les `\\` sont consommés en premier pour ne pas toucher un « \ud83d » écrit en lettres.
 */
export function corpsJsonSain(corps: string): string {
  return corps.replace(/\\\\|\\u[dD][89a-fA-F][0-9a-fA-F]{2}/g, (m) => (m === "\\\\" ? m : ""));
}

type Fetch = typeof globalThis.fetch;

/** Le `fetch` donné au client Anthropic : même appel, corps JSON assaini. */
export function fetchCorpsSain(base: Fetch = (...a) => globalThis.fetch(...a)): Fetch {
  return (url, init) =>
    base(url, typeof init?.body === "string" ? { ...init, body: corpsJsonSain(init.body) } : init);
}
