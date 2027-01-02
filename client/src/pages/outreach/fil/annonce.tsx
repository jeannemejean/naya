// Ce qui vient d'être fait, avec « Annuler » quand on peut encore revenir en arrière.
import type { TFunction } from "i18next";
import { ToastAction } from "@/components/ui/toast";
import { toast } from "@/hooks/use-toast";
import { codeRefus } from "./useFil";

const Phrase = ({ children }: { children: string }) => <span className="font-sans text-[15px] font-normal leading-snug text-foreground">{children}</span>;

/** Relire garde ses boutons en bas à droite, là où les avis s'affichent : les siens passent en haut. */
type Place = { enHaut?: boolean };
const place = ({ enHaut }: Place = {}) => (enHaut ? { className: "sm:fixed sm:right-4 sm:top-4 sm:w-[388px]" } : {});

/** `annuler` rend le message à dire ensuite, s'il n'est pas « C'est annulé. ». */
export function annoncer(t: TFunction, titre: string, annuler?: () => Promise<string | void>, ou?: Place) {
  const revenir = async () => {
    try { toast({ ...place(ou), description: <Phrase>{(await annuler!()) || t("prospectionFil.annule")}</Phrase> }); }
    catch { toast({ ...place(ou), title: t("common.gesteRate"), variant: "destructive" }); }
  };
  toast({
    ...place(ou),
    description: <Phrase>{titre}</Phrase>, duration: 10_000,
    ...(annuler ? { action: <ToastAction altText={t("prospectionFil.annuler")} className="h-11 px-2 font-sans text-[15px] text-primary" onClick={() => void revenir()}>{t("prospectionFil.annuler")}</ToastAction> } : {}),
  });
}

/** La phrase d'un refus du serveur, sinon « ça n'a pas marché ». */
export function direRefus(t: TFunction, erreur: unknown): string {
  const code = codeRefus(erreur), secours = t("common.gesteRate");
  return code ? t(`prospectionFil.refus.${code}`, { defaultValue: secours }) : secours;
}
export const annoncerRefus = (t: TFunction, erreur: unknown, ou?: Place) => toast({ ...place(ou), title: direRefus(t, erreur), variant: "destructive" });
