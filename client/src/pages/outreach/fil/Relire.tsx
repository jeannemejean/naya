// « Relire » : une personne à la fois, ses messages, une décision. « Programmer l'envoi » vaut accord ET
// départ : plus de validation d'un côté et de lancement de l'autre.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "wouter";
import { ArrowLeft, Check, Linkedin, Loader2, Mail } from "lucide-react";
import type { MessageARelire, PersonneARelire, RefusProgrammation, VueRelire } from "@shared/fil-prospection";
import { BOUTON, BOUTON_FORT, CARTE, CHAMP, GRIS, LIEN, TITRE_PAGE } from "@/components/strategies/formes";
import { toast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { useEditStepMessage } from "../useEcriture";
import { useLeads, useUpdateCampaign } from "../useOutreach";
import { annoncer, annoncerRefus } from "./annonce";
import { contact, jourPrevu, prochainARelire, urlCampagne } from "./fil-affichage";
import { qui } from "./Groupe";
import { SonAdresse } from "./Rajouter";
import { aCorriger, autour, genreDuMessage, LIMITE_NOTE_LINKEDIN } from "./relire-logique";
import { changerEtape, cleRelire, deprogrammer, useProgrammer, useRelire } from "./useFil";

type Refus = { leadId: number; raison: RefusProgrammation; defauts?: { code: string; raison: string }[] };

export default function Relire({ campagne, personneId }: { campagne: any; personneId: number | null }) {
  const { t, i18n } = useTranslation();
  const [, naviguer] = useLocation();
  const id: number = campagne.id;
  const { data, isError, isFetching, refetch } = useRelire(id);
  const { data: fiches } = useLeads();
  const programmer = useProgrammer(id);
  const majCampagne = useUpdateCampaign(id);
  const [courante, setCourante] = useState<number | null>(personneId);
  // Décidées ici : elles quittent la pile tout de suite, sans attendre la relecture du serveur.
  const [programmees, setProgrammees] = useState<number[]>([]);
  const [ecartees, setEcartees] = useState<number[]>([]);
  const [refus, setRefus] = useState<Refus | null>(null);
  const [adresse, setAdresse] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const titre = useRef<HTMLHeadingElement>(null);
  const retour = () => naviguer(urlCampagne(id));

  const faites = new Set([...programmees, ...ecartees]);
  const pile = (data?.personnes ?? []).filter((p) => !faites.has(p.id));
  const p = pile.find((x) => x.id === courante) ?? pile[0];
  const premiere = useRef(true);
  useEffect(() => {
    if (premiere.current) { premiere.current = false; return; }
    setRefus(null);
    titre.current?.focus();
    titre.current?.scrollIntoView({ block: "center" });
  }, [p?.id]);

  const entete = (
    <button type="button" className={cn(LIEN, "mb-3 gap-2 no-underline hover:underline")} onClick={retour}>
      <ArrowLeft className="h-5 w-5" aria-hidden />{t("prospectionFil.relire.arreter")}
    </button>
  );
  if (!data) {
    return (
      <div className="max-w-[800px]">{entete}
        {isError ? (
          <div role="alert" className={cn(CARTE, "flex flex-wrap items-center justify-between gap-4 p-6")}>
            <p>{t("prospectionFil.relire.echec")}</p>
            <button type="button" className={BOUTON_FORT} disabled={isFetching} onClick={() => refetch()}>{t("prospectionFil.campagne.reessayer")}</button>
          </div>
        ) : <p role="status" className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{t("common.loading")}</p>}
      </div>
    );
  }
  if (!p) {
    return (
      <div className="max-w-[800px]">
        <section className={cn(CARTE, "p-6")}>
          <h1 className={TITRE_PAGE}>{t("prospectionFil.relire.fini")}</h1>
          <p className={cn("mb-4 mt-1", GRIS)}>{t("prospectionFil.relire.finiTexte")}</p>
          <button type="button" className={BOUTON_FORT} onClick={retour}>{campagne.name}</button>
        </section>
      </div>
    );
  }

  const total = pile.length + faites.size, rang = faites.size + 1;
  // Programmées ici mais encore dans la réponse d'avant : leur jour n'est plus libre.
  const prises = data.personnes.filter((x) => programmees.includes(x.id) && !x.reprise).length;
  const depart = data.depart.creneaux[prises];
  const jour = depart ? jourPrevu(i18n.language, depart) : null;
  const premier = p.messages[0];
  const suivre = (sortie: number) => {
    const suite = prochainARelire(pile.filter((x) => x.id !== sortie), sortie);
    const rang = pile.findIndex((x) => x.id === sortie);
    setCourante(pile[rang + 1]?.id ?? suite);
    if (pile.length === 1) retour();
  };
  const rendre = (x: number) => { setProgrammees((l) => l.filter((i) => i !== x)); setEcartees((l) => l.filter((i) => i !== x)); setCourante(x); };

  const lancer = (forcer: boolean) => programmer.mutate({ leadIds: [p.id], ...(forcer ? { forcer: true } : {}) }, {
    onSuccess: ({ programmes, refus: non }) => {
      const fait = programmes.find((x) => x.leadId === p.id);
      if (!fait) return setRefus(non.find((x) => x.leadId === p.id) ?? { leadId: p.id, raison: "echec" });
      setProgrammees((l) => [...l, p.id]);
      annoncer(t, p.reprise ? t("prospectionFil.relire.repris", { nom: p.nom }) : t("prospectionFil.relire.programme", { nom: p.nom, jour: jourPrevu(i18n.language, fait.le) }), async () => {
        const { partis } = await deprogrammer(id, [p.id]);
        if (partis.length) return t("prospectionFil.dejaParti");
        rendre(p.id);
      });
      suivre(p.id);
    },
    onError: (e) => annoncerRefus(t, e),
  });
  const ecarter = async () => {
    const avant = fiches?.find((l) => l.id === p.id)?.stage || "messages_ready";
    setOccupe(true);
    try {
      await changerEtape(p.id, "no_follow");
      setEcartees((l) => [...l, p.id]);
      annoncer(t, t("prospectionFil.relire.ecarte", { nom: p.nom }), async () => { await changerEtape(p.id, avant); rendre(p.id); });
      suivre(p.id);
    } catch { toast({ title: t("common.gesteRate"), variant: "destructive" }); } finally { setOccupe(false); }
  };
  const bloque = aCorriger(p) || refus?.raison === "a_revoir" || refus?.raison === "collegue_a_repondu";
  const pris = occupe || programmer.isPending;
  const enPause = campagne.status !== "active";

  return (
    <div className="max-w-[800px]">
      {entete}
      <div className="mb-5 mt-1 flex gap-1.5" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < faites.size ? "bg-naya-salvia" : i === faites.size ? "bg-primary" : "bg-border")} />)}
      </div>
      <p className={cn("text-[15px]", GRIS)}>{t("prospectionFil.relire.rang", { rang, total })}</p>
      <h1 ref={titre} tabIndex={-1} className={cn(TITRE_PAGE, "outline-none")}>{p.nom}</h1>
      <p className={cn("mt-0.5 text-[17px]", GRIS)}>{qui(p)}</p>
      <p className={cn("mb-2 text-[15px]", GRIS)}>{contact(t, p)}</p>
      {p.pourquoi && <p className="mb-5"><strong className="font-semibold">{t("prospectionFil.relire.pourquoi")}</strong> {p.pourquoi}</p>}
      {p.raison && <p className={cn(CARTE, "mb-3.5 px-5 py-4")}>{p.raison}</p>}

      {p.messages.map((m, i) => <Message key={`${p.id}-${m.stepId}`} campagneId={id} personne={p} m={m} quand={quandPart(t, m, i === 0 ? (p.reprise ? null : jour) : undefined)} />)}

      {!p.email && p.emailCherche && p.linkedin && (
        <p className={cn("text-[15px]", GRIS)}>
          {t("prospectionFil.relire.sansAdresse")}{" "}
          <button type="button" className={cn(LIEN, "min-h-[32px] sm:min-h-[28px]")} onClick={() => setAdresse(true)}>{t("prospectionFil.relire.jeLai")}</button>
        </p>
      )}
      {refus && refus.leadId === p.id && (
        <div role="alert" className={cn(CARTE, "mt-3.5 px-5 py-4")}>
          <p>{t(`prospectionFil.refus.${refus.raison}`)}</p>
          {refus.defauts?.map((d, i) => <p key={i} className={GRIS}>{d.raison}</p>)}
        </div>
      )}

      <div className={cn(CARTE, "sticky bottom-3 z-10 mt-5 flex flex-wrap items-center gap-2.5 px-4 py-3.5 shadow-cocon sm:px-5")}>
        <p className={cn("flex-[1_1_220px] text-[15px]", GRIS)}>
          {enPause ? t("prospectionFil.campagne.enPause")
            : !premier ? t("prospectionFil.relire.part.personne")
              : p.reprise ? t("prospectionFil.relire.part.reprise")
                : jour ? t(`prospectionFil.relire.part.${premier.canal}`, { jour }) : t("prospectionFil.relire.part.sansJour")}
        </p>
        <button type="button" className={cn(LIEN, "px-2")} disabled={pris} onClick={() => void ecarter()}>{t("prospectionFil.relire.ecarter")}</button>
        {pile.length > 1 && <button type="button" className={BOUTON} disabled={pris} onClick={() => setCourante(prochainARelire(pile, p.id))}>{t("prospectionFil.relire.plusTard")}</button>}
        {enPause ? (
          <button type="button" className={BOUTON_FORT} disabled={majCampagne.isPending} onClick={() => majCampagne.mutate({ status: "active" })}>{t("prospectionFil.campagne.reprendre")}</button>
        ) : premier && (
          <button type="button" className={BOUTON_FORT} disabled={pris} onClick={() => lancer(bloque)}>
            {programmer.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {t(bloque ? "prospectionFil.relire.programmerQuandMeme" : "prospectionFil.relire.programmer")}
          </button>
        )}
      </div>
      {adresse && <SonAdresse personne={p} onFermer={() => setAdresse(false)} />}
    </div>
  );
}

/** « lundi 4 janvier » pour le premier, puis « le lendemain, si l'invitation est acceptée ». */
function quandPart(t: ReturnType<typeof useTranslation>["t"], m: MessageARelire, jour?: string | null): string {
  if (jour !== undefined) return jour ?? "";
  const n = m.apresJours ?? 0;
  const delai = n === 0 ? t("prospectionFil.relire.quand.memeJour") : n === 1 ? t("prospectionFil.relire.quand.lendemain") : t("prospectionFil.relire.quand.jours", { count: n });
  return [delai, m.condition && t(`prospectionFil.relire.quand.${m.condition}`)].filter(Boolean).join(", ");
}

function Message({ campagneId, personne, m, quand }: { campagneId: number; personne: PersonneARelire; m: MessageARelire; quand: string }) {
  const { t } = useTranslation();
  const enregistrer = useEditStepMessage(personne.id);
  const [edition, setEdition] = useState<{ texte: string; sujet: string } | null>(null);
  const Icone = m.canal === "email" ? Mail : Linkedin;
  const champ = `message-${personne.id}-${m.stepId}`;
  const garder = (texte: string, sujet: string | null) => enregistrer.mutate({ stepId: m.stepId, body: texte, subject: sujet }, {
    onSuccess: () => {
      // Un texte écrit par elle est souverain : ni reproche, ni date à remettre.
      queryClient.setQueryData<VueRelire>([cleRelire(campagneId)], (v) => v && {
        ...v, personnes: v.personnes.map((x) => (x.id !== personne.id ? x : { ...x, messages: x.messages.map((y) => (y.stepId === m.stepId ? { ...y, texte, sujet, ecrit: true, defauts: [], correction: null } : y)) })),
      });
      setEdition(null);
      toast({ title: t("prospectionFil.relire.garde") });
    },
    onError: () => toast({ title: t("common.gesteRate"), variant: "destructive" }),
  });
  const [avant, mis, apres] = autour(m.texte, m.correction?.apres);
  const trop = !!edition && m.canal === "linkedin" && edition.texte.length > LIMITE_NOTE_LINKEDIN;

  return (
    <article className={cn(CARTE, "mb-3.5 px-5 py-5 sm:px-6")}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className={cn("flex items-center gap-2 text-[15px] font-semibold", GRIS)}>
          <Icone className="h-[18px] w-[18px] shrink-0" aria-hidden />
          <span>{[t(`prospectionFil.relire.genre.${genreDuMessage(m)}`), quand].filter(Boolean).join(" · ")}</span>
        </p>
        {!edition && m.ecrit && <button type="button" className={LIEN} aria-label={`${t("prospectionFil.relire.modifier")} : ${t(`prospectionFil.relire.genre.${genreDuMessage(m)}`)}`} onClick={() => setEdition({ texte: m.texte, sujet: m.sujet ?? "" })}>{t("prospectionFil.relire.modifier")}</button>}
      </div>
      {edition ? (
        <div className="space-y-3">
          {m.canal === "email" && (
            <div>
              <label htmlFor={`${champ}-o`} className="mb-1 block text-[15px] font-semibold">{t("prospectionFil.relire.objet")}</label>
              <input id={`${champ}-o`} className={CHAMP} value={edition.sujet} onChange={(e) => setEdition({ ...edition, sujet: e.target.value })} />
            </div>
          )}
          <div>
            <label htmlFor={champ} className="mb-1 block text-[15px] font-semibold">{t("prospectionFil.relire.texte")}</label>
            <textarea id={champ} autoFocus rows={Math.min(16, Math.max(6, edition.texte.split("\n").length + 2))} className={CHAMP} value={edition.texte} onChange={(e) => setEdition({ ...edition, texte: e.target.value })} />
            {m.canal === "linkedin" && <p className={cn("mt-1 text-[14px] tabular-nums", trop ? "text-destructive" : GRIS)}>{t("prospectionFil.relire.longueur", { n: edition.texte.length, max: LIMITE_NOTE_LINKEDIN })}</p>}
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button type="button" className={BOUTON} disabled={enregistrer.isPending || (!edition.texte.trim() && !m.invitation)} onClick={() => garder(edition.texte.trim(), m.canal === "email" ? edition.sujet.trim() || null : m.sujet)}>{t("prospectionFil.relire.garder")}</button>
            <button type="button" className={cn(LIEN, "px-2")} disabled={enregistrer.isPending} onClick={() => setEdition(null)}>{t("prospectionFil.relire.annuler")}</button>
          </div>
        </div>
      ) : !m.ecrit ? <p className={GRIS}>{t("prospectionFil.relire.pasEcrit")}</p>
        : !m.texte.trim() ? <p className={GRIS}>{t("prospectionFil.relire.sansNote")}</p> : (
          <>
            {m.sujet && <p className="mb-2 font-semibold">{m.sujet}</p>}
            <p className="whitespace-pre-wrap break-words">{avant}{mis && <mark className="rounded bg-accent px-0.5 text-foreground">{mis}</mark>}{apres}</p>
          </>
        )}
      {!edition && m.correction && (
        <p className="mt-3.5 flex items-start gap-2.5 rounded-champ bg-accent px-3.5 py-2.5 text-[15px]">
          <Check className="mt-0.5 h-[18px] w-[18px] shrink-0" aria-hidden />
          <span>
            {t("prospectionFil.relire.correction", { avant: m.correction.avant })}{" "}
            <button type="button" className="font-semibold underline underline-offset-[3px]" disabled={enregistrer.isPending}
              onClick={() => garder(m.texte.replace(m.correction!.apres, m.correction!.avant), m.sujet)}>{t("prospectionFil.relire.remettre")}</button>
          </span>
        </p>
      )}
      {!edition && m.defauts.length > 0 && (
        <div className="mt-3.5 rounded-champ border border-[var(--contour)] px-3.5 py-2.5 text-[15px]">
          <p className="font-semibold">{t("prospectionFil.refus.a_revoir")}</p>
          {m.defauts.map((d, i) => <p key={i}>{d.raison}</p>)}
        </div>
      )}
    </article>
  );
}
