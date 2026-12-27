// Conclure : ce qui a été fait et ce que ça a donné, puis la personne tranche. Rien ne bouge avant le bouton.
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "wouter";
import { VERDICTS, type Verdict } from "@shared/strategie/types";
import type { Conclusion, StrategieVue } from "@shared/strategie/vue";
import { BOUTON_FORT, CARTE, CHAMP, CHOIX, GRIS, LIEN, RADIO } from "@/components/strategies/formes";
import { Jauge } from "@/components/strategies/Jauge";
import { apiRequest } from "@/lib/queryClient";
import { annoncer, useGeste } from "@/lib/strategies-gestes";
import { citer, jourLong, signeAvant, texteResultat } from "@/lib/strategies-textes";
import { partDeBarre, departDeBarre } from "@shared/strategie/rythme";
import { cleConclusion, motMiseEnPlace, phraseFaite, phraseLecon } from "./conclure-logique";

const BLOC = `min-w-0 p-5 sm:p-6 ${CARTE}`, GROS = "mt-2 text-[24px] font-semibold leading-tight", LEGENDE = "text-[18px] font-semibold", LECON_MAX = 500;
type Fait = { echecs: string[]; retirees: number; campagnes: number };

function Choix({ nom, valeur, choisi, choisir, titre, aide }: { nom: string; valeur: string; choisi: boolean; choisir: () => void; titre: string; aide?: string }) {
  return (
    <label className={CHOIX}>
      <input type="radio" className={RADIO} name={nom} value={valeur} checked={choisi} onChange={choisir} />
      <span className="min-w-0"><span className="font-semibold">{titre}</span>{aide && <span className={`block text-[15px] ${GRIS}`}>{aide}</span>}</span>
    </label>
  );
}

export default function Conclure({ projectId, st, aujourdhui }: { projectId: number; st: StrategieVue; aujourdhui: string }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient(), [, naviguer] = useLocation(), l = i18n.language;
  const [choisi, setVerdict] = useState<Verdict | null>(null), [ecrite, setLecon] = useState<string | null>(null), [manque, setManque] = useState(false);
  const [taches, setTaches] = useState<"retirer" | "garder">("retirer"), [campagnes, setCampagnes] = useState<"pause" | "laisser">("pause");
  const conclure = useGeste<object, Fait>((corps) => ["POST", `/api/strategies/${st.id}/conclure`, corps], (r) => {
    annoncer(t, qc, phraseFaite(t, r), () => apiRequest("POST", `/api/strategies/${st.id}/annuler`, { geste: "conclusion" }));
    naviguer(`/projects/${projectId}`, { replace: true });
  });
  const { data: c, isError, refetch } = useQuery<Conclusion>({ queryKey: cleConclusion(st.id), staleTime: 30_000, throwOnError: false, enabled: conclure.isIdle || conclure.isError });

  const cadre = (x: ReactNode) => (
    <div className="mx-auto max-w-[760px]">
      <Link href={`/projects/${projectId}`} className={LIEN}>{t("strategies.conclure.revenir")}</Link>
      <h2 id="titre-conclure" tabIndex={-1} className="mt-1 text-[22px] font-semibold leading-snug focus:outline-none">{t("strategies.conclure.titre")}</h2>
      <p className={`mb-5 [overflow-wrap:anywhere] ${GRIS}`}>{t("strategies.suivre.titre", { but: st.but.replace(/[.\s]+$/, ""), jour: jourLong(l, aujourdhui, st.echeance) })}</p>
      {x}
    </div>
  );
  if (!c) return cadre(isError
    ? <div><p>{t("strategies.conclure.echec")}</p><button type="button" className={LIEN} onClick={() => refetch()}>{t("strategies.projets.reessayer")}</button></div>
    : <p role="status" className={GRIS}>{t("common.loading")}</p>);

  const { bilan: b } = c, verdict = choisi ?? c.verdict, lecon = ecrite ?? phraseLecon(t, l, c), noms = c.campagnes.map((x) => citer(t, x.nom)).join(", ");
  const resultat = { valeur: b.valeur, cible: b.cible, unite: b.unite, mesure: b.mesure ?? null, part: 0, indisponible: b.indisponible ? "lecture" as const : null, le: b.indisponible && b.indisponible !== "jamais" ? b.indisponible : null };
  const envoyer = () => {
    if (!verdict) { setManque(true); document.querySelector<HTMLInputElement>('input[name="verdict"]')?.focus(); return; }
    conclure.mutate({ verdict, lecon, taches, campagnes });
  };
  const chemin = c.avant.filter((a) => a.valeur);

  return cadre(
    <form className="space-y-7" onSubmit={(e) => { e.preventDefault(); envoyer(); }}>
      <div className="grid gap-5 sm:grid-cols-2">
        <section className={BLOC}>
          <h3 className={LEGENDE}>{t("strategies.projets.colonnes.miseEnPlace")}</h3>
          <p className={GROS}>{t("strategies.chiffre.taches", { count: b.faites, total: b.total })}</p>
          <Jauge part={b.total ? b.faites / b.total : 0} repere={b.total && b.prevues < b.total ? b.prevues / b.total : undefined} className="my-3" />
          <p className={GRIS}>{t("strategies.chiffre.prevues", { count: b.prevues })}</p>
          <p>{t(`strategies.conclure.appliquee.${motMiseEnPlace(b)}`)}</p>
        </section>
        <section className={BLOC}>
          <h3 className={LEGENDE}>{t("strategies.projets.colonnes.resultat")}</h3>
          <p className={GROS}>{texteResultat(t, l, resultat, aujourdhui)}</p>
          {b.valeur !== null && b.cible !== null && <Jauge part={partDeBarre(departDeBarre(b.mesure ?? null, b.depart ?? null), b.valeur, b.cible)} className="my-3" />}
          {chemin.length > 0 && <ul className={GRIS}>{chemin.map((a) => <li key={a.cle}>{signeAvant(t, l, a)}</li>)}</ul>}
        </section>
      </div>

      <fieldset aria-describedby="verdict-aide">
        <legend className={LEGENDE}>{t("strategies.conclure.verdict")}</legend>
        <p id="verdict-aide" className={`mb-3 ${GRIS}`}>{c.verdict ? t("strategies.conclure.propose", { verdict: t(`strategies.verdicts.${c.verdict}`) }) : t(b.mesure ? "strategies.conclure.sansChiffre" : "strategies.conclure.sansBut")}</p>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {VERDICTS.map((v) => <Choix key={v} nom="verdict" valeur={v} choisi={verdict === v} choisir={() => { setVerdict(v); setManque(false); }} titre={t(`strategies.conclure.choix.${v}`)} aide={t(`strategies.conclure.aide.${v}`)} />)}
        </div>
        {manque && <p role="alert" className="mt-2 text-destructive">{t("strategies.refus.verdict_manque")}</p>}
      </fieldset>

      <div>
        <label htmlFor="lecon" className={LEGENDE}>{t("strategies.conclure.retiens")}</label>
        <p id="lecon-aide" className={`mb-3 ${GRIS}`}>{t(phraseLecon(t, l, c) ? "strategies.conclure.commencee" : "strategies.conclure.aEcrire")}</p>
        <textarea id="lecon" aria-describedby="lecon-aide" rows={3} maxLength={LECON_MAX} className={`resize-y ${CHAMP}`} value={lecon} onChange={(e) => setLecon(e.target.value)} />
      </div>

      {c.tachesRestantes > 0 && (
        <fieldset>
          <legend className={`mb-3 ${LEGENDE}`}>{t("strategies.conclure.restent", { count: c.tachesRestantes })}</legend>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Choix nom="taches" valeur="retirer" choisi={taches === "retirer"} choisir={() => setTaches("retirer")} titre={t("strategies.conclure.retirer", { count: c.tachesRestantes })} />
            <Choix nom="taches" valeur="garder" choisi={taches === "garder"} choisir={() => setTaches("garder")} titre={t("strategies.conclure.garder", { count: c.tachesRestantes })} />
          </div>
          {c.tachesGardees > 0 && <p className={`mt-2 ${GRIS}`}>{t("strategies.conclure.gardees", { count: c.tachesGardees })}</p>}
        </fieldset>
      )}

      {c.campagnes.length > 0 && (
        <fieldset>
          <legend className={`mb-3 [overflow-wrap:anywhere] ${LEGENDE}`}>{t("strategies.conclure.campagnes", { count: c.campagnes.length, noms })}</legend>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Choix nom="campagnes" valeur="pause" choisi={campagnes === "pause"} choisir={() => setCampagnes("pause")} titre={t("strategies.conclure.pause", { count: c.campagnes.length })} />
            <Choix nom="campagnes" valeur="laisser" choisi={campagnes === "laisser"} choisir={() => setCampagnes("laisser")} titre={t("strategies.conclure.laisser", { count: c.campagnes.length })} />
          </div>
        </fieldset>
      )}

      <div className="flex justify-end"><button type="submit" className={BOUTON_FORT} disabled={conclure.isPending || conclure.isSuccess}>{t("strategies.conclure.bouton")}</button></div>
    </form>,
  );
}
