// PUR. Ce que « Compléter » envoie, ou ce qui manque.
import { validerArret, validerBut, type CodeArret, type CodeBut } from "@shared/strategie/valider";
import type { Arret, Mesure } from "@shared/strategie/types";
import type { VueStrategie } from "@shared/strategie/vue";

export type FormeCompleter = { mesure: Mesure | null; unite: string; depuis: string; depart: string; cible: string; arretDate: string; arretSeuil: string };
export const nombre = (s: string): number | null => { const n = Number(s.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".")); return s.trim() && Number.isFinite(n) ? n : null; };

export type CorpsCompleter = { mesure: Mesure; unite: string; depart: number | null; cible: number; arret: Arret | null };
export function corpsCompleter(f: FormeCompleter, v: VueStrategie): { corps: CorpsCompleter } | { erreur: CodeBut | CodeArret } {
  const st = v.strategie!, vus = v.aCompleter?.signesVus ?? null;
  const connue = v.mesures.find((m) => m.mesure === f.mesure);
  // « Naya voit 5 clients signés. Combien depuis le 14 décembre ? » : 2, donc 3 étaient déjà là.
  const depuis = nombre(f.depuis) ?? vus ?? 0;
  const depart = f.mesure === "main" ? nombre(f.depart) ?? 0 : f.mesure === "clients" && vus !== null ? Math.max(0, vus - depuis) : connue?.valeur ?? null;
  const valeur = f.mesure === "clients" ? (vus === null ? null : depuis) : f.mesure === "main" ? depart : f.mesure?.startsWith("abonnes:") ? connue?.valeur ?? null : null;
  const cible = nombre(f.cible);
  const code = validerBut({ but: st.but, mesure: f.mesure, unite: f.unite, cible, valeur, echeance: st.echeance, aujourdhui: v.aujourdhui });
  // Une date déjà passée ne bloque pas : la page dira « À conclure ».
  if (code && code !== "date_passee") return { erreur: code };
  const seuil = nombre(f.arretSeuil);
  const arret = seuil !== null && f.arretDate ? { date: f.arretDate, mesure: f.mesure!, seuil } : null;
  if (arret) { const c = validerArret(arret, { aujourdhui: v.aujourdhui, echeance: st.echeance, mesure: f.mesure!, cible }); if (c) return { erreur: c }; }
  return { corps: { mesure: f.mesure!, unite: f.unite.trim(), depart, cible: cible!, arret } };
}
