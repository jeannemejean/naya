// Ce que les écrans du week-end partagent : le titre qui reçoit le focus, les boutons, le jour et l'heure.
import type { ReactNode } from "react";
import type { TFunction } from "i18next";
import type { Weekend } from "@shared/weekend";
import { BOUTON, BOUTON_FORT, CHAMP, LIEN } from "@/components/strategies/formes";
import { cn } from "@/lib/utils";
import { quandDit, type Issue, type Moment, type VueWeekend } from "@/lib/weekend";

// La carte est déjà bleu poudre : au survol, les boutons s'éclaircissent au lieu de s'y fondre.
export const BTN = cn(BOUTON, "text-[16px] hover:border-primary hover:bg-white max-sm:w-full");
export const BTN_FORT = cn(BOUTON_FORT, "text-[16px] max-sm:w-full");
export const LIEN_W = cn(LIEN, "text-[16px] text-[color:var(--salvia-texte)] disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-[44px]");
export const CHAMP_W = cn(CHAMP, "mt-1.5 font-normal");
export const GESTES = "flex flex-wrap items-center gap-x-4 gap-y-2.5";
export const TEXTE_LIBRE = "whitespace-pre-line [overflow-wrap:anywhere]";

/** Le titre de l'écran : `data-titre` reçoit le focus à chaque changement (voir CarteWeekend). */
export function Titre({ children }: { children: ReactNode }) {
  return (
    <h2 data-titre tabIndex={-1} className="rounded-sm text-[21px] font-semibold leading-[1.35] text-foreground [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-accent">
      {children}
    </h2>
  );
}

/** Le nom du moment choisi, avec ses mots à elle. */
export function titreDuChoix(t: TFunction, w: Weekend): string {
  const { idee, quoi, qui } = w.detail;
  if (w.choix === "cuisiner") return idee?.titre || t("weekend.titres.cuisiner");
  if (w.choix === "monde") return qui ? t("weekend.titres.voir", { qui }) : t("weekend.titres.monde");
  return quoi || t(w.choix === "bouger" ? "weekend.titres.bouger" : "weekend.titres.autre");
}

/** `titre` est posé après les autres valeurs : ses mots à elle, même « {{jour}} », ne sont jamais relus comme un modèle. */
export const phraseAvec = (t: TFunction, cle: string, titre: string, valeurs: Record<string, string>) =>
  t(cle, { ...valeurs, titre: "\u0001" }).split("\u0001").join(titre);

/** Le jour et l'heure tels que le serveur les donne (heure de Paris). */
export const momentDe = (w: Weekend): Moment => ({ jour: w.jour ?? w.samedi, heure: w.heure ?? "" });
export const valeursQuand = (langue: string | undefined, m: Moment) => quandDit(langue, m);

export interface Decision { choix: "cuisiner" | "monde" | "bouger" | "autre"; jour: string; heure: string; quoi?: string; qui?: string; idee?: { titre: string; dureeMin: number; pourquoi: string } }
export interface PropsChoix {
  vue: VueWeekend; occupe: boolean;
  onDecider: (d: Decision) => Promise<Issue | null>;
  onRetour: () => void;
}
