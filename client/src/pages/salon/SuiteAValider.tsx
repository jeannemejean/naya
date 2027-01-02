// Ce que Naya propose autour du salon : tout est coché, elle décoche ce qu'elle ne veut pas, puis valide une fois.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { nomReseau } from "@shared/formats-reseaux";
import { phraseJours, type LigneSuite, type Suite } from "@shared/salons";
import { BOUTON_FORT, CARTE, GRIS } from "@/components/strategies/formes";
import { heureAffichee, majuscule } from "@/lib/strategies-textes";

const PARTIES = ["avant", "jour", "apres"] as const;
const partieDe = (l: LigneSuite): (typeof PARTIES)[number] => (l.genre === "messages" ? "apres" : l.genre === "jour" ? "jour" : l.role === "annonce" ? "avant" : l.role);

export function Ligne({ ligne: l, nom, coche, onBasculer }: { ligne: LigneSuite; nom: string; coche: boolean; onBasculer: () => void }) {
  const { t, i18n } = useTranslation();
  const langue = i18n.language?.startsWith("en") ? "en" : "fr";
  const jour = phraseJours([l.jour], langue);
  const heure = (h: string) => t("salons.jourHeure", { jour, heure: heureAffichee(langue, h) });
  // La visite est déjà au Planning : rien à décider.
  if (l.genre === "jour" && l.visite) return (
    <li className="py-3"><p>{t("salons.suite.visite", { titre: l.visite.titre })}</p><p className={`text-[15px] ${GRIS}`}>{majuscule(l.visite.heure ? heure(l.visite.heure) : jour)}</p></li>
  );
  const titre = l.genre === "jour" ? t("salons.suite.bloquer") : l.titre;
  const detail = l.genre === "post" ? `${t(`atelierV2.formats.${l.format}`, { defaultValue: "" })} ${nomReseau(l.reseau)} · ${l.projet} · ${heure(l.heure)}`.trim() : majuscule(jour);
  // Validé avec le salon d'à côté : rien à décider non plus.
  if (l.genre === "post" && l.avec) return (
    <li className="py-3">
      <p>{t("salons.suite.avec", { salon: l.avec.salon, titre: l.titre })}</p>
      <p className={`text-[15px] ${GRIS}`}>{detail}</p>
      {l.avec.aEcrire && <p className="mt-1 text-[15px]">{t("salons.suite.avecAussi", { nom })}</p>}
    </li>
  );
  const repris = l.genre !== "jour" && l.repris;
  return (
    <li>
      <label className="flex cursor-pointer items-start gap-3 py-3">
        <input type="checkbox" checked={coche} onChange={onBasculer} className="mt-1 h-5 w-5 shrink-0 accent-[color:var(--primary)]" />
        <span className={`min-w-0 flex-1 ${coche ? "" : "opacity-60"}`}>
          <span className="font-semibold">{titre}</span>
          {repris && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-accent px-2.5 py-0.5 text-[13px] text-[color:var(--salvia-texte)]">{t("salons.suite.dejaPrevu")}</span>}
          <span className={`block text-[15px] ${GRIS}`}>{detail}</span>
          {l.genre === "post" && l.role === "annonce" && !l.repris && l.idee && <span className="mt-1 block text-[15px]">{l.idee}</span>}
          {l.genre === "post" && l.role !== "annonce" && <span className={`mt-1 block text-[15px] ${GRIS}`}>{t("salons.suite.avecNotes")}</span>}
          {l.genre === "post" && l.remplace && <span className="mt-1 block text-[15px]">{t("salons.suite.remplace", { titre: l.remplace.titre, jour: phraseJours([l.remplace.vers], langue) })}</span>}
          {l.genre === "messages" && <span className={`mt-1 block text-[15px] ${GRIS}`}>{t("salons.suite.messages")}</span>}
        </span>
      </label>
    </li>
  );
}

export function SuiteAValider({ suite, nom, occupe, onValider }: { suite: Suite; nom: string; occupe: boolean; onValider: (gardees: string[]) => void }) {
  const { t } = useTranslation();
  const [refusees, setRefusees] = useState<Set<string>>(new Set());
  const basculer = (cle: string) => setRefusees((s) => { const n = new Set(s); n.has(cle) ? n.delete(cle) : n.add(cle); return n; });
  return (
    <section className={`${CARTE} p-[18px] sm:p-6`} aria-labelledby="salon-suite">
      <h2 id="salon-suite" className="text-[18px] font-semibold">{t("salons.suite.titre")}</h2>
      <p className={GRIS}>{t("salons.suite.aide")}</p>
      {PARTIES.map((p) => {
        const lignes = suite.lignes.filter((l) => partieDe(l) === p);
        return !lignes.length ? null : (
          <div key={p} className="mt-5">
            <h3 className={`text-[15px] font-semibold ${GRIS}`}>{t(`salons.suite.parties.${p}`)}</h3>
            <ul className="divide-y divide-border">{lignes.map((l) => <Ligne key={l.cle} ligne={l} nom={nom} coche={!refusees.has(l.cle)} onBasculer={() => basculer(l.cle)} />)}</ul>
          </div>
        );
      })}
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className={BOUTON_FORT} disabled={occupe} onClick={() => onValider(suite.lignes.filter((l) => !refusees.has(l.cle)).map((l) => l.cle))}>{occupe ? t("salons.enCours") : t("salons.suite.valider")}</button>
        <p className={`text-[15px] ${GRIS}`}>{t("salons.suite.rien")}</p>
      </div>
    </section>
  );
}
