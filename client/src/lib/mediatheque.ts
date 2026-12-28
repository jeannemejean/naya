// Ranger un fichier dans la médiathèque : envoi direct au stockage, puis une ligne à son nom.
import { apiRequest } from "@/lib/queryClient";
import { televerser } from "@/lib/livrables-api";

export interface MediaRange { id: number; url: string; mimeType: string }

/** Lève la raison (« file_too_large », « upload_failed »…) : elle se lit dans `atelier.erreurs`. */
export async function deposerDansMediatheque(
  fichier: File,
  mesurerVideo?: (url: string) => Promise<{ duration: number; width: number; height: number } | null>,
): Promise<MediaRange> {
  const { url } = await televerser("media", fichier);
  const mesure = mesurerVideo && fichier.type.startsWith("video/") ? await mesurerVideo(url).catch(() => null) : null;
  const res = await apiRequest("POST", "/api/media-library", {
    filename: fichier.name, originalName: fichier.name, mimeType: fichier.type, size: fichier.size, url,
    ...(mesure ? { duration: Math.round(mesure.duration), width: mesure.width, height: mesure.height } : {}),
  });
  return { id: (await res.json()).id, url, mimeType: fichier.type };
}
