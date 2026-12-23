// Les entités HTML qu'on rencontre dans un flux ou une page de magazine. PUR.
const NOMMEES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", laquo: "«", raquo: "»", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", sbquo: "‚", bdquo: "„",
  ndash: "–", mdash: "—", hellip: "…", bull: "•", middot: "·", euro: "€", pound: "£", yen: "¥", copy: "©", reg: "®", trade: "™", deg: "°", times: "×", oelig: "œ", OElig: "Œ", aelig: "æ", AElig: "Æ", szlig: "ß", oslash: "ø", Oslash: "Ø",
};
const ACCENTS: Record<string, string> = { acute: "́", grave: "̀", circ: "̂", uml: "̈", cedil: "̧", tilde: "̃", ring: "̊", caron: "̌" };

export function decodeEntites(t: string): string {
  return t.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,10}));/gi, (tout, dec, hex, nom) => {
    if (dec || hex) {
      const n = parseInt(dec ?? hex, dec ? 10 : 16);
      return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
    }
    if (Object.hasOwn(NOMMEES, nom)) return NOMMEES[nom];
    const accent = nom.match(/^([a-z])(acute|grave|circ|uml|cedil|tilde|ring|caron)$/i);
    return accent ? (accent[1] + ACCENTS[accent[2].toLowerCase()]).normalize("NFC") : tout;
  });
}
