// L'entrée à part : une adresse que la propriétaire connaît, sans lien depuis la page publique.
// Le refus des autres comptes se fait côté serveur (peutEntrer) ; ici, on ne crée aucun compte.
import { type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { queryClient } from "@/lib/queryClient";
import { throwApiError, translateError } from "@/lib/api-error";
import { FondPaysage, LogoNaya } from "./landing";

export default function Entrer() {
  const { t } = useTranslation();
  const connexion = useMutation({
    mutationFn: async (data: { email: string; password: string }) => {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        credentials: "include",
      });
      if (!res.ok) await throwApiError(res, "login_failed");
    },
    meta: { erreurGeree: true }, // écrite sous le bouton
    // Le compte relu, App.tsx quitte /entrer pour l'accueil.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] }),
  });

  const envoyer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    connexion.mutate({ email: String(f.get("email")).trim(), password: String(f.get("password")) });
  };

  return (
    <FondPaysage className="lp-entree">
      <div className="lp-peint" aria-hidden="true" />
      <main className="lp-acces lp-carte">
        <LogoNaya />
        <h1>{t("connexion.titre")}</h1>
        <form onSubmit={envoyer}>
          <label htmlFor="entrer-email">{t("connexion.email")}</label>
          <input id="entrer-email" name="email" type="email" autoComplete="email" placeholder={t("connexion.emailExemple")} required />
          <label htmlFor="entrer-mdp">{t("connexion.motDePasse")}</label>
          <input id="entrer-mdp" name="password" type="password" autoComplete="current-password" required />
          <button type="submit" className="lp-b" disabled={connexion.isPending}>
            {t(connexion.isPending ? "connexion.connexionEnCours" : "connexion.seConnecter")}
          </button>
          {connexion.error && <p className="lp-erreur" role="alert">{translateError(t, connexion.error, "login_failed")}</p>}
        </form>
      </main>
    </FondPaysage>
  );
}
