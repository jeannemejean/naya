// PUR. Un nombre écrit à la main : « 1 240 », « 2,5 », « 1,240 » (à l'anglaise). null : vide ou illisible.
export function nombre(s: string): number | null {
  const net = s.replace(/[\s  ]/g, "");
  if (!net) return null;
  const n = Number(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(net) ? net.replace(/,/g, "") : net.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}
