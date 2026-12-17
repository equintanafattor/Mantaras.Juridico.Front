// Usar solo con base desechable. La prueba modifica avisos de categoría y días inhábiles.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)(process.env.QA_PLAYWRIGHT);
const apiUrl = "http://127.0.0.1:5179/api";
const front = "http://localhost:3000";
const output = name => new URL(name, import.meta.url);
let session;
async function api(path, body, method = body ? "POST" : "GET") {
  const r = await fetch(apiUrl + path, { method, headers: {
    "Content-Type": "application/json", Authorization: "Bearer " + (session?.accessToken ?? ""),
  }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(path + " " + r.status + (session ? await r.text() : ""));
  return r.status === 204 ? null : r.json();
}
session = await api("/auth/login", { email: process.env.QA_EMAIL, password: process.env.QA_PASSWORD });
const tipos = (await api("/agenda/opciones")).tiposEntrada;
const tipo = tipos.find(t => t.clasePredeterminada === "Tarea") ?? tipos.find(t => /tarea/i.test(t.nombre));
assert.ok(tipo, JSON.stringify(tipos));
await api("/recordatorios-predeterminados/tipos-entrada/" + tipo.id, {
  recordatorios: [{ baseCalculo: "Vencimiento", minutosAnticipacion: 1440 }],
}, "PUT");
const browser = await chromium.launch({ channel: "chrome" });
const resultados = [];
try {
for (const movil of [false, true]) {
  const nombre = movil ? "celular" : "escritorio";
  const viewport = movil ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const page = await browser.newPage({ viewport, isMobile: movil, hasTouch: movil, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires" });
  page.setDefaultTimeout(8000);
  await page.addInitScript(s => sessionStorage.setItem("mantaras.auth.session", JSON.stringify(s)), session);
  const persona = await api("/clientes", { nombre: "Prueba", apellido: nombre, dni: String(Date.now()).slice(-8) });
  const caso = await api("/casos", { titulo: "Administrativo QA", faseInterna: "Preadministrativa",
    clientes: [{ clienteId: persona.clienteId, tipoParticipacion: "Titular", esPrincipal: true }] });
  const judicial = await api("/expedientes", { casoIds: [caso.casoId], tipoExpediente: "Principal", caratula: "Judicial QA" });
  const admin = "/casos/" + caso.casoId;
  const exp = "/expedientes/" + judicial.expedienteId;
  const label = name => page.getByLabel(name, { exact: true }).and(page.locator("input, textarea"));
  const texto = label("Nuevo movimiento");
  const crear = label("Crear seguimiento en Agenda");
  const guardar = page.getByRole("button", { name: "Agregar movimiento" });
  const ver = page.getByRole("button", { name: "Ver seguimiento" });
  const resumen = page.getByText(/Tarea pendiente · Fecha límite/);
  const abrir = async ruta => {
    await page.goto(front + ruta + "/movimientos");
    await texto.waitFor();
    assert.equal(await crear.isChecked(), false);
  };
  const llenar = async titulo => {
    await texto.fill("Movimiento " + titulo);
    await crear.check();
    await label("Título del seguimiento").fill(titulo);
  };
  const comprobarAncho = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    [...document.querySelectorAll("fieldset")].every(f => f.scrollWidth <= f.clientWidth + 1)));
  const captura = async nombreArchivo => {
    await comprobarAncho();
    await page.locator("form").filter({ has: texto }).screenshot({ path: output(nombre + "-" + nombreArchivo + ".png").pathname.replace(/^\/(.:)/, "$1") });
  };
  const escrituras = [];
  page.on("request", r => {
    if (r.method() === "POST" && r.url().endsWith("/observaciones")) escrituras.push(r.postDataJSON());
  });
  page.on("pageerror", e => console.log(e.message));
  await abrir(admin);
  await texto.fill("Solo movimiento");
  await guardar.click();
  await page.locator("article").getByText("Solo movimiento", { exact: true }).waitFor();
  assert.equal(escrituras[0].seguimiento, undefined);
  const checks = ["alta simple"];
  const verificar = async (ruta, titulo, fecha, cantidad) => {
    await ver.waitFor();
    await page.getByText("Movimiento " + titulo, { exact: true }).waitFor();
    await ver.click();
    const dialog = page.getByRole("dialog").first();
    const origen = dialog.getByRole("link", { name: "Ver movimiento en el expediente" });
    await origen.waitFor();
    const movs = (await api(ruta + "/observaciones")).filter(m => m.texto === "Movimiento " + titulo);
    assert.equal(movs.length, 1);
    assert.equal(await origen.getAttribute("href"), ruta + "/movimientos#movimiento-" + movs[0].observacionId);
    const id = movs[0].seguimiento?.entradaAgendaId ?? ids.at(-1);
    const item = await api("/agenda/" + id);
    assert.equal(item.estado, "Pendiente");
    assert.equal(item.clase, "Tarea");
    assert.equal(item.fechaVencimiento, fecha);
    assert.equal(item.observacionOrigenId, movs[0].observacionId);
    const avisos = (await api("/recordatorios-agenda?entradaAgendaId=" + id + "&page=1&pageSize=50")).items;
    assert.equal(avisos.length, cantidad);
    assert.equal(new Set(avisos.map(x => x.fechaProgramadaUtc)).size, cantidad);
    checks.push({ titulo, fecha, cantidad, id, movimiento: item.observacionOrigenId });
    await origen.click();
    await page.waitForURL(/#movimiento-/);
    await dialog.waitFor({ state: "hidden" });
  };
  const ids = [];
  page.on("request", r => {
    if (r.method() === "GET" && /\/api\/agenda\/\d+$/.test(r.url())) ids.push(Number(r.url().split("/").at(-1)));
  });
  for (const ruta of [admin, exp]) {
    await abrir(ruta);
    const titulo = ruta === admin ? "Revisar administrativo" : "Revisar judicial";
    await llenar(titulo);
    await label("Fecha límite").fill("2030-01-06");
    if (ruta === exp) {
      await label("Avisarme").check();
      await page.getByRole("button", { name: "1 día antes" }).click();
      await page.getByText(/coincide con uno automático/).waitFor();
    }
    await page.getByText(/Avisos automáticos.*1/).waitFor();
    await captura(ruta === admin ? "exacta" : "aviso");
    await guardar.click();
    await verificar(ruta, titulo, "2030-01-06", 1);
  }
  await abrir(admin);
  await llenar("Controlar plazo");
  const year = Number(process.env.QA_YEAR) + (movil ? 6 : 0);
  const desde = year + "-12-30";
  await api("/dias-inhabiles/rango", { fechaDesde: year + "-12-31", fechaHasta: (year + 1) + "-01-03", descripcion: "Feria de prueba" });
  await label("Fecha del movimiento").fill("2020-01-01");
  await label("Días hábiles").check();
  assert.equal(await label("Contar desde").inputValue(), "2020-01-01");
  await label("Contar desde").fill(desde);
  await label("Fecha del movimiento").fill("2020-01-02");
  assert.equal(await label("Contar desde").inputValue(), desde);
  await label("Cantidad").fill("1");
  await resumen.waitFor();
  await page.getByText(/no tiene calendario/i).first().waitFor();
  const limite = async () => (await resumen.innerText()).slice(-10).split("/").reverse().join("-");
  const inicial = await limite();
  assert.ok(inicial > (year + 1) + "-01-03");
  await captura("habiles");
  await api("/dias-inhabiles", { fecha: inicial, descripcion: "Nuevo feriado" });
  await guardar.click();
  await page.getByText(/Cambió la fecha/).waitFor();
  const nueva = await limite();
  assert.ok(nueva > inicial);
  await captura("conflicto");
  const antesCambio = escrituras.length;
  page.once("dialog", d => d.dismiss());
  await guardar.click();
  assert.equal(escrituras.length, antesCambio);
  page.once("dialog", d => d.accept());
  await guardar.click();
  await verificar(admin, "Controlar plazo", nueva, 1);
  checks.push({ inicial, nueva });
  await abrir(exp);
  await llenar("Revisar pasado");
  await label("Fecha límite").fill("2020-02-01");
  await label("Avisarme").check();
  await page.getByText("La fecha límite ya pasó.").waitFor();
  const antes = escrituras.length;
  page.once("dialog", d => d.dismiss());
  await guardar.click();
  assert.equal(escrituras.length, antes);
  await captura("pasado");
  page.once("dialog", d => d.accept());
  await guardar.click();
  await verificar(exp, "Revisar pasado", "2020-02-01", 2);
  await abrir(exp);
  await llenar("Reintento");
  await label("Fecha límite").fill("2030-02-01");
  await resumen.waitFor();
  const n = escrituras.length;
  await page.route("**/observaciones", async route => {
    if (route.request().method() !== "POST") return route.continue();
    const r = await route.fetch();
    assert.ok(r.ok());
    ids.push((await r.json()).seguimiento.entradaAgendaId);
    await route.abort();
  }, { times: 1 });
  if (movil) await page.setViewportSize({ width: 390, height: 415 });
  await guardar.dblclick();
  await page.getByText(/No se pudo confirmar el guardado/).waitFor();
  assert.equal(escrituras.length, n + 1);
  assert.equal(await texto.inputValue(), "Movimiento Reintento");
  await captura("error");
  await guardar.click();
  await verificar(exp, "Reintento", "2030-02-01", 1);
  assert.deepEqual(escrituras[n], escrituras[n+1]);
  assert.equal(ids.at(-1), ids.at(-2));
  await page.setViewportSize(viewport);
  await abrir(admin);
  const hoy = await label("Fecha del movimiento").inputValue();
  const tituloHoy = "Control de hoy " + nombre + " " + caso.casoId;
  await llenar(tituloHoy);
  await label("Fecha límite").fill(hoy);
  await page.getByText(/Hay avisos que ya/).waitFor();
  const antesAviso = escrituras.length;
  page.once("dialog", d => d.dismiss());
  await guardar.click();
  assert.equal(escrituras.length, antesAviso);
  page.once("dialog", d => d.accept());
  await guardar.click();
  await verificar(admin, tituloHoy, hoy, 1);
  for (const destino of ["/", "/agenda", admin]) {
    await page.goto(front + destino);
    await page.getByText(tituloHoy, { exact: true }).locator("visible=true").first().waitFor();
    checks.push("Seguimiento visible en " + destino);
  }
  assert.deepEqual(await api("/clientes/" + persona.clienteId + "/observaciones"), []);
  await page.goto(front + "/clientes/" + persona.clienteId + "/observaciones");
  await label("Nueva observación").waitFor();
  assert.equal(await crear.count(), 0);
  resultados.push({ nombre, viewport, checks, solicitudes: escrituras.length });
  console.log(nombre, "OK");
  writeFileSync(output("resultados.json"), JSON.stringify(resultados, null, 2));
  await page.close();
}
} finally { await browser.close(); }
