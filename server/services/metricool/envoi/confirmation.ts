// Envoi à Metricool (spec § 2) : la relecture de GET /v2/scheduler/posts confirme ce qui est
// vraiment programmé (date, réseau, fichiers, format, musique). Un écart se dit en clair, jamais
// en silence. PUR.
import { instantMc } from "../client";

export type Confirmation =
  | { ok: true; id: string; uuid: string | null }
  | { ok: false; id?: string; uuid?: string | null; manques: string[] };

const NOMS_IG: Record<string, string> = { POST: "post", REEL: "Reel", TRIAL_REEL: "Reel d'essai", STORY: "story" };
const NOMS_RESEAU: Record<string, string> = {
  instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", tiktok: "TikTok",
  youtube: "YouTube", bluesky: "Bluesky", threads: "Threads",
};

function quandParis(iso: string): string {
  const d = new Date(iso);
  const jour = d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" });
  const heure = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
  return `${jour} à ${heure}`;
}
const minute = (iso: string) => Math.floor(new Date(iso).getTime() / 60_000);

/** `cle` : l'id rendu par la création, ou l'uuid (l'id change quand Metricool modifie un post). */
export function confirmerEnvoi(envoye: Record<string, any>, cle: string | { uuid: string }, lus: any[]): Confirmation {
  const lu = typeof cle === "string"
    ? lus.find((p) => String(p?.id) === cle)
    : lus.find((p) => p?.uuid && p.uuid === cle.uuid);
  if (!lu) return { ok: false, manques: ["Metricool ne montre pas le post après l'envoi."] };
  const id = String(lu.id);
  const uuid = lu.uuid ? String(lu.uuid) : null;
  const manques: string[] = [];

  const voulu = instantMc(String(envoye.publicationDate?.dateTime ?? ""), envoye.publicationDate?.timezone);
  const obtenu = instantMc(String(lu.publicationDate?.dateTime ?? ""), lu.publicationDate?.timezone);
  if (isNaN(minute(obtenu)) || minute(obtenu) !== minute(voulu)) {
    manques.push(isNaN(minute(obtenu)) ? "Metricool n'a pas gardé la date." : `Metricool l'a programmé à une autre heure (${quandParis(obtenu)}).`);
  }

  const reseau = String(envoye.providers?.[0]?.network ?? "");
  const prov = (Array.isArray(lu.providers) ? lu.providers : []).find((p: any) => String(p?.network ?? "").toLowerCase() === reseau);
  if (!prov) manques.push(`${NOMS_RESEAU[reseau] ?? reseau} n'est pas dans les réseaux du post.`);
  else if (String(prov.status ?? "").toUpperCase() === "ERROR") {
    manques.push(`Metricool signale une erreur${prov.detailedStatus ? ` : ${prov.detailedStatus}` : "."}`);
  }

  const n = Array.isArray(envoye.media) ? envoye.media.length : 0;
  const recus = Array.isArray(lu.media) ? lu.media.length : 0;
  if (recus < n) {
    manques.push(recus === 0
      ? `Metricool n'a gardé aucun des fichiers (${n} envoyé${n > 1 ? "s" : ""}).`
      : `Metricool n'a gardé que ${recus} fichier${recus > 1 ? "s" : ""} sur ${n}.`);
  }
  // Un fichier gardé sans adresse partirait vide (Metricool peut rendre une chaîne ou un objet).
  const adresse = (m: unknown) => (typeof m === "string" ? m : (m as any)?.url ?? (m as any)?.mediaUrl ?? "");
  if (Array.isArray(lu.media) && lu.media.some((m: unknown) => !String(adresse(m) ?? "").trim())) {
    manques.push("Metricool a gardé un fichier sans adresse.");
  }

  const typeVoulu = envoye.instagramData?.type;
  if (typeVoulu) {
    const typeLu = String(lu.instagramData?.type ?? "POST").toUpperCase();
    if (typeLu !== typeVoulu) manques.push(`Metricool l'a programmé en ${NOMS_IG[typeLu] ?? typeLu} au lieu de ${NOMS_IG[typeVoulu] ?? typeVoulu}.`);
  }
  const audio = envoye.instagramData?.audioConfiguration?.audioId;
  if (audio && String(lu.instagramData?.audioConfiguration?.audioId ?? "") !== String(audio)) manques.push("Metricool n'a pas gardé la musique.");
  // Un volume que Metricool rend différent ; absent de sa réponse, on ne peut rien en dire.
  else if (["audioVolume", "videoVolume"].some((k) => {
    const [voulu, garde] = [envoye, lu].map((p) => p.instagramData?.audioConfiguration?.[k]);
    return voulu != null && garde != null && Number(garde) !== voulu;
  })) manques.push("Metricool n'a pas gardé le volume de la musique.");

  if (envoye.draft !== undefined && lu.draft !== undefined && !!lu.draft !== !!envoye.draft) {
    manques.push(envoye.draft ? "Metricool l'a programmé au lieu de le garder en brouillon." : "Metricool l'a gardé en brouillon.");
  }
  return manques.length ? { ok: false, id, uuid, manques } : { ok: true, id, uuid };
}
