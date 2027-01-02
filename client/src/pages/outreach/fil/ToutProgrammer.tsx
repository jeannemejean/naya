// « Tout programmer » : la liste exacte (qui, par quel canal, quel jour) avant de dire oui une fois.
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type { DepartFil, PersonneARelire } from "@shared/fil-prospection";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BOUTON, BOUTON_FORT, GRIS } from "@/components/strategies/formes";
import { toast } from "@/hooks/use-toast";
import { annoncer, annoncerRefus } from "./annonce";
import { datesDeDepart, jourPrevu, urlMessages } from "./fil-affichage";
import { LIGNE } from "./Groupe";
import { aCorriger, attendInvitation, genreDuMessage } from "./relire-logique";
import { deprogrammer, useProgrammer, useRelire } from "./useFil";

export default function ToutProgrammer({ campagneId, onFermer, onRelire, onFait }: {
  campagneId: number; onFermer: () => void; onRelire: () => void; onFait: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { data, isError } = useRelire(campagneId);
  const programmer = useProgrammer(campagneId);
  const atteignables = (data?.personnes ?? []).filter((p) => p.messages.length > 0);
  const pretes = atteignables.filter((p) => !aCorriger(p)), restent = atteignables.length - pretes.length;
  const sansSequence = data?.depart.sansSequence;
  const lancer = () => programmer.mutate({ leadIds: pretes.map((p) => p.id) }, {
    onSuccess: ({ programmes, refus }) => {
      const ids = programmes.map((x) => x.leadId), premier = programmes.filter((x) => !x.attend).map((x) => x.le).sort()[0];
      if (!ids.length) return void toast({ title: t("prospectionFil.tout.refuses", { count: refus.length }), variant: "destructive" });
      const phrase = [premier ? t("prospectionFil.tout.fait", { count: ids.length, jour: jourPrevu(i18n.language, premier) }) : t("prospectionFil.tout.faitSansJour", { count: ids.length }), refus.length ? t("prospectionFil.tout.refuses", { count: refus.length }) : ""];
      annoncer(t, phrase.filter(Boolean).join(" "), async () => {
        const { partis } = await deprogrammer(campagneId, ids);
        if (partis.length) return t("prospectionFil.dejaParti");
      });
      onFait();
    },
    onError: (e) => annoncerRefus(t, e),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !programmer.isPending && onFermer()}>
      <DialogContent className="max-w-xl gap-4 p-6 sm:p-7">
        <DialogHeader>
          <DialogTitle className="pr-6 text-[22px] leading-snug">{pretes.length ? t("prospectionFil.tout.titre", { count: pretes.length }) : t("prospectionFil.aToi.toutProgrammer")}</DialogTitle>
          <DialogDescription className="text-[16px]">{t(sansSequence ? "prospectionFil.refus.sans_sequence" : "prospectionFil.tout.texte")}</DialogDescription>
        </DialogHeader>
        {!data ? (
          isError ? <p role="alert">{t("prospectionFil.relire.echec")}</p>
            : <p role="status" className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{t("common.loading")}</p>
        ) : <ListeAProgrammer personnes={pretes} depart={data.depart} />}
        {restent > 0 && <p className={GRIS}>{t("prospectionFil.tout.restent", { count: restent })}</p>}
        <div className="flex flex-wrap gap-2.5">
          {sansSequence ? <Link href={urlMessages(campagneId)} className={BOUTON_FORT}>{t("prospectionFil.campagne.prevoirMessages")}</Link> : pretes.length > 0 && (
            <button type="button" className={BOUTON_FORT} disabled={programmer.isPending} onClick={lancer}>
              {programmer.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t("prospectionFil.tout.bouton", { count: pretes.length })}
            </button>
          )}
          <button type="button" className={BOUTON} disabled={programmer.isPending} onClick={onRelire}>{t("prospectionFil.tout.relireDabord")}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ListeAProgrammer({ personnes, depart }: { personnes: PersonneARelire[]; depart: DepartFil }) {
  const { t, i18n } = useTranslation();
  const dates = datesDeDepart(personnes, depart);
  const quand = (p: PersonneARelire) => {
    if (attendInvitation(p)) return t("prospectionFil.tout.attend");
    const le = dates.get(p.id);
    return le === null ? t("prospectionFil.tout.reprise") : le ? jourPrevu(i18n.language, le) : t("prospectionFil.tout.sansJour");
  };
  return (
    <ul className="max-h-[46vh] overflow-y-auto pr-1">
      {personnes.map((p) => (
        <li key={p.id} className={LIGNE}>
          <span className="block font-semibold">{p.nom}</span>{" "}
          <span className={GRIS}>{t("prospectionFil.tout.ligne", { canal: t(`prospectionFil.relire.genre.${genreDuMessage(p.messages[0])}`), jour: quand(p) })}</span>
        </li>
      ))}
    </ul>
  );
}
