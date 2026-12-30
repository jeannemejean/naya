// Le jour et l'heure, puis « C'est décidé » : le bas commun des quatre choix. L'heure choisie n'est
// jamais déplacée en silence : si elle ne va pas, la ligne le dit et propose ; elle tranche.
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { heureAffichee, majuscule } from "@/lib/strategies-textes";
import { jourDit, type Moment } from "@/lib/weekend";
import { BTN, BTN_FORT, CHAMP_W, GESTES, LIEN_W, type Decision, type PropsChoix } from "./commun";

type Refuse = { erreur: "prise" | "passee"; proposition: Moment | null };

export function FormulaireChoix({ vue, occupe, onDecider, onRetour, heureDefaut, preparer, bloque = false, children }: PropsChoix & {
  heureDefaut: string;
  /** Ce qu'elle a choisi, ou la phrase qui dit ce qui manque. */
  preparer: () => Omit<Decision, "jour" | "heure"> | string;
  bloque?: boolean; children: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [jourChoisi, setJour] = useState(vue.joursLibres[0] ?? "");
  const [heure, setHeure] = useState(heureDefaut);
  const [refuse, setRefuse] = useState<Refuse | null>(null);
  const [manque, setManque] = useState<string | null>(null);
  const ligne = useRef<HTMLDivElement>(null);
  // Un jour qui n'est plus libre (vacances posées entre-temps) ne reste pas choisi.
  const jour = vue.joursLibres.includes(jourChoisi) ? jourChoisi : vue.joursLibres[0] ?? "";

  const dire = () => setTimeout(() => ligne.current?.focus(), 0);
  const decider = async (m: Moment) => {
    const choisi = preparer();
    setRefuse(null);
    const absent = typeof choisi === "string" ? choisi : !m.jour || !m.heure ? t("weekend.form.manqueHeure") : null;
    setManque(absent);
    if (absent || typeof choisi === "string") return void dire();
    const r = await onDecider({ ...choisi, ...m });
    if (r?.erreur === "prise" || r?.erreur === "passee") { setRefuse({ erreur: r.erreur, proposition: r.proposition }); dire(); }
  };
  const envoyer = (e: FormEvent) => { e.preventDefault(); if (!occupe && !bloque) void decider({ jour, heure }); };
  const accepter = (m: Moment) => { setJour(m.jour); setHeure(m.heure); void decider(m); };

  return (
    <form noValidate onSubmit={envoyer} className="space-y-4">
      {children}
      <div className="grid gap-3 sm:grid-cols-2">
        <label htmlFor={`${id}-j`} className="block font-semibold">{t("weekend.form.jour")}
          <select id={`${id}-j`} value={jour} onChange={(e) => { setJour(e.target.value); setRefuse(null); }} className={CHAMP_W}>
            {vue.joursLibres.map((j) => <option key={j} value={j}>{majuscule(jourDit(i18n.language, j))}</option>)}
          </select>
        </label>
        <label htmlFor={`${id}-h`} className="block font-semibold">{t("weekend.form.heure")}
          <input id={`${id}-h`} type="time" value={heure} onChange={(e) => { setHeure(e.target.value); setRefuse(null); }} className={CHAMP_W} />
        </label>
      </div>
      {(refuse || manque) && (
        <div ref={ligne} tabIndex={-1} role="alert" className="space-y-2.5 rounded-champ bg-card px-4 py-3 focus:outline-none">
          {manque ? <p>{manque}</p> : refuse && (
            <>
              <p>{t(`weekend.form.${refuse.erreur}`)}{refuse.proposition ? "" : ` ${t("weekend.form.autreHeure")}`}</p>
              {refuse.proposition && (
                <button type="button" className={BTN} disabled={occupe} onClick={() => accepter(refuse.proposition!)}>
                  {t("weekend.form.mettre", { heure: heureAffichee(i18n.language, refuse.proposition.heure) })}
                </button>
              )}
            </>
          )}
        </div>
      )}
      <div className={GESTES}>
        <button type="submit" className={BTN_FORT} disabled={occupe || bloque}>{t(occupe ? "weekend.unInstant" : "weekend.form.decider")}</button>
        <button type="button" className={LIEN_W} disabled={occupe} onClick={onRetour}>{t("weekend.form.retour")}</button>
      </div>
    </form>
  );
}
