// Une ligne du tableau : le but, ce que ça donne, ce qui est fait, et le geste qui aide.
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import type { LigneProjet as Ligne } from "@shared/strategie/vue";
import type { JourISO } from "@shared/strategie/types";
import { JOURS_SANS_NOUVELLES } from "@shared/strategie/etat";
import { BOUTON, BOUTON_FORT, GRIS, LIEN } from "@/components/strategies/formes";
import { EtatProjet } from "@/components/strategies/EtatProjet";
import { Jauge } from "@/components/strategies/Jauge";
import { lienGeste } from "@/lib/strategies";
import { useReplacer } from "@/lib/strategies-gestes";
import { avantLe, phraseEtat, signeAvant, texteResultat } from "@/lib/strategies-textes";
import MenuProjet, { type GesteProjet } from "./MenuProjet";

export const COLONNES = "min-[1100px]:grid-cols-[minmax(0,1.35fr)_minmax(0,.9fr)_minmax(0,1fr)_minmax(0,1.25fr)] min-[1100px]:gap-7";
const NOM_COLONNE = `text-[14px] ${GRIS} min-[1100px]:sr-only`;

export default function LigneProjet({ ligne: p, aujourdhui, premiere, onMenu }: {
  ligne: Ligne; aujourdhui: JourISO;
  /** La première qui a besoin de la personne : elle seule porte le bouton plein. */
  premiere: boolean;
  onMenu: (g: GesteProjet, p: Ligne) => void;
}) {
  const { t, i18n } = useTranslation();
  const l = i18n.language;
  const { etat, phrase, resultat: r, miseEnPlace: m } = p;
  // Rien ne bouge et rien n'est visé : la pause est la proposition utile.
  const aLArret = phrase?.cle === "a_poser_sans_but" && (p.joursSansNouvelles ?? 0) >= JOURS_SANS_NOUVELLES && !!p.dernierMouvement;
  const affiche = aLArret ? { code: "sans_nouvelles" as const, besoin: true, geste: null, jours: p.joursSansNouvelles! } : etat;
  const texte = !phrase ? "" : phraseEtat(t, l, aujourdhui, aLArret ? { cle: "sans_nouvelles", valeurs: { n: p.joursSansNouvelles!, depuis: p.dernierMouvement! } } : phrase);
  const bouton = premiere ? BOUTON_FORT : BOUTON;
  const chiffres = !!p.strategieId && !!m;
  const replacer = useReplacer(aujourdhui);

  return (
    <li className={`relative grid grid-cols-2 items-start gap-x-6 gap-y-4 rounded-carte border border-[color:var(--trait-tableau)] bg-card px-[18px] py-5 md:rounded-none md:border-x-0 md:border-b-0 md:px-6 md:first:border-t-0 ${COLONNES}`}>
      <div className="col-span-2 min-w-0 pr-11 min-[1100px]:col-span-1 min-[1100px]:pr-0">
        <h2 className="text-[18px] font-semibold leading-snug">
          <Link href={lienGeste(p.id)} className="relative rounded-sm underline decoration-transparent before:absolute before:-inset-x-1 before:-inset-y-[13px] before:content-[''] underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">{p.nom}</Link>
        </h2>
        {(p.but || !p.indisponible) && <p className={`mt-0.5 [overflow-wrap:anywhere] ${GRIS}`}>{p.but ?? t("strategies.projets.sansStrategie")}</p>}
        {p.echeance && <p className={`text-[14px] ${GRIS}`}>{avantLe(t, l, aujourdhui, p.echeance)}</p>}
      </div>

      {p.indisponible || !etat ? (
        <p className="col-span-2 min-[1100px]:col-span-3">{t("strategies.projets.illisible")}</p>
      ) : (
        <>
          {chiffres ? (
            <>
              <div className="min-w-0">
                <p className={NOM_COLONNE}>{t("strategies.projets.colonnes.resultat")}</p>
                <p className="text-[16px] font-semibold sm:text-[17px]">{r ? texteResultat(t, l, r, aujourdhui) : t("strategies.chiffre.pasEncore")}</p>
                {r && r.valeur !== null && r.cible !== null && <Jauge part={r.part} />}
                {p.avant && <p className={`text-[14px] ${GRIS}`}>{signeAvant(t, l, p.avant)}</p>}
              </div>
              <div className="min-w-0">
                <p className={NOM_COLONNE}>{t("strategies.projets.colonnes.miseEnPlace")}</p>
                <p className="text-[16px] font-semibold sm:text-[17px]">{t("strategies.chiffre.taches", { count: m!.faites, total: m!.total })}</p>
                <Jauge part={m!.total ? m!.faites / m!.total : 0} repere={m!.total ? m!.prevues / m!.total : undefined} />
                <p className={`text-[14px] ${GRIS}`}>{t("strategies.chiffre.prevues", { count: m!.prevues })}</p>
              </div>
            </>
          ) : (
            <p className="col-span-2">{texte}</p>
          )}
          <div className="col-span-2 flex min-w-0 flex-col items-start gap-1 min-[1100px]:col-span-1 min-[1100px]:pr-10">
            {affiche && <EtatProjet etat={affiche} />}
            {chiffres && <p className="[overflow-wrap:anywhere]">{texte}</p>}
            {aLArret ? (
              <>
                <button type="button" className={`mt-2 ${bouton}`} onClick={() => onMenu("pause", p)}>{t("strategies.projets.menu.pause")}</button>
                <Link href={lienGeste(p.id, "poser")} className={LIEN}>{t("strategies.projets.poserPlusTard")}</Link>
              </>
            ) : etat.besoin && etat.geste === "replacer" && p.strategieId ? (
              <button type="button" className={`mt-2 ${bouton}`} disabled={replacer.isPending} onClick={() => replacer.mutate(p.strategieId!)}>{t("strategies.gestes.replacer", { count: p.aReplacer })}</button>
            ) : etat.besoin && etat.geste ? (
              <Link href={lienGeste(p.id, etat.geste)} className={`mt-2 ${bouton}`}>{t(`strategies.gestes.${etat.geste}`, { count: p.aReplacer })}</Link>
            ) : null}
          </div>
        </>
      )}
      <div className="absolute right-2 top-3 min-[1100px]:right-3 min-[1100px]:top-4"><MenuProjet projet={p} onGeste={(g) => onMenu(g, p)} /></div>
    </li>
  );
}
