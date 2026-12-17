// Exclusivo del clúster desechable de cierre. Requiere la base vacía y la API apuntando a ella.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

function sql(query) {
  return execFileSync(process.env.QA_PSQL, ["-XAt", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1",
    "-p", "55489", "-U", "movqa", "-d", "postgres", "-c", query], { encoding: "utf8" }).trim();
}
const contar = () => sql('SELECT (SELECT count(*) FROM "Observaciones"), (SELECT count(*) FROM "EntradasAgenda"), (SELECT count(*) FROM "RecordatoriosAgenda")').split("|").map(Number);
const migracion = sql('SELECT "MigrationId" FROM "__EFMigrationsHistory" ORDER BY 1 DESC LIMIT 1');
assert.equal(migracion, "20261217211948_SeguimientoMovimiento");
const antes = contar();
assert.deepEqual(antes, [0, 0, 0]);
let token;
async function enviar(path, body, method = body ? "POST" : "GET") {
  return fetch("http://127.0.0.1:5179/api" + path, { method, headers: {
    "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }),
  }, body: JSON.stringify(body) });
}
async function api(...args) {
  const r = await enviar(...args);
  assert.ok(r.ok, args[0] + " HTTP " + r.status);
  return r.status === 204 ? null : r.json();
}
token = (await api("/auth/login", { email: process.env.QA_EMAIL, password: process.env.QA_PASSWORD })).accessToken;
const tipos = (await api("/agenda/opciones")).tiposEntrada;
const tipo = tipos.find(t => t.clasePredeterminada === "Tarea") ?? tipos.find(t => /tarea/i.test(t.nombre));
await api("/recordatorios-predeterminados/tipos-entrada/" + tipo.id, {
  recordatorios: [{ baseCalculo: "Vencimiento", minutosAnticipacion: 1440 }],
}, "PUT");
const cliente = await api("/clientes", { nombre: "Prueba", apellido: "Cierre", dni: String(Date.now()).slice(-8) });
const caso = await api("/casos", { titulo: "Administrativo QA", faseInterna: "Preadministrativa",
  clientes: [{ clienteId: cliente.clienteId, tipoParticipacion: "Titular", esPrincipal: true }] });
const { expedienteId } = await api("/expedientes", { casoIds: [caso.casoId], tipoExpediente: "Principal", caratula: "Judicial QA" });
const ruta = "/expedientes/" + expedienteId + "/observaciones";
const seguimiento = { tipoEntradaAgendaId: tipo.id, titulo: "Revisar plazo", diasHabiles: 2,
  fechaBase: "2026-12-18", aviso: { baseCalculo: "Vencimiento", minutosAnticipacion: 0 } };
const body = { texto: "Control judicial", fechaMovimiento: "2026-12-15", seguimiento };
const vista = await api(ruta + "/seguimiento/vista-previa", body);
assert.equal(vista.fechaCalculada, "2026-12-22");
seguimiento.fechaConfirmada = vista.fechaCalculada;
seguimiento.claveIdempotencia = randomUUID();
let fallo;
sql('ALTER TABLE "RecordatoriosAgenda" ADD CONSTRAINT fallo_cierre CHECK (false) NOT VALID');
try {
  fallo = (await enviar(ruta, body)).status;
} finally {
  sql('ALTER TABLE "RecordatoriosAgenda" DROP CONSTRAINT fallo_cierre');
}
const despuesFallo = contar();
assert.ok(fallo >= 400);
assert.deepEqual(despuesFallo, antes);
const respuestas = await Promise.all(Array.from({ length: 3 }, async () => {
  const r = await enviar(ruta, body);
  assert.equal(r.status, 201);
  const alta = await r.json();
  return { http: r.status, movimiento: alta.observacionId, entrada: alta.seguimiento.entradaAgendaId };
}));
assert.equal(new Set(respuestas.map(r => JSON.stringify(r))).size, 1);
const final = contar();
assert.deepEqual(final, [1, 1, 2]);
const { movimiento, entrada } = respuestas[0];
const historial = await api(ruta);
assert.equal(historial.length, 1);
assert.equal(historial[0].observacionId, movimiento);
const { expedienteIds, observacionOrigenId, fechaBaseMovimiento, diasHabilesMovimiento, fechaVencimiento, clase, estado } = await api("/agenda/" + entrada);
const detalle = { expedienteIds, observacionOrigenId, fechaBaseMovimiento, diasHabilesMovimiento, fechaVencimiento, clase, estado };
assert.deepEqual(detalle, { expedienteIds: [expedienteId], observacionOrigenId: movimiento, fechaBaseMovimiento: seguimiento.fechaBase,
  diasHabilesMovimiento: 2, fechaVencimiento: vista.fechaCalculada, clase: "Tarea", estado: "Pendiente" });
const avisos = (await api("/recordatorios-agenda?entradaAgendaId=" + entrada + "&page=1&pageSize=50")).items
  .map(({ origen, fechaProgramadaUtc }) => ({ origen, fechaProgramadaUtc }));
assert.deepEqual(avisos.map(a => a.origen).sort(), ["Categoria", "Manual"]);
assert.equal(new Set(avisos.map(a => a.fechaProgramadaUtc)).size, 2);
writeFileSync(new URL("cierre.json", import.meta.url), JSON.stringify({ migracion, ordenConteos: ["Observaciones", "EntradasAgenda", "RecordatoriosAgenda"],
  antes, fallo, despuesFallo, respuestas, final, detalle, avisos }, null, 2) + "\n");
