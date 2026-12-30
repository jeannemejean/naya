// « On sort Encore Merci de ta semaine ? » : posée une fois le choix gardé, avec la liste sous les yeux.
// Elle ne retient rien : « Plus tard » ou une panne laissent le week-end tel qu'il est.
import { useTranslation } from "react-i18next";
import { heureAffichee } from "@/lib/strategies-textes";
import { jourDit, type EtatProjet } from "@/lib/weekend";
import { BTN, BTN_FORT, GESTES, LIEN_W, phraseAvec, Titre } from "./commun";

const JOURS: Record<string, string> = { mon: "2024-01-01", tue: "2024-01-02", wed: "2024-01-03", thu: "2024-01-04", fri: "2024-01-05", sat: "2024-01-06", sun: "2024-01-07" };
const MONTREES = 6;

/** Ce que Naya arrêterait et rangerait, en entier : les premières lignes, puis les autres à la demande. */
export function ListeRangement({ etat, className = "" }: { etat: EtatProjet; className?: string }) {
  const { t, i18n } = useTranslation();
  const jours = (codes: string) => new Intl.ListFormat(i18n.language?.startsWith("en") ? "en-GB" : "fr-FR", { type: "conjunction" })
    .format(codes.split(",").map((c) => c.trim().toLowerCase()).filter((c) => JOURS[c]).map((c) => jourDit(i18n.language, JOURS[c])));
  const { taches, rituels } = etat;
  if (taches.length + rituels.length === 0) return null;
  const reste = taches.slice(MONTREES);
  const ligne = (x: { id: number; titre: string }) => <li key={x.id} className="[overflow-wrap:anywhere]">{x.titre}</li>;
  return (
    <div className={`space-y-3 ${className}`}>
      {rituels.length > 0 && (
        <div>
          <p className="font-semibold">{t("weekend.projet.rituels", { count: rituels.length })}</p>
          <ul>{rituels.map((r) => ligne({ id: r.id, titre: phraseAvec(t, "weekend.projet.rituel", r.titre, { jours: jours(r.jours), heure: heureAffichee(i18n.language, r.heure) }) }))}</ul>
        </div>
      )}
      {taches.length > 0 && (
        <div>
          <p className="font-semibold">{t("weekend.projet.taches", { count: taches.length })}</p>
          <ul>{taches.slice(0, MONTREES).map(ligne)}</ul>
          {reste.length > 0 && (
            <details>
              <summary className={LIEN_W}>{t("weekend.projet.voirReste", { n: reste.length })}</summary>
              <ul>{reste.map(ligne)}</ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

export function PropositionProjet({ etat, nom, occupe, rate, onRepondre, onPlusTard }: {
  etat: EtatProjet; nom: string | null; occupe: boolean; rate: boolean; onRepondre: (oui: boolean) => void; onPlusTard: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div>
        <Titre>{nom ? t("weekend.projet.titre", { projet: nom }) : t("weekend.projet.titreSans")}</Titre>
        <p>{t("weekend.projet.aide")}</p>
      </div>
      <ListeRangement etat={etat} className="rounded-champ bg-card px-4 py-3.5" />
      <p>{t("weekend.projet.change")}</p>
      <p>{t("weekend.projet.rassure")}</p>
      {rate && <p role="alert">{t("weekend.projet.rate")}</p>}
      <div className={GESTES}>
        <button type="button" className={BTN_FORT} disabled={occupe} onClick={() => onRepondre(true)}>{t("weekend.projet.oui")}</button>
        <button type="button" className={BTN} disabled={occupe} onClick={() => onRepondre(false)}>{t("weekend.projet.non")}</button>
        <button type="button" className={LIEN_W} disabled={occupe} onClick={onPlusTard}>{t("weekend.projet.plusTard")}</button>
      </div>
    </>
  );
}
