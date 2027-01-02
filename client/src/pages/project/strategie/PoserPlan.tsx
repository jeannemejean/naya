// Étape 3 : tout le plan avant de le poser, étape par étape. Rien n'est encore dans le planning.
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { arretPropose } from "@shared/strategie/rythme";
import type { Brouillon } from "@shared/strategie/types";
import type { ApercuPlan, EtapeVue, TacheVue, VueStrategie } from "@shared/strategie/vue";
import { ChampNombre } from "@/components/strategies/ChampNombre";
import { BOUTON, BOUTON_FORT, CARTE, CHAMP, CHOIX, GRIS, LIEN, RADIO } from "@/components/strategies/formes";
import { dureeSemaine, jourLong, quand } from "@/lib/strategies-textes";
import type { CodePose } from "./poser-logique";
import { regrouper } from "./regrouper";

const PETIT = "min-h-[44px] shrink-0 rounded-sm px-1 text-[14px] text-primary underline underline-offset-[3px] hover:text-[color:var(--salvia-texte)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-[32px]";
const LIGNE = "flex min-h-[48px] items-center gap-x-3 border-t border-[rgb(var(--naya-olive-rgb)/0.1)] py-1 first:border-t-0";
const noeudDe = (x: TacheVue) => x.cle.split("|")[0];

type Props = {
  b: Brouillon; vue: VueStrategie; apercu: ApercuPlan | null; attente: boolean; echec: string | null; probleme: CodePose | null; enPose: boolean;
  reessayer: () => void; changer: (c: Partial<Brouillon>, toutDeSuite?: boolean) => void; retour: () => void; poser: () => void;
};
export default function PoserPlan({ b, vue, apercu, attente, echec, probleme, enPose, reessayer, changer, retour, poser }: Props) {
  const { t, i18n } = useTranslation();
  const l = i18n.language, jour = (j: string) => jourLong(l, vue.aujourdhui, j);
  const retirer = (noeud: string) => { changer({ retirees: [...b.retirees, noeud] }, true); document.getElementById("titre-poser")?.focus({ preventScroll: true }); };
  const remettre = (noeud: string) => changer({ retirees: b.retirees.filter((x) => x !== noeud) }, true);
  const repousser = () => changer({ echeance: apercu!.tropCourte, arret: b.arret && !b.arret.seuil ? b.arret : null }, true);
  // Sans point d'arrêt encore : le remplir en crée un.
  const arret = b.arret ?? { date: arretPropose(vue.aujourdhui, b.echeance ?? vue.aujourdhui), mesure: b.mesure ?? "main" as const, seuil: 0 };
  const quitter = <button type="button" className={BOUTON} onClick={retour} disabled={enPose}>{t("strategies.poser.retour")}</button>;
  const erreur = (code: CodePose) => probleme === code && <p id="erreur-pose" role="alert" className="mt-2 text-destructive">{t(`strategies.refus.${code}`)}</p>;

  if (!apercu) {
    return (
      <div className="space-y-6">
        {echec && !attente ? (
          <div role="alert" className={`p-5 ${CARTE}`}>
            <p>{t(`strategies.refus.${echec}`, { defaultValue: t("strategies.refus.indisponible") })}</p>
            <button type="button" className={LIEN} onClick={reessayer}>{t("strategies.projets.reessayer")}</button>
          </div>
        ) : <p role="status" className="rounded-carte bg-accent p-5">{t("strategies.poser.plan.attente")}</p>}
        {quitter}
      </div>
    );
  }

  const visibles = apercu.etapes.map((e) => ({ ...e, taches: e.taches.filter((x) => !b.retirees.includes(noeudDe(x))) }));
  const autres = vue.attente.filter((g) => g.actif && g.id !== b.goalId), retires = apercu.retirees.filter((r) => b.retirees.includes(r.noeud));
  const bouton = (titre: string, noeud: string) => <button type="button" className={PETIT} disabled={enPose} aria-label={t("strategies.suivre.retirerX", { titre })} onClick={() => retirer(noeud)}>{t("strategies.suivre.retirer")}</button>;
  const etape = (e: EtapeVue, i: number) => (
    <li key={e.numero} className="border-t border-[rgb(var(--naya-olive-rgb)/0.14)] first:border-t-0">
      <details open={i === 0} className="group">
        <summary className="flex min-h-[64px] cursor-pointer list-none items-center gap-3 rounded-sm py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[var(--contour)] text-[15px] font-semibold text-muted-foreground">{e.numero}</span>
          <span className="min-w-0 flex-1"><strong className="font-semibold [overflow-wrap:anywhere]">{e.titre}</strong><span className={`block text-[14px] ${GRIS}`}>{t("strategies.suivre.periode", { du: jour(e.du), au: jour(e.au) })}</span></span>
          <span className={`shrink-0 text-[14px] ${GRIS}`}>{t("strategies.suivre.nbTaches", { count: e.taches.length })}</span>
          <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" strokeWidth={1.75} aria-hidden="true" />
        </summary>
        <ul className="pb-4 sm:pl-11">
          {regrouper(e.taches).map((x) => (
            <li key={x.tache.cle} className={LIGNE}>
              <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <span className="[overflow-wrap:anywhere]">{x.genre === "geste" ? x.titre : x.tache.titre}</span>
                <span className={`text-[14px] sm:shrink-0 ${GRIS}`}>{x.genre === "geste" ? t("strategies.poser.plan.fois", { count: x.fois, jour: jour(x.jusquau) }) : quand(t, l, vue.aujourdhui, x.tache.quand)}</span>
              </span>
              {bouton(x.genre === "geste" ? x.titre : x.tache.titre, noeudDe(x.tache))}
            </li>
          ))}
          {apercu.outils.filter((o) => o.etape === e.numero && !b.retirees.includes(o.noeud)).map((o) => (
            <li key={o.noeud} className={LIGNE}>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{t("strategies.poser.plan.outil", { nom: o.nom, n: o.n, unite: o.unite, frequence: t(`strategies.poser.plan.par.${o.par}`) })}</span>
              {bouton(o.nom, o.noeud)}
            </li>
          ))}
        </ul>
      </details>
    </li>
  );

  return (
    <form className="space-y-7" noValidate aria-busy={attente} onSubmit={(e) => { e.preventDefault(); if (!attente && !enPose) poser(); }}>
      {echec && !attente && <p role="alert" className="text-destructive">{t(`strategies.refus.${echec}`, { defaultValue: t("strategies.refus.indisponible") })} <button type="button" className={LIEN} onClick={reessayer}>{t("strategies.projets.reessayer")}</button></p>}
      <p role="status" className="font-semibold">{apercu.taches ? t("strategies.poser.plan.compte", { count: apercu.taches, du: jour(vue.aujourdhui), au: jour(b.echeance ?? vue.aujourdhui) }) : t("strategies.refus.plan_vide")}</p>
      {apercu.tropCourte && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-carte bg-accent p-5">
          <p className="min-w-0 max-w-[52ch]">{t("strategies.poser.plan.tropCourte", { jour: jour(b.echeance ?? vue.aujourdhui) })}</p>
          <button type="button" className={BOUTON} onClick={repousser}>{t("strategies.poser.plan.repousser", { jour: jour(apercu.tropCourte) })}</button>
        </div>
      )}
      <div className="!mt-2 space-y-1">
        <p className={apercu.depasse ? "text-destructive" : GRIS}>{t(apercu.depasse ? "strategies.poser.plan.depasse" : "strategies.poser.plan.temps", { duree: dureeSemaine(l, apercu.minutes), n: b.heures ?? 5 })}</p>
        {apercu.remplace > 0 && <p className={GRIS}>{t("strategies.poser.plan.remplace", { count: apercu.remplace })}</p>}
      </div>
      <section aria-label={t("strategies.suivre.etapes")} className={`px-5 sm:px-6 ${CARTE}`}>
        <ol>{visibles.map(etape)}</ol>
        {retires.length > 0 && (
          <div className="border-t border-[rgb(var(--naya-olive-rgb)/0.14)] py-3">
            <h3 className="text-[14px] font-semibold">{t("strategies.poser.plan.retirees")}</h3>
            <ul>{retires.map((r) => (
              <li key={r.noeud} className={LIGNE}><span className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${GRIS}`}>{r.titre}</span><button type="button" className={PETIT} disabled={enPose} aria-label={t("strategies.poser.plan.remettreX", { titre: r.titre })} onClick={() => remettre(r.noeud)}>{t("strategies.poser.plan.remettre")}</button></li>
            ))}</ul>
          </div>
        )}
      </section>
      <p className={`!mt-3 text-[14px] ${GRIS}`}>{t("strategies.suivre.fenetre")}</p>
      <fieldset>
        <legend className="font-semibold">{t("strategies.poser.arret.titre")}</legend>
        <p className={`text-[14px] ${GRIS}`}>{t("strategies.poser.arret.aide")} {t("strategies.poser.arret.sans")}</p>
        <div className="mt-2 flex flex-wrap gap-4">
          <label className="text-[14px] font-semibold">{t("strategies.poser.arret.date")}<input id="poser-arret-date" type="date" min={vue.aujourdhui} max={b.echeance ?? undefined} className={`mt-1 font-normal ${CHAMP}`} value={arret.date} aria-invalid={probleme === "arret_date" || undefined} onChange={(e) => changer({ arret: { ...arret, date: e.target.value || arret.date } })} /></label>
          <label className="text-[14px] font-semibold">{t("strategies.poser.arret.seuil")}<ChampNombre id="poser-arret-seuil" className="mt-1 max-w-[180px]" valeur={arret.seuil || null} aria-invalid={probleme === "arret_seuil" || undefined} onValeur={(seuil) => changer({ arret: { ...arret, seuil: seuil ?? 0 } })} /></label>
        </div>
        {erreur("arret_date")}{erreur("arret_seuil")}
      </fieldset>
      {autres.length > 0 && (
        <fieldset>
          <legend className="font-semibold">{t("strategies.poser.plan.attendent")}</legend>
          <p className={`text-[14px] ${GRIS}`}>{t("strategies.poser.plan.attendentAide")}</p>
          <div className="mt-2 space-y-2">
            {autres.map((g) => (
              <label key={g.id} className={CHOIX}>
                <input type="checkbox" className={RADIO} checked={b.attente.includes(g.id)} onChange={(e) => changer({ attente: e.target.checked ? [...b.attente, g.id] : b.attente.filter((x) => x !== g.id) }, true)} />
                <span className="min-w-0 [overflow-wrap:anywhere]">{g.titre}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div>
        <p className="mb-3">{apercu.tropCourte ? t("strategies.poser.plan.tropCourte", { jour: jour(b.echeance ?? vue.aujourdhui) }) : t("strategies.poser.plan.rien")}</p>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          {quitter}
          {apercu.tropCourte ? <button type="button" className={BOUTON_FORT} disabled={attente} onClick={repousser}>{t("strategies.poser.plan.repousser", { jour: jour(apercu.tropCourte) })}</button>
            : <button type="submit" className={BOUTON_FORT} disabled={attente || enPose || !apercu.taches}>{t(enPose ? "strategies.poser.plan.enPose" : "strategies.poser.plan.poser")}</button>}
        </div>
      </div>
    </form>
  );
}
