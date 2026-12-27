// Un nombre s'écrit comme on veut (« 1 240 », « 2,5 ») ; vide ou illisible : rien.
import { useEffect, useState, type InputHTMLAttributes } from "react";
import { useTranslation } from "react-i18next";
import { nombre } from "@/lib/nombre";
import { CHAMP } from "./formes";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { valeur: number | null; onValeur: (n: number | null) => void };
export function ChampNombre({ valeur, onValeur, className = "", ...p }: Props) {
  const { i18n } = useTranslation();
  const ecrit = (n: number | null) => (n === null ? "" : i18n.language.startsWith("en") ? String(n) : String(n).replace(".", ","));
  const [texte, setTexte] = useState(() => ecrit(valeur));
  // La valeur a changé ailleurs (autre mesure, réponse reprise) : le champ suit, sans gêner la frappe.
  useEffect(() => { if (nombre(texte) !== valeur) setTexte(ecrit(valeur)); }, [valeur]);
  return <input {...p} inputMode="decimal" autoComplete="off" className={`${CHAMP} font-normal ${className}`} value={texte} onChange={(e) => { setTexte(e.target.value); onValeur(nombre(e.target.value)); }} />;
}
