// Une ligne de `reels_edito` pour les essais.
import type { ReelEdito } from "@shared/schema";

const LE = new Date("2027-01-05T09:00:00Z");
export const reel = (o: Partial<ReelEdito> = {}): ReelEdito => ({
  id: 1, userId: "u1", projectId: 15, sujetId: 10, jour: "2027-01-05", etat: "a_ecrire", essais: 0, raison: null, texte: null, versionTexte: 0, versionVideo: null, legende: "", comptes: [], demandes: [],
  reserveJusqua: null, mediaId: null, dureeS: null, images: [], videoLe: null, prevuLe: null, envoiMetricool: null, metricoolRef: null, providerContainerId: null, postStatus: "pending",
  lastError: null, reluLe: null, publieLe: null, createdAt: LE, updatedAt: LE, ...o,
});
