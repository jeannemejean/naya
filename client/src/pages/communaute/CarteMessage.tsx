// Communauté (chantier 4) : une carte de message. « À toi » : réponse proposée éditable, Envoyer /
// Ignorer / Ajouter aux prospects, compte à rebours d'un message privé. Journal : Annuler la réponse
// en attente, Supprimer la réponse envoyée, Ré-afficher un commentaire masqué. Tout : reclasser.
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "wouter";
import { Clock, EyeOff, MessageCircle, Sparkles, UserPlus, UserRound } from "lucide-react";
import type { PropositionVue } from "@shared/agent";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { lienProspect } from "@/lib/lien-tache";
import { arobase, communauteApi, tempsRestant, type OngletCommunaute, type VueMessage } from "@/lib/communaute";

/** La fiche du prospect qui a écrit ce message. */
export function LienFiche({ leadId }: { leadId: number }) {
  const { t } = useTranslation();
  return (
    <Button asChild variant="ghost" className="min-h-[44px]">
      <Link href={lienProspect(leadId)}><UserRound className="mr-1.5 h-4 w-4" aria-hidden />{t("communaute.voirSaFiche")}</Link>
    </Button>
  );
}

const MESSAGES_A_TOI = ["a_toi", "a_verifier", "fenetre_fermee"];

export default function CarteMessage({
  message, compte, onglet, enAvant, onChange, onRegle,
}: {
  message: VueMessage; compte: string; onglet: OngletCommunaute; enAvant: boolean;
  onChange: () => void; onRegle: (p: PropositionVue) => void;
}) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [texte, setTexte] = useState(message.brouillon ?? "");
  const [occupe, setOccupe] = useState(false);
  const [maintenant, setMaintenant] = useState(() => new Date());
  useEffect(() => setTexte(message.brouillon ?? ""), [message.id, message.brouillon]);
  useEffect(() => {
    if (!message.finFenetre) return;
    const id = window.setInterval(() => setMaintenant(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, [message.finFenetre]);

  const prive = message.type === "message_prive";
  const fenetreFermee = message.statut === "fenetre_fermee" || (prive && message.finFenetre != null && new Date(message.finFenetre) <= maintenant);
  const heure = (iso: string) => new Date(iso).toLocaleString(i18n.language, { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

  const agir = async (f: () => Promise<any>, succes?: string) => {
    setOccupe(true);
    try {
      const r = await f();
      if (succes) toast({ title: succes });
      onChange();
      return r;
    } catch {
      toast({ title: t("communaute.erreur"), variant: "destructive" });
      onChange();
      return null;
    } finally {
      setOccupe(false);
    }
  };
  const envoyer = async () => {
    const r = await agir(() => communauteApi.envoyer(message.id, texte.trim()), t("communaute.envoye"));
    if (r?.proposition) onRegle(r.proposition);
  };
  const ajouterAuxProspects = async () => {
    const r = await agir(() => communauteApi.prospect(message.id));
    if (!r) return;
    toast({ title: t(r.existait ? "communaute.dejaProspect" : "communaute.ajouteAuxProspects") });
    // La fiche ouverte juste après doit déjà connaître ce prospect.
    qc.invalidateQueries({ queryKey: ["/api/leads"] });
  };
  const fiche = message.leadId != null && <LienFiche leadId={message.leadId} />;

  return (
    <article
      id={`message-${message.id}`}
      aria-labelledby={`auteur-${message.id}`}
      className={cn(
        "rounded-2xl border bg-card p-4 space-y-3 transition-shadow",
        enAvant ? "border-[var(--v2-vert,var(--primary))] ring-4 ring-[color:var(--v2-sauge,#DFE6C9)]" : "border-border",
      )}
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
        <span id={`auteur-${message.id}`} className="text-[15px] font-semibold text-foreground">{arobase(message.auteurHandle)}</span>
        <span>· {compte}</span>
        <span>· {heure(message.recuLe)}</span>
        {message.important && <span className="rounded-full bg-[var(--v2-rose,#f4dcd6)] px-2 py-0.5 text-[12px] font-medium text-foreground">{t("communaute.important")}</span>}
        {message.prospect && <span className="rounded-full bg-[var(--v2-sable,#efe6d2)] px-2 py-0.5 text-[12px] font-medium text-foreground">{t("communaute.prospectPossible")}</span>}
      </header>

      <p className="flex items-start gap-2 text-[13px] text-muted-foreground">
        <MessageCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span className="line-clamp-2">{prive ? t("communaute.messagePrive") : message.legendePost ? t("communaute.sousLePost", { legende: message.legendePost }) : t("communaute.commentaire")}</span>
      </p>

      <blockquote className="whitespace-pre-wrap break-words rounded-xl bg-muted/60 px-3 py-2 text-[15px] leading-[1.5] text-foreground">{message.texte}</blockquote>
      {message.raison && <p className="text-[13px] text-muted-foreground">{t("communaute.raison", { raison: message.raison })}</p>}

      {onglet === "a_toi" && MESSAGES_A_TOI.includes(message.statut) && (
        fenetreFermee ? (
          <div className="space-y-2">
            <p className="text-[14px] text-foreground">{t("communaute.fenetreFermee")}</p>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" className="min-h-[44px]"><a href="https://www.instagram.com/direct/inbox/" target="_blank" rel="noreferrer">{t("communaute.ouvrirInstagram")}</a></Button>
              <Button variant="ghost" className="min-h-[44px]" disabled={occupe} onClick={() => agir(() => communauteApi.ignorer(message.id))}>{t("communaute.cestFait")}</Button>
              {fiche}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {message.statut === "a_verifier" && <p className="text-[13px] text-destructive">{t("communaute.aVerifier")}</p>}
            {prive && message.finFenetre && (
              <p className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
                <Clock className="h-4 w-4" aria-hidden />{t("communaute.fenetre", { temps: tempsRestant(message.finFenetre, maintenant) })}
              </p>
            )}
            <label className="sr-only" htmlFor={`reponse-${message.id}`}>{t("communaute.reponseProposee")}</label>
            <Textarea id={`reponse-${message.id}`} value={texte} onChange={(e) => setTexte(e.target.value)} rows={3} className="text-[15px]" placeholder={t("communaute.ecrireReponse")} />
            <div className="flex flex-wrap gap-2">
              <Button className="min-h-[44px]" disabled={occupe || !texte.trim()} onClick={envoyer}>{t("communaute.envoyer")}</Button>
              <Button variant="outline" className="min-h-[44px]" disabled={occupe} onClick={() => agir(() => communauteApi.ignorer(message.id))}>{t("communaute.ignorer")}</Button>
              {fiche || (
                <Button variant="ghost" className="min-h-[44px]" disabled={occupe} onClick={ajouterAuxProspects}>
                  <UserPlus className="mr-1.5 h-4 w-4" aria-hidden />{t("communaute.ajouterAuxProspects")}
                </Button>
              )}
            </div>
          </div>
        )
      )}

      {onglet === "journal" && (
        <div className="space-y-2">
          {(message.texteEnvoye || message.brouillon) && message.statut !== "masque" && (
            <p className="flex items-start gap-2 text-[14px] text-foreground">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--v2-vert,var(--primary))]" aria-hidden />
              <span>{message.texteEnvoye ?? message.brouillon}</span>
            </p>
          )}
          {message.statut === "reponse_en_attente" && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-muted-foreground">{t("communaute.partira", { heure: message.envoyerApres ? heure(message.envoyerApres) : "" })}</span>
              <Button variant="outline" className="min-h-[44px]" disabled={occupe} onClick={() => agir(() => communauteApi.annuler(message.id), t("communaute.annulee"))}>{t("communaute.annuler")}</Button>
            </div>
          )}
          {message.statut === "repondu_naya" && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-muted-foreground">{t("communaute.envoyeeParNaya")}</span>
              {!prive && <Button variant="outline" className="min-h-[44px]" disabled={occupe} onClick={() => agir(() => communauteApi.supprimerReponse(message.id), t("communaute.supprimee"))}>{t("communaute.supprimerReponse")}</Button>}
            </div>
          )}
          {message.statut === "masque" && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground"><EyeOff className="h-4 w-4" aria-hidden />{t("communaute.masque")}</span>
              <Button variant="outline" className="min-h-[44px]" disabled={occupe} onClick={() => agir(() => communauteApi.reafficher(message.id))}>{t("communaute.reafficher")}</Button>
            </div>
          )}
          {message.statut === "annule" && <p className="text-[13px] text-muted-foreground">{t("communaute.statutAnnule")}</p>}
        </div>
      )}

      {onglet === "tout" && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-muted-foreground">{t(`communaute.categories.${message.categorieCorrigee ?? message.categorie ?? "nouveau"}`)}</span>
          {(message.categorieCorrigee ?? message.categorie) === "simple" && (
            <Button variant="ghost" className="min-h-[44px]" disabled={occupe} onClick={() => agir(() => communauteApi.reclasser(message.id, "a_toi"), t("communaute.noteRetenue"))}>{t("communaute.pasSimple")}</Button>
          )}
          {(message.categorieCorrigee ?? message.categorie) === "a_toi" && (
            <Button variant="ghost" className="min-h-[44px]" disabled={occupe} onClick={() => agir(() => communauteApi.reclasser(message.id, "simple"), t("communaute.noteRetenue"))}>{t("communaute.etaitSimple")}</Button>
          )}
          {fiche}
        </div>
      )}
    </article>
  );
}
