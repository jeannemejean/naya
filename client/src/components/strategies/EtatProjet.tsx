// L'état d'un projet : un pictogramme ET un mot, jamais la couleur seule.
import { useTranslation } from "react-i18next";
import { CircleCheck, Clock, Flag, Hash, Sun, TrendingUp, TriangleAlert, type LucideIcon } from "lucide-react";
import type { CodeEtat, Etat } from "@shared/strategie/etat";
import { libelleEtat } from "@/lib/strategies-textes";

const FORMES: Record<CodeEtat, [LucideIcon, string]> = {
  vacances: [Sun, "text-muted-foreground"], a_poser: [Flag, "text-muted-foreground"], a_finir: [Flag, "text-muted-foreground"], a_completer: [Hash, "text-muted-foreground"],
  but_atteint: [CircleCheck, "text-[color:var(--salvia-texte)]"], a_conclure: [Flag, "text-destructive"], arret_atteint: [Flag, "text-destructive"], chiffre_attendu: [Hash, "text-muted-foreground"],
  rattrapage: [Clock, "text-muted-foreground"], a_surveiller: [TriangleAlert, "text-destructive"], sans_nouvelles: [Clock, "text-muted-foreground"],
  trop_tot: [Clock, "text-muted-foreground"], en_bonne_voie: [TrendingUp, "text-[color:var(--salvia-texte)]"],
};

export function EtatProjet({ etat }: { etat: Etat }) {
  const { t } = useTranslation();
  const [Icone, couleur] = FORMES[etat.code];
  return (
    <span className={`inline-flex items-center gap-1.5 text-[14px] font-semibold ${couleur}`}>
      <Icone className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />{libelleEtat(t, etat)}
    </span>
  );
}
