// Con la API de origin/main (proveedor argentina.gob.ar): importa 2026 y hace ajustes manuales.
// Uso: node preparar-anterior.mjs <salida.json>
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const apiUrl = "http://localhost:5099";
const login = JSON.parse(await fs.readFile(process.env.QA_LOGIN_FILE, "utf8"));
const session = await (await fetch(apiUrl + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(login) })).json();
const H = { Authorization: `Bearer ${session.accessToken}`, "Content-Type": "application/json" };
const api = async (u, m = "GET", b, st = 200) => { const r = await fetch(apiUrl + u, { method: m, headers: H, body: b && JSON.stringify(b) }); assert.equal(r.status, st, `${m} ${u}`); return r.status === 204 ? null : r.json(); };
const vista = await api("/api/dias-inhabiles/importacion-nacional/2026/vista-previa");
assert.equal(vista.fuente.codigo, "argentina.gob.ar");
const res = await api("/api/dias-inhabiles/importacion-nacional/2026", "POST", { huella: vista.huella, fechasRevisionIncluidas: [] });
const dias = (await api("/api/dias-inhabiles?anio=2026&pageSize=100&soloActivos=false")).items;
const mayo = dias.find(d => d.fecha === "2026-05-25"), julio = dias.find(d => d.fecha === "2026-07-09");
const descripcionManual = "Revolución de Mayo (ajuste manual QA)";
await api(`/api/dias-inhabiles/${mayo.diaInhabilId}`, "PUT", { fecha: mayo.fecha, descripcion: descripcionManual });
await api(`/api/dias-inhabiles/${julio.diaInhabilId}`, "DELETE", undefined, 204);
const salida = { importacion: res, total: dias.length, mayo: { id: mayo.diaInhabilId, descripcion: descripcionManual }, julioDesactivado: julio.diaInhabilId };
await fs.writeFile(process.argv[2], JSON.stringify(salida, null, 1));
console.log(JSON.stringify(salida, null, 1));
