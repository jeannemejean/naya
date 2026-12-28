import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Coffee, MapPin, Palmtree, Sun, Sunrise, Sunset, Target, type LucideIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Link } from "wouter";
import { estJourDeVacances } from "@shared/vacances";

export const TYPES_DE_JOUR = ["full", "half-am", "half-pm", "deep-work", "travel", "off"] as const;
type TypeDeJour = (typeof TYPES_DE_JOUR)[number];
/**
 * Ce que le menu propose : seulement ce que Naya respecte vraiment. « Focus total » et « Déplacement »
 * ne changeaient rien, et un « Jour off » recevait encore des tâches : un jour libre, ce sont des vacances.
 */
export const CHOIX_DU_JOUR = ["full", "half-am", "half-pm", "vacances"] as const;
export type ChoixDuJour = (typeof CHOIX_DU_JOUR)[number];
const ICONES: Record<TypeDeJour, LucideIcon> = { full: Sun, "half-am": Sunrise, "half-pm": Sunset, "deep-work": Target, travel: MapPin, off: Coffee };

interface Props {
  date: string;
  reglage?: { dayType: string; notes?: string | null } | null;
  /** Un jour passé se lit, il ne se règle plus. */
  passe: boolean;
  /** Faux : pas un de ses jours travaillés, Naya n'y place rien. Rien à régler, sauf s'il l'est déjà. */
  ouvre?: boolean;
  /** Plusieurs jours côte à côte : au téléphone, l'icône seule. */
  serre?: boolean;
  /** Sur un salon ce jour-là : la journée est prise, sans être des vacances. */
  salon?: { id: number; nom: string } | null;
  onChoisir: (date: string, choix: ChoixDuJour) => void;
  /** Le jour de la semaine et son numéro. */
  children: ReactNode;
}

/** Le jour, dans l'en-tête du Planning : le toucher change sa journée (« Matin seulement », vacances…). */
export function ReglageDuJour({ date, reglage, passe, ouvre = true, serre, salon, onChoisir, children }: Props) {
  const { t, i18n } = useTranslation();
  const type = (TYPES_DE_JOUR as readonly string[]).includes(reglage?.dayType ?? "") ? (reglage!.dayType as TypeDeJour) : "full";
  const vacances = !!reglage && estJourDeVacances({ date, dayType: reglage.dayType, notes: reglage.notes });
  const nom = salon ? salon.nom : vacances ? t("vacances.bouton") : t(`planning.jour.types.${type}`);
  const jour = new Date(`${date}T12:00:00Z`).toLocaleDateString(i18n.language?.startsWith("en") ? "en-GB" : "fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const actuel = salon ? "" : vacances ? "vacances" : type;
  const Icone = salon ? MapPin : vacances ? Palmtree : ICONES[type];

  const etiquette = (salon || vacances || type !== "full") && (
    <span data-reglage={salon ? "salon" : vacances ? "vacances" : type} className="inline-flex max-w-full items-center gap-1 rounded-pill bg-primary/10 px-1.5 py-0.5 text-xs leading-tight text-primary">
      <Icone className="h-3 w-3 flex-shrink-0" aria-hidden />
      <span className={`truncate ${serre ? "max-md:hidden" : ""}`}>{salon || vacances ? nom : t(`planning.jour.courts.${type}`)}</span>
    </span>
  );
  if (passe || (!ouvre && !reglage)) return <div className="flex min-w-0 max-w-full flex-col items-center gap-1 px-1.5 py-1">{children}{etiquette}</div>;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t("planning.jour.changer", { jour, type: salon ? nom : nom.toLowerCase() })}
          className="group flex min-h-11 min-w-11 max-w-full cursor-pointer flex-col items-center gap-1 rounded-md px-1.5 py-1 transition-colors hover:bg-naya-olive-06 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary data-[state=open]:bg-naya-olive-06"
        >
          <span className="relative flex flex-col items-center gap-1">
            {children}
            <ChevronDown className="absolute bottom-0.5 left-full ml-0.5 h-3.5 w-3.5 text-muted-foreground transition-colors group-hover:text-foreground max-md:hidden" aria-hidden />
          </span>
          {etiquette}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="min-w-[13rem]">
        {salon && <DropdownMenuItem asChild className="cursor-pointer gap-2 py-2 max-md:min-h-11"><Link href={`/salons/${salon.id}`}><MapPin className="h-4 w-4 text-muted-foreground" aria-hidden />{t("salons.planning.voir", { nom: salon.nom })}</Link></DropdownMenuItem>}
        <DropdownMenuRadioGroup value={actuel} onValueChange={(v) => { if (v !== actuel) onChoisir(date, v as ChoixDuJour); }}>
          {CHOIX_DU_JOUR.filter((cle) => !salon || cle !== "vacances").map((cle) => {
            const I = cle === "vacances" ? Palmtree : ICONES[cle];
            return (
              <DropdownMenuRadioItem key={cle} value={cle} className="cursor-pointer gap-2 py-2 max-md:min-h-11">
                <I className="h-4 w-4 text-muted-foreground" aria-hidden />
                {cle === "vacances" ? t("vacances.bouton") : t(`planning.jour.types.${cle}`)}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
