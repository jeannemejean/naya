// Les visuels d'un post dans la fenêtre du calendrier de contenu : la zone de dépôt de l'atelier.
// Un post enregistré les reçoit tout de suite ; un nouveau post, à son enregistrement.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { deposerDansMediatheque } from "@/lib/mediatheque";
import { televerser } from "@/lib/livrables-api";
import { apiRequest } from "@/lib/queryClient";
import { enregistrer, joindreVisuel, retirerVisuel } from "@/pages/atelier/api";
import { depotDe, trierDepot } from "@/pages/atelier/carte/regles";
import { ZoneDepot } from "@/pages/atelier/carte/ZoneDepot";
import { estVideo, formatApresDepot, regleFenetre, type MediaDuPost } from "@/pages/content-calendar-medias";
import VisuelsDuPost from "./VisuelsDuPost";

const genre = (m: MediaDuPost) => (estVideo(m) ? "video" as const : "image" as const);

export default function MediasFenetre({ postId, medias, reseau, format, modifiable, valide, onChange, onEnvoi }: {
  /** null : un nouveau post, pas encore enregistré. */
  postId: number | null;
  medias: MediaDuPost[]; reseau: string; format: string | null;
  modifiable: boolean; valide: boolean;
  /** La nouvelle liste, dans l'ordre, et le format s'il a suivi les visuels. */
  onChange: (medias: MediaDuPost[], format?: string) => void | Promise<void>;
  /** Un envoi commence ou finit : un nouveau post ne s'enregistre pas sans ses visuels. */
  onEnvoi?: (enCours: boolean) => void;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [envoi, setEnvoi] = useState<{ fait: number; total: number } | null>(null);
  // Fenêtre fermée pendant l'envoi : le fichier reste dans la médiathèque, jamais sur le nouveau post suivant.
  const ouverte = useRef(true);
  useEffect(() => { ouverte.current = true; return () => { ouverte.current = false; }; }, []);
  const regle = regleFenetre(reseau, format);
  const zone = depotDe(regle);
  const erreur = (e: any) => toast({ title: t(`atelier.erreurs.${e?.message}`, { defaultValue: t("atelier.erreurs.inconnue") }), variant: "destructive" });

  const joindre = async (f: File): Promise<MediaDuPost> => {
    if (postId == null) return deposerDansMediatheque(f);
    const { url } = await televerser("media", f);
    return { id: await joindreVisuel(postId, { url, name: f.name, type: f.type, size: f.size }), url, mimeType: f.type };
  };
  /** L'ancien média unique (id 0) n'est qu'une adresse sur le post ; les autres y sont joints. */
  const enlever = async (m: MediaDuPost) => {
    if (postId == null) return;
    if (m.id === 0) await apiRequest("PATCH", `/api/content/${postId}`, { mediaUrl: null, mediaFileName: null });
    else await retirerVisuel(postId, m.id);
  };

  const deposer = async (fichiers: File[]) => {
    if (envoi || !modifiable) return;
    const { gardes, refus, remplace } = trierDepot(fichiers, regle, medias.length);
    if (refus) toast({ title: t(`atelier.carte.refus.${refus}`), variant: "destructive" });
    if (!gardes.length) return;
    let liste = [...medias];
    let suivant: string | null = null;
    setEnvoi({ fait: 0, total: gardes.length });
    onEnvoi?.(true);
    try {
      // L'ancien média unique s'efface dès qu'un visuel est joint : on le joint d'abord, à sa place.
      const ancien = remplace || postId == null ? undefined : liste.find((m) => m.id === 0);
      if (ancien) {
        const type = genre(ancien) === "video" ? "video/mp4" : "image/jpeg";
        const id = await joindreVisuel(postId!, { url: ancien.url, name: ancien.url.split("/").pop() ?? "visuel", type, size: 0 });
        await enlever(ancien);
        liste = [{ id, url: ancien.url, mimeType: type }];
      }
      for (const [n, f] of gardes.entries()) {
        setEnvoi({ fait: n, total: gardes.length });
        liste = [...liste, await joindre(f)];
      }
      // L'ancien visuel ne part qu'une fois le nouveau en place.
      if (remplace) for (const m of medias) { await enlever(m); liste = liste.filter((x) => x !== m); }
      suivant = formatApresDepot(reseau, format, liste.map(genre));
      if (suivant && postId != null) await enregistrer(postId, { postFormat: suivant });
    } catch (e) { suivant = null; erreur(e); }
    // Ce qui est déjà joint se voit, même si la suite a échoué.
    finally {
      if (postId != null || ouverte.current) await onChange(liste, suivant ?? undefined);
      setEnvoi(null);
      onEnvoi?.(false);
    }
  };
  const retirer = async (id: number) => {
    const m = medias.find((x) => x.id === id);
    if (!m || envoi) return;
    try { await enlever(m); await onChange(medias.filter((x) => x !== m)); } catch (e) { erreur(e); }
  };

  const plusieurs = medias.length > 1;
  const zoneVisible = modifiable && (plusieurs ? !!zone?.plusieurs && medias.length < zone.max : !!zone || medias.length > 0);
  if (!plusieurs && !zoneVisible && !valide && medias.length === 0) return null;
  return (
    <div className="space-y-2">
      {!plusieurs && <Label>{t("contentCalendar.mediaOptional")}</Label>}
      {plusieurs && (
        <VisuelsDuPost postId={postId} medias={medias} modifiable={modifiable && !envoi} publie={!modifiable && !valide} onRetirer={(id) => { void retirer(id); }}
          onOrdre={(ids) => { void onChange(ids.map((id) => medias.find((m) => m.id === id)!).filter(Boolean)); }} />
      )}
      {valide && <p className="text-xs text-naya-olive-70">{t("contentCalendar.visuelsPostValide")}</p>}
      {(zoneVisible || (!plusieurs && medias.length > 0)) && (
        <ZoneDepot medias={plusieurs ? [] : medias.map((m) => ({ ...m, genre: genre(m) }))} regle={regle} modifiable={modifiable} envoi={envoi}
          onDeposer={(f) => { void deposer(f); }} onRetirer={(id) => { void retirer(id); }} />
      )}
    </div>
  );
}
