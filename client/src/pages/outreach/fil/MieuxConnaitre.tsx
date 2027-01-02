// « Mieux connaître cette personne » : pourquoi lui écrire, sa langue, ses coordonnées, l'analyse de sa
// marque. Replié : rien de tout ça n'est nécessaire pour avancer.
import { useEffect, useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type { Lead } from "@shared/schema";
import type { PersonneFil } from "@shared/fil-prospection";
import { BOUTON, CHAMP, GRIS, LIEN } from "@/components/strategies/formes";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import AuditView from "../AuditView";
import SupprimerProspectsDialog from "../dialogs/SupprimerProspectsDialog";
import LangueProspect from "../LangueProspect";
import { BriefPanel } from "../MessagesProspect";
import { STAGES } from "../stages";
import type { LangueSuivi } from "../suivi-affichage";
import { useEmailFinder, useEnrichLead, useProspectionStatus, useTrouverEmail, useUpdateLead } from "../useOutreach";
import { codeRefus } from "./useFil";

export default function MieuxConnaitre({ lead, personne, langue, onReecrire, onSupprime }: {
  lead: Lead; personne: PersonneFil | null; langue: LangueSuivi | undefined; onReecrire: () => void; onSupprime: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const maj = useUpdateLead();
  const enrichir = useEnrichLead();
  const { data: statut } = useProspectionStatus();
  const [suppression, setSuppression] = useState(false);
  const changer = (updates: Partial<Lead>) => maj.mutate({ id: lead.id, updates });
  const analyse = lead.auditNotes || lead.strategicNotes;
  // Relire son profil réécrit ses messages : seulement tant que rien n'est programmé.
  const aLire = !personne || personne.etape === "prepare" || personne.etape === "a_toi";
  const liens = [
    lead.linkedinUrl && { nom: t("prospectionFil.personne.profilLinkedin"), href: lead.linkedinUrl },
    lead.instagramUrl && { nom: "Instagram", href: lead.instagramUrl },
    !lead.linkedinUrl && !lead.instagramUrl && lead.profileUrl && { nom: lead.profileUrl.replace(/^https?:\/\/(www\.)?/, ""), href: lead.profileUrl },
  ].filter((l): l is { nom: string; href: string } => !!l && /^https?:\/\//i.test(l.href));
  const lire = () => enrichir.mutate(lead.id, {
    onSuccess: () => toast({ title: t("prospectionFil.personne.profilLu") }),
    // Le serveur dit pourquoi (limite de la semaine, option absente) avec une phrase, pas un code.
    onError: (e) => toast({ title: codeRefus(e) ?? t("common.gesteRate"), variant: "destructive" }),
  });

  return (
    <details className="border-t border-border">
      <summary className="min-h-[44px] cursor-pointer rounded-sm py-3.5 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t("prospectionFil.personne.mieux")}</summary>
      <div className="space-y-6 pb-4">
        {lead.prospectionCampaignId && <Partie titre={t("prospectionFil.personne.pourquoi")}><BriefPanel lead={lead} /></Partie>}
        {langue && <LangueProspect leadId={lead.id} langue={langue} onRetires={onReecrire} />}
        <ChampFiche label={<span className="font-semibold text-foreground">{t("prospectionFil.personne.notes")}</span>} lignes={3} valeur={lead.notes ?? ""} onChange={(notes) => changer({ notes: notes || null })} />
        <Partie titre={t("prospectionFil.personne.coordonnees")}>
          {liens.length > 0 && <p className="flex flex-wrap gap-x-5">{liens.map((l) => <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className={LIEN}>{l.nom}</a>)}</p>}
          <AdresseEmail lead={lead} onChange={(email) => changer({ email: email || null })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <ChampFiche label={t("prospectionFil.personne.entreprise")} valeur={lead.company ?? ""} onChange={(company) => changer({ company })} />
            <ChampFiche label={t("prospectionFil.personne.poste")} valeur={lead.role ?? ""} onChange={(role) => changer({ role })} />
            <ChampFiche label={t("prospectionFil.personne.secteur")} valeur={lead.sector ?? ""} onChange={(sector) => changer({ sector })} />
          </div>
        </Partie>
        <Partie titre={<label htmlFor={id}>{t("prospectionFil.personne.relation")}</label>}>
          <select id={id} className={CHAMP} value={lead.stage || "identified"} disabled={maj.isPending} onChange={(e) => changer({ stage: e.target.value })}>
            {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <p className={cn("text-[15px]", GRIS)}>{t("prospectionFil.personne.relationAide")}</p>
        </Partie>
        {analyse && <Partie titre={t("prospectionFil.personne.analyse")}><AuditView auditNotes={analyse} /></Partie>}
        {aLire && statut?.enrichment_available && (
          <button type="button" className={BOUTON} disabled={enrichir.isPending} onClick={lire}>
            {enrichir.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {t(lead.enriched ? "prospectionFil.personne.reecrire" : "prospectionFil.personne.lireProfil")}
          </button>
        )}
        <div><button type="button" className={cn(LIEN, "text-destructive hover:text-destructive")} onClick={() => setSuppression(true)}>{t("outreach.suppression.boutonFiche")}</button></div>
      </div>
      <SupprimerProspectsDialog ids={[lead.id]} open={suppression} onOpenChange={setSuppression} onDone={(ids) => { if (ids.includes(lead.id)) onSupprime(); }} />
    </details>
  );
}

const Partie = ({ titre, children }: { titre: ReactNode; children: ReactNode }) => <section className="space-y-2.5"><h3 className="font-semibold">{titre}</h3>{children}</section>;

/** Enregistré en quittant le champ, pas à chaque frappe. */
function ChampFiche({ label, valeur, type = "text", lignes, onChange }: { label: ReactNode; valeur: string; type?: string; lignes?: number; onChange: (v: string) => void }) {
  const id = useId();
  const [saisi, setSaisi] = useState(valeur);
  useEffect(() => setSaisi(valeur), [valeur]);
  const champ = {
    id, className: CHAMP, value: saisi,
    onChange: (e: { target: { value: string } }) => setSaisi(e.target.value),
    onBlur: () => { if (saisi.trim() !== valeur) onChange(saisi.trim()); },
  };
  return (
    <div>
      <label htmlFor={id} className={cn("mb-1 block text-[15px]", GRIS)}>{label}</label>
      {lignes ? <textarea {...champ} rows={lignes} /> : <input {...champ} type={type} />}
    </div>
  );
}

/** L'adresse, et de quoi la faire chercher à nouveau avec le site de la marque (comptes autorisés). */
function AdresseEmail({ lead, onChange }: { lead: Lead; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  const { data: recherche } = useEmailFinder();
  const trouver = useTrouverEmail();
  const [site, setSite] = useState("");
  const trouvee = (lead.enrichedProfile as any)?.rechercheEmail;
  const lancer = () => trouver.mutate({ id: lead.id, domaine: site.trim() || undefined }, {
    onSuccess: (r) => toast(r.statut === "trouve"
      ? { title: t("outreach.rechercheEmail.trouve"), description: t("outreach.rechercheEmail.trouveDetail", { email: r.email, fiabilite: t(r.fiabilite === "verifie" ? "outreach.rechercheEmail.fiabiliteVerifie" : "outreach.rechercheEmail.fiabiliteProbable") }) }
      : { title: t("outreach.rechercheEmail.introuvable"), description: t("outreach.rechercheEmail.introuvableDetail", { domaine: r.domaine }) }),
    onError: () => toast({ title: t("outreach.rechercheEmail.erreur"), description: t("outreach.rechercheEmail.erreurDetail"), variant: "destructive" }),
  });
  return (
    <div className="space-y-2">
      <ChampFiche label={t("outreach.rechercheEmail.champ")} type="email" valeur={lead.email ?? ""} onChange={onChange} />
      {trouvee?.statut === "trouve" && lead.email && <p className={cn("text-[15px]", GRIS)}>{t(trouvee.fiabilite === "verifie" ? "outreach.rechercheEmail.verifiee" : "outreach.rechercheEmail.probable")}</p>}
      {recherche?.disponible && (
        <div className="flex flex-wrap gap-2.5">
          <input className={cn(CHAMP, "min-w-[180px] flex-1")} aria-label={t("outreach.rechercheEmail.site")} placeholder={t("outreach.rechercheEmail.site")} value={site} onChange={(e) => setSite(e.target.value)} />
          <button type="button" className={BOUTON} disabled={trouver.isPending} onClick={lancer}>
            {trouver.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t(lead.email ? "outreach.rechercheEmail.rechercher" : "outreach.rechercheEmail.trouver")}
          </button>
        </div>
      )}
    </div>
  );
}
