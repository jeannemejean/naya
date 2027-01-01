// Un Reel de L'édito. À regarder : la vidéo, ce qui part avec elle, et les trois gestes de Jeanne. Avant
// et après : une carte courte, qui dit où il en est.
import { useId, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { ReelsVue, ReelVue, SujetVue } from "@shared/edition";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { jourAffiche } from "@/lib/date-affichee";
import { editionApi, insecables, nomSujet } from "@/lib/edition";
import { majuscule } from "@/lib/strategies-textes";
import { erreurReel, momentDit, phraseReel, reelsApi, reglagesModifiables, texteModifiable, titreReel, type ResultatGeste } from "@/lib/reels-edito";
import { Pourquoi, RESUME, Sources } from "./CarteSujet";
import ReglagesReel, { CHAMP, CONTOUR, type ReglagesRef } from "./ReglagesReel";
import TexteReel from "./TexteReel";

// Une demi-seconde : la couverture est posée, c'est l'image que Metricool prendra aussi.
const REPLI = "open:basis-full";
const debutDe = (url: string) => `${url}#t=0.5`;

function Demande({ passage, occupe, onEnvoyer, onFermer }: { passage: string; occupe: boolean; onEnvoyer: (texte: string) => void; onFermer: () => void }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [texte, setTexte] = useState("");
  return (
    <form className="space-y-3" onSubmit={(e: FormEvent) => { e.preventDefault(); if (texte.trim()) onEnvoyer(texte.trim()); }}>
      <label htmlFor={id} className="text-[16px] font-semibold text-foreground">{insecables(t("edito.reel.questionDemande"))}</label>
      <Textarea id={id} autoFocus value={texte} maxLength={1000} rows={4} disabled={occupe} onChange={(e) => setTexte(e.target.value)} className={CHAMP} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-11" disabled={occupe || !texte.trim()}>{t("edito.reel.envoyerDemande")}</Button>
        <Button type="button" variant="ghost" className="h-11" disabled={occupe} onClick={onFermer}>{t("edito.reel.annuler")}</Button>
      </div>
      <p className="text-[15px] text-muted-foreground">{t("edito.reel.demandeAide", { quand: momentDit(passage, t, i18n.language) })}</p>
    </form>
  );
}

export default function CarteReel({ sujet: s, reel: r, reels, jour, onChange }: { sujet: SujetVue; reel: ReelVue; reels: ReelsVue; /** Le jour de la page : un Reel d'un autre jour le dit. */ jour: string; onChange: () => unknown }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [occupe, setOccupe] = useState(false);
  const [valide, setValide] = useState(false);
  const [demande, setDemande] = useState(false);
  const [lu, setLu] = useState(false);
  const [reglagesEnCours, setReglagesEnCours] = useState(false);
  const [texteOuvert, setTexteOuvert] = useState(false);
  const reglages = useRef<ReglagesRef>(null);
  const titre = insecables(titreReel(s, r));
  const aRegarder = r.affichage === "a_regarder", rate = r.affichage === "rate";
  const voulue = aRegarder || rate ? "grande" : r.affichage === "programme" || r.affichage === "en_brouillon" ? "partant" : "courte";
  // La page se relit seule : la carte ne change pas de forme sous les doigts, sa saisie y serait perdue.
  const [forme, setForme] = useState<"grande" | "partant" | "courte">(voulue);
  if (forme !== voulue && !demande && !reglagesEnCours && !texteOuvert) setForme(voulue);

  const agir = async (f: () => Promise<unknown>) => {
    setOccupe(true);
    reglages.current?.fermer();
    try { await f(); } catch (e) { toast({ title: erreurReel(e, t), variant: "destructive" }); } finally { await onChange(); setOccupe(false); setValide(false); }
  };
  const valider = () => {
    if (texteOuvert) { toast({ title: t("edito.reel.texteOuvert"), variant: "destructive" }); return; }
    return agir(async () => {
      setValide(true);
      if (!(await (reglages.current?.enregistrer() ?? true))) return;
      const x = await reelsApi.valider(r);
      if (x.etat === "en_ligne") toast({ title: t("edito.reel.pasRenvoye") });
      else if (x.le && r.depart && x.le !== r.depart.le) toast({ title: insecables(t("edito.reel.autreHeure", { quand: momentDit(x.le, t, i18n.language) })) });
    });
  };
  const annuler = () => agir(async () => { const x: ResultatGeste = await reelsApi.annuler(r.id); if (x.etat === "en_ligne") toast({ title: t("edito.reel.dejaEnLigne") }); });
  const demander = (texte: string) => agir(async () => { await reelsApi.demander(r.id, texte); setDemande(false); });
  const ecarter = <Button variant="ghost" className="h-11 text-foreground" disabled={occupe} aria-label={t("edito.ecarterSujet", { sujet: nomSujet(s) })} onClick={() => agir(() => editionApi.ecarter(s.id))}>{t("edito.ecarter")}</Button>;
  const boutonDemande = <Button variant="outline" className={`h-11 shadow-none ${CONTOUR}`} disabled={occupe} onClick={() => setDemande(true)}>{t("edito.reel.demander")}</Button>;
  const formulaire = <Demande passage={reels.passageDemande} occupe={occupe} onEnvoyer={demander} onFermer={() => setDemande(false)} />;

  const reglagesVue = <ReglagesReel reel={r} fige={occupe} onChange={onChange} reglages={reglages} onSaisie={setReglagesEnCours} />;
  const texteVue = <TexteReel reel={r} prochainPassage={reels.prochainPassage} onChange={onChange} onSaisie={setTexteOuvert} />;

  const entete = (
    <header className="min-w-0 space-y-1">
      <p className="text-[14px] text-muted-foreground">{[s.jour !== jour ? majuscule(jourAffiche(s.jour, i18n.language, { weekday: "long", day: "numeric", month: "long" })) : null, nomSujet(s)].filter(Boolean).join(" · ")}</p>
      <h2 className="text-[20px] font-semibold leading-snug text-foreground sm:text-[22px]">{titre}</h2>
      {aRegarder && forme !== "grande" && <p role="status" className="text-[16px] font-medium text-foreground">{insecables(t("edito.reel.videoArrivee"))}</p>}
      {!aRegarder && <p role="status" className={`text-[16px] ${rate ? "text-destructive" : r.affichage === "programme" ? "font-medium text-primary" : "text-foreground"}`}>{insecables(phraseReel(r, reels.prochainPassage, t, i18n.language))}</p>}
      {/* « raison » d'un Reel encore ouvert : ce que Naya ou Claude n'a pas pu changer. */}
      {r.raison && !rate && r.affichage !== "arrete" && <p className="text-[15px] text-foreground">{insecables(r.raison)}</p>}
      {r.demande && !aRegarder && <p className="text-[15px] text-muted-foreground">{t("edito.reel.taDemande", { texte: r.demande })}</p>}
    </header>
  );

  if (forme === "grande") {
    return (
      <article className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:gap-6">
          {r.video && <video controls playsInline preload="metadata" src={debutDe(r.video.url)} aria-label={t("edito.reel.video", { titre })} className="aspect-[9/16] w-full max-w-[300px] shrink-0 self-center rounded-2xl bg-muted md:w-[270px] md:self-start" />}
          <div className="min-w-0 flex-1 space-y-4">
            {entete}
            {demande ? formulaire : (
              <>
                {reglagesVue}
                <div className="flex flex-wrap items-center gap-2">
                  <Button className="h-11" disabled={occupe} onClick={valider}>{t(valide ? "edito.reel.validation" : rate ? "edito.reel.reessayer" : "edito.reel.valider")}</Button>
                  {rate ? <Button variant="outline" className="h-11" disabled={occupe} onClick={annuler}>{t("edito.reel.revenir")}</Button> : <>{boutonDemande}{ecarter}</>}
                </div>
                {r.depart && <p className="text-[15px] leading-relaxed text-muted-foreground">{insecables(t(reels.direct ? "edito.reel.direct" : "edito.reel.brouillon", { quand: momentDit(r.depart.le, t, i18n.language) }))}</p>}
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-7 pt-3">
          {r.texte && <details className={REPLI}><summary className={RESUME}>{t("edito.reel.texte")}</summary>{texteVue}</details>}
          <Pourquoi sujet={s} avecThese />
          <Sources sujet={s} images={r.images} className={REPLI} />
        </div>
      </article>
    );
  }

  const ecartable = s.etat === "a_relire" && r.affichage !== "arrete";
  const partant = forme === "partant";
  return (
    <article className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {r.video ? <video muted playsInline preload="metadata" src={debutDe(r.video.url)} aria-hidden="true" tabIndex={-1} className="aspect-[9/16] w-[56px] shrink-0 rounded-lg bg-muted" /> : <div aria-hidden="true" className="aspect-[9/16] w-[56px] shrink-0 rounded-lg bg-muted" />}
        <div className="min-w-0 flex-1 basis-[200px]">{entete}</div>
        {partant ? <Button variant="ghost" className="h-11 text-foreground" disabled={occupe} onClick={annuler}>{t("edito.reel.annulerDepart")}</Button>
          : r.texte && <Button variant="ghost" className="h-11 text-foreground" aria-expanded={lu} onClick={() => setLu((x) => !x)}>{t(lu ? "edito.reel.fermerTexte" : "edito.reel.lireTexte")}</Button>}
      </div>
      {lu && !partant && (
        <div className="space-y-3 border-t border-border pt-3">
          {texteVue}
          {reglagesModifiables(r) && reglagesVue}
          {demande && texteModifiable(r) ? formulaire : (texteModifiable(r) || ecartable) && <div className="flex flex-wrap gap-2">{texteModifiable(r) && boutonDemande}{ecartable && ecarter}</div>}
        </div>
      )}
      {/* Le texte d'abord : le reste ne s'ouvre qu'avec lui, ou quand il n'existe pas encore. */}
      {(lu || partant || !r.texte) && (
        <div className="flex flex-wrap items-start gap-x-7">
          {partant && <details className={REPLI}><summary className={RESUME}>{t("edito.reel.reglages")}</summary><div className="pb-3 pt-1">{reglagesVue}</div></details>}
          {partant && <details className={REPLI}><summary className={RESUME}>{t("edito.reel.texte")}</summary>{texteVue}</details>}
          <Pourquoi sujet={s} avecThese />
          <Sources sujet={s} images={r.images} className={REPLI} />
          {!r.texte && ecartable && <span className="ml-auto">{ecarter}</span>}
        </div>
      )}
    </article>
  );
}
