// Accueil v2 (spec 2026-12-06-accueil-nouveau-look, objectif 8) : la barre latérale pleine hauteur,
// vert foncé, avec icônes ET libellés (au-dessus de 768 px). En dessous, la pilule du bas reste.
import { Link, useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { ClipboardList, LayoutGrid, LineChart, LogOut, Languages, PenLine, Search, Settings, Sun, Telescope, type LucideIcon } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useLanguageToggle } from "@/hooks/useLanguageToggle";
import { useProject } from "@/lib/project-context";
import { ESPACES, espaceDuChemin, hrefEspace } from "@/lib/espaces";
import { entreesBarre } from "@/lib/accueil";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const ICONES: Record<string, LucideIcon> = {
  aujourdhui: Sun, bilan: ClipboardList, projets: LayoutGrid, creer: PenLine, veille: Telescope, chiffres: LineChart,
};

const LIGNE =
  "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-rose)]";

export default function BarreLaterale({ onSearchClick }: { onSearchClick?: () => void }) {
  const { t } = useTranslation();
  const [location, navigate] = useLocation();
  const recherche = useSearch();
  const { user, logout } = useAuth();
  const { activeProjectId, setActiveProjectId } = useProject();
  const { current: langue, toggle: basculerLangue } = useLanguageToggle();
  const actif = location === "/bilan" ? "bilan" : espaceDuChemin(recherche ? `${location}?${recherche}` : location)?.espace ?? null;
  const initiale = (user?.firstName?.charAt(0) || user?.email?.charAt(0) || "N").toUpperCase();

  return (
    <nav aria-label={t("navigation.espaces")} className="flex h-full w-[200px] flex-col bg-[var(--v2-vert)] px-3 py-5 text-[#EEF2EA]">
      <p className="px-3 pb-6 font-accueil text-[20px]">{t("navigation.nomApp")}</p>
      <ul className="space-y-1">
        {entreesBarre(ESPACES, true).map((e) => {
          const Icone = ICONES[e.id] ?? Sun;
          const espace = ESPACES.find((x) => x.id === e.id);
          const href = espace ? hrefEspace(espace, activeProjectId, user?.role === "owner") : e.href;
          const estActif = e.id === actif;
          return (
            <li key={e.id}>
              <Link
                href={href}
                aria-current={estActif ? "page" : undefined}
                onClick={() => { if (href === "/") setActiveProjectId(null); }}
                className={cn(LIGNE, estActif ? "bg-[var(--v2-rose)] font-semibold text-[var(--v2-vert)]" : "text-[#EEF2EA] hover:bg-white/10")}
              >
                <Icone className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{t(e.cle)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto space-y-1">
        {onSearchClick && (
          <button type="button" onClick={onSearchClick} className={cn(LIGNE, "text-[#EEF2EA] hover:bg-white/10")}>
            <Search className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
            <span>{t("navigation.rechercher")}</span>
          </button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={t("navigation.compte")} className={cn(LIGNE, location === "/settings" ? "bg-[var(--v2-rose)] text-[var(--v2-vert)]" : "text-[#EEF2EA] hover:bg-white/10")}>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-[13px] font-semibold" aria-hidden="true">{initiale}</span>
            <span className="truncate">{user?.firstName || t("navigation.compte")}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right" align="end" sideOffset={12} className="w-56">
            {(user?.firstName || user?.email) && (
              <>
                <DropdownMenuLabel className="truncate text-[13px] font-semibold text-muted-foreground">{user?.firstName || user?.email}</DropdownMenuLabel>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem onClick={() => navigate("/settings")}>
              <Settings className="mr-2 h-4 w-4" strokeWidth={1.75} />{t("navigation.reglages")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={basculerLangue}>
              <Languages className="mr-2 h-4 w-4" strokeWidth={1.75} />
              <span lang={langue === "en" ? "fr" : "en"}>{t("navigation.autreLangue")}</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={logout}>
              <LogOut className="mr-2 h-4 w-4" strokeWidth={1.75} />{t("navigation.deconnexion")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </nav>
  );
}
