// Une fenêtre du parcours : son titre, une phrase, son contenu. Elle s'ouvre sans bouton attitré : à la
// fermeture, le clavier revient à ce qui l'a ouverte (ou au bouton du menu d'où elle vient).
import { useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const FORME = "max-h-[calc(100dvh-24px)] gap-5 overflow-y-auto bg-card p-5 sm:max-w-[600px] sm:p-6 [&>button]:-m-3.5 [&>button]:p-3.5";
function dOuVientLeClavier(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const e = document.activeElement as HTMLElement | null, menu = e?.closest("[role=menu]");
  return menu ? document.getElementById(menu.getAttribute("aria-labelledby") ?? "") : e;
}

type Props = { titre: string; texte?: string; aide?: string; grave?: boolean; onFermer: () => void; children: ReactNode };
export function Fenetre({ titre, texte, aide, grave, onFermer, children }: Props) {
  // Au premier rendu : un champ de la fenêtre peut prendre le clavier dès qu'elle s'affiche.
  const [retour] = useState(dOuVientLeClavier);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent
        className={FORME} {...(grave ? { role: "alertdialog" } : {})} {...(texte || aide ? {} : { "aria-describedby": undefined })}
        onCloseAutoFocus={(e) => { if (retour?.isConnected) { e.preventDefault(); retour.focus(); } }}
      >
        <DialogHeader className="text-left">
          <DialogTitle className="pr-8">{titre}</DialogTitle>
          {(texte || aide) && <DialogDescription className={texte ? "text-[16px] text-foreground" : "text-[15px] text-muted-foreground"}>{texte ?? aide}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
