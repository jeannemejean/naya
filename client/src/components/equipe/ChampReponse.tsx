// Un champ, un bouton : répondre à Naya en une phrase. Entrée envoie, Maj+Entrée va à la ligne.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { REPONSE_MAX, type SaisieInformation } from "@shared/equipe";

export function ChampReponse({ question, saisie = "texte", enCours, onEnvoyer, secondaire, autoFocus }: {
  question: string; saisie?: SaisieInformation; enCours: boolean; onEnvoyer: (texte: string) => void;
  secondaire?: { libelle: string; onClick: () => void }; autoFocus?: boolean;
}) {
  const { t } = useTranslation();
  const [texte, setTexte] = useState("");
  const pret = texte.trim().length > 0 && !enCours;
  const envoyer = () => { if (pret) onEnvoyer(texte.trim()); };
  const commun = {
    value: texte, "aria-label": question, autoFocus, maxLength: REPONSE_MAX,
    onChange: (e: { target: { value: string } }) => setTexte(e.target.value),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); envoyer(); } },
    // 16 px au téléphone : en dessous, iOS zoome dans la page au premier toucher.
    className: "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-[16px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert,#2D4683)] sm:text-[15px]",
  };
  return (
    <div>
      {saisie === "texte"
        ? <textarea {...commun} rows={3} placeholder={t("equipe.placeholder")} />
        : <input {...commun} type={saisie === "date" ? "date" : "text"} inputMode={saisie === "nombre" ? "decimal" : undefined} />}
      <div className="mt-2 flex items-center justify-end gap-2">
        {secondaire && (
          <button type="button" onClick={secondaire.onClick} disabled={enCours}
            className="min-h-[36px] rounded-full px-3 text-[13px] text-muted-foreground hover:text-foreground">
            {secondaire.libelle}
          </button>
        )}
        <button type="button" onClick={envoyer} disabled={!pret}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[var(--v2-vert,#2D4683)] px-4 text-[13px] text-white hover:opacity-90 disabled:opacity-40">
          {enCours && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}{t("equipe.envoyer")}
        </button>
      </div>
    </div>
  );
}
