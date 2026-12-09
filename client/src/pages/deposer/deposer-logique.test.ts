import { describe, expect, it } from "vitest";
import { kindDe, lireParams } from "./deposer-logique";

describe("page Déposer", () => {
  it("lit tâche, projet et note du lien du connecteur ; ignore ce qui est mal formé", () => {
    expect(lireParams("?tache=7&note=Vid%C3%A9os%20finies")).toEqual({ tache: 7, projet: null, note: "Vidéos finies" });
    expect(lireParams("?projet=16")).toEqual({ tache: null, projet: 16, note: "" });
    expect(lireParams("?tache=abc&projet=-2")).toEqual({ tache: null, projet: null, note: "" });
    expect(lireParams("")).toEqual({ tache: null, projet: null, note: "" });
  });
  it("vidéos et images vont à la médiathèque, documents en fichiers, le reste est refusé", () => {
    expect(kindDe("video/mp4")).toBe("media");
    expect(kindDe("image/png")).toBe("media");
    expect(kindDe("application/pdf")).toBe("fichier");
    expect(kindDe("application/zip")).toBeNull();
  });
});
