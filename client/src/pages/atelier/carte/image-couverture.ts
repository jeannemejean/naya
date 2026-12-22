// Prépare l'image de couverture qu'elle importe : toute image que le navigateur sait lire (WebP, PNG
// transparent, photo tournée, très grande) devient un JPEG droit et léger, accepté par tous les réseaux.
import { COUVERTURE_OCTETS_MAX, tailleCouverture } from "@shared/couverture";

const enJpeg = (c: HTMLCanvasElement, qualite: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", qualite));

export async function preparerCouverture(fichier: File): Promise<File> {
  const adresse = URL.createObjectURL(fichier);
  try {
    const image = new Image();
    image.src = adresse;
    // Une photo HEIC hors de Safari, une vidéo, un fichier abîmé : la carte dit quoi faire.
    await image.decode().catch(() => { throw new Error("couverture_illisible"); });
    const { largeur, hauteur } = tailleCouverture(image.naturalWidth, image.naturalHeight);
    const toile = document.createElement("canvas");
    toile.width = largeur;
    toile.height = hauteur;
    const dessin = toile.getContext("2d");
    if (!dessin) throw new Error("couverture_illisible");
    dessin.fillStyle = "#ffffff";
    dessin.fillRect(0, 0, largeur, hauteur);
    dessin.drawImage(image, 0, 0, largeur, hauteur);
    let blob: Blob | null = null;
    for (const qualite of [0.92, 0.82, 0.7, 0.5]) {
      blob = await enJpeg(toile, qualite);
      if (blob && blob.size <= COUVERTURE_OCTETS_MAX) break;
    }
    if (!blob) throw new Error("couverture_illisible");
    return new File([blob], "couverture.jpg", { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(adresse);
  }
}
