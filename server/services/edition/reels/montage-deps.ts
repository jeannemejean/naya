// Les Reels de L'édito : le câblage réel du montage par Claude.
import { depsTout } from "../../connecteur/deps";
import { ceder } from "../ecran";
import { changerSujets } from "../stockage";
import type { DepsMontage } from "./montage";
import * as s from "./stockage";

export const depsMontage: DepsMontage = {
  reels: (u) => s.reelsDans(u, ["a_monter", "en_montage"]),
  reel: s.reelDe, sujet: s.sujetPar, reserver: s.reserverReels, maj: s.majReel,
  ceder: async (u, id, remplacer) => { await changerSujets(u, id, (l) => ceder(l, id, remplacer)); },
  video: s.urlMedia, ranger: s.rangerVideo,
  demandes: (u) => s.demandesRecentes(u, "video"),
  objetPresent: (k, url) => depsTout.objetPresent(k, url),
  secret: () => depsTout.secret(),
};
