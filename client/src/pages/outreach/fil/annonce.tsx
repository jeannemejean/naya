// Ce qui vient d'être fait, avec « Annuler » quand on peut encore revenir en arrière.
import type { TFunction } from "i18next";
import { ToastAction } from "@/components/ui/toast";
import { toast } from "@/hooks/use-toast";
import { codeRefus } from "./useFil";

const Phrase = ({ children }: { children: string }) => <span className="font-sans text-[15px] font-normal leading-snug text-foreground">{children}</span>;

/** `annuler` rend le message à dire ensuite, s'il n'est pas « C'est annulé. ». */
export function annoncer(t: TFunction, titre: string, annuler?: () => Promise<string | void>) {
  const revenir = async () => {
    try { toast({ description: <Phrase>{(await annuler!()) || t("prospectionFil.annule")}</Phrase> }); }
    catch { toast({ title: t("common.gesteRate"), variant: "destructive" }); }
  };
  toast({
    description: <Phrase>{titre}</Phrase>, duration: 10_000,
    ...(annuler ? { action: <ToastAction altText={t("prospectionFil.annuler")} className="h-11 px-2 font-sans text-[15px] text-primary" onClick={() => void revenir()}>{t("prospectionFil.annuler")}</ToastAction> } : {}),
  });
}

/** La phrase d'un refus du serveur, sinon « ça n'a pas marché ». */
export function direRefus(t: TFunction, erreur: unknown): string {
  const code = codeRefus(erreur), secours = t("common.gesteRate");
  return code ? t(`prospectionFil.refus.${code}`, { defaultValue: secours }) : secours;
}
export const annoncerRefus = (t: TFunction, erreur: unknown) => toast({ title: direRefus(t, erreur), variant: "destructive" });
