// « Rajouter » (demande de Jeanne) : Naya demande pourquoi, sans obliger à répondre. Avec l'adresse
// e-mail qui manquait, le même geste relance quelqu'un qu'aucun message n'a pu atteindre.
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BOUTON, BOUTON_FORT, CHAMP, GRIS } from "@/components/strategies/formes";
import { toast } from "@/hooks/use-toast";
import { useUpdateLead } from "../useOutreach";
import { annoncer, direRefus } from "./annonce";
import { codeRefus, useRajouter } from "./useFil";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
type Cible = { id: number; nom: string };
type Retour = Cible & { linkedin: boolean; email: string | null };

export function Rajouter({ personne, avecAdresse = false, onFermer, onFait }: { personne: Retour; avecAdresse?: boolean; onFermer: () => void; onFait?: () => void }) {
  const { t } = useTranslation();
  const [occupe, setOccupe] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && !occupe && onFermer()}>
      <DialogContent className="gap-5 p-6 sm:p-7" aria-describedby={undefined}>
        <DialogHeader><DialogTitle className="pr-6 text-[22px] leading-snug">{t("prospectionFil.rajouter.titre", { nom: personne.nom })}</DialogTitle></DialogHeader>
        <FormulaireRajouter personne={personne} avecAdresse={avecAdresse} onOccupe={setOccupe} onFermer={onFermer} onFait={onFait} />
      </DialogContent>
    </Dialog>
  );
}

export function FormulaireRajouter({ personne, avecAdresse, onOccupe, onFermer, onFait }: {
  personne: Retour; avecAdresse: boolean; onOccupe?: (o: boolean) => void; onFermer: () => void; onFait?: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const rajouter = useRajouter();
  // Demandée aussi quand le serveur répond que l'adresse connue a refusé un message.
  const [demandee, setDemandee] = useState(avecAdresse);
  const [refusee, setRefusee] = useState(false);
  const exigee = refusee || (!personne.linkedin && !personne.email);
  const [raison, setRaison] = useState("");
  const [email, setEmail] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const envoyer = (ev: FormEvent) => {
    ev.preventDefault();
    if (demandee && (exigee || email.trim()) && !EMAIL.test(email.trim())) return setErreur(t("prospectionFil.refus.email_invalide"));
    setErreur(null);
    onOccupe?.(true);
    rajouter.mutate({ id: personne.id, ...(raison.trim() ? { raison: raison.trim() } : {}), ...(demandee && email.trim() ? { email: email.trim() } : {}) }, {
      onSuccess: ({ etape }) => { annoncer(t, t(`prospectionFil.rajouter.${etape === "a_toi" ? "a_toi" : "prepare"}`, { nom: personne.nom })); onFait?.(); onFermer(); },
      onError: (e) => { if (codeRefus(e) === "email_refusee") { setDemandee(true); setRefusee(true); } setErreur(direRefus(t, e)); },
      onSettled: () => onOccupe?.(false),
    });
  };
  const facultatif = <span className={`font-normal ${GRIS}`}>{t("prospectionFil.rajouter.facultatif")}</span>;
  return (
    <form onSubmit={envoyer} className="space-y-4" noValidate>
      {demandee && (
        <div>
          <label htmlFor={`${id}-e`} className="mb-1.5 block font-semibold">{t("prospectionFil.rajouter.adresse")} {!exigee && facultatif}</label>
          <input id={`${id}-e`} type="email" autoFocus={exigee} autoComplete="off" className={CHAMP} value={email} placeholder={t("prospectionFil.rajouter.adresseExemple")} onChange={(e) => setEmail(e.target.value)} />
        </div>
      )}
      <div>
        <label htmlFor={`${id}-r`} className="mb-1.5 block font-semibold">{t("prospectionFil.rajouter.pourquoi")} {facultatif}</label>
        <textarea id={`${id}-r`} autoFocus={!demandee || !exigee} rows={4} maxLength={400} aria-describedby={`${id}-a`} className={CHAMP} value={raison}
          placeholder={t("prospectionFil.rajouter.exemple")} onChange={(e) => setRaison(e.target.value)} />
        <p id={`${id}-a`} className={`mt-2 text-[15px] ${GRIS}`}>{t("prospectionFil.rajouter.aide")}</p>
      </div>
      {erreur && <p role="alert" className="text-destructive">{erreur}</p>}
      <div className="flex flex-wrap gap-2.5">
        <button type="submit" className={BOUTON_FORT} disabled={rajouter.isPending}>
          {rajouter.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t("prospectionFil.rajouter.confirmer")}
        </button>
        <button type="button" className={BOUTON} disabled={rajouter.isPending} onClick={onFermer}>{t("prospectionFil.rajouter.annuler")}</button>
      </div>
    </form>
  );
}

/** « Je l'ai » : son adresse, pendant qu'on relit. L'e-mail s'ajoute aux messages à relire. */
export function SonAdresse({ personne, onFermer }: { personne: Cible; onFermer: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const enregistrer = useUpdateLead();
  const [email, setEmail] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const envoyer = (ev: FormEvent) => {
    ev.preventDefault();
    const adresse = email.trim().toLowerCase();
    if (!EMAIL.test(adresse)) return setErreur(t("prospectionFil.refus.email_invalide"));
    enregistrer.mutate({ id: personne.id, updates: { email: adresse } }, {
      onSuccess: () => { toast({ title: t("prospectionFil.adresse.faite") }); onFermer(); },
      onError: () => setErreur(t("common.gesteRate")),
    });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !enregistrer.isPending && onFermer()}>
      <DialogContent className="gap-5 p-6 sm:p-7" aria-describedby={undefined}>
        <DialogHeader><DialogTitle className="pr-6 text-[22px] leading-snug">{personne.nom}</DialogTitle></DialogHeader>
        <form onSubmit={envoyer} className="space-y-4" noValidate>
          <div>
            <label htmlFor={id} className="mb-1.5 block font-semibold">{t("prospectionFil.rajouter.adresse")}</label>
            <input id={id} type="email" autoFocus autoComplete="off" aria-describedby={`${id}-a`} className={CHAMP} value={email} placeholder={t("prospectionFil.rajouter.adresseExemple")} onChange={(e) => setEmail(e.target.value)} />
            <p id={`${id}-a`} className={`mt-2 text-[15px] ${GRIS}`}>{t("prospectionFil.adresse.aide")}</p>
          </div>
          {erreur && <p role="alert" className="text-destructive">{erreur}</p>}
          <button type="submit" className={BOUTON_FORT} disabled={enregistrer.isPending}>{t("prospectionFil.adresse.enregistrer")}</button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
