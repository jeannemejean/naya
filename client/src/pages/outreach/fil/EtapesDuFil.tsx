// Le fil : quatre étapes, leur nombre, et celle qu'on regarde. Les mêmes mots partout dans Naya.
import { useRef, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { ETAPES_FIL, type ComptesFil, type EtapeFil } from "@shared/fil-prospection";
import { CARTE, GRIS } from "@/components/strategies/formes";
import { cn } from "@/lib/utils";

export const COMPTES_VIDES: ComptesFil = { prepare: 0, a_toi: 0, en_route: 0, termine: 0, reponse: 0, linkedin: 0, relire: 0, trier: 0 };

export default function EtapesDuFil({ comptes, choisie, onChoisir }: { comptes: ComptesFil; choisie: EtapeFil; onChoisir: (e: EtapeFil) => void }) {
  const { t } = useTranslation();
  const rangee = useRef<HTMLDivElement>(null);
  const auClavier = (ev: KeyboardEvent) => {
    const pas = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
    if (!pas) return;
    ev.preventDefault();
    const suivante = ETAPES_FIL[(ETAPES_FIL.indexOf(choisie) + pas + ETAPES_FIL.length) % ETAPES_FIL.length];
    onChoisir(suivante);
    rangee.current?.querySelector<HTMLButtonElement>(`[data-etape="${suivante}"]`)?.focus();
  };
  return (
    <div ref={rangee} role="tablist" aria-label={t("prospectionFil.etapes.nom")} onKeyDown={auClavier}
      className={cn(CARTE, "relative mb-6 grid grid-cols-4 px-1 pb-3 pt-5 sm:px-2.5")}>
      <span aria-hidden="true" className="absolute left-[12.5%] right-[12.5%] top-[42px] h-0.5 bg-border" />
      {ETAPES_FIL.map((e) => {
        const active = e === choisie, attend = e === "a_toi" && comptes.a_toi > 0;
        return (
          <button key={e} type="button" role="tab" id={`etape-${e}`} data-etape={e} aria-selected={active} aria-controls="etape-contenu" tabIndex={active ? 0 : -1}
            onClick={() => onChoisir(e)}
            className="group relative flex flex-col items-center rounded-champ px-1 pb-2.5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-1.5">
            <span className={cn("mb-2 grid h-[46px] min-w-[46px] place-items-center rounded-full border-2 px-2.5 text-[18px] font-semibold tabular-nums",
              active ? (attend ? "border-primary bg-primary text-primary-foreground" : "border-foreground bg-foreground text-background")
                : attend ? "border-primary bg-card text-primary" : "border-[var(--contour)] bg-card text-foreground")}>{comptes[e]}</span>{" "}
            <span className={cn("text-[15px] font-semibold text-foreground sm:text-[17px]", active ? "underline decoration-2 underline-offset-[6px]" : "group-hover:underline group-hover:underline-offset-[6px]")}>
              {t(`prospectionFil.etapes.${e}.nom`)}
            </span>
            <span className={cn("mt-1.5 hidden text-[14px] leading-snug sm:block", GRIS)}>{t(`prospectionFil.etapes.${e}.aide`)}</span>
          </button>
        );
      })}
    </div>
  );
}
