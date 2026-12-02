let locale = 'es-ES';

export function setDateLocale(value: string): void {
  locale = value;
}

export function isEnglish(): boolean {
  return locale.toLowerCase().startsWith('en');
}

export function parseDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function startOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

export function endOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(23, 59, 59, 999);
  return copy;
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function addMonths(date: Date, months: number): Date {
  const copy = new Date(date);
  copy.setMonth(copy.getMonth() + months);
  return copy;
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
}

export function startOfWeek(date: Date): Date {
  const copy = startOfDay(date);
  const day = (copy.getDay() + 6) % 7; // lunes = 0
  copy.setDate(copy.getDate() - day);
  return copy;
}

export function endOfWeek(date: Date): Date {
  return endOfDay(addDays(startOfWeek(date), 6));
}

export function formatTime(value: string | Date, withMinutes = true): string {
  const date = parseDate(value);
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: withMinutes ? '2-digit' : undefined,
    hour12: false,
  }).format(date);
}

function capitalizeFirst(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function formatDateLong(value: string | Date): string {
  return capitalizeFirst(
    new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(parseDate(value)),
  );
}

export function formatDateShort(value: string | Date): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
  }).format(parseDate(value));
}

export function formatMonthYear(value: Date): string {
  const text = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
  }).format(value);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatWeekdayShort(value: Date): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short' })
    .format(value)
    .replace('.', '');
}

export function formatWeekdayLong(value: Date): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(value);
}

export function dayHeading(value: Date): string {
  const today = startOfDay(new Date());
  const target = startOfDay(value);
  const diff = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  if (diff === 0) return isEnglish() ? 'Today' : 'Hoy';
  if (diff === 1) return isEnglish() ? 'Tomorrow' : 'Mañana';
  if (diff === -1) return isEnglish() ? 'Yesterday' : 'Ayer';
  return capitalizeFirst(formatWeekdayLong(value));
}

export function relativeDay(value: Date): string {
  const heading = dayHeading(value);
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
  }).format(value);
  return `${heading} · ${date}`;
}

export function toDateInput(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function toDateTimeInput(value: string | Date): string {
  const date = parseDate(value);
  return `${toDateInput(date)}T${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes(),
  ).padStart(2, '0')}`;
}

export function fromDateTimeInput(value: string): string {
  return new Date(value).toISOString();
}

export function fromDateInput(value: string, end = false): string {
  const date = new Date(`${value}T${end ? '23:59:59' : '00:00:00'}`);
  return date.toISOString();
}

export function formatSnooze(until: string | null): string {
  if (!until) return '';
  return isEnglish()
    ? `Snoozed until ${formatTime(until)}`
    : `Pospuesto hasta las ${formatTime(until)}`;
}

export function recurrenceDescription(
  recurrence: string,
  interval: number,
  weekdays: number[],
  endDate: string | null,
): string {
  const english = isEnglish();
  const dayNames = english
    ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
    : ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  let text = '';
  switch (recurrence) {
    case 'daily':
      text =
        interval > 1
          ? english
            ? `Every ${interval} days`
            : `Cada ${interval} días`
          : english
            ? 'Every day'
            : 'Todos los días';
      break;
    case 'weekly':
      text =
        weekdays.length > 0
          ? `${english ? 'Every week' : 'Cada semana'}: ${weekdays
              .map((day) => dayNames[day])
              .join(', ')}`
          : english
            ? 'Every week'
            : 'Cada semana';
      break;
    case 'monthly':
      text = english ? 'Every month' : 'Cada mes';
      break;
    case 'yearly':
      text = english ? 'Every year' : 'Cada año';
      break;
    default:
      return english ? 'Does not repeat' : 'No se repite';
  }
  if (endDate) {
    const date = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(`${endDate}T12:00:00`));
    text += english ? ` · until ${date}` : ` · hasta ${date}`;
  }
  return text;
}

export function reminderText(offset: number, atTime: string | null): string {
  const english = isEnglish();
  let text = '';
  if (offset === 0) text = english ? 'At the time' : 'A la hora';
  else if (offset % 1440 === 0) {
    const days = offset / 1440;
    text = english
      ? days === 1
        ? '1 day before'
        : `${days} days before`
      : days === 1
        ? '1 día antes'
        : `${days} días antes`;
  } else if (offset % 60 === 0) {
    const hours = offset / 60;
    text = english
      ? hours === 1
        ? '1 hour before'
        : `${hours} hours before`
      : hours === 1
        ? '1 hora antes'
        : `${hours} horas antes`;
  } else {
    text = english ? `${offset} min before` : `${offset} min antes`;
  }
  if (atTime) {
    text += english ? ` at ${atTime.slice(0, 5)}` : ` a las ${atTime.slice(0, 5)}`;
  }
  return text;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length > 1) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}
