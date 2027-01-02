// « Tout programmer » : la liste exacte (qui, par quel canal, quel jour) avant de dire oui une fois.
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BOUTON, BOUTON_FORT, GRIS } from "@/components/strategies/formes";
import { toast } from "@/hooks/use-toast";
import { annoncer, annoncerRefus } from "./annonce";
import { datesDeDepart, jourPrevu } from "./fil-affichage";
import { LIGNE } from "./Groupe";
import { aCorriger, genreDuMessage } from "./relire-logique";
import { deprogrammer, useProgrammer, useRelire } from "./useFil";

export default function ToutProgrammer({ campagneId, onFermer, onRelire, onFait }: {
  campagneId: number; onFermer: () => void; onRelire: () => void; onFait: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { data, isError } = useRelire(campagneId);
  const programmer = useProgrammer(campagneId);
  const atteignables = (data?.personnes ?? []).filter((p) => p.messages.length > 0);
  const pretes = atteignables.filter((p) => !aCorriger(p)), restent = atteignables.length - pretes.length;
  const dates = data ? datesDeDepart(pretes, data.depart) : new Map<number, string | null>();
  const quand = (id: number) => {
    const le = dates.get(id);
    return le === null ? t("prospectionFil.tout.reprise") : le ? jourPrevu(i18n.language, le) : t("prospectionFil.tout.sansJour");
  };
  const lancer = () => programmer.mutate({ leadIds: pretes.map((p) => p.id) }, {
    onSuccess: ({ programmes, refus }) => {
      const ids = programmes.map((x) => x.leadId), premier = programmes.map((x) => x.le).sort()[0];
      if (!ids.length) return void toast({ title: t("prospectionFil.tout.refuses", { count: refus.length }), variant: "destructive" });
      const phrase = [t("prospectionFil.tout.fait", { count: ids.length, jour: jourPrevu(i18n.language, premier) }), refus.length ? t("prospectionFil.tout.refuses", { count: refus.length }) : ""];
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
          <DialogTitle className="pr-6 text-[22px] leading-snug">{t("prospectionFil.tout.titre", { count: pretes.length })}</DialogTitle>
          <DialogDescription className="text-[16px]">{t("prospectionFil.tout.texte")}</DialogDescription>
        </DialogHeader>
        {!data ? (
          isError ? <p role="alert">{t("prospectionFil.relire.echec")}</p>
            : <p role="status" className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{t("common.loading")}</p>
        ) : (
          <ul className="max-h-[46vh] overflow-y-auto pr-1">
            {pretes.map((p) => (
              <li key={p.id} className={LIGNE}>
                <span className="block font-semibold">{p.nom}</span>
                <span className={GRIS}>{t("prospectionFil.tout.ligne", { canal: t(`prospectionFil.relire.genre.${genreDuMessage(p.messages[0])}`), jour: quand(p.id) })}</span>
              </li>
            ))}
          </ul>
        )}
        {restent > 0 && <p className={GRIS}>{t("prospectionFil.tout.restent", { count: restent })}</p>}
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className={BOUTON_FORT} disabled={!pretes.length || programmer.isPending} onClick={lancer}>
            {programmer.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t("prospectionFil.tout.bouton", { count: pretes.length })}
          </button>
          <button type="button" className={BOUTON} disabled={programmer.isPending} onClick={onRelire}>{t("prospectionFil.tout.relireDabord")}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
