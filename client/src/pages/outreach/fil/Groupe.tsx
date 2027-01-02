// Les briques des listes : un groupe (titre, phrase, gestes), et une ligne par personne.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import type { PersonneFil } from "@shared/fil-prospection";
import { BOUTON_FORT, CARTE, GRIS } from "@/components/strategies/formes";
import { cn } from "@/lib/utils";
import { ligne } from "./fil-affichage";

export const qui = (p: { poste: string | null; entreprise: string | null }) => [p.poste, p.entreprise].filter(Boolean).join(" · ");
export const LIGNE = "border-t border-border py-3";

export function Groupe({ titre, texte, gestes, children }: { titre: ReactNode; texte?: ReactNode; gestes?: ReactNode; children?: ReactNode }) {
  return (
    <section className={cn(CARTE, "mb-5 px-5 pb-3 pt-5 sm:px-6")}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <div className="min-w-0 flex-[1_1_260px]">
          <h2 className="text-[20px] font-semibold leading-snug text-foreground">{titre}</h2>
          {texte && <div className={cn("mt-1 max-w-[70ch]", GRIS)}>{texte}</div>}
        </div>
        {gestes && <div className="flex flex-wrap items-center gap-2.5">{gestes}</div>}
      </div>
      {children}
    </section>
  );
}

export const Chargement = () => {
  const { t } = useTranslation();
  return (
    <div role="status" className={cn(CARTE, "mt-3 divide-y divide-border")}>
      <span className="sr-only">{t("common.loading")}</span>
      {[0, 1, 2].map((i) => <div key={i} className="h-[92px] animate-pulse bg-muted/50 motion-reduce:animate-none" />)}
    </div>
  );
};
export const EchecLecture = ({ occupe, onReessayer }: { occupe: boolean; onReessayer: () => void }) => {
  const { t } = useTranslation();
  return (
    <div role="alert" className={cn(CARTE, "mt-3 flex flex-wrap items-center justify-between gap-4 p-6")}>
      <p>{t("prospectionFil.campagne.echec")}</p>
      <button type="button" className={BOUTON_FORT} disabled={occupe} onClick={onReessayer}>{t("prospectionFil.campagne.reessayer")}</button>
    </div>
  );
};

export function Personne({ p, onOuvrir, geste }: { p: PersonneFil; onOuvrir: (id: number) => void; geste?: ReactNode }) {
  const { t, i18n } = useTranslation();
  return (
    <li className={cn(LIGNE, "flex items-center gap-4")}>
      <button type="button" onClick={() => onOuvrir(p.id)}
        className="group grid min-h-[44px] min-w-0 flex-1 grid-cols-[minmax(0,1fr)_20px] items-center gap-x-4 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_20px]">
        <span className="min-w-0">
          <span className="block font-semibold text-foreground group-hover:underline group-hover:underline-offset-4">{p.nom}</span>{" "}
          <span className={cn("block text-[14.5px]", GRIS)}>{qui(p)}</span>
        </span>{" "}
        <span className="col-start-1 row-start-2 min-w-0 break-words text-foreground sm:col-start-2 sm:row-start-1">{ligne(t, i18n.language, p)}</span>
        <ChevronRight aria-hidden="true" className={cn("col-start-2 row-span-2 row-start-1 h-5 w-5 sm:col-start-3 sm:row-span-1", GRIS)} />
      </button>
      {geste}
    </li>
  );
}
