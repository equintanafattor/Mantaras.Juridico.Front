// Hora de la regla: el campo trabaja en HH:mm (sin segundos) y la API en HH:mm:ss.
export function horaReglaParaCampo(hora: string | null | undefined): string {
  return hora ? hora.slice(0, 5) : "";
}
export function mostrarHoraRegla(hora: string): string {
  return hora.slice(0, 5);
}
// Acepta lo que devuelve <input type="time"> y, en navegadores sin ese control,
// lo que se escribe a mano: 8:30, 08:30, 0830, 830, 8.30, 8h30 o 14:45:00.
export function normalizarHoraRegla(texto: string): string | undefined {
  const valor = texto.trim().toLowerCase();
  if (!valor) return "";
  const m = /^(\d{1,2})(?:[:.h]?(\d{2}))?(?::(\d{2}))?\s*(?:hs?)?$/.exec(valor);
  if (!m) return undefined;
  const horas = Number(m[1]), minutos = Number(m[2] ?? "0");
  if (horas > 23 || minutos > 59 || (m[3] !== undefined && Number(m[3]) > 59)) return undefined;
  return `${String(horas).padStart(2, "0")}:${String(minutos).padStart(2, "0")}`;
}
