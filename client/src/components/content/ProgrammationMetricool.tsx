// Bloc « Publication » de la fenêtre du calendrier, pour un projet relié à une marque Metricool : le
// compte de la marque (jamais celui relié à Naya), et la même validation que l'atelier. Un seul chemin.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarCheck, Loader2, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { EtatMetricool } from "@/components/connexions/EnvoiMetricool";
import { confirmerMalgreValidation, useEtatValidation } from "@/components/validation/ValidationPost";
import { devalider, valider } from "@/pages/atelier/api";
import { genreDuPost, manquesPourValider, type Manque } from "@shared/atelier";
import type { AnnonceMetricool } from "@shared/envoi-metricool";
import { nomReseau } from "@shared/formats-reseaux";
import type { GenreMedia } from "@shared/programmation";

export interface PostAnnonce {
  id: number;
  reseau: string;
  postFormat: string | null;
  medias: GenreMedia[];
  /** Son texte enregistré est encore la consigne de Naya. */
  aRediger: boolean;
  texte: string;
  publieLe: string | null;
}

/** Ce qui manque pour programmer, sur le texte et la date à l'écran. La consigne n'est jamais un texte. */
export function manquesFenetre(post: PostAnnonce, body: string, scheduledFor: Date | undefined, maintenant: Date): Manque[] {
  const consigne = post.aRediger && body.trim() === post.texte.trim();
  const manques = manquesPourValider({ genre: genreDuPost({ postFormat: post.postFormat }), body, scheduledFor: scheduledFor ?? null, medias: post.medias, maintenant });
  return consigne ? ["redaction", ...manques.filter((m) => m !== "texte")] : manques;
}

export default function ProgrammationMetricool({ annonce, post, body, title, scheduledFor, quand, onChange, onValide, onModifier }: {
  annonce: AnnonceMetricool;
  post: PostAnnonce;
  body: string;
  title: string;
  scheduledFor?: Date;
  quand: (d: string | Date | null | undefined) => string | null;
  onChange: () => void;
  /** Validé : la fenêtre se ferme (elle tient encore l'ancien état du post). */
  onValide: () => void;
  /** Dévalidé : le post redevient modifiable dans la fenêtre. */
  onModifier: () => void;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [occupe, setOccupe] = useState(false);
  const { data: etatClient } = useEtatValidation(post.id);
  const petit = "text-sm text-foreground";

  if (annonce.par === "externe") return <p className={petit}>{t("programmation.metricool.externe")}</p>;
  if (annonce.par === "a_la_main") return <p className={petit}>{t("programmation.metricool.aLaMain")}</p>;
  if (annonce.par === "publie") return <p className={petit}>{t("programmation.metricool.publie", { date: quand(post.publieLe) ?? "", ou: nomReseau(post.reseau) })}</p>;
  if (annonce.par === "refus") return <p className={petit}>{annonce.message}</p>;

  const reseau = nomReseau(post.reseau);
  const ou = t(`programmation.metricool.ou.${annonce.compte ?? "marque"}`, { reseau, marque: annonce.marque });
  if (post.publieLe) return <p className={petit}>{t("programmation.metricool.publie", { date: quand(post.publieLe) ?? "", ou })}</p>;

  const erreur = (e: any) => toast({ title: t(`atelier.erreurs.${e?.message}`, { defaultValue: t("atelier.erreurs.inconnue") }), variant: "destructive" });
  const programmer = async () => {
    if (!confirmerMalgreValidation(etatClient?.statut, t("validationClient.post.avertissement"))) return;
    setOccupe(true);
    try {
      const r = await valider(post.id, { body, title, ...(scheduledFor ? { scheduledFor: scheduledFor.toISOString() } : {}) });
      onChange();
      if (r.statut === "manques") {
        toast({ title: t("atelier.manquesTitre"), description: r.manques.map((m) => t(`atelier.manques.${m}`)).join(" "), variant: "destructive" });
        return;
      }
      if (r.statut === "refus_metricool") {
        toast({ title: t("atelier.envoiMetricool.refus"), description: r.message, variant: "destructive" });
        return;
      }
      const date = quand(scheduledFor) ?? "";
      if (r.statut !== "metricool") toast({ title: t(r.statut === "programme" ? "atelier.programmeToast" : "atelier.aPublierToast", { quand: date }) });
      else if (r.envoi === "incomplet" || r.envoi === "echec") toast({ title: t("atelier.envoiMetricool.toastEchec"), description: r.message, variant: "destructive" });
      else toast({ title: t(r.envoi === "brouillon" ? "atelier.envoiMetricool.toastBrouillon" : r.envoi === "attente_client" ? "atelier.envoiMetricool.toastAttenteClient" : "atelier.envoiMetricool.toastProgramme", { quand: date }) });
      onValide();
    } catch (e) { onChange(); erreur(e); }
    finally { setOccupe(false); }
  };
  const modifier = async () => {
    setOccupe(true);
    try {
      const message = await devalider(post.id);
      if (message) toast({ title: t("atelier.envoiMetricool.retraitEchec"), description: message, variant: "destructive" });
      onModifier();
    } catch (e) { erreur(e); }
    finally { setOccupe(false); onChange(); }
  };

  if (annonce.carte.etat) {
    return (
      <div className="space-y-2">
        <EtatMetricool postId={post.id} carte={annonce.carte} quand={quand(scheduledFor) ?? ""} onChange={onChange} />
        <p className="text-[13px] text-muted-foreground first-letter:uppercase">{ou}</p>
        {annonce.carte.etat !== "envoi" && (
          <Button type="button" size="sm" variant="outline" className="gap-1.5" disabled={occupe} onClick={() => { void modifier(); }}>
            {occupe ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PencilLine className="h-3.5 w-3.5" />}
            {t("atelier.modifier")}
          </Button>
        )}
      </div>
    );
  }

  const manques = manquesFenetre(post, body, scheduledFor, new Date());
  const format = [
    post.postFormat ? t(`atelier.formats.${post.postFormat}`) : null,
    post.medias.length > 1 ? t("programmation.metricool.visuels", { count: post.medias.length }) : null,
  ].filter(Boolean).join(", ");
  const sorte = annonce.carte.enBrouillon ? "brouillon" : "pret";
  return (
    <div className="space-y-2.5">
      <p className={petit}>
        {scheduledFor ? t(`programmation.metricool.${sorte}`, { date: quand(scheduledFor) ?? "", ou }) : t("programmation.metricool.sansDate", { ou })}
        {format && ` ${format}.`}
      </p>
      {manques.length > 0 && (
        <ul className="space-y-1" data-testid="manques-fenetre">
          {manques.map((m) => <li key={m} className="text-[13px] text-naya-alerte">{t(`atelier.manques.${m}`)}</li>)}
        </ul>
      )}
      <Button type="button" size="sm" className="gap-1.5" disabled={manques.length > 0 || occupe} onClick={() => { void programmer(); }} data-testid="programmer-metricool">
        {occupe ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarCheck className="h-3.5 w-3.5" />}
        {t(annonce.carte.enBrouillon ? "atelier.carte.envoyerBrouillon" : "programmation.programmer")}
      </Button>
    </div>
  );
}
