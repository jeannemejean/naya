// Suivre une stratégie : ce qui est fait du plan, ce que ça donne, et le geste qui aide maintenant.
import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useSearch } from "wouter";
import type { Changement } from "@shared/strategie/types";
import type { TacheVue, VueStrategie } from "@shared/strategie/vue";
import { BOUTON, BOUTON_FORT, CARTE, CHAMP, GRIS, LIEN } from "@/components/strategies/formes";
import { EtatProjet } from "@/components/strategies/EtatProjet";
import { Jauge } from "@/components/strategies/Jauge";
import { Repli } from "@/components/strategies/Repli";
import { toast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { raisonRefusTache } from "@/lib/refus-tache";
import { cleStrategie, lienGeste, rafraichir } from "@/lib/strategies";
import { annoncer, useGeste, useReplacer, useSuite } from "@/lib/strategies-gestes";
import { ceQueCaDonne, citer, jourLong, nb, phraseEtat, texteFacon, texteResultat } from "@/lib/strategies-textes";
import { PropositionsFil } from "@/pages/aujourdhui/PropositionEtapes";
import LivrablesPanel from "../LivrablesPanel";
import { CampagneAPreparer } from "./Campagne";
import CeQuiAttend from "./CeQuiAttend";
import { cocherDansLaVue } from "./cocher";
import Completer from "./Completer";
import DialogueModifier from "./DialogueModifier";
import CourbeFaitPrevu from "./CourbeFaitPrevu";
import { nombre } from "./completer-logique";
import Etapes from "./Etapes";
import EtapesEnPlace from "./EtapesEnPlace";
import { prolonger } from "./modifier-logique";
import Passees from "./Passees";

const BLOC = `min-w-0 p-5 sm:p-6 ${CARTE}`;
const TITRE = "text-[18px] font-semibold";
const GROS = "mt-2 text-[24px] font-semibold leading-tight";

function DonnerChiffre({ id, unite }: { id: number; unite: string }) {
  const { t } = useTranslation();
  const [v, setV] = useState("");
  const donner = useGeste<number>((valeur) => ["POST", `/api/strategies/${id}/chiffre`, { valeur }], () => { setV(""); toast({ title: t("strategies.suivre.chiffreNote") }); });
  const n = nombre(v);
  return (
    <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (n !== null) donner.mutate(n); }}>
      <label className="text-[14px] font-semibold">{t("strategies.suivre.tonChiffre", { unite })}<input inputMode="decimal" className={`mt-1 max-w-[160px] font-normal ${CHAMP}`} value={v} onChange={(e) => setV(e.target.value)} /></label>
      <button type="submit" className={BOUTON} disabled={n === null || donner.isPending}>{t("strategies.suivre.noter")}</button>
    </form>
  );
}

export default function Suivre({ projectId, vue }: { projectId: number; vue: VueStrategie }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const l = i18n.language, st = vue.strategie!, m = vue.miseEnPlace!, r = vue.resultat, cle = cleStrategie(projectId);
  const jour = (j: string, semaine = false) => jourLong(l, vue.aujourdhui, j, semaine);

  const cocher = useMutation({
    mutationKey: ["strategie-cocher"],
    // L'état voulu part avec le geste : une tâche déjà cochée ailleurs ne se décoche pas.
    mutationFn: (x: TacheVue) => apiRequest("POST", `/api/tasks/${x.id}/toggle`, { completed: !x.faite }),
    onMutate: async (x) => {
      await qc.cancelQueries({ queryKey: cle });
      const avant = qc.getQueryData<VueStrategie>(cle);
      qc.setQueryData<VueStrategie>(cle, (v) => v && cocherDansLaVue(v, x.id!));
      return { avant };
    },
    onError: (e, _x, ctx) => { if (ctx?.avant) qc.setQueryData(cle, ctx.avant); toast({ title: raisonRefusTache(t, e), variant: "destructive" }); },
    // Plusieurs coches de suite : une seule relecture, à la dernière.
    onSettled: () => { if (qc.isMutating({ mutationKey: ["strategie-cocher"] }) === 1) rafraichir(qc); },
  });
  const ecrire = useMutation({
    mutationFn: ({ id, champs }: { id: number; champs: object }) => apiRequest("PATCH", `/api/tasks/${id}`, champs),
    onSuccess: () => rafraichir(qc),
    onError: (e) => { toast({ title: raisonRefusTache(t, e), variant: "destructive" }); },
  });
  const annulerGeste = () => apiRequest("POST", `/api/strategies/${st.id}/annuler`, { geste: "retrait" });
  const retirer = useGeste<TacheVue>((x) => ["POST", `/api/strategies/${st.id}/retirer`, { cle: x.cle }], (_r, x) => annoncer(t, qc, t("strategies.suivre.retiree", { titre: x.titre }), annulerGeste));
  const annuler = useGeste<void>(() => ["POST", `/api/strategies/${st.id}/annuler`, { geste: st.annulable }], () => toast({ title: t("strategies.gestes.annule") }));
  const replacer = useReplacer(vue.aujourdhui), suite = useSuite(st.id);

  // Le bouton du tableau des projets ouvre ici ce qu'il annonce, une fois.
  const [, naviguer] = useLocation(), demande = new URLSearchParams(useSearch()).get("geste");
  const [modifie, setModifie] = useState<{ proposee: string | null } | null>(null);
  useEffect(() => {
    if (!demande) return;
    if (demande === "decaler") setModifie({ proposee: st.dateProposee });
    naviguer(`/projects/${projectId}`, { replace: true });
  }, [demande]);
  const prolonge = vue.etat.code === "arret_atteint" ? prolonger(st, vue.aujourdhui) : null;
  const continuer = useGeste<{ date: string; seuil: number }>((arret) => ["POST", `/api/strategies/${st.id}/modifier`, { arret }], (_r, a) => annoncer(t, qc, t("strategies.modifier.continue", { jour: jour(a.date, true) }), annulerGeste));

  // Une pose entamée ne s'annule plus : elle se conclut.
  const annulable = st.annulable === "pose" && m.faites > 0 ? null : st.annulable;
  const manque = st.arret ? st.arret.seuil - (st.arret.valeur ?? 0) : 0;
  const changement = (c: Changement) => t(`strategies.changements.${c.genre === "heures" && c.avant === null ? "heuresChoisies" : c.genre}`, {
    avant: c.genre === "date" || c.genre === "arret" ? jour(c.avant!) : c.avant, apres: c.genre === "date" || c.genre === "arret" ? jour(c.apres!) : c.apres, defaultValue: c.apres ?? c.avant ?? "",
  });
  const enCartes = (x: ReactNode) => <div className={`px-5 sm:px-6 ${CARTE}`}>{x}</div>;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-[62ch]">
          <h2 id="titre-strategie" tabIndex={-1} className="text-[22px] font-semibold leading-snug [overflow-wrap:anywhere] focus:outline-none">{t("strategies.suivre.titre", { but: st.but.replace(/[.\s]+$/, ""), jour: jour(st.echeance) })}</h2>
          {st.facon && <p className="mt-1 [overflow-wrap:anywhere]">{texteFacon(st.facon, l)}.</p>}
          <p className={`mt-1 text-[14px] ${GRIS}`}>
            {t("strategies.suivre.posee", { jour: jour(st.poseeLe) })}{st.heuresSemaine ? `, ${t("strategies.suivre.heures", { n: nb(st.heuresSemaine, l) })}` : ""}
            {st.echeance !== st.echeanceInitiale && `. ${t("strategies.suivre.repoussee", { avant: jour(st.echeanceInitiale), apres: jour(st.echeance) })}`}
          </p>
          {annulable && !vue.pause && <button type="button" className={LIEN} disabled={annuler.isPending} onClick={() => annuler.mutate()}>{t(`strategies.annulables.${annulable}`)}</button>}
        </div>
        {!vue.pause && <div className="flex flex-wrap gap-2"><button type="button" className={BOUTON} onClick={() => setModifie({ proposee: null })}>{t("strategies.suivre.modifier")}</button>
          {vue.etat.geste !== "conclure" && <Link href={lienGeste(projectId, "conclure")} className={BOUTON}>{t("strategies.conclure.titre")}</Link>}
        </div>}
      </header>
      {modifie && <DialogueModifier vue={vue} proposee={modifie.proposee} onFermer={() => setModifie(null)} />}

      {!vue.pause && <section aria-label={t("strategies.suivre.ouTuEnEs")} className="flex flex-wrap items-center justify-between gap-4 rounded-carte bg-accent p-5 text-foreground sm:p-6">
        <div className="min-w-0 max-w-[66ch]" aria-live="polite">
          <EtatProjet etat={vue.etat} />
          <p className="mt-1 [overflow-wrap:anywhere]">{phraseEtat(t, l, vue.aujourdhui, vue.phrase)}</p>
        </div>
        {vue.etat.geste === "replacer" && <button type="button" className={BOUTON_FORT} disabled={replacer.isPending} onClick={() => replacer.mutate(st.id)}>{t("strategies.gestes.replacer", { count: vue.aReplacer })}</button>}
        {vue.etat.geste === "decaler" && <button type="button" className={BOUTON_FORT} onClick={() => setModifie({ proposee: st.dateProposee })}>{t("strategies.gestes.decaler")}</button>}
        {vue.etat.geste === "conclure" && (
          <div className="flex flex-wrap gap-2">
            <Link href={lienGeste(projectId, "conclure")} className={BOUTON_FORT}>{t(vue.etat.code === "arret_atteint" ? "strategies.conclure.essayerAutre" : "strategies.gestes.conclure")}</Link>
            {prolonge && <button type="button" className={BOUTON} disabled={continuer.isPending} onClick={() => continuer.mutate(prolonge)}>{t("strategies.modifier.continuer")}</button>}
          </div>
        )}
      </section>}

      {vue.aCompleter && <Completer vue={vue} />}
      {!vue.pause && <PropositionsFil projetId={projectId} outils={["proposer_couche"]} />}
      {vue.campagneAttendue && !vue.pause && st.goalId !== null && <CampagneAPreparer projectId={projectId} goalId={st.goalId} />}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={BLOC}>
          <h3 className={TITRE}>{t("strategies.projets.colonnes.miseEnPlace")}</h3>
          <p className={`text-[14px] ${GRIS}`}>{t("strategies.suivre.ceQueTuAsFait")}</p>
          <p className={GROS}>{t("strategies.chiffre.taches", { count: m.faites, total: m.total })}</p>
          <p className={GRIS}>{t("strategies.chiffre.prevues", { count: m.prevues })}</p>
          <CourbeFaitPrevu m={m} aujourdhui={vue.aujourdhui} echeance={st.echeance} />
          {m.aCote > 0 && <p className={`mt-3 text-[14px] ${GRIS}`}>{t("strategies.suivre.aCote", { count: m.aCote })}</p>}
        </section>
        <section className={BLOC}>
          <h3 className={TITRE}>{t("strategies.projets.colonnes.resultat")}</h3>
          <p className={`text-[14px] ${GRIS}`}>{t("strategies.suivre.ceQueCaDonne")}</p>
          <p className={GROS}>{r ? texteResultat(t, l, { ...r, cible: st.cible, unite: st.unite, mesure: st.mesure }, vue.aujourdhui) : t("strategies.chiffre.pasEncore")}</p>
          {r && r.valeur !== null && st.cible !== null && <Jauge part={r.part} className="my-3" />}
          {st.mesure === "main" && <DonnerChiffre id={st.id} unite={st.unite} />}
          {vue.avant.length > 0 && (
            <>
              <p className={GRIS}>{t(st.mesure === "clients" ? "strategies.suivre.avantClient" : "strategies.suivre.avantResultat")}</p>
              <ul className="mt-2 space-y-1">
                {vue.avant.map((a) => (
                  <li key={a.cle} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-3">
                    <span>{t(`strategies.chemin.${a.cle}`)}</span>
                    {a.valeur !== null && a.attendu ? <Jauge part={a.valeur / a.attendu} className="" /> : <span />}
                    <span className="text-right">{a.valeur === null ? t("strategies.suivre.inconnu") : a.attendu ? t("strategies.chiffre.surCible", { valeur: nb(a.valeur, l), cible: nb(a.attendu, l) }) : nb(a.valeur, l)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {st.arret && (
            <div className="mt-4 border-t border-[rgb(var(--naya-olive-rgb)/0.14)] pt-4">
              <p className="font-semibold">{t("strategies.suivre.arret", { jour: jour(st.arret.date, true) })}</p>
              <p>{t("strategies.suivre.arretVoulu", { seuil: ceQueCaDonne(t, l, st.arret.mesure, st.unite, st.arret.seuil) })} {st.arret.valeur === null ? t("strategies.suivre.arretInconnu") : manque <= 0 ? t("strategies.suivre.arretAtteint", { count: st.arret.valeur, n: nb(st.arret.valeur, l) }) : t("strategies.suivre.arretManque", { count: manque, n: nb(manque, l) })}</p>
            </div>
          )}
        </section>
      </div>

      {vue.etapes.length > 0 && (
        <section className={BLOC}>
          <h2 className="mb-2 text-[20px] font-semibold">{t("strategies.suivre.etapes")}</h2>
          <Etapes vue={vue} g={{ lecture: !!vue.pause, cocher: (x) => cocher.mutate(x), ecrire: (id, champs) => ecrire.mutateAsync({ id, champs }), retirer: (x) => retirer.mutate(x), suite: (etape) => suite.mutate(etape), occupe: retirer.isPending || suite.isPending }} />
          {!vue.pause && <p className={`mt-3 text-[14px] ${GRIS}`}>{t("strategies.suivre.fenetre")}</p>}
        </section>
      )}

      {vue.autresPlans.length > 0 && <p className={`p-5 ${CARTE}`}>{t("strategies.suivre.autresPlans", { count: vue.autresPlans.length, titres: vue.autresPlans.map((p) => citer(t, p.titre)).join(", ") })}</p>}
      {enCartes(
        <>
          <Repli titre={t("strategies.attente.titre", { n: vue.attente.length })} ouvert={vue.autresPlans.length > 0}><CeQuiAttend projectId={projectId} vue={vue} /></Repli>
          <EtapesEnPlace projectId={projectId} objectifs={vue.attente} saufObjectif={st.goalId} />
          {st.changements.length > 0 && (
            <Repli titre={t("strategies.changements.titre", { n: st.changements.length })}>
              <ul className="space-y-1">{[...st.changements].reverse().map((c, i) => <li key={i} className="[overflow-wrap:anywhere]">{t("strategies.changements.ligne", { jour: jour(c.le), texte: changement(c) })}{c.raison ? ` ${t("strategies.changements.raison", { raison: c.raison })}` : ""}</li>)}</ul>
            </Repli>
          )}
          <Passees passees={vue.passees} />
          <Repli titre={t("strategies.suivre.fichiers")}><LivrablesPanel projectId={projectId} /></Repli>
        </>,
      )}
      <p className={`text-[14px] ${GRIS}`}>{t("strategies.suivre.apres")}</p>
    </div>
  );
}
