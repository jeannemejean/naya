// Un bouton qui ouvre le choix de fichiers de l'ordinateur ou du téléphone. L'envoi est au parent.
import { useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function BoutonFichiers({ onFichiers, envoi, className, children }: {
  onFichiers: (fichiers: File[]) => void;
  /** Envoi en cours : « 2 sur 5 » (null : rien ne part). */
  envoi: { fait: number; total: number } | null;
  className?: string; children: ReactNode;
}) {
  const { t } = useTranslation();
  const champ = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" disabled={!!envoi} onClick={() => champ.current?.click()} className={className} data-testid="button-upload-media">
        {envoi ? (
          <span className="flex items-center gap-2" role="status">
            <Loader2 className="h-4 w-4 animate-spin" />
            {envoi.total > 1 ? t("atelier.carte.envoiN", { n: Math.min(envoi.fait + 1, envoi.total), total: envoi.total }) : t("atelier.carte.envoi")}
          </span>
        ) : children}
      </Button>
      <input ref={champ} type="file" hidden multiple accept="image/*,video/*"
        onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) onFichiers(f); }} />
    </>
  );
}
