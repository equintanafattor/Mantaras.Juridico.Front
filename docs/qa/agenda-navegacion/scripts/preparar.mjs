// Siembra una base vacía con entradas de Agenda de varios meses y años, cerradas y sin fecha.
// Requiere la API con Agenda__PermitirSinFecha=true (solo para crear las entradas sin fecha).
// Uso: QA_LOGIN_FILE=<json con email y password> node preparar.mjs <salida.json>
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const apiUrl = "http://localhost:5099";
const login = JSON.parse(await fs.readFile(process.env.QA_LOGIN_FILE, "utf8"));
const session = await (await fetch(apiUrl + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(login) })).json();
const H = { Authorization: `Bearer ${session.accessToken}`, "Content-Type": "application/json" };
const api = async (u, m = "GET", b, st = 200) => {
  const r = await fetch(apiUrl + u, { method: m, headers: H, body: b && JSON.stringify(b) });
  const texto = await r.text();
  assert.equal(r.status, st, `${m} ${u}: ${texto}`);
  return texto ? JSON.parse(texto) : null;
};
const opciones = await api("/api/agenda/opciones");
assert.equal(opciones.permiteSinFecha, true, "La API debe permitir entradas sin fecha para esta preparación");
const tipo = opciones.tipos?.find(t => t.activo !== false) ?? opciones.tiposEntrada?.find(t => t.activo !== false);
assert.ok(tipo, JSON.stringify(Object.keys(opciones)));
const tipoId = tipo.tipoEntradaAgendaId ?? tipo.id;
// [título, fechaInicio, estado final]
const entradas = [
  ["QA 2024 audiencia preliminar", "2024-03-12", "Completada"],
  ["QA 2024 presentar alegato", "2024-11-05", "Cancelada"],
  ["QA 2025 reunión con cliente", "2025-02-18", "Completada"],
  ["QA 2025 audiencia de vista de causa", "2025-06-03", null],
  ["QA 2025 control de pericia", "2025-09-22", "Cancelada"],
  ["QA 2026 enero llamar al perito", "2026-01-14", "Completada"],
  ["QA 2026 abril contestar traslado", "2026-04-08", null],
  ["QA 2026 julio audiencia testimonial", "2026-07-21", "EnCurso"],
  ["QA 2026 octubre revisar liquidación", "2026-10-30", "Pospuesta"],
  ...Array.from({ length: 12 }, (_, i) => [`QA 2026 diciembre tarea ${String(i + 1).padStart(2, "0")}`, `2026-12-${String(i + 2).padStart(2, "0")}`, i % 4 === 0 ? "Completada" : null]),
  ["QA 2027 enero audiencia de conciliación", "2027-01-19", null],
  ["QA 2027 marzo vencimiento de prueba", "2027-03-10", null],
  ["QA 2028 febrero renovar poder", "2028-02-15", null],
  ["QA sin fecha pedir documentación", null, null],
  ["QA sin fecha archivar copias", null, "Completada"],
];
const creadas = [];
for (const [titulo, fechaInicio, estado] of entradas) {
  const e = await api("/api/agenda", "POST", { tipoEntradaAgendaId: tipoId, titulo, prioridad: "Normal", fechaInicio, clienteIds: [], casoIds: [], expedienteIds: [], responsableIds: [] }, 201);
  if (estado) await api(`/api/agenda/${e.entradaAgendaId}/estado`, "PATCH", { estado });
  creadas.push({ id: e.entradaAgendaId, titulo, fechaInicio, estado: estado ?? "Pendiente" });
}
const todas = await api("/api/agenda?pageSize=100&soloActivos=true&incluirVencimientos=true&orden=Referencia");
assert.equal(todas.totalItems, entradas.length);
await fs.writeFile(process.argv[2], JSON.stringify({ tipoId, creadas }, null, 1));
console.log(`Creadas ${creadas.length} entradas. Sin rango la API devuelve ${todas.totalItems}.`);
