// Ce que Naya a préparé : le message à copier, le premier geste, l'agenda. Jamais un bloc vide : tant
// qu'elle écrit, on le dit ; si rien n'est venu, un texte d'ici prend la place.
import { useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Weekend } from "@shared/weekend";
import { messageDuMoment } from "@shared/weekend-message";
import { cn } from "@/lib/utils";
import { AGENDA, verifierAgenda } from "@/lib/weekend";
import { BTN, LIEN_W, TEXTE_LIBRE } from "./commun";

export function MessageACopier({ w, aujourdhui }: { w: Weekend; aujourdhui: string }) {
  const { t, i18n } = useTranslation();
  // Le texte copié, pas seulement « copié » : si le message change, la phrase ne vaut plus.
  const [essai, setEssai] = useState<{ texte: string; issue: "copie" | "rate" } | null>(null);
  if (w.detail.preparation === "en_cours") return <p role="status" className="rounded-champ bg-card px-4 py-3">{t("weekend.message.enCours")}</p>;
  const message = messageDuMoment(w, aujourdhui, i18n.language?.startsWith("en") ? "en" : "fr");
  const issue = essai?.texte === message ? essai.issue : null;
  const copier = async () => {
    try { await navigator.clipboard.writeText(message); setEssai({ texte: message, issue: "copie" }); } catch { setEssai({ texte: message, issue: "rate" }); }
  };
  return (
    <div className="rounded-champ bg-card px-4 py-3">
      <p className={cn(TEXTE_LIBRE, "select-text")}>{message}</p>
      <div className="flex flex-wrap items-center gap-x-4">
        <button type="button" className={LIEN_W} onClick={() => void copier()}>{t("weekend.message.copier")}</button>
        <p role="status">{issue ? t(`weekend.message.${issue}`) : ""}</p>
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

/**
 * Le vrai lien, vérifié avant d'être suivi : une erreur se dit ici au lieu de remplacer Naya par une page
 * illisible. Le fichier vient de son adresse, pas d'une copie : c'est elle que l'iPhone sait ouvrir dans l'agenda.
 */
export function LienAgenda({ className = BTN }: { className?: string }) {
  const { t } = useTranslation();
  const [etat, setEtat] = useState<"verifie" | "rate" | null>(null);
  const ouvrir = async (e: MouseEvent) => {
    e.preventDefault();
    if (etat === "verifie") return;
    setEtat("verifie");
    const la = await verifierAgenda();
    setEtat(la ? null : "rate");
    if (la) window.location.assign(AGENDA);
  };
  return (
    <>
      <a href={AGENDA} className={className} aria-disabled={etat === "verifie" || undefined} onClick={(e) => void ouvrir(e)}>{t("weekend.decide.agenda")}</a>
      {etat === "rate" && <p role="alert" className="basis-full">{t("weekend.avis.panne")}</p>}
    </>
  );
}
