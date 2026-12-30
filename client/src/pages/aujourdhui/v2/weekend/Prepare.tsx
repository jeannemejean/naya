// Ce que Naya a préparé : le message à copier, le premier geste, l'agenda. Jamais un bloc vide : tant
// qu'elle écrit, on le dit ; si rien n'est venu, un texte d'ici prend la place.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Weekend } from "@shared/weekend";
import { cn } from "@/lib/utils";
import { BTN, LIEN_W, momentDe, TEXTE_LIBRE, valeursQuand } from "./commun";

export function MessageACopier({ w }: { w: Weekend }) {
  const { t, i18n } = useTranslation();
  const [etat, setEtat] = useState<"copie" | "rate" | null>(null);
  if (w.detail.preparation === "en_cours") return <p role="status" className="rounded-champ bg-card px-4 py-3">{t("weekend.message.enCours")}</p>;
  const message = w.detail.message?.trim() || t("weekend.message.secours", valeursQuand(i18n.language, momentDe(w)));
  const copier = async () => {
    try { await navigator.clipboard.writeText(message); setEtat("copie"); } catch { setEtat("rate"); }
  };
  return (
    <div className="rounded-champ bg-card px-4 py-3">
      <p className={cn(TEXTE_LIBRE, "select-text")}>{message}</p>
      <div className="flex flex-wrap items-center gap-x-4">
        <button type="button" className={LIEN_W} onClick={() => void copier()}>{t("weekend.message.copier")}</button>
        <p role="status">{etat ? t(`weekend.message.${etat}`) : ""}</p>
      </div>
    </div>
  );
}

export function PremierGeste({ w }: { w: Weekend }) {
  const { t } = useTranslation();
  if (!w.choix || w.choix === "rien") return null;
  if (w.choix === "monde") return <p>{t("weekend.geste.monde")}</p>;
  if (w.choix === "autre" && w.detail.preparation === "en_cours") return <p role="status">{t("weekend.geste.enCours")}</p>;
  const ecrit = w.detail.premierGeste?.trim();
  // Sans IA, le geste écrit est sa propre phrase, déjà dans le titre.
  const geste = ecrit && ecrit !== w.detail.quoi?.trim() ? ecrit : t(`weekend.geste.${w.choix}`);
  return <p className={TEXTE_LIBRE}><b className="font-semibold">{t("weekend.geste.premier")}</b><br />{geste}</p>;
}

/** Un simple lien : la session voyage avec lui, comme pour les fichiers des livrables. */
export function LienAgenda({ className = BTN }: { className?: string }) {
  const { t } = useTranslation();
  return <a href="/api/weekend/agenda.ics" className={className}>{t("weekend.decide.agenda")}</a>;
}
