// Regresión: una consulta que salió antes de guardar no puede dejar datos viejos en pantalla.
// En cada caso, la primera consulta de la pantalla (o una búsqueda nueva) se lee en la API ANTES de guardar
// y su respuesta se entrega DESPUÉS de que el guardado terminó. API con base aislada (:5099) y front en :3000.
// Uso: QA_EMAIL=... QA_PASSWORD=... node respuestas-demoradas.mjs <carpeta-salida>
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = "http://localhost:3000", API = "http://localhost:5099";
const OUT = path.resolve(process.argv[2] ?? "salida-demoradas");
fs.mkdirSync(OUT, { recursive: true });
const login = await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: process.env.QA_EMAIL, password: process.env.QA_PASSWORD }) });
if (!login.ok) throw new Error(`Login falló: ${login.status}`);
const sesion = await login.json();
const H = { Authorization: `Bearer ${sesion.accessToken}`, "Content-Type": "application/json" };
async function api(method, url, body) {
  const r = await fetch(`${API}${url}`, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}
const resultados = [];
function ok(nombre, cond, detalle = "") {
  resultados.push({ nombre, ok: !!cond, detalle: cond ? "" : String(detalle) });
  console.log(`${cond ? "OK  " : "FAIL"} ${nombre}${cond || !detalle ? "" : ` — ${detalle}`}`);
}

const sello = Date.now().toString(36).toUpperCase().slice(-6);
const T = (s) => `QA ${sello} ${s}`;
const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
const dia = (n) => { const d = new Date(`${hoy}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const { tiposEntrada } = await api("GET", "/api/agenda/opciones");
const TAREA = tiposEntrada.find((t) => t.activo && /tarea/i.test(t.nombre)).id;
const entrada = (titulo, extra = {}) => ({ tipoEntradaAgendaId: TAREA, titulo, descripcion: null, prioridad: "Normal", fechaInicio: hoy, horaInicio: null, fechaFin: null, horaFin: null, fechaVencimiento: null, horaVencimiento: null, clienteIds: [], casoIds: [], expedienteIds: [], responsableIds: [], ...extra });

/** Judicial con un seguimiento de cobro vencido y con título propio, para encontrarlo en Pendientes. */
async function judicialConSeguimiento(nombre) {
  const cliente = await api("POST", "/api/clientes", { nombre, apellido: `QA${sello}` });
  const caso = await api("POST", "/api/casos", { titulo: T(`caso ${nombre}`), faseInterna: "Preadministrativa", clientes: [{ clienteId: cliente.clienteId, tipoParticipacion: "Titular", esPrincipal: true }] });
  const datos = { casoIds: [caso.casoId], expedientePadreId: null, tipoExpediente: "Principal", numeroExpediente: `${sello}-${nombre}/2025`, caratula: T(`judicial ${nombre}`), juzgado: null, fechaInicio: dia(-500), estadoLegal: null, tipoTramite: null };
  const { expedienteId } = await api("POST", "/api/expedientes", datos);
  const conEnvio = await api("PUT", `/api/expedientes/${expedienteId}`, { ...datos, envioCobro: { tipoDocumento: "Cedula", fechaEnvio: dia(-300) } });
  const id = conEnvio.envioCobro.entradaAgendaId, e = await api("GET", `/api/agenda/${id}`), titulo = T(`seguimiento ${nombre}`);
  await api("PUT", `/api/agenda/${id}`, { ...entrada(titulo), tipoEntradaAgendaId: e.tipoEntradaAgendaId, descripcion: e.descripcion, prioridad: e.prioridad, fechaInicio: e.fechaInicio, horaInicio: e.horaInicio, fechaFin: e.fechaFin, horaFin: e.horaFin, fechaVencimiento: e.fechaVencimiento, horaVencimiento: e.horaVencimiento, clienteIds: e.clienteIds, casoIds: e.casoIds, expedienteIds: [...new Set([...e.expedienteIds, expedienteId])], responsableIds: e.responsableIds });
  return { expedienteId, entradaAgendaId: id, titulo, caratula: datos.caratula };
}

const navegador = await chromium.launch({ channel: "chrome" });
const problemas = [];

/**
 * Prepara el cruce en una página nueva.
 * - consulta(url): reconoce la consulta que queda demorada (sólo la primera vez).
 * - guardado(request): reconoce el guardado. Si se envía antes que la consulta, espera a que ésta se haya leído.
 */
async function caso(nombre, { consulta, guardado, pasos, esperado }) {
  console.log(`\n== ${nombre}`);
  const ctx = await navegador.newContext({ viewport: { width: 1440, height: 900 }, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires" });
  await ctx.addInitScript((s) => sessionStorage.setItem("mantaras.auth.session", s), JSON.stringify(sesion));
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => problemas.push(`${nombre}: ${e.message}`));
  let armado = false, leida, avisarLeida, avisarGuardado, entregada = false, consultas = 0, guardados = 0;
  leida = new Promise((r) => { avisarLeida = r; });
  const terminoGuardado = new Promise((r) => { avisarGuardado = r; });
  let fueLeida = false, orden = false;
  await page.route(`${API}/api/**`, async (ruta) => {
    const req = ruta.request();
    if (armado && req.method() === "GET" && consulta(new URL(req.url()))) {
      consultas++;
      if (consultas > 1) return ruta.continue().catch(() => {});
      const vieja = await ruta.fetch();
      const cuerpo = await vieja.body();
      fueLeida = true; avisarLeida();
      await terminoGuardado;
      await new Promise((r) => setTimeout(r, 800));
      entregada = true;
      // Con la corrección, el navegador ya canceló este pedido: la entrega falla y es lo esperado.
      return ruta.fulfill({ response: vieja, body: cuerpo }).catch(() => {});
    }
    if (guardado(req)) {
      guardados++;
      await leida;
      orden = fueLeida && !entregada;
      const real = await ruta.fetch();
      const cuerpo = await real.body();
      if (!real.ok()) problemas.push(`${nombre}: el guardado respondió ${real.status()}`);
      await ruta.fulfill({ response: real, body: cuerpo });
      avisarGuardado();
      return;
    }
    return ruta.continue().catch(() => {});
  });
  try {
    await pasos(page, { armar: () => { armado = true; }, leida, terminoGuardado });
    await terminoGuardado;
    for (let i = 0; i < 100 && !entregada; i++) await page.waitForTimeout(100);
    await page.waitForTimeout(2500);
    ok(`${nombre}: el cruce ocurrió (leída antes, entregada después de guardar)`, orden && entregada && guardados === 1, JSON.stringify({ orden, entregada, guardados, consultas }));
    const { bien, detalle } = await esperado(page);
    ok(`${nombre}: la pantalla muestra lo guardado`, bien, `${detalle} (consultas: ${consultas})`);
    ok(`${nombre}: volvió a consultar después de guardar`, consultas >= 2, `consultas: ${consultas}`);
  } catch (e) {
    ok(`${nombre}: se completó sin excepciones`, false, e.message.split("\n").slice(0, 3).join(" | "));
  }
  await ctx.close();
}

const esAgenda = (extra) => (url) => url.pathname === "/api/agenda" && extra(url.searchParams);
const crearEntrada = (req) => req.method() === "POST" && new URL(req.url()).pathname === "/api/agenda";
const cambiarEstado = (id) => (req) => req.method() === "PATCH" && new URL(req.url()).pathname === `/api/agenda/${id}/estado`;
const visible = async (page, texto) => ({ bien: (await page.getByText(texto, { exact: true }).locator("visible=true").count()) > 0, detalle: `«${texto}» no aparece` });
async function agregar(page, titulo) {
  await page.getByRole("button", { name: "Agregar", exact: true }).first().click();
  await page.locator("#agenda-form-titulo").fill(titulo);
  await page.getByRole("dialog").getByRole("button", { name: "Guardar", exact: true }).click();
}
async function buscarEnPendientes(page, titulo) {
  await page.goto(`${BASE}/agenda`);
  await page.locator("#agenda-busqueda").fill(titulo);
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await page.getByRole("button", { name: `Completar: ${titulo}` }).waitFor();
}

// ---------- Categorías ----------
for (const primera of [true, false]) {
  const nombreCat = T(primera ? "primera carga" : "búsqueda").toUpperCase();
  const cat = primera ? null : await api("POST", "/api/tipos-entrada-agenda", { nombre: nombreCat, descripcion: null, color: null });
  const panel = (page) => page.locator('section[aria-label="Categorías de Agenda"]');
  await caso(`Categorías, ${primera ? "primera carga" : "búsqueda nueva"}`, {
    consulta: (url) => url.pathname === "/api/tipos-entrada-agenda" && (primera || url.searchParams.has("busqueda")),
    guardado: (req) => [primera ? "POST" : "PUT"].includes(req.method()) && new URL(req.url()).pathname.startsWith("/api/tipos-entrada-agenda"),
    pasos: async (page, { armar, leida }) => {
      armar();
      await page.goto(`${BASE}/agenda/configuracion`);
      if (primera) {
        await leida;
        await panel(page).getByRole("button", { name: "Nueva categoría" }).click();
        await page.locator("#tipo-agenda-nombre").fill(nombreCat);
      } else {
        const fila = panel(page).locator("li").filter({ hasText: nombreCat });
        await fila.getByRole("button", { name: "Editar" }).click();
        await page.locator("#tipo-agenda-descripcion").fill("Descripción nueva");
        // La búsqueda se escribió justo antes de abrir la edición: se aplica con el diálogo ya abierto.
        await panel(page).locator("#tipos-agenda-buscar").evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); }, nombreCat);
        await leida;
      }
      await page.getByRole("button", { name: "Guardar tipo" }).click();
    },
    esperado: async (page) => {
      const texto = (await panel(page).locator("li").allInnerTexts()).find((t) => t.includes(nombreCat)) ?? "";
      return { bien: primera ? !!texto : texto.includes("Descripción nueva"), detalle: `fila: ${texto.replace(/\s+/g, " ") || "ausente"} (${cat?.tipoEntradaAgendaId ?? "nueva"})` };
    },
  });
}

// ---------- Agenda ----------
for (const [vista, filtro] of [
  ["Pendientes", (q) => q.get("soloAbiertas") === "true"],
  ["Calendario", (q) => !q.has("soloAbiertas") && q.get("pageSize") === "100"],
  ["Todas", (q) => !q.has("soloAbiertas") && q.get("pageSize") === "20"],
]) {
  const titulo = T(`alta ${vista}`);
  await caso(`Agenda › ${vista}, primera carga`, {
    consulta: esAgenda(filtro), guardado: crearEntrada,
    pasos: async (page, { armar, leida }) => {
      if (vista === "Pendientes") { armar(); await page.goto(`${BASE}/agenda`); }
      else {
        // El filtro deja sólo la entrada nueva: el resultado no depende de cuántas haya en la base.
        await page.goto(`${BASE}/agenda`);
        await page.locator("#agenda-busqueda").fill(titulo); await page.getByRole("button", { name: "Buscar", exact: true }).click();
        await page.getByText("No hay pendientes", { exact: true }).waitFor();
        armar(); await page.getByRole("button", { name: vista, exact: true }).click();
      }
      await leida;
      await agregar(page, titulo);
    },
    esperado: (page) => visible(page, titulo),
  });
}
{
  const texto = T("buscada");
  await caso("Agenda › Pendientes, búsqueda nueva", {
    consulta: esAgenda((q) => q.get("busqueda") === texto), guardado: crearEntrada,
    pasos: async (page, { armar, leida }) => {
      await page.goto(`${BASE}/agenda`); armar();
      await page.locator("#agenda-busqueda").fill(texto); await page.getByRole("button", { name: "Buscar", exact: true }).click();
      await leida;
      await agregar(page, `${texto} nueva`);
    },
    esperado: (page) => visible(page, `${texto} nueva`),
  });
}

// ---------- Panel: se completa en Agenda y se pasa al panel mientras se guarda ----------
{
  const titulo = T("para el panel");
  const { entradaAgendaId: id } = await api("POST", "/api/agenda", entrada(titulo));
  const antes = (await api("GET", "/api/panel/resumen")).agenda.hoy;
  await caso("Panel, primera carga", {
    consulta: (url) => url.pathname === "/api/panel/resumen", guardado: cambiarEstado(id),
    pasos: async (page, { armar, leida }) => {
      await buscarEnPendientes(page, titulo); armar();
      await page.getByRole("button", { name: `Completar: ${titulo}` }).click();
      await page.locator('nav a[href="/"], aside a[href="/"]').filter({ hasText: "Inicio" }).first().click();
      await page.getByRole("heading", { name: "Gestión del estudio jurídico" }).waitFor();
      await leida;
      // Cuenta cada cambio del DOM en el que el panel queda sólo con su encabezado.
      await page.evaluate(() => {
        const raiz = [...document.querySelectorAll("h1")].find((h) => h.textContent.includes("Gestión del estudio")).closest("section").parentElement;
        window.__vacio = raiz.children.length < 2 ? 1 : 0;
        new MutationObserver(() => { if (raiz.children.length < 2) window.__vacio++; }).observe(raiz, { childList: true });
      });
    },
    esperado: async (page) => {
      const despues = (await api("GET", "/api/panel/resumen")).agenda.hoy;
      const pantalla = Number(await page.locator("section[aria-labelledby=panel-agenda] dl > div").filter({ hasText: "Hoy" }).locator("dd").innerText());
      ok("Panel: no queda en blanco al reemplazar la consulta", (await page.evaluate(() => window.__vacio)) === 0);
      return { bien: despues === antes - 1 && pantalla === despues, detalle: `Hoy: antes ${antes}, API ${despues}, pantalla ${pantalla}` };
    },
  });
}

// ---------- Expedientes: el estado del seguimiento sale de la entrada de Agenda ----------
for (const [nombre, destino] of [["listado de cobro, primera carga", "cobro"], ["listado de cobro, búsqueda nueva (con la lista anterior a la vista)", "busqueda"], ["ficha del judicial, primera carga", "ficha"]]) {
  const j = await judicialConSeguimiento(destino);
  await caso(`Expedientes › ${nombre}`, {
    consulta: (url) => destino === "ficha" ? url.pathname === `/api/expedientes/${j.expedienteId}` : url.pathname === "/api/expedientes/cobro" && (destino === "cobro" || url.searchParams.get("busqueda") === j.caratula),
    guardado: cambiarEstado(j.entradaAgendaId),
    pasos: async (page, { armar, leida }) => {
      await buscarEnPendientes(page, j.titulo); armar();
      await page.getByRole("button", { name: `Completar: ${j.titulo}` }).click();
      if (destino === "ficha") await page.locator(`main a[href="/expedientes/${j.expedienteId}"]`).first().click();
      else await page.locator('a[href="/cobro"]').first().click();
      if (destino === "busqueda") {
        await page.locator("tr, article").filter({ hasText: j.caratula }).locator("visible=true").first().waitFor();
        await page.getByLabel("Buscar expedientes de cobro").fill(j.caratula);
      }
      await leida;
      if (destino === "busqueda") ok("Expedientes › búsqueda nueva: mientras carga, sigue a la vista la lista anterior", (await page.locator("tr, article").filter({ hasText: j.caratula }).locator("visible=true").count()) > 0);
    },
    esperado: async (page) => {
      const real = (await api("GET", `/api/expedientes/${j.expedienteId}`)).envioCobro.estadoSeguimiento;
      const zona = destino === "ficha" ? page.locator("main") : page.locator("tr, article").filter({ hasText: j.caratula }).locator("visible=true").first();
      const texto = (await zona.innerText()).replace(/\s+/g, " ");
      return { bien: real === "Completada" && /Completada/.test(texto), detalle: `API ${real}; pantalla: ${texto.match(/.{0,40}(Vencid|Pendiente|Completada|vencid).{0,40}/)?.[0] ?? texto.slice(0, 160)}` };
    },
  });
}

ok("sin errores de JavaScript ni guardados fallidos", problemas.length === 0, problemas.join(" | "));
await navegador.close();
const bien = resultados.filter((r) => r.ok).length;
console.log(`\nRESULTADO: ${bien}/${resultados.length} OK`);
fs.writeFileSync(path.join(OUT, "resultados.json"), JSON.stringify({ fecha: hoy, total: resultados.length, ok: bien, resultados }, null, 2) + "\n");
process.exitCode = bien === resultados.length ? 0 : 1;
