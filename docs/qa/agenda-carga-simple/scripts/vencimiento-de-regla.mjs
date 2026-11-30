// QA de los vencimientos de entradas generadas por una regla (incluido el seguimiento de cobro).
// Sólo con una base DESCARTABLE y dedicada: crea entradas que perdieron su vencimiento.
// 1. PASO=preparar, con la API 93a77df en :5099 (todavía permite quitar el vencimiento): crea los casos dañados con PUT.
// 2. PASO=verificar MODO=prendida|apagada, con la API corregida y la misma base; el front en :3000.
// Uso: QA_EMAIL=... QA_PASSWORD=... PASO=... MODO=... CASOS=<archivo.json> node vencimiento-de-regla.mjs <carpeta-salida>
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = "http://localhost:3000", API = "http://localhost:5099";
const { PASO, MODO, CASOS } = process.env;
if (!["preparar", "verificar"].includes(PASO) || !CASOS || PASO === "verificar" && !["prendida", "apagada"].includes(MODO)) throw new Error("Definí PASO, CASOS y, para verificar, MODO.");
const login = await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: process.env.QA_EMAIL, password: process.env.QA_PASSWORD }) });
if (!login.ok) throw new Error(`Login falló: ${login.status}`);
const sesion = await login.json();
const H = { Authorization: `Bearer ${sesion.accessToken}`, "Content-Type": "application/json" };
async function pedir(method, url, body) {
  const r = await fetch(`${API}${url}`, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  return { status: r.status, body: t ? JSON.parse(t) : null };
}
async function api(method, url, body) {
  const r = await pedir(method, url, body);
  if (r.status >= 400) throw new Error(`${method} ${url}: ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  return r.body;
}
const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
const dia = (n, desde = hoy) => { const d = new Date(`${desde}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ddmm = (iso) => iso.split("-").reverse().join("/");
const { tiposEntrada, permiteSinFecha } = await api("GET", "/api/agenda/opciones");
const tipo = (re) => tiposEntrada.find((t) => t.activo && re.test(t.nombre)).id;
const VENC = tipo(/vencimiento/i), TAREA = tipo(/tarea/i);

const leer = (id) => api("GET", `/api/agenda/${id}`);
/** Todo lo que guarda una entrada, para editarla sin cambiar nada más. */
const datosDe = (e, cambios = {}) => ({ clase: e.clase ?? null, tipoEntradaAgendaId: e.tipoEntradaAgendaId, titulo: e.titulo, descripcion: e.descripcion, prioridad: e.prioridad, fechaInicio: e.fechaInicio, horaInicio: e.horaInicio, fechaFin: e.fechaFin, horaFin: e.horaFin, fechaVencimiento: e.fechaVencimiento, horaVencimiento: e.horaVencimiento, clienteIds: e.clienteIds, casoIds: e.casoIds, expedienteIds: e.expedienteIds, responsableIds: e.responsableIds, recurrencia: null, ...cambios });
const editar = async (id, cambios) => api("PUT", `/api/agenda/${id}`, datosDe(await leer(id), cambios));
const SIN_VENC = { fechaVencimiento: null, horaVencimiento: null };

function fabrica(marca) {
  const T = (s) => `QA ${marca} ${s}`;
  return {
    T,
    async regla(nombre) {
      const r = await api("POST", "/api/reglas-vencimiento", { tipoEntradaAgendaId: VENC, nombre: T(`regla ${nombre}`), descripcion: null, cantidadDias: 10, tipoComputo: "DiasCorridos", sentidoCalculo: "Despues", prioridadGenerada: "Normal", horaSugerida: null, activo: true });
      const solicitud = { fechaBase: hoy, origenFechaBase: "Manual", entradaAgendaOrigenId: null, casoOrigenId: null, expedienteOrigenId: null, observacionOrigenId: null, claveIdempotencia: crypto.randomUUID(), clienteIds: [], casoIds: [], expedienteIds: [], responsableIds: [] };
      const { entrada } = await api("POST", `/api/reglas-vencimiento/${r.reglaVencimientoId}/aplicar`, solicitud);
      return { reglaId: r.reglaVencimientoId, solicitud, entradaId: entrada.entradaAgendaId, titulo: entrada.titulo, fecha: entrada.fechaVencimiento };
    },
    async judicial(nombre, fechaEnvio) {
      const cliente = await api("POST", "/api/clientes", { nombre, apellido: T("cliente") });
      const caso = await api("POST", "/api/casos", { titulo: T(`caso ${nombre}`), faseInterna: "Preadministrativa", clientes: [{ clienteId: cliente.clienteId, tipoParticipacion: "Titular", esPrincipal: true }] });
      const datos = { casoIds: [caso.casoId], expedientePadreId: null, tipoExpediente: "Principal", numeroExpediente: `${marca}-${nombre}`.slice(0, 40), caratula: T(`judicial ${nombre}`), juzgado: null, fechaInicio: dia(-500), estadoLegal: null, tipoTramite: null };
      const { expedienteId } = await api("POST", "/api/expedientes", datos);
      const base = { expedienteId, caratula: datos.caratula, datos };
      if (!fechaEnvio) return base;
      const envioCobro = { tipoDocumento: "Cedula", fechaEnvio };
      const { envioCobro: e } = await api("PUT", `/api/expedientes/${expedienteId}`, { ...datos, envioCobro });
      const titulo = T(`seguimiento ${nombre}`);
      await editar(e.entradaAgendaId, { titulo });
      return { ...base, envioCobro, entradaId: e.entradaAgendaId, titulo, fecha: e.fechaSeguimiento };
    },
  };
}

// ---------- Paso 1: casos dañados, con la API que todavía lo permitía ----------
if (PASO === "preparar") {
  const sello = Date.now().toString(36).toUpperCase().slice(-5), casos = {};
  for (const modo of ["prendida", "apagada"]) for (const tam of ["escritorio", "celular"]) {
    const marca = `${sello}${modo[0]}${tam[0]}`.toUpperCase(), f = fabrica(marca);
    const c = {
      marca, regla: await f.regla("dañada"), abierto: await f.judicial("pasado", dia(-300)), futuro: await f.judicial("futuro", hoy),
      completado: await f.judicial("completado", dia(-300)), sano: await f.judicial("sano", dia(-300)),
    };
    for (const x of [c.regla, c.abierto, c.futuro, c.completado]) {
      const despues = await editar(x.entradaId, SIN_VENC);
      if (despues.fechaVencimiento !== null) throw new Error(`No se quitó el vencimiento de ${x.titulo}`);
    }
    await api("PATCH", `/api/agenda/${c.completado.entradaId}/estado`, { estado: "Completada" });
    casos[`${modo}-${tam}`] = c;
  }
  // Confirma que la base reproduce el fallo original.
  const c = casos["prendida-escritorio"];
  const fallas = {
    detalle: (await pedir("GET", `/api/expedientes/${c.abierto.expedienteId}`)).status,
    listado: (await pedir("GET", "/api/expedientes?page=1&pageSize=50")).status,
    cobro: (await pedir("GET", "/api/expedientes/cobro?page=1&pageSize=50")).status,
    regla: (await pedir("POST", `/api/reglas-vencimiento/${c.regla.reglaId}/aplicar`, c.regla.solicitud)).status,
  };
  console.log(`API 93a77df con los casos dañados: ${JSON.stringify(fallas)}`);
  if (Object.values(fallas).some((s) => s !== 500)) throw new Error("La base no reproduce los errores 500 originales.");
  fs.writeFileSync(CASOS, JSON.stringify(casos, null, 2));
  console.log(`RESULTADO (preparar): 16 entradas sin vencimiento; los errores 500 originales se reproducen`);
  process.exit(0);
}

// ---------- Paso 2: API corregida ----------
const OUT = path.resolve(process.argv[2] ?? "salida-vencimientos"), CAP = path.join(OUT, "capturas");
fs.mkdirSync(CAP, { recursive: true });
const todos = JSON.parse(fs.readFileSync(CASOS, "utf8"));
const resultados = [];
function ok(nombre, cond, detalle = "") {
  resultados.push({ nombre, ok: !!cond, detalle: cond ? "" : String(detalle) });
  console.log(`${cond ? "OK  " : "FAIL"} ${nombre}${cond || !detalle ? "" : ` — ${detalle}`}`);
}
async function bloque(nombre, fn) {
  console.log(`\n== ${nombre}`);
  try { await fn(); } catch (e) { ok(`${nombre}: se completó sin excepciones`, false, e.message.split("\n").slice(0, 4).join(" | ")); }
}
ok("la API corresponde al modo", permiteSinFecha === (MODO === "prendida"), permiteSinFecha);

const PLAZO = /\bVencido\b|Venció|Vence hoy|Faltan? \d|vence el|120 días/;
const navegador = await chromium.launch({ channel: "chrome" });
const problemas = [], errores500 = [];

for (const [tam, opts] of [["escritorio", { viewport: { width: 1440, height: 900 } }], ["celular", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
  const c = todos[`${MODO}-${tam}`], ancho = opts.viewport.width, t = (s) => `[${tam}] ${s}`;
  // Los casos sanos de esta corrida se crean con la API corregida.
  const f = fabrica(`${Date.now().toString(36).toUpperCase().slice(-5)}${tam[0]}`.toUpperCase());
  const ctx = await navegador.newContext({ ...opts, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires" });
  await ctx.addInitScript((s) => sessionStorage.setItem("mantaras.auth.session", s), JSON.stringify(sesion));
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => problemas.push(`${tam}: ${e.message}`));
  page.on("response", (r) => { if (r.url().startsWith(API) && r.status() >= 500) errores500.push(`${tam}: ${r.request().method()} ${new URL(r.url()).pathname} ${r.status()}`); });
  const foto = (n) => page.screenshot({ path: `${CAP}/${ancho}_vencimiento_${n}.png` });
  const campo = (n) => page.locator(`#agenda-form-${n}`);
  const formulario = () => page.getByRole("dialog").filter({ has: campo("titulo") }).first();
  const guardar = () => formulario().getByRole("button", { name: "Guardar cambios" }).click();
  const formularioCerrado = () => campo("titulo").waitFor({ state: "detached" });
  const aTarea = () => page.locator("label").filter({ has: page.locator('input[name=agenda-clase][value="tarea"]') }).click();
  const abrirMas = async () => { const b = page.locator("[aria-controls=agenda-form-mas]"); if ((await b.getAttribute("aria-expanded")) === "false") await b.click(); };
  // Si la fecha vuelve a ser la original, no hay nada que confirmar.
  const confirmarAvisos = async () => { const casilla = page.getByText("Entendido, voy a revisar los avisos."); if (await casilla.count()) await casilla.click(); };
  const sinDesborde = async (que) => ok(t(`${que}: sin desplazamiento horizontal`), await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  async function abrirDesdeAgenda(titulo) {
    await page.goto(`${BASE}/agenda`);
    await page.locator("#agenda-busqueda").fill(titulo);
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    // Todas con rango propio: incluye seguimientos a más de 30 días y entradas cerradas.
    await page.getByRole("button", { name: "Todas", exact: true }).click();
    if (!(await page.locator("#agenda-desde").isVisible())) await page.locator("[aria-controls=agenda-filtros-mas]").click();
    await page.locator("#agenda-desde").fill(dia(-500)); await page.locator("#agenda-hasta").fill(dia(500));
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await page.getByRole("button", { name: titulo, exact: true }).locator("visible=true").first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Editar", exact: true }).click();
    await campo("titulo").waitFor();
  }
  const fila = (caratula) => page.locator("tr, article").filter({ hasText: caratula }).locator("visible=true").first();
  async function abrirCobro(busqueda, filtro) {
    await page.goto(`${BASE}/cobro`);
    await page.getByLabel("Buscar expedientes de cobro").fill(busqueda);
    if (filtro) await page.getByLabel("Filtrar por estado del seguimiento").selectOption(filtro);
    const esperada = page.waitForResponse((r) => { const u = new URL(r.url()); return u.pathname === "/api/expedientes/cobro" && u.searchParams.get("busqueda") === busqueda && (!filtro || u.searchParams.get("seguimientoVencido") === String(filtro === "vencidos")); });
    await esperada; await page.waitForTimeout(400);
  }
  async function abrirDesdeCobro(caratula) {
    await abrirCobro(caratula);
    await fila(caratula).getByRole("button", { name: "Ver seguimiento" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Editar", exact: true }).click();
    await campo("titulo").waitFor();
  }
  /** Quita sólo la fecha límite y comprueba el rechazo; después la cambia por otra y la guarda. */
  async function quitarYCambiar(que, x, abrir, fotoNombre) {
    const antes = await leer(x.entradaId), titulo = `${antes.titulo} editado`;
    await abrir();
    ok(t(`${que}: se abre como Vencimiento`), await page.locator('input[name=agenda-clase][value="vencimiento"]').isChecked());
    await aTarea(); await campo("titulo").fill(titulo); await abrirMas();
    await campo("descripcion").fill("Nota que no se pierde"); await campo("fechaVencimiento").fill("");
    await confirmarAvisos();
    const [respuesta] = await Promise.all([page.waitForResponse((r) => r.request().method() === "PUT" && r.url().endsWith(`/api/agenda/${x.entradaId}`)), guardar()]);
    const error = page.locator("#agenda-form-fechaVencimiento-error"); await error.waitFor();
    ok(t(`${que}: la API rechaza quitar sólo el vencimiento`), respuesta.status() === 400 && (await respuesta.json()).errors.some((e) => e.code === "Agenda.FechaVencimientoObligatoria"), respuesta.status());
    ok(t(`${que}: el error está junto a «Fecha límite», con el foco en el campo y a la vista`), /No se puede quitar la fecha de vencimiento/.test(await error.innerText())
      && (await page.evaluate(() => document.activeElement?.id)) === "agenda-form-fechaVencimiento"
      && await error.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }), await error.innerText());
    ok(t(`${que}: conserva lo escrito y el formulario sigue abierto`), (await campo("titulo").inputValue()) === titulo && (await campo("descripcion").inputValue()) === "Nota que no se pierde" && (await campo("fechaVencimiento").inputValue()) === "" && await page.locator('input[name=agenda-clase][value="tarea"]').isChecked());
    ok(t(`${que}: no se guardó nada`), JSON.stringify(datosDe(await leer(x.entradaId))) === JSON.stringify(datosDe(antes)));
    await sinDesborde(que); await foto(fotoNombre);
    const otra = dia(7, antes.fechaVencimiento > antes.fechaInicio ? antes.fechaVencimiento : antes.fechaInicio);
    await campo("fechaVencimiento").fill(otra);
    ok(t(`${que}: al escribir otra fecha, el error desaparece`), !(await error.isVisible()));
    await confirmarAvisos(); await guardar(); await formularioCerrado();
    const despues = await leer(x.entradaId);
    ok(t(`${que}: permite cambiarlo por otra fecha y guarda el resto`), despues.fechaVencimiento === otra && despues.titulo === titulo && despues.descripcion === "Nota que no se pierde" && despues.fechaInicio === antes.fechaInicio, JSON.stringify(datosDe(despues)));
    return otra;
  }

  // ---------- Quitar y cambiar ----------
  await bloque(t("entrada generada por una regla"), async () => {
    const r = await f.regla("sana");
    await quitarYCambiar("regla", r, () => abrirDesdeAgenda(r.titulo), "1-regla-rechazo");
  });
  await bloque(t("seguimiento de cobro"), async () => {
    const j = await f.judicial("sano", dia(-300));
    const otra = await quitarYCambiar("cobro", j, () => abrirDesdeCobro(j.caratula), "2-cobro-rechazo");
    await abrirCobro(j.caratula);
    ok(t("cobro: el listado muestra la fecha nueva, sin aviso de vencimiento faltante"), (await fila(j.caratula).innerText()).includes(ddmm(otra)) && (await fila(j.caratula).locator("[data-vencimiento=falta]").count()) === 0 && (await page.getByText("Hay seguimientos con el vencimiento sin definir").count()) === 0);
  });

  // ---------- Entradas manuales ----------
  await bloque(t("entradas manuales"), async () => {
    const nueva = (titulo, extra) => ({ clase: "Vencimiento", tipoEntradaAgendaId: VENC, titulo, descripcion: null, prioridad: "Normal", fechaInicio: hoy, horaInicio: null, fechaFin: null, horaFin: null, fechaVencimiento: dia(5), horaVencimiento: null, clienteIds: [], casoIds: [], expedienteIds: [], responsableIds: [], ...extra });
    const a = await api("POST", "/api/agenda/vencimientos", nueva(f.T("vencimiento manual"))), b = await api("POST", "/api/agenda", nueva(f.T("tarea con límite"), { clase: "Tarea", tipoEntradaAgendaId: TAREA }));
    for (const [que, e] of [["vencimiento manual", a], ["tarea con fecha límite", b]]) {
      await abrirDesdeAgenda(e.titulo);
      if (e === a) await aTarea();
      await abrirMas(); await campo("fechaVencimiento").fill(dia(9)); await confirmarAvisos(); await guardar(); await formularioCerrado();
      ok(t(`${que}: permite cambiar el vencimiento`), (await leer(e.entradaAgendaId)).fechaVencimiento === dia(9));
      await abrirDesdeAgenda(e.titulo);
      await abrirMas(); await campo("fechaVencimiento").fill(""); await confirmarAvisos(); await guardar(); await formularioCerrado();
      const d = await leer(e.entradaAgendaId);
      ok(t(`${que}: permite quitarlo`), d.fechaVencimiento === null && d.fechaInicio === hoy && d.titulo === e.titulo, JSON.stringify(datosDe(d)));
    }
  });

  // ---------- Vencimiento que ya faltaba ----------
  await bloque(t("contrato con el vencimiento faltante"), async () => {
    for (const [que, x, falta] of [["abierto", c.abierto, true], ["futuro", c.futuro, true], ["completado", c.completado, true], ["sano", c.sano, false]]) {
      const detalle = await pedir("GET", `/api/expedientes/${x.expedienteId}`);
      const cobro = await pedir("GET", `/api/expedientes/cobro?page=1&pageSize=50&busqueda=${encodeURIComponent(x.caratula)}`);
      const listado = await pedir("GET", `/api/expedientes?page=1&pageSize=50&busqueda=${encodeURIComponent(x.caratula)}`);
      const enCobro = cobro.body?.items?.find((i) => i.expedienteId === x.expedienteId)?.envioCobro, enListado = listado.body?.items?.find((i) => i.expedienteId === x.expedienteId);
      const bien = (e) => e && "fechaVencimiento" in e && e.fechaSeguimiento && (falta ? e.fechaVencimiento === null : e.fechaVencimiento === e.fechaSeguimiento);
      ok(t(`${que}: detalle, cobro y listado responden 200 y distinguen el vencimiento`), [detalle, cobro, listado].every((r) => r.status === 200) && bien(detalle.body.envioCobro) && bien(enCobro) && enListado && (!("envioCobro" in enListado) || bien(enListado.envioCobro)), JSON.stringify([detalle.status, cobro.status, listado.status, detalle.body?.envioCobro, enCobro]));
    }
  });
  await bloque(t("listado de cobro y filtros"), async () => {
    await abrirCobro(c.marca);
    for (const [que, x] of [["pasado", c.abierto], ["futuro", c.futuro], ["completado", c.completado]]) {
      const texto = (await fila(x.caratula).innerText()).replace(/\s+/g, " ");
      ok(t(`${que}: «Vencimiento sin definir» y la fecha sólo como referencia`), texto.includes("Vencimiento sin definir") && texto.includes(`solo como referencia: ${ddmm(x.fecha)}`) && !PLAZO.test(texto), texto);
    }
    ok(t("completado: no pide definirlo"), !(await fila(c.completado.caratula).innerText()).includes("El estudio tiene que definirlo"));
    const sano = (await fila(c.sano.caratula).innerText()).replace(/\s+/g, " ");
    ok(t("uno con vencimiento y vencido se muestra como siempre"), /\bVencido\b/.test(sano) && /Venció hace/.test(sano) && !sano.includes("sin definir"), sano);
    ok(t("explica cómo se ordenan y filtran"), await page.getByText("Hay seguimientos con el vencimiento sin definir").isVisible());
    await sinDesborde("cobro"); await fila(c.abierto.caratula).scrollIntoViewIfNeeded(); await foto("3-cobro-sin-definir");
    const visibles = async () => Object.fromEntries(await Promise.all(["abierto", "futuro", "completado", "sano"].map(async (k) => [k, (await page.locator("tr, article").filter({ hasText: c[k].caratula }).locator("visible=true").count()) > 0])));
    await abrirCobro(c.marca, "vencidos");
    const enVencidos = await visibles(), textoVencidos = (await fila(c.abierto.caratula).innerText()).replace(/\s+/g, " ");
    ok(t("filtro «Plazo vencido»: incluye el de fecha pasada, pero sin presentarlo como vencido"), enVencidos.abierto && enVencidos.sano && !enVencidos.futuro && !enVencidos.completado && !PLAZO.test(textoVencidos) && textoVencidos.includes("Vencimiento sin definir") && await page.getByText("no confirma cuándo vencen").isVisible(), JSON.stringify(enVencidos) + textoVencidos);
    await foto("4-filtro-vencidos");
    await abrirCobro(c.marca, "pendientes");
    const enPendientes = await visibles();
    ok(t("filtro «Sin vencer o cerrados»: incluye el futuro y el completado"), enPendientes.futuro && enPendientes.completado && !enPendientes.abierto && !enPendientes.sano, JSON.stringify(enPendientes));
  });
  await bloque(t("detalle del seguimiento abierto desde cobro"), async () => {
    for (const [que, x, abierto] of [["pasado", c.abierto, true], ["futuro", c.futuro, true], ["completado", c.completado, false]]) {
      await abrirCobro(x.caratula);
      await fila(x.caratula).getByRole("button", { name: "Ver seguimiento" }).click();
      const dlg = page.getByRole("dialog"); await dlg.getByText("Fecha en Agenda (referencia)").waitFor();
      // Las notas traen la descripción de la regla ("…a los 120 días hábiles…"): no hablan de esta fecha.
      const texto = (await dlg.innerText()).replace(/\s+/g, " ").replace(/Notas Aviso interno a los 120 días hábiles[^.]*\./, "");
      ok(t(`detalle, ${que}: no presenta la fecha como plazo ni como atraso`), texto.includes("Vencimiento sin definir") && texto.includes("no confirma cuándo vence") && texto.includes("cargalo en Editar") === abierto && !PLAZO.test(texto) && !/Atrasad|era para el|Fecha del evento|En \d+ días/.test(texto), texto);
      if (que === "pasado") { await sinDesborde("detalle"); await foto("8-detalle-sin-definir"); }
      await dlg.getByRole("button", { name: "Cerrar" }).last().click();
    }
    await abrirCobro(c.sano.caratula); await fila(c.sano.caratula).getByRole("button", { name: "Ver seguimiento" }).click();
    const sano = page.getByRole("dialog"); await sano.getByText("Fecha límite", { exact: true }).waitFor();
    ok(t("detalle con vencimiento: se muestra como siempre"), /Venció hace/.test(await sano.innerText()) && !(await sano.innerText()).includes("sin definir"));
  });
  await bloque(t("listado general, ficha y edición del judicial"), async () => {
    await page.goto(`${BASE}/expedientes`);
    await page.getByLabel("Buscar expedientes judiciales").fill(c.marca);
    // En celular este listado usa otras tarjetas: se busca por texto.
    await page.getByText(c.abierto.caratula).locator("visible=true").first().waitFor();
    ok(t("el listado general carga con todos los casos"), (await Promise.all(["abierto", "futuro", "completado", "sano"].map((k) => page.getByText(c[k].caratula).locator("visible=true").count()))).every((n) => n > 0));
    const seguimiento = page.locator("section").filter({ has: page.getByRole("heading", { name: "Seguimiento de cobro", exact: true }) }).last();
    for (const [que, x] of [["pasado", c.abierto], ["futuro", c.futuro], ["completado", c.completado]]) {
      await page.goto(`${BASE}/expedientes/${x.expedienteId}`); await seguimiento.locator("[data-vencimiento=falta]").waitFor();
      const texto = (await seguimiento.innerText()).replace(/\s+/g, " ");
      ok(t(`ficha, ${que}: no presenta la fecha como plazo ni como cálculo de 120 días`), texto.includes("Vencimiento sin definir") && texto.includes(`solo como referencia: ${ddmm(x.fecha)}`) && !PLAZO.test(texto), texto);
    }
    await page.goto(`${BASE}/expedientes/${c.sano.expedienteId}`); await seguimiento.getByText("Seguimiento (120 días hábiles)").waitFor();
    ok(t("ficha con vencimiento: se muestra como siempre"), /Venció hace/.test(await seguimiento.innerText()) && (await seguimiento.locator("[data-vencimiento=falta]").count()) === 0);

    await page.goto(`${BASE}/expedientes/${c.abierto.expedienteId}`); await seguimiento.locator("[data-vencimiento=falta]").waitFor();
    await seguimiento.scrollIntoViewIfNeeded(); await sinDesborde("ficha"); await foto("5-ficha-sin-definir");
    const antes = (await api("GET", `/api/expedientes/${c.abierto.expedienteId}`)).envioCobro;
    await page.getByRole("button", { name: "Editar expediente judicial" }).click();
    const nueva = `${c.abierto.caratula} EDITADA`;
    // El campo se ubica por su valor: es el único que contiene la carátula actual.
    const indice = await page.locator("form input, form textarea").evaluateAll((els, v) => els.findIndex((el) => el.value === v), c.abierto.caratula);
    await page.locator("form input, form textarea").nth(indice).fill(nueva);
    const [put] = await Promise.all([page.waitForResponse((r) => r.request().method() === "PUT" && r.url().endsWith(`/api/expedientes/${c.abierto.expedienteId}`)), page.getByRole("button", { name: "Guardar cambios" }).click()]);
    const cuerpo = await put.json();
    await page.getByRole("heading", { name: nueva }).first().waitFor();
    const despues = await api("GET", `/api/expedientes/${c.abierto.expedienteId}`);
    ok(t("editar la carátula responde 200, la guarda y no toca el seguimiento"), put.status() === 200 && cuerpo.envioCobro.fechaVencimiento === null && despues.caratula === nueva && JSON.stringify(despues.envioCobro) === JSON.stringify(antes), `${put.status()} ${JSON.stringify(despues.envioCobro)}`);
    c.abierto.caratula = nueva; c.abierto.datos.caratula = nueva;
  });

  // ---------- Reintentos ----------
  const cuentaCobro = async (id) => ({ envio: (await api("GET", `/api/expedientes/${id}`)).envioCobro.envioCobroExpedienteId, entradas: (await api("GET", `/api/agenda?expedienteId=${id}&page=1&pageSize=50&soloActivos=true`)).totalItems });
  const cuentaTitulo = async (titulo) => (await api("GET", `/api/agenda?busqueda=${encodeURIComponent(titulo)}&page=1&pageSize=50`)).items.filter((x) => x.titulo === titulo).length;
  await bloque(t("repetir el envío de cobro"), async () => {
    for (const [que, x] of [["sin vencimiento", c.abierto], ["completado sin vencimiento", c.completado]]) {
      const antes = await cuentaCobro(x.expedienteId);
      const r = await pedir("PUT", `/api/expedientes/${x.expedienteId}`, { ...x.datos, envioCobro: x.envioCobro });
      ok(t(`${que}: repetir el envío responde 200, sin duplicar ni inventar el vencimiento`), r.status === 200 && r.body.envioCobro.entradaAgendaId === x.entradaId && r.body.envioCobro.fechaVencimiento === null && JSON.stringify(await cuentaCobro(x.expedienteId)) === JSON.stringify(antes) && antes.entradas === 1, `${r.status} ${JSON.stringify(antes)} ${JSON.stringify(r.body?.envioCobro)}`);
    }
    // En pantalla: la API registra el envío, se pierde la respuesta y se vuelve a tocar «Registrar envío».
    const j = await f.judicial("reintento"); let puts = 0; const estados = [];
    const ruta = new RegExp(`/api/expedientes/${j.expedienteId}$`);
    await page.route(ruta, async (r) => {
      if (r.request().method() !== "PUT") return r.continue();
      puts++;
      const real = await r.fetch(); estados.push(real.status());
      return puts === 1 ? r.abort("connectionreset") : r.fulfill({ response: real });
    });
    await page.goto(`${BASE}/expedientes/${j.expedienteId}`);
    await page.getByRole("button", { name: "Registrar envío" }).click();
    const dlg = page.getByRole("dialog");
    await dlg.locator("#envio-cobro-fecha").fill(dia(-20));
    await dlg.getByRole("button", { name: "Registrar envío" }).click();
    await dlg.getByText("No pudimos registrar el envío").waitFor();
    ok(t("envío con la respuesta perdida: conserva la fecha escrita"), (await dlg.locator("#envio-cobro-fecha").inputValue()) === dia(-20));
    await dlg.getByRole("button", { name: "Registrar envío" }).click(); await dlg.waitFor({ state: "detached" });
    await page.unroute(ruta);
    const final = await cuentaCobro(j.expedienteId);
    ok(t("al reintentar desde la pantalla hay un solo envío y un solo seguimiento"), puts === 2 && estados.every((s) => s === 200) && final.entradas === 1, JSON.stringify({ puts, estados, final }));
  });
  await bloque(t("reintentar la aplicación de una regla"), async () => {
    const antes = await cuentaTitulo(c.regla.titulo);
    const r = await pedir("POST", `/api/reglas-vencimiento/${c.regla.reglaId}/aplicar`, c.regla.solicitud);
    ok(t("regla sin vencimiento: el reintento devuelve la misma entrada, con fechaVencimiento null"), r.status === 201 && r.body.entrada.entradaAgendaId === c.regla.entradaId && r.body.entrada.fechaVencimiento === null && antes === 1 && (await cuentaTitulo(c.regla.titulo)) === 1, `${r.status} ${JSON.stringify(r.body)?.slice(0, 200)}`);

    async function calcular(reglaId, alEnviar) {
      const patron = /\/api\/reglas-vencimiento\/\d+\/aplicar$/;
      await page.route(patron, alEnviar);
      await page.goto(`${BASE}/agenda`);
      await page.getByRole("button", { name: "Agregar", exact: true }).first().click(); await campo("titulo").waitFor();
      await page.locator("label").filter({ has: page.locator('input[name=agenda-clase][value="vencimiento"]') }).click();
      await page.getByRole("button", { name: "Calcular plazo" }).click();
      await page.locator("#aplicar-regla").selectOption(String(reglaId)); await page.locator("#aplicar-fecha-base").fill(hoy);
      await page.getByRole("button", { name: "Calcular y agendar" }).click();
      return () => page.unroute(patron);
    }
    // En pantalla, con una regla sana: se pierde la primera respuesta y se toca Reintentar.
    const nueva = await api("POST", "/api/reglas-vencimiento", { tipoEntradaAgendaId: VENC, nombre: f.T("regla reintento"), descripcion: null, cantidadDias: 12, tipoComputo: "DiasCorridos", sentidoCalculo: "Despues", prioridadGenerada: "Normal", horaSugerida: null, activo: true });
    const claves = [];
    let fin = await calcular(nueva.reglaVencimientoId, async (ruta) => {
      claves.push(ruta.request().postDataJSON().claveIdempotencia);
      const real = await ruta.fetch();
      return claves.length === 1 ? ruta.abort("connectionreset") : ruta.fulfill({ response: real });
    });
    await page.getByText("No pudimos confirmar el resultado").waitFor();
    await page.getByRole("button", { name: "Reintentar", exact: true }).click();
    const listo = page.getByRole("button", { name: "Listo" }); await listo.waitFor();
    ok(t("regla con la respuesta perdida: Reintentar usa la misma clave, no duplica y muestra el vencimiento"), claves.length === 2 && claves[0] === claves[1] && (await cuentaTitulo(f.T("regla reintento"))) === 1 && await page.getByRole("dialog").last().getByText(ddmm(dia(12))).isVisible(), JSON.stringify(claves));
    await listo.click(); await fin(); await listo.waitFor({ state: "detached" });

    // Con la entrada que ya perdió el vencimiento: la pantalla reintenta con la clave original.
    fin = await calcular(c.regla.reglaId, (ruta) => ruta.continue({ postData: JSON.stringify({ ...ruta.request().postDataJSON(), claveIdempotencia: c.regla.solicitud.claveIdempotencia }) }));
    await listo.waitFor();
    const texto = (await page.getByRole("dialog").last().innerText()).replace(/\s+/g, " ");
    ok(t("regla sin vencimiento: el resultado lo aclara y no muestra la fecha de respaldo"), texto.includes("le falta el vencimiento") && !texto.includes(ddmm(c.regla.fecha)) && !PLAZO.test(texto), texto);
    await foto("6-regla-sin-definir");
    await listo.click(); await fin(); await listo.waitFor({ state: "detached" });
    const aviso = page.getByText("le falta el vencimiento"); await aviso.waitFor();
    ok(t("y el mensaje de Agenda tampoco la muestra"), !(await page.locator("main").getByRole("status").allInnerTexts()).join(" ").includes(ddmm(c.regla.fecha)) && (await cuentaTitulo(c.regla.titulo)) === 1);
  });

  // ---------- Editar sin cargarlo, cargarlo y no poder quitarlo ----------
  for (const [que, x, abrir] of [["regla", c.regla, () => abrirDesdeAgenda(c.regla.titulo)], ["cobro", c.abierto, () => abrirDesdeCobro(c.abierto.caratula)]]) {
    await bloque(t(`${que} sin vencimiento: editar, cargarlo y no poder quitarlo`), async () => {
      const antes = await leer(x.entradaId);
      await abrir(); await abrirMas();
      ok(t(`${que}: la fecha de respaldo no se copia a «Fecha límite»`), (await campo("fechaVencimiento").inputValue()) === "");
      await campo("descripcion").fill("Editada sin vencimiento"); await guardar(); await formularioCerrado();
      let e = await leer(x.entradaId);
      ok(t(`${que}: se puede editar sin cargar un vencimiento`), e.descripcion === "Editada sin vencimiento" && JSON.stringify(datosDe(e, { descripcion: null })) === JSON.stringify(datosDe(antes, { descripcion: null })) && e.fechaVencimiento === null, JSON.stringify(datosDe(e)));
      const fecha = dia(15);
      await abrir(); await abrirMas(); await campo("fechaVencimiento").fill(fecha); await confirmarAvisos(); await guardar(); await formularioCerrado();
      e = await leer(x.entradaId);
      ok(t(`${que}: se puede cargar el vencimiento`), e.fechaVencimiento === fecha, e.fechaVencimiento);
      if (que === "cobro") {
        const envio = (await api("GET", `/api/expedientes/${x.expedienteId}`)).envioCobro;
        await abrirCobro(x.caratula);
        const texto = (await fila(x.caratula).innerText()).replace(/\s+/g, " ");
        ok(t("cobro: una vez cargado, se muestra como un vencimiento normal"), envio.fechaVencimiento === fecha && envio.fechaSeguimiento === fecha && texto.includes(ddmm(fecha)) && texto.includes("Faltan 15 días") && !texto.includes("sin definir"), `${JSON.stringify(envio)} ${texto}`);
        await foto("7-cobro-cargado");
      } else {
        const r = await pedir("POST", `/api/reglas-vencimiento/${x.reglaId}/aplicar`, x.solicitud);
        ok(t("regla: una vez cargado, el reintento devuelve ese vencimiento"), r.status === 201 && r.body.entrada.fechaVencimiento === fecha && r.body.fechaCalculada === fecha && r.body.entrada.entradaAgendaId === x.entradaId);
      }
      await abrir(); await aTarea(); await abrirMas(); await campo("fechaVencimiento").fill(""); await confirmarAvisos(); await guardar();
      await page.locator("#agenda-form-fechaVencimiento-error").waitFor();
      ok(t(`${que}: después de cargarlo, ya no se puede quitar`), (await leer(x.entradaId)).fechaVencimiento === fecha);
    });
  }
  await ctx.close();
}

ok("ninguna pantalla recibió un error 500", errores500.length === 0, errores500.join(" | "));
ok("sin errores de JavaScript", problemas.length === 0, problemas.join(" | "));
await navegador.close();
const bien = resultados.filter((r) => r.ok).length;
console.log(`\nRESULTADO (${MODO}): ${bien}/${resultados.length} OK`);
fs.writeFileSync(path.join(OUT, "resultados.json"), JSON.stringify({ fecha: hoy, modo: MODO, total: resultados.length, ok: bien, resultados }, null, 2) + "\n");
process.exitCode = bien === resultados.length ? 0 : 1;
