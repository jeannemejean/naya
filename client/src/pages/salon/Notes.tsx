// Une note : écrite ou dictée, avec ses photos. Elle s'enregistre seule.
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Camera, Loader2, X } from "lucide-react";
import { MicroDictee } from "@/components/MicroDictee";
import { CHAMP, GRIS, LIEN } from "@/components/strategies/formes";
import { envoyerPhoto, useNote } from "./api";

type Photo = { id: number; url: string };
interface Props {
  cle: string; titre: string; titreCache?: boolean; aide: string; valeur: string; photos: Photo[];
  onNotes: Parameters<typeof useNote>[2]; onPhotos: ((ids: number[]) => Promise<unknown>) | null;
}

export function Notes({ cle, titre, titreCache, aide, valeur, photos, onNotes, onPhotos }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const { texte, ecrire, etat } = useNote(cle, valeur, onNotes);
  const dernier = useRef(texte);
  dernier.current = texte;
  const fichier = useRef<HTMLInputElement>(null);
  const [enRoute, setEnRoute] = useState(0);
  const [ratee, setRatee] = useState<"photoRatee" | "retraitRate" | null>(null);
  // Deux ajouts à la suite : chacun part de la liste laissée par le précédent, aucune photo ne se perd.
  const ids = useRef(photos.map((p) => p.id)), file = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { ids.current = photos.map((p) => p.id); }, [photos]);
  const ranger = (changer: (l: number[]) => number[]) => {
    const fait = file.current.then(async () => { const suivants = changer(ids.current); await onPhotos!(suivants); ids.current = suivants; });
    file.current = fait.catch(() => {});
    return fait;
  };
  const ajouter = async (liste: FileList | null) => {
    if (!liste?.length || !onPhotos) return;
    const fichiers = Array.from(liste);
    if (fichier.current) fichier.current.value = "";
    setRatee(null); setEnRoute((n) => n + 1);
    try {
      const nouvelles = (await Promise.all(fichiers.map(envoyerPhoto))).map((p) => p.id);
      await ranger((l) => [...l, ...nouvelles]);
    } catch { setRatee("photoRatee"); }
    setEnRoute((n) => n - 1);
  };
  const retirer = (photo: number) => { setRatee(null); ranger((l) => l.filter((x) => x !== photo)).catch(() => setRatee("retraitRate")); };
  return (
    <div className="space-y-2">
      <label htmlFor={id} className={titreCache ? "sr-only" : "block font-semibold"}>{titre}</label>
      <textarea id={id} value={texte} onChange={(e) => ecrire(e.target.value)} placeholder={aide} rows={3} maxLength={6000} className={`${CHAMP} resize-y placeholder:text-muted-foreground`} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <MicroDictee parler={t("salons.notes.dicter")} onTexte={(dit) => ecrire([dernier.current.trim(), dit.trim()].filter(Boolean).join("\n"))} />
        {onPhotos && (
          <>
            <input ref={fichier} id={`${id}-photo`} type="file" accept="image/jpeg,image/png,image/webp" multiple className="peer sr-only" onChange={(e) => void ajouter(e.target.files)} />
            <label htmlFor={`${id}-photo`} className={`${LIEN} cursor-pointer gap-1.5 peer-focus-visible:ring-2 peer-focus-visible:ring-ring`}>
              {enRoute > 0 ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Camera className="h-4 w-4" aria-hidden />}
              {t(enRoute > 0 ? "salons.notes.photoEnCours" : "salons.notes.photo")}
            </label>
          </>
        )}
        <span role="status" className={`text-[14px] ${etat === "hors_ligne" || etat === "refuse" ? "text-destructive" : GRIS}`}>{etat === "vide" ? "" : t(`salons.notes.${etat}`)}</span>
      </div>
      {ratee && <p role="alert" className="text-[14px] text-destructive">{t(`salons.notes.${ratee}`)}</p>}
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {photos.map((p, i) => (
            <li key={p.id} className="relative">
              <img src={p.url} alt={t("salons.notes.photoN", { n: i + 1 })} className="h-20 w-20 rounded-champ object-cover" />
              {onPhotos && (
                <button type="button" aria-label={t("salons.notes.retirerPhoto", { n: i + 1 })} onClick={() => retirer(p.id)}
                  className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full border border-[var(--contour)] bg-card text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <X className="h-4 w-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
