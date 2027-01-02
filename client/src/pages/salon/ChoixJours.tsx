// Quel jour y seras-tu ? Les jours du salon à cocher, et une date à ajouter si elle y va autrement.
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { phraseJours, plusJours, type VueSalon } from "@shared/salons";
import { BOUTON, BOUTON_FORT, CHAMP, CHOIX, GRIS } from "@/components/strategies/formes";
import { formatLocalDate } from "@/lib/dateUtils";
import { majuscule } from "@/lib/strategies-textes";

const AFFICHES = 10;
export function joursProposes(v: Pick<VueSalon, "debut" | "fin" | "jours">, aujourdhui: string): string[] {
  const l = new Set(v.jours);
  for (let j = v.debut; j <= v.fin && l.size < AFFICHES; j = plusJours(j, 1)) l.add(j);
  return Array.from(l).filter((j) => j >= aujourdhui).sort();
}

/** Un jour déjà fait reste : le décocher voudrait dire qu'elle n'y était pas. */
export const joursAEnvoyer = (jours: string[], choisis: string[], aujourdhui: string): string[] =>
  Array.from(new Set([...jours.filter((j) => j < aujourdhui), ...choisis.filter((j) => j >= aujourdhui)])).sort();

export function ChoixJours({ salon, occupe, onChoisir, onFermer }: { salon: VueSalon; occupe: boolean; onChoisir: (jours: string[]) => void; onFermer?: () => void }) {
  const { t, i18n } = useTranslation();
  const langue = i18n.language?.startsWith("en") ? "en" : "fr", aujourdhui = formatLocalDate(new Date());
  const [choisis, setChoisis] = useState(() => salon.jours.filter((j) => j >= aujourdhui));
  const [autres, setAutres] = useState<string[]>([]);
  const id = useId();
  const faits = salon.jours.filter((j) => j < aujourdhui).sort();
  const jours = Array.from(new Set([...joursProposes(salon, aujourdhui), ...autres])).sort();
  const basculer = (j: string) => setChoisis((l) => (l.includes(j) ? l.filter((x) => x !== j) : [...l, j].sort()));
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (choisis.length) onChoisir(joursAEnvoyer(salon.jours, choisis, aujourdhui)); }}>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-[18px] font-semibold">{t("salons.jours.question")}</legend>
        {faits.map((j) => (
          <label key={j} className={`${CHOIX} cursor-default items-center`}>
            <input type="checkbox" disabled checked readOnly className="h-5 w-5 shrink-0 accent-[color:var(--primary)]" />
            {t("salons.jours.fait", { jour: majuscule(phraseJours([j], langue)) })}
          </label>
        ))}
        {jours.map((j) => (
          <label key={j} className={`${CHOIX} items-center`}>
            <input type="checkbox" checked={choisis.includes(j)} onChange={() => basculer(j)} className="h-5 w-5 shrink-0 accent-[color:var(--primary)]" />
            {majuscule(phraseJours([j], langue))}
          </label>
        ))}
      </fieldset>
      <div>
        <label htmlFor={id} className={`mb-1 block text-[15px] ${GRIS}`}>{t("salons.jours.autre")}</label>
        <input id={id} type="date" min={aujourdhui} value="" className={`${CHAMP} max-w-[240px]`}
          onChange={(e) => { const j = e.target.value; if (j >= aujourdhui) { setAutres((l) => [...l, j]); setChoisis((l) => Array.from(new Set([...l, j])).sort()); } }} />
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={BOUTON_FORT} disabled={occupe || !choisis.length}>{occupe ? t("salons.enCours") : t("salons.jours.valider")}</button>
        {onFermer && <button type="button" className={BOUTON} onClick={onFermer}>{t("salons.jours.fermer")}</button>}
      </div>
    </form>
  );
}
