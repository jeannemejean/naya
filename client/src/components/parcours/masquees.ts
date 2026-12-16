// Les alertes masquées sur cet appareil. Une alerte masquée ne revient que si sa cause change (sa clé
// porte la personne, la semaine ou le jour). Sans stockage (navigation privée), rien n'est retenu.
const CLE = "naya:parcours:masquees";
const MAX = 200;

export function lireMasquees(stockage: Pick<Storage, "getItem"> | null = typeof window === "undefined" ? null : window.localStorage): string[] {
  try {
    const v = JSON.parse(stockage?.getItem(CLE) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch { return []; }
}

export function masquer(cle: string, stockage: Pick<Storage, "getItem" | "setItem"> | null = typeof window === "undefined" ? null : window.localStorage): string[] {
  const suite = [...lireMasquees(stockage).filter((x) => x !== cle), cle].slice(-MAX);
  try { stockage?.setItem(CLE, JSON.stringify(suite)); } catch { /* masquée le temps de la page */ }
  return suite;
}
