// Todo se guarda en UTC (estándar). Al mostrar, siempre en hora de Guatemala.
const TZ = "America/Guatemala";

export function fechaHora(d: Date): string {
  return d.toLocaleString("es-GT", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function soloFecha(d: Date, style: "long" | "full" | "medium" = "long"): string {
  return d.toLocaleDateString("es-GT", { timeZone: TZ, dateStyle: style });
}

export function soloHora(d: Date): string {
  return d.toLocaleTimeString("es-GT", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
}

// "YYYY-MM-DDTHH:mm" en hora de Guatemala, para prellenar un
// <input type="datetime-local">. El truco: el locale "sv-SE" formatea
// como ISO ("2026-05-15 12:00:00").
export function paraInputDateTime(d: Date): string {
  return d.toLocaleString("sv-SE", { timeZone: TZ }).replace(" ", "T").slice(0, 16);
}

// "YYYY-MM-DD" en hora de Guatemala, para prellenar un <input type="date">
// (ej. la fecha límite de pago).
export function paraInputDate(d: Date): string {
  return d.toLocaleString("sv-SE", { timeZone: TZ }).slice(0, 10);
}

// Interpreta el valor de un <input type="datetime-local"> ("YYYY-MM-DDTHH:mm")
// como hora de Guatemala (UTC-6 todo el año, sin horario de verano).
export function fechaDesdeInput(s: string): Date {
  return new Date(`${s}:00-06:00`);
}

// Interpreta el valor de un <input type="date"> ("YYYY-MM-DD") como el FIN
// de ese día en hora de Guatemala (ej. una fecha límite de pago: el día
// completo cuenta, no solo la medianoche con la que arrancaría).
export function finDiaDesdeInput(s: string): Date {
  return new Date(`${s}T23:59:00-06:00`);
}
