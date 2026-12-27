// Étape 2 : une seule façon d'y arriver, et le temps que la personne y mettra. Son idée à elle s'écrit
// sans attendre celles de Naya.
import { useTranslation } from "react-i18next";
import { faconChoisie } from "@shared/strategie/brouillon";
import type { Brouillon, Facon } from "@shared/strategie/types";
import { ChoixHeures } from "@/components/strategies/ChoixHeures";
import { BOUTON, BOUTON_FORT, CHAMP, CHOIX, CONSEIL, GRIS, LIEN, RADIO } from "@/components/strategies/formes";
import { complementFacon, nb } from "@/lib/strategies-textes";
import type { CodePose } from "./poser-logique";

type Props = {
  b: Brouillon; facons: Facon[]; libres: number | null; attente: boolean; echec: string | null; probleme: CodePose | null;
  reessayer: () => void; changer: (c: Partial<Brouillon>, toutDeSuite?: boolean) => void; retour: () => void; suivant: () => void;
};
export default function PoserFacon({ b, facons, libres, attente, echec, probleme, reessayer, changer, retour, suivant }: Props) {
  const { t, i18n } = useTranslation();
  const l = i18n.language;
  const trop = libres !== null && b.heures !== null && b.heures > libres ? b.heures - libres : 0;
  // Une autre façon a un autre plan : ce qui avait été retiré du premier n'a plus de sens.
  const choisir = (choix: Brouillon["choix"]) => changer({ choix, retirees: [] }, true);
  return (
    <form className="space-y-7" noValidate onSubmit={(e) => { e.preventDefault(); suivant(); }}>
      <fieldset aria-describedby={probleme ? "erreur-pose" : undefined}>
        <legend id="poser-facon" tabIndex={-1} className="font-semibold focus:outline-none">{t("strategies.poser.facon.une")}</legend>
        <p className={`text-[14px] ${GRIS}`}>{t("strategies.poser.facon.aide")}</p>
        <div className="mt-3 space-y-3">
          {facons.map((f, i) => (
            <label key={`${i}-${f.titre}`} className={CHOIX}>
              <input type="radio" name="facon" className={RADIO} checked={b.choix === i} onChange={() => choisir(i)} />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <strong className="font-semibold">{f.titre}</strong>{i === 0 && <span className={CONSEIL}>{t("strategies.poser.conseille")}</span>}
                {f.complement && <span className="block">{complementFacon(f, l)}</span>}
                {f.detail && <span className={`block text-[14px] ${GRIS}`}>{f.detail}</span>}
              </span>
            </label>
          ))}
          <p role="status" className={attente ? `rounded-carte bg-accent px-4 py-3 text-foreground` : "sr-only"}>{attente ? t(facons.length ? "strategies.poser.facon.encore" : "strategies.poser.facon.attente") : ""}</p>
          {echec && !attente && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-x-4 rounded-carte bg-accent px-4 py-2">
              <p>{t(`strategies.refus.${echec}`, { defaultValue: t("strategies.refus.indisponible") })}</p>
              <button type="button" className={LIEN} onClick={reessayer}>{t("strategies.projets.reessayer")}</button>
            </div>
          )}
          <label className={CHOIX}>
            <input type="radio" name="facon" className={RADIO} checked={b.choix === "toi"} onChange={() => choisir("toi")} />
            <strong className="font-semibold">{t("strategies.poser.facon.idee")}</strong>
          </label>
          {b.choix === "toi" && (
            <label className="block font-semibold">{t("strategies.poser.facon.ideeMots")}
              <input className={`mt-1 font-normal ${CHAMP}`} maxLength={200} value={b.idee} placeholder={t("strategies.poser.facon.ideeExemple")} onChange={(e) => changer({ idee: e.target.value, retirees: [] })} />
              <span className={`mt-1 block text-[14px] font-normal ${GRIS}`}>{t("strategies.poser.facon.ideeAide")}</span>
            </label>
          )}
        </div>
        {probleme === "facon_manque" && <p id="erreur-pose" role="alert" className="mt-2 text-destructive">{t("strategies.refus.facon_manque")}</p>}
      </fieldset>
      <fieldset>
        <legend className="font-semibold">{t("strategies.poser.temps.titre")}</legend>
        {libres !== null && <p className={`text-[14px] ${GRIS}`}>{t("strategies.poser.temps.libres", { n: nb(libres, l) })}</p>}
        <ChoixHeures id="poser-heures" heures={b.heures} onHeures={(heures, toutDeSuite) => changer({ heures }, toutDeSuite)} />
        {trop > 0 && <p className="mt-2 text-destructive">{t("strategies.poser.temps.trop", { n: nb(trop, l) })}</p>}
      </fieldset>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <button type="button" className={BOUTON} onClick={retour}>{t("strategies.poser.retour")}</button>
        <button type="submit" className={BOUTON_FORT} disabled={attente && !faconChoisie(b)}>{t("strategies.poser.facon.suivant")}</button>
      </div>
    </form>
  );
}
