/** Le projet et la campagne demandés par l'adresse de /campaigns ; null sans projet lisible. */
export function campagneDemandee(recherche: string): { projet: number; campagne: number | null } | null {
  const q = new URLSearchParams(recherche);
  const entier = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null);
  const projet = entier(q.get("projet"));
  return projet == null ? null : { projet, campagne: entier(q.get("campagne")) };
}
