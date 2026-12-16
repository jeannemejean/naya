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
