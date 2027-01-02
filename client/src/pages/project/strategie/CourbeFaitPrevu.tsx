// Fait contre prévu, semaine par semaine. Le dessin a sa table, pour qui ne le voit pas.
import { useTranslation } from "react-i18next";
import type { MiseEnPlace } from "@shared/strategie/mise-en-place";
import type { JourISO } from "@shared/strategie/types";
import { jourLong } from "@/lib/strategies-textes";
import { courbe, HAUTEUR, LARGEUR } from "./courbe";

export default function CourbeFaitPrevu({ m, aujourdhui, echeance }: { m: MiseEnPlace; aujourdhui: JourISO; echeance: JourISO }) {
  const { t, i18n } = useTranslation();
  const c = courbe(m);
  if (!c) return null;
  const jour = (j: JourISO) => jourLong(i18n.language, aujourdhui, j);
  const { x, yFait, yPrevu, part } = c.ici;
  return (
    <figure className="mt-3">
      <svg viewBox={`0 0 ${LARGEUR} ${HAUTEUR}`} className="block h-auto w-full" role="img"
        aria-label={t("strategies.suivre.courbe.titre", { jour: jour(aujourdhui), faites: m.faites, prevues: m.prevues })}>
        <path d={`M8 113H462`} stroke="var(--contour)" />
        <path d={c.prevu} fill="none" stroke="var(--trait-prevu)" strokeWidth="2" strokeDasharray="5 5" />
        <path d={c.fait} fill="none" stroke="var(--primary)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        {yFait > yPrevu && <circle cx={x} cy={yPrevu} r="4" fill="var(--papier)" stroke="var(--trait-prevu)" strokeWidth="2" />}
        <circle cx={x} cy={yFait} r="5.5" fill="var(--primary)" />
      </svg>
      <div aria-hidden="true" className="relative mt-1 h-5 text-[13px] text-muted-foreground">
        <span className="absolute left-0">{jour(m.semaines[0].lundi)}</span>
        {part > 0.3 && part < 0.7 && <span className="absolute -translate-x-1/2" style={{ left: `${(x / LARGEUR) * 100}%` }}>{jour(aujourdhui)}</span>}
        <span className="absolute right-0">{jour(echeance)}</span>
      </div>
      <figcaption aria-hidden="true" className="mt-1 flex gap-5 text-[14px] text-muted-foreground">
        <span className="inline-flex items-center gap-2"><i className="h-[3px] w-5 rounded bg-primary" />{t("strategies.suivre.courbe.fait")}</span>
        <span className="inline-flex items-center gap-2"><i className="w-5 border-t-2 border-dashed border-[color:var(--trait-prevu)]" />{t("strategies.suivre.courbe.prevu")}</span>
      </figcaption>
      <table className="sr-only">
        <caption>{t("strategies.suivre.courbe.table")}</caption>
        <thead><tr><th scope="col">{t("strategies.suivre.courbe.semaine")}</th><th scope="col">{t("strategies.suivre.courbe.fait")}</th><th scope="col">{t("strategies.suivre.courbe.prevu")}</th></tr></thead>
        <tbody>
          {m.semaines.map((s) => <tr key={s.lundi}><th scope="row">{t("strategies.suivre.courbe.du", { jour: jour(s.lundi) })}</th><td>{s.faites}</td><td>{s.prevues}</td></tr>)}
          {m.aVenir.map((s) => <tr key={s.lundi}><th scope="row">{t("strategies.suivre.courbe.du", { jour: jour(s.lundi) })}</th><td /><td>{s.prevues}</td></tr>)}
        </tbody>
      </table>
    </figure>
  );
}
