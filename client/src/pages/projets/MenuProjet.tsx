// Les autres gestes d'un projet, derrière « … » : modifier, principal, pause, supprimer.
import { useTranslation } from "react-i18next";
import { MoreHorizontal, Pause, Pencil, Star, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type GesteProjet = "modifier" | "principal" | "pause" | "supprimer";

export default function MenuProjet({ projet, onGeste }: { projet: { nom: string; principal: boolean }; onGeste: (g: GesteProjet) => void }) {
  const { t } = useTranslation();
  const ligne = (g: GesteProjet, Icone: typeof Star, classe = "") => (
    <DropdownMenuItem className={`min-h-[44px] text-[15px] ${classe}`} onSelect={() => onGeste(g)}>
      <Icone className="mr-2 h-4 w-4" strokeWidth={1.75} aria-hidden="true" />{t(`strategies.projets.menu.${g}`)}
    </DropdownMenuItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={t("strategies.projets.menu.ouvrir", { nom: projet.nom })}
        className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <MoreHorizontal className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {ligne("modifier", Pencil)}
        {!projet.principal && ligne("principal", Star)}
        {ligne("pause", Pause)}
        <DropdownMenuSeparator />
        {ligne("supprimer", Trash2, "text-destructive focus:text-destructive")}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
