// Les projets actifs, sous « Projets » dans la barre : un lien chacun, et un point quand quelque chose attend.
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import type { LigneProjet } from "@shared/strategie/vue";
import { useProject } from "@/lib/project-context";
import { useTableau } from "@/lib/strategies";
import { cn } from "@/lib/utils";

export const MAX_MENU = 7;
type Choisi = Pick<LigneProjet, "id" | "nom" | "principal" | "etat">;

/** Le principal, puis l'ordre de création : la liste ne se réordonne pas quand un état change. */
export function choisirProjets<P extends Choisi>(projets: P[], ouvert: number | null): { montres: P[]; reste: boolean } {
  const tries = [...projets].sort((a, b) => Number(b.principal) - Number(a.principal) || a.id - b.id);
  const montres = tries.slice(0, MAX_MENU), courant = tries.find((p) => p.id === ouvert);
  if (courant && !montres.includes(courant)) montres[MAX_MENU - 1] = courant;
  return { montres, reste: tries.length > MAX_MENU };
}

export default function ProjetsDuMenu() {
  const { t } = useTranslation();
  const [chemin] = useLocation();
  const { setActiveProjectId } = useProject();
  const { data } = useTableau();
  if (!data?.projets.length) return null;
  const ouvert = Number(/^\/projects\/(\d+)$/.exec(chemin)?.[1]) || null;
  const { montres, reste } = choisirProjets(data.projets, ouvert);
  const SOUS = "flex min-h-[36px] w-full items-center justify-between gap-2 rounded-xl py-1.5 pl-[42px] pr-3 text-[14px] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-rose)]";
  return (
    <ul className="mt-1 space-y-0.5">
      {montres.map((p) => {
        const courant = p.id === ouvert;
        return (
          <li key={p.id}>
            <Link href={`/projects/${p.id}`} aria-current={courant ? "page" : undefined} onClick={() => setActiveProjectId(p.id)}
              className={cn(SOUS, courant ? "bg-[var(--menu-actif)] font-semibold text-[color:var(--menu-actif-texte)]" : "text-[color:var(--menu-texte)] hover:bg-[var(--menu-survol)]")}>
              <span className="truncate" title={p.nom}>{p.nom}</span>
              {p.etat?.besoin && (
                <span className="flex shrink-0 items-center">
                  <span aria-hidden="true" title={t("strategies.menu.attend")} className="h-[9px] w-[9px] rounded-full bg-[var(--menu-point)]" />
                  <span className="sr-only">{t("strategies.menu.attend")}</span>
                </span>
              )}
            </Link>
          </li>
        );
      })}
      {reste && <li><Link href="/projects" className={cn(SOUS, "text-[color:var(--menu-texte)] underline underline-offset-4 hover:bg-[var(--menu-survol)]")}>{t("strategies.menu.tous")}</Link></li>}
    </ul>
  );
}
