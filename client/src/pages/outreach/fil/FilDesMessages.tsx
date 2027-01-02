// Ce qui est parti, ce qui est arrivé, ce qui vient : une ligne par message, le texte à la demande.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, Heart, Loader2, MessageCircle, UserPlus } from "lucide-react";
import type { Lead } from "@shared/schema";
import { BOUTON, BOUTON_FORT, CARTE, GRIS, LIEN } from "@/components/strategies/formes";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { channelMeta } from "../channels";
import { MessageCarte } from "../MessagesProspect";
import { gesteEnAttenteDeRelecture, grouperFil, libelleElement, type ElementFil } from "../suivi-affichage";
import { useInvitationAcceptee, useLinkedInTaskAction } from "../useOutreach";

/** Où en est la lecture de la fiche : voir gesteEnAttenteDeRelecture. */
export type Lecture = { isFetching: boolean; isError: boolean };

/** À la place des boutons, entre le geste enregistré et la fiche relue. */
function GesteNote({ lecture }: { lecture: Lecture }) {
  const { t } = useTranslation();
  return (
    <p role="status" className={cn("mt-2 flex items-center gap-2 text-[15px]", GRIS)}>
      {lecture.isFetching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
      {t(lecture.isFetching ? "outreach.suivi.actions.miseAJour" : "outreach.suivi.actions.ok")}
    </p>
  );
}

const Texte = ({ e }: { e: ElementFil }) => (
  <>
    {e.sujet && <p className="mb-1 font-semibold">{e.sujet}</p>}
    <p className="whitespace-pre-wrap break-words">{e.texte}</p>
  </>
);

/** `ouvert` : le message qui attend une réponse se lit sans cliquer. */
export default function FilDesMessages({ lead, fil, lecture, ouvert }: { lead: Lead; fil: ElementFil[]; lecture: Lecture; ouvert: ElementFil | null }) {
  const { t } = useTranslation();
  if (!fil.length) return null;
  const { principal, nonAcceptee } = grouperFil(fil);
  const prochain = fil.find((e) => e.type === "a_venir");
  const liste = (elements: ElementFil[]) => (
    <ol className="ml-1.5 space-y-4 border-l-2 border-border">
      {elements.map((e, i) => (
        <ElementDuFil key={`${e.type}-${e.stepId ?? "x"}-${e.date ?? i}`} lead={lead} e={e} prochain={e === prochain} ouvert={e === ouvert} lecture={lecture}
          // La condition d'une branche ne se dit qu'une fois, sur son premier message.
          montrerCondition={!!e.conditionAVenir && elements[i - 1]?.conditionAVenir !== e.conditionAVenir} />
      ))}
    </ol>
  );
  return (
    <div className="space-y-4">
      {liste(principal)}
      {nonAcceptee.length > 0 && (
        <details>
          <summary className={cn(LIEN, "cursor-pointer")}>{t("outreach.suivi.brancheNonAcceptee", { count: nonAcceptee.length })}</summary>
          <div className="mt-3">{liste(nonAcceptee)}</div>
        </details>
      )}
    </div>
  );
}

function ElementDuFil({ lead, e, prochain, ouvert, montrerCondition, lecture }: {
  lead: Lead; e: ElementFil; prochain: boolean; ouvert: boolean; montrerCondition: boolean; lecture: Lecture;
}) {
  const { t } = useTranslation();
  const l = libelleElement(e);
  if (e.type === "reaction") {
    const Icone = e.reaction?.genre === "commentaire" ? MessageCircle : e.reaction?.genre === "abonne" ? UserPlus : Heart;
    return (
      <Point couleur="bg-border">
        <p className="flex items-center gap-2 text-[15px]"><Icone className="h-4 w-4 shrink-0" aria-hidden />{t(l.cle, l.params)}</p>
        {e.texte && <p className={cn("line-clamp-2 break-words text-[15px] italic", GRIS)}>« {e.texte} »</p>}
      </Point>
    );
  }
  const { Icon } = channelMeta(e.canal);
  const nom = e.role ? t(`ecriture.messages.roles.${e.role}`) : t("prospectionFil.personne.message");
  const modifiable = e.type === "a_venir" && e.stepId != null && !!e.texte && e.action?.type !== "linkedin_a_envoyer";
  return (
    <Point couleur={e.type === "envoye" || e.type === "recu" ? "bg-naya-salvia" : prochain ? "bg-primary" : "bg-border"}>
      {l.condition && montrerCondition && <p className={cn("text-[14px]", GRIS)}>{t(l.condition)}</p>}
      <p className="flex items-center gap-2"><Icon className="h-4 w-4 shrink-0" aria-hidden /><span>{t(l.cle, { nom, ...l.params })}{e.refuse && <> · {t("prospectionFil.personne.pasArrive")}</>}</span></p>
      {e.sansNote ? <p className={cn("text-[15px]", GRIS)}>{t("outreach.suivi.libelles.sansNote")}</p>
        : !e.texte ? <p className={cn("text-[15px]", GRIS)}>{t("prospectionFil.relire.pasEcrit")}</p> : (
          <details open={ouvert}>
            <summary className={cn(LIEN, "cursor-pointer")}>{t(modifiable ? "prospectionFil.personne.lireModifier" : "prospectionFil.personne.lire")}</summary>
            <div className={cn(CARTE, "mt-1 px-4 py-3")}>
              {modifiable ? (
                <MessageCarte leadId={lead.id} sansEntete m={{
                  stepId: e.stepId!, stepOrder: e.stepOrder ?? 0, channel: e.canal, role: (e.role ?? "relance") as any,
                  subject: e.sujet, body: e.texte, edited: e.edite, qualite: e.qualite, defauts: e.defauts,
                }} />
              ) : <Texte e={e} />}
            </div>
          </details>
        )}
      {e.action?.type === "invitation_acceptee" && <InvitationAcceptee leadId={lead.id} lecture={lecture} />}
    </Point>
  );
}

const Point = ({ couleur, children }: { couleur: string; children: ReactNode }) => (
  <li className="relative pl-5">
    <span aria-hidden="true" className={cn("absolute -left-[7px] top-1.5 h-3 w-3 rounded-full border-2 border-background", couleur)} />
    {children}
  </li>
);

const noteOuRate = (t: ReturnType<typeof useTranslation>["t"]) => ({
  onSuccess: () => toast({ title: t("outreach.suivi.actions.ok") }),
  onError: () => toast({ title: t("outreach.suivi.actions.erreur"), variant: "destructive" as const }),
});

function InvitationAcceptee({ leadId, lecture }: { leadId: number; lecture: Lecture }) {
  const { t } = useTranslation();
  const invitation = useInvitationAcceptee();
  if (gesteEnAttenteDeRelecture(invitation.isSuccess, lecture)) return <GesteNote lecture={lecture} />;
  return <button type="button" className={cn(BOUTON, "mt-1")} disabled={invitation.isPending} onClick={() => invitation.mutate(leadId, noteOuRate(t))}>{t("outreach.suivi.actions.elleAAccepte")}</button>;
}

/** Un message LinkedIn que Jeanne envoie de sa main : le texte sous les yeux, puis « Je l'ai envoyé ». */
export function LinkedinAEnvoyer({ lead, e, lecture }: { lead: Lead; e: ElementFil; lecture: Lecture }) {
  const { t } = useTranslation();
  const envoi = useLinkedInTaskAction();
  if (e.action?.type !== "linkedin_a_envoyer") return null;
  const id = e.action.outreachMessageId;
  if (gesteEnAttenteDeRelecture(envoi.isSuccess, lecture)) return <GesteNote lecture={lecture} />;
  const copier = () => navigator.clipboard.writeText(e.texte).then(() => toast({ title: t("outreach.suivi.actions.copie") }), noteOuRate(t).onError);
  return (
    <div className={cn(CARTE, "px-5 py-4")}>
      <Texte e={e} />
      <div className="mt-4 flex flex-wrap gap-2.5">
        <button type="button" className={BOUTON} onClick={() => void copier()}>{t("outreach.suivi.actions.copier")}</button>
        {lead.linkedinUrl && <a href={lead.linkedinUrl} target="_blank" rel="noopener noreferrer" className={BOUTON}>{t("outreach.suivi.actions.ouvrirLinkedin")}</a>}
        <button type="button" className={BOUTON_FORT} disabled={envoi.isPending} onClick={() => envoi.mutate({ id, quoi: "sent" }, noteOuRate(t))}>{t("outreach.suivi.actions.jeLaiEnvoye")}</button>
        <button type="button" className={cn(LIEN, "px-2")} disabled={envoi.isPending} onClick={() => envoi.mutate({ id, quoi: "skip" }, noteOuRate(t))}>{t("outreach.suivi.actions.passer")}</button>
      </div>
    </div>
  );
}
