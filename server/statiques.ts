// Les fichiers du build, servis AVANT la session et la base (16 déc. 2026).
//
// Ils étaient montés en dernier : chaque fichier JS ou CSS attendait la lecture de la session en
// base (0,5 à 2 s par fichier dans les journaux), et le navigateur les redemandait tous à chaque
// ouverture, faute de durée de cache.
import express, { type Express } from "express";
import path from "node:path";

export function servirFichiersDuBuild(app: Express, dossier: string): void {
  // Vite met l'empreinte du contenu dans le nom : un fichier d'`assets` ne change jamais.
  app.use("/assets", express.static(path.join(dossier, "assets"), { immutable: true, maxAge: "1y", index: false }));
  // Un fichier d'une ancienne version, disparu : 404 franc. La page de l'app servie à sa place
  // donnait une erreur incompréhensible dans l'onglet resté ouvert (l'app se recharge d'elle-même).
  app.use("/assets", (_req, res) => { res.setHeader("Cache-Control", "no-store"); res.status(404).end(); });
  app.use(express.static(dossier, {
    setHeaders: (res, fichier) => {
      if (fichier.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
    },
  }));
}
