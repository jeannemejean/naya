// Téléphone, avec les stratégies : les cinq entrées et leurs mots en bas ; « Demander à Naya », la
// recherche et le compte en haut. Une icône sans mot se devine, un mot se lit.
import { useEffect } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { Languages, LogOut, Search, Settings, Sun } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useLanguageToggle } from "@/hooks/useLanguageToggle";
import { useProject } from "@/lib/project-context";
import { entreesBarre } from "@/lib/accueil";
import { ESPACES, espaceDuChemin, estPageProjet, hrefEspace } from "@/lib/espaces";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ICONES } from "./icones";
import DemanderANaya from "./DemanderANaya";

const CLASSE = "barre-telephone";
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white";

export default function BarreTelephone({ onSearchClick }: { onSearchClick?: () => void }) {
  const { t } = useTranslation();
  const [location, navigate] = useLocation();
  const recherche = useSearch();
  const { user, logout } = useAuth();
  const { activeProjectId, setActiveProjectId } = useProject();
  const { current: langue, toggle: basculerLangue } = useLanguageToggle();
  const actif = estPageProjet(location) ? "projets" : espaceDuChemin(recherche ? `${location}?${recherche}` : location)?.espace ?? null;
  const initiale = (user?.firstName?.charAt(0) || user?.email?.charAt(0) || "N").toUpperCase();

  // La hauteur des deux barres est réservée par index.css.
  useEffect(() => {
    document.body.classList.add(CLASSE);
    return () => document.body.classList.remove(CLASSE);
  }, []);

  return (
    <>
      <div className="fixed inset-x-0 top-0 z-40 flex h-14 items-center gap-2 bg-sidebar px-4 text-white">
        <p className="mr-auto font-accueil text-[24px] max-[359px]:hidden">{t("navigation.nomApp")}</p>
        <DemanderANaya className={`min-h-[44px] rounded-full border border-white/60 px-3.5 text-[14px] ${FOCUS}`} />
        {onSearchClick && (
          <button type="button" onClick={onSearchClick} aria-label={t("navigation.rechercher")} className={`flex h-11 w-11 items-center justify-center rounded-full ${FOCUS}`}>
            <Search className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={t("navigation.compte")} className={`flex h-11 w-11 items-center justify-center rounded-full ${FOCUS}`}>
            <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-[14px] font-semibold">{initiale}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8} className="w-56">
            <DropdownMenuItem className="min-h-[44px]" onClick={() => navigate("/settings")}><Settings className="mr-2 h-4 w-4" strokeWidth={1.75} />{t("navigation.reglages")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-[44px]" onClick={basculerLangue}><Languages className="mr-2 h-4 w-4" strokeWidth={1.75} /><span lang={langue === "en" ? "fr" : "en"}>{t("navigation.autreLangue")}</span></DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-[44px]" onClick={logout}><LogOut className="mr-2 h-4 w-4" strokeWidth={1.75} />{t("navigation.deconnexion")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <nav aria-label={t("navigation.espaces")} className="fixed inset-x-0 bottom-0 z-40 bg-sidebar px-1 pb-[max(8px,env(safe-area-inset-bottom))] pt-1.5 text-[color:var(--menu-texte)]">
        <ul className="grid grid-cols-5">
          {entreesBarre(ESPACES, true, true).map((e) => {
            const Icone = ICONES[e.id] ?? Sun, courant = e.id === actif;
            const href = hrefEspace(ESPACES.find((x) => x.id === e.id)!, activeProjectId, user?.role === "owner");
            return (
              <li key={e.id}>
                <Link href={href} aria-current={courant ? "page" : undefined} onClick={() => { if (href === "/" || href === "/projects") setActiveProjectId(null); }}
                  className={cn("flex min-h-[52px] flex-col items-center justify-center gap-[3px] rounded-xl text-[12px]", FOCUS, courant && "bg-primary font-semibold text-white")}>
                  <Icone className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />{t(e.cle)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
