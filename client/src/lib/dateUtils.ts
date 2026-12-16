export function formatLocalDate(d: Date): string {
 return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Le jour local, `n` jours plus tard. En jours de calendrier : un jour de changement d'heure dure 23 ou 25 h. */
export function jourLocalDans(n: number, depuis = new Date()): string {
 const d = new Date(depuis);
 d.setDate(d.getDate() + n);
 return formatLocalDate(d);
}

export function formatDisplayDate(dateStr: string | Date | null | undefined): string {
 if (!dateStr) return '';
 const d = typeof dateStr === 'string' ? new Date(dateStr + 'T00:00:00') : dateStr;
 return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function getISOWeekNumber(d: Date): number {
 const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
 date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
 const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
 return Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

export function isToday(dateStr: string | null | undefined): boolean {
 if (!dateStr) return false;
 const now = new Date();
 const y = now.getFullYear();
 const m = String(now.getMonth() + 1).padStart(2, '0');
 const day = String(now.getDate()).padStart(2, '0');
 return dateStr === `${y}-${m}-${day}`;
}

export function isPast(dateStr: string | null | undefined): boolean {
 if (!dateStr) return false;
 const now = new Date();
 const y = now.getFullYear();
 const m = String(now.getMonth() + 1).padStart(2, '0');
 const day = String(now.getDate()).padStart(2, '0');
 const today = `${y}-${m}-${day}`;
 return dateStr < today;
}

const DATE_COURTE: Record<"jour" | "annee" | "heure", Intl.DateTimeFormatOptions> = {
 jour: { day: "numeric", month: "short" },
 annee: { day: "numeric", month: "short", year: "numeric" },
 heure: { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
};

/** « 16 déc. », dans la langue du compte (`i18n.language`). Vide si la date est absente ou illisible. */
export function dateCourte(date: Date | string | null | undefined, langue: string, forme: keyof typeof DATE_COURTE = "jour"): string {
 const d = date == null ? null : new Date(date);
 if (!d || isNaN(d.getTime())) return "";
 return d.toLocaleString(langue.startsWith("en") ? "en-GB" : "fr-FR", DATE_COURTE[forme]);
}

/** « il y a 5 minutes », « hier », puis la date au-delà de 48 h. */
export function tempsRelatif(date: Date | string, langue: string, maintenant = new Date()): string {
 const minutes = Math.floor((maintenant.getTime() - new Date(date).getTime()) / 60000);
 const rtf = new Intl.RelativeTimeFormat(langue.startsWith("en") ? "en-GB" : "fr-FR", { numeric: "auto" });
 if (minutes < 1) return rtf.format(0, "second");
 if (minutes < 60) return rtf.format(-minutes, "minute");
 if (minutes < 24 * 60) return rtf.format(-Math.floor(minutes / 60), "hour");
 if (minutes < 48 * 60) return rtf.format(-1, "day");
 return dateCourte(date, langue);
}
