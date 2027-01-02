// Atelier v2 : les quatre chiffres de la semaine, chacun avec son explication (« ? »).
import { useTranslation } from "react-i18next";
import { HelpCircle } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type Tuile = { cle: string; valeur: string; libelle: string; sous?: string; aide: string; teinte: "rose" | "sauge" | "sable" | "blanc" };
const FOND: Record<Tuile["teinte"], string> = {
  rose: "bg-[var(--v2-rose)]", sauge: "bg-[var(--v2-sauge)]", sable: "bg-[var(--v2-sable)]", blanc: "bg-card border border-border",
};

export function Tuiles({ tuiles }: { tuiles: Tuile[] }) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
      {tuiles.map((x) => (
        <div key={x.cle} className={cn("tuile-chiffre relative min-w-0 rounded-2xl p-3 text-[color:var(--foreground)] sm:p-4", FOND[x.teinte])}>
          <p className="font-intertitre text-[26px] leading-tight sm:text-[30px]">{x.valeur}</p>
          <p className="mt-1 pr-8 text-[12px] leading-tight text-[color:var(--chiffre-doux)]">{x.libelle}</p>
          {x.sous && <p className="text-[11px] leading-tight text-[color:var(--chiffre-doux)]">{x.sous}</p>}
          <Popover>
            <PopoverTrigger aria-label={t("atelierV2.tuiles.expliquer", { libelle: x.libelle })}
              className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full text-[color:var(--chiffre-doux)] hover:text-[color:var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
            </PopoverTrigger>
            <PopoverContent className="w-72 text-[13px] leading-snug">{x.aide}</PopoverContent>
          </Popover>
        </div>
      ))}
    </div>
  );
}
