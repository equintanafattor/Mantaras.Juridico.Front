// QA del contrato AgendaCargaSimple (sin fecha, reintentos y tipo guardado) contra una API con base aislada (:5099).
// Uso: QA_EMAIL=... QA_PASSWORD=... MODO=prendida|apagada|anterior node contrato-backend.mjs <carpeta-salida>
// MODO=apagada se corre después de MODO=prendida sobre la misma base: comprueba las entradas sin fecha que quedaron.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = "http://localhost:3000", API = "http://localhost:5099", MODO = process.env.MODO;
if (!["prendida", "apagada", "anterior"].includes(MODO)) throw new Error("Definí MODO=prendida|apagada|anterior.");
const OUT = path.resolve(process.argv[2] ?? "salida-contrato"), CAP = path.join(OUT, "capturas");
fs.mkdirSync(CAP, { recursive: true });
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
async function bloque(nombre, fn) {
  console.log(`\n== ${nombre}`);
  try { await fn(); } catch (e) { ok(`${nombre}: se completó sin excepciones`, false, e.message.split("\n").slice(0, 4).join(" | ")); }
}

const sello = Date.now().toString(36).toUpperCase().slice(-6);
const T = (s) => `QA ${sello} ${s}`;
const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
const dia = (n) => { const d = new Date(`${hoy}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const minutoAR = (iso) => new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
const buscar = async (titulo) => (await api("GET", `/api/agenda?busqueda=${encodeURIComponent(titulo)}&page=1&pageSize=100&soloActivos=true`)).items.filter((x) => x.titulo === titulo);
const unica = async (titulo) => { const l = await buscar(titulo); if (l.length !== 1) throw new Error(`Se esperaba 1 «${titulo}» y hay ${l.length}`); return api("GET", `/api/agenda/${l[0].entradaAgendaId}`); };
const avisos = async (id) => (await api("GET", `/api/recordatorios-agenda?entradaAgendaId=${id}&page=1&pageSize=50`)).items.filter((a) => a.activo);
const opciones = await api("GET", "/api/agenda/opciones");
const tipo = (re) => opciones.tiposEntrada.find((t) => t.activo && re.test(t.nombre)).id;
const TAREA = tipo(/tarea|gestiones/i), EVENTO = tipo(/audiencia/i), VENC = tipo(/venc/i);
const entrada = (titulo, extra = {}) => ({ tipoEntradaAgendaId: TAREA, titulo, descripcion: null, prioridad: "Normal", fechaInicio: hoy, horaInicio: null, fechaFin: null, horaFin: null, fechaVencimiento: null, horaVencimiento: null, clienteIds: [], casoIds: [], expedienteIds: [], responsableIds: [], ...extra });
const configurar = (id, recordatorios) => api("PUT", `/api/recordatorios-predeterminados/tipos-entrada/${id}`, { recordatorios });
await configurar(TAREA, [{ baseCalculo: "Inicio", minutosAnticipacion: 120 }]);
await configurar(EVENTO, []); await configurar(VENC, []);

const navegador = await chromium.launch({ channel: "chrome" });
const problemas = [];
async function abrir({ width = 1440, height = 900, movil = false } = {}) {
  const ctx = await navegador.newContext({ viewport: { width, height }, hasTouch: movil, isMobile: movil, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires" });
  await ctx.addInitScript((s) => sessionStorage.setItem("mantaras.auth.session", s), JSON.stringify(sesion));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => problemas.push(`pageerror: ${e.message}`));
  const dlg = page.getByRole("dialog").first();
  const campo = (c) => page.locator(`#agenda-form-${c}`);
  const u = {
    ctx, page, dlg, campo,
    async alta() {
      await page.goto(`${BASE}/agenda`);
      await page.getByRole("button", { name: "Agregar", exact: true }).first().click();
      await campo("titulo").waitFor();
      await page.waitForFunction(() => !document.querySelector("#agenda-form-tipoEntradaAgendaId")?.disabled);
    },
    chip: (nombre) => dlg.getByRole("button", { name: nombre, exact: true }),
    tipo: (nombre) => page.locator("label").filter({ has: page.locator("input[name=agenda-clase]") }).filter({ hasText: nombre }).click(),
    clase: () => page.locator("input[name=agenda-clase]:checked").getAttribute("value"),
    mas: async () => { const b = page.locator("[aria-controls=agenda-form-mas]"); if ((await b.getAttribute("aria-expanded")) === "false") await b.click(); },
    guardar: () => dlg.getByRole("button", { name: /^Guardar/ }).click(),
    cerrado: () => page.getByRole("dialog").first().waitFor({ state: "detached", timeout: 15000 }),
    async resumen() {
      await page.waitForFunction(() => { const e = document.querySelector("section[aria-labelledby=agenda-form-resumen-avisos]"); return e && !/Buscando/.test(e.textContent); });
      return page.locator("section[aria-labelledby=agenda-form-resumen-avisos]").first().innerText();
    },
    async descartar(boton = "Descartar cambios") { await dlg.getByRole("button", { name: "Cancelar" }).click(); /* El primero: la X del diálogo también se llama «Cerrar». */ await page.getByRole("dialog").last().getByRole("button", { name: boton, exact: true }).first().click(); await u.cerrado(); },
    async detalle(titulo) {
      await page.goto(`${BASE}/agenda`);
      await page.locator("#agenda-busqueda").fill(titulo);
      await page.getByRole("button", { name: "Buscar", exact: true }).click();
      await page.getByText(titulo, { exact: true }).locator("visible=true").first().click();
      await page.getByRole("dialog").getByRole("button", { name: "Editar", exact: true }).waitFor();
    },
    async editar(titulo) { await u.detalle(titulo); await page.getByRole("dialog").getByRole("button", { name: "Editar", exact: true }).click(); await campo("titulo").waitFor(); },
  };
  return u;
}

/** La API guarda, pero la respuesta no llega bien. Sólo en el primer POST. Registra todos los cuerpos enviados. */
async function perderPrimeraRespuesta(page, como = "corte") {
  const cuerpos = [];
  const patron = /\/api\/agenda(\/vencimientos)?$/;
  await page.route(patron, async (r) => {
    if (r.request().method() !== "POST") return r.continue();
    cuerpos.push({ url: new URL(r.request().url()).pathname, ...r.request().postDataJSON() });
    if (cuerpos.length > 1) return r.continue();
    const real = await r.fetch();
    if (real.status() !== 201) throw new Error(`El primer envío no se guardó: ${real.status()}`);
    const headers = { ...real.headers() }; delete headers["content-length"]; delete headers["content-encoding"];
    if (como === "corte") return r.abort("connectionreset");
    if (como === "500") return r.fulfill({ status: 500, headers, body: JSON.stringify({ errors: [{ code: "General.ErrorInterno", message: "x" }] }) });
    return r.fulfill({ status: 201, headers, body: '{"entradaAgendaId":' });
  });
  return { cuerpos, fin: () => page.unroute(patron) };
}

const u = await abrir(), { page } = u;
const nueva = MODO !== "anterior";

await bloque("contrato", async () => {
  ok("la API corresponde al modo", MODO === "anterior" ? !("permiteSinFecha" in opciones) : opciones.permiteSinFecha === (MODO === "prendida"), JSON.stringify(opciones.permiteSinFecha));
  await u.alta();
  ok(MODO === "prendida" ? "ofrece «Sin fecha»" : "no ofrece «Sin fecha»", (await u.chip("Sin fecha").count()) === (MODO === "prendida" ? 1 : 0));
  const titulo = T("básica"); await u.campo("titulo").fill(titulo); await u.guardar(); await u.cerrado();
  const e = await unica(titulo);
  ok("la tarea rápida se guarda para hoy", e.fechaInicio === hoy && e.tipoEntradaAgendaId === TAREA, JSON.stringify(e));
  ok(nueva ? "guarda el tipo Tarea" : "la API anterior ignora el tipo sin fallar", nueva ? e.clase === "Tarea" : e.clase === undefined, e.clase);
  await u.editar(titulo);
  ok("se vuelve a abrir como Tarea", (await u.clase()) === "tarea");
  await u.dlg.getByRole("button", { name: "Cancelar" }).click(); await u.cerrado();
});

// ---------- Reintentos ----------
if (!nueva) await bloque("reintento con la API anterior", async () => {
  const titulo = T("sin clave");
  const red = await perderPrimeraRespuesta(page);
  await u.alta(); await u.campo("titulo").fill(titulo); await u.guardar();
  await page.getByText("revisá en la Agenda que no se haya creado").waitFor();
  ok("no promete evitar duplicados", (await page.getByText("no se va a duplicar").count()) === 0 && (await u.campo("titulo").inputValue()) === titulo);
  await red.fin(); await u.descartar("Cerrar");
});

if (nueva) {
  for (const [nombre, como] of [["corte de conexión", "corte"], ["error 500 después de guardar", "500"], ["respuesta 201 cortada", "cortada"]]) {
    await bloque(`reintento: ${nombre}`, async () => {
      const titulo = T(`reintento ${como}`);
      const red = await perderPrimeraRespuesta(page, como);
      await u.alta(); await u.campo("titulo").fill(titulo); await u.campo("horaInicio").fill("17:20"); await u.guardar();
      await page.getByText("no se va a duplicar").waitFor();
      ok(`${nombre}: ya se había guardado y conserva lo escrito`, (await buscar(titulo)).length === 1 && (await u.campo("titulo").inputValue()) === titulo && (await u.campo("horaInicio").inputValue()) === "17:20");
      if (como === "corte") await page.screenshot({ path: `${CAP}/1440_contrato_reintento.png` });
      await u.guardar(); await u.cerrado(); await red.fin();
      ok(`${nombre}: reintentar no duplica`, (await buscar(titulo)).length === 1);
      ok(`${nombre}: los dos envíos son idénticos, con la misma clave`, red.cuerpos.length === 2 && red.cuerpos[0].claveIdempotencia?.length === 36 && JSON.stringify(red.cuerpos[0]) === JSON.stringify(red.cuerpos[1]));
    });
  }
  await bloque("reintento de una serie y de un vencimiento", async () => {
    const serie = T("serie"); let red = await perderPrimeraRespuesta(page);
    await u.alta(); await u.campo("titulo").fill(serie); await u.mas();
    await page.locator("#agenda-recurrencia").selectOption("Semanal"); await page.getByLabel("Cantidad total (incluye la primera)").fill("3");
    await u.guardar(); await page.getByText("no se va a duplicar").waitFor(); await u.guardar(); await u.cerrado(); await red.fin();
    const lista = await buscar(serie);
    ok("serie: quedan 3 entradas, no 6, todas con su tipo", lista.length === 3 && lista.every((x) => x.clase === "Tarea"), lista.length);
    const venc = T("vencimiento"); red = await perderPrimeraRespuesta(page);
    await u.alta(); await u.tipo("Vencimiento"); await u.campo("titulo").fill(venc); await u.chip("Mañana").click();
    await u.guardar(); await page.getByText("no se va a duplicar").waitFor();
    ok("con un alta incierta no se ofrece Calcular plazo", (await u.dlg.getByRole("button", { name: "Calcular plazo" }).count()) === 0);
    await u.guardar(); await u.cerrado(); await red.fin();
    const e = await unica(venc);
    ok("vencimiento: no se duplica y guarda su tipo", e.clase === "Vencimiento" && e.fechaVencimiento === dia(1) && red.cuerpos.every((c) => c.url.endsWith("/vencimientos")), JSON.stringify(e));
  });
  await bloque("reintento con un aviso agregado", async () => {
    const titulo = T("con aviso"); const red = await perderPrimeraRespuesta(page);
    await u.alta(); await u.campo("titulo").fill(titulo); await u.chip("Mañana").click(); await u.mas();
    await page.locator("#agenda-alta-recordatorio-cantidad").fill("45"); await u.dlg.getByRole("button", { name: "Agregar a la lista" }).click();
    await u.guardar(); await page.getByText("no se va a duplicar").waitFor(); await u.guardar(); await u.cerrado(); await red.fin();
    const lista = await avisos((await unica(titulo)).entradaAgendaId);
    ok("queda una entrada con un aviso automático y el agregado", lista.map((a) => a.origen).sort().join() === "Categoria,Manual", JSON.stringify(lista.map((a) => a.origen)));
  });
  await bloque("reintento con la categoría dada de baja", async () => {
    const cat = await api("POST", "/api/tipos-entrada-agenda", { nombre: T("baja").toUpperCase(), descripcion: null, color: null });
    const titulo = T("categoría de baja"); const red = await perderPrimeraRespuesta(page);
    await u.alta(); await u.campo("titulo").fill(titulo); await u.mas(); await u.campo("tipoEntradaAgendaId").selectOption(String(cat.tipoEntradaAgendaId));
    await u.guardar(); await page.getByText("no se va a duplicar").waitFor();
    await api("DELETE", `/api/tipos-entrada-agenda/${cat.tipoEntradaAgendaId}`);
    // Corte de más de 30 s (lo que duran las opciones en caché): al volver, el formulario ya ve la categoría inactiva.
    await u.ctx.setOffline(true); await page.waitForTimeout(31000); await u.ctx.setOffline(false);
    const inactiva = page.locator("#agenda-form-tipoEntradaAgendaId option").filter({ hasText: "inactiva: elegí otra" });
    await inactiva.waitFor({ state: "attached", timeout: 10000 });
    ok("el formulario ya sabe que la categoría está inactiva", (await inactiva.getAttribute("value")) === String(cat.tipoEntradaAgendaId));
    await u.guardar(); await u.cerrado(); await red.fin();
    ok("recupera la entrada ya creada, sin duplicar", (await buscar(titulo)).length === 1);
  });
  await bloque("cambiar los datos después de un envío que sí se guardó", async () => {
    const titulo = T("original"), cambiado = T("cambiado"); const red = await perderPrimeraRespuesta(page);
    await u.alta(); await u.campo("titulo").fill(titulo); await u.guardar(); await page.getByText("no se va a duplicar").waitFor();
    await u.dlg.getByRole("button", { name: "Cancelar" }).click();
    await page.getByText("¿Cerrar sin confirmar si se guardó?").waitFor();
    ok("al cerrar avisa que puede haberse guardado", await page.getByText("desde otro formulario sí se podría duplicar").isVisible());
    await page.getByRole("button", { name: "Seguir en el formulario" }).click();
    await u.campo("titulo").fill(cambiado); await u.guardar();
    await page.getByText("El primer intento sí se guardó").waitFor();
    ok("409: lo explica, conserva la clave y no crea otra", red.cuerpos[0].claveIdempotencia === red.cuerpos[1].claveIdempotencia && (await buscar(titulo)).length === 1 && (await buscar(cambiado)).length === 0 && (await u.campo("titulo").inputValue()) === cambiado);
    await page.screenshot({ path: `${CAP}/1440_contrato_409.png` });
    await u.dlg.getByRole("button", { name: "Cancelar" }).click();
    ok("al cerrar aclara que la original ya está en la Agenda", await page.getByText("La entrada ya está en la Agenda").isVisible());
    await page.getByRole("button", { name: "Seguir en el formulario" }).click();
    await u.campo("titulo").fill(titulo); await u.guardar(); await u.cerrado(); await red.fin();
    ok("con los datos originales, el reintento la recupera", (await buscar(titulo)).length === 1);
  });
  await bloque("la clave es propia de cada alta y no viaja en las ediciones", async () => {
    const claves = [], ediciones = [];
    const anotar = (r) => { if (!/\/api\/agenda(\/\w+)?$/.test(r.url())) return; if (r.method() === "POST") claves.push(r.postDataJSON().claveIdempotencia); if (r.method() === "PUT") ediciones.push(r.postDataJSON()); };
    page.on("request", anotar);
    for (const n of [1, 2]) { await u.alta(); await u.campo("titulo").fill(T(`clave ${n}`)); await u.guardar(); await u.cerrado(); }
    await u.editar(T("clave 1")); await u.campo("titulo").fill(T("clave 1 editada")); await u.guardar(); await u.cerrado();
    page.off("request", anotar);
    ok("dos altas usan claves distintas", claves.length === 2 && claves[0] && claves[0] !== claves[1], claves.join());
    ok("la edición no envía clave y siempre envía fechaInicio", ediciones.length === 1 && !("claveIdempotencia" in ediciones[0]) && ediciones[0].fechaInicio === hoy, JSON.stringify(ediciones));
  });

  // ---------- Tipo ----------
  const propia = await api("POST", "/api/tipos-entrada-agenda", { nombre: T("propia").toUpperCase(), descripcion: null, color: null });
  await bloque("tipo guardado", async () => {
    const titulo = T("tarea con límite");
    await u.alta(); await u.campo("titulo").fill(titulo); await u.mas();
    await u.campo("tipoEntradaAgendaId").selectOption(String(propia.tipoEntradaAgendaId)); await u.campo("fechaVencimiento").fill(dia(9));
    await u.guardar(); await u.cerrado();
    ok("tarea con categoría propia y fecha límite: se guarda como Tarea", (await unica(titulo)).clase === "Tarea");
    await u.editar(titulo);
    ok("y se vuelve a abrir como Tarea (antes, como Vencimiento)", (await u.clase()) === "tarea");
    await u.tipo("Cita o audiencia"); await u.dlg.getByRole("button", { name: "Cancelar" }).click();
    ok("al editar, cambiar sólo el tipo cuenta como cambio", await page.getByText("¿Descartar los cambios?").isVisible());
    await page.getByRole("button", { name: "Seguir en el formulario" }).click(); await u.guardar(); await u.cerrado();
    const e = await unica(titulo);
    ok("el cambio de tipo se guarda y no toca categoría ni fechas", e.clase === "Cita" && e.tipoEntradaAgendaId === propia.tipoEntradaAgendaId && e.fechaVencimiento === dia(9) && e.fechaInicio === hoy, JSON.stringify(e));
    await u.editar(titulo); ok("y se abre como Cita", (await u.clase()) === "evento");
    await u.dlg.getByRole("button", { name: "Cancelar" }).click(); await u.cerrado();
  });
  await bloque("entrada anterior, sin tipo", async () => {
    const titulo = T("sin tipo");
    const { entradaAgendaId: id } = await api("POST", "/api/agenda", entrada(titulo, { tipoEntradaAgendaId: EVENTO }));
    await u.editar(titulo);
    ok("lo deduce de la categoría", (await u.clase()) === "evento");
    await u.campo("titulo").fill(`${titulo} editada`); await u.guardar(); await u.cerrado();
    ok("cambiar el título no guarda el tipo deducido", (await api("GET", `/api/agenda/${id}`)).clase === null);
  });
  await bloque("tipo de las categorías", async () => {
    await page.goto(`${BASE}/agenda/configuracion`);
    await page.getByRole("button", { name: "Categorías", exact: true }).click({ timeout: 3000 }).catch(() => {});
    const panel = page.locator('section[aria-label="Categorías de Agenda"]');
    await panel.locator("#tipos-agenda-buscar").fill(propia.nombre);
    const fila = panel.locator("li").filter({ hasText: propia.nombre });
    // Con la búsqueda ya aplicada, para que la fila no cambie al abrirla. El cruce con el guardado lo cubre respuestas-demoradas.mjs.
    await page.waitForFunction(() => document.querySelectorAll('section[aria-label="Categorías de Agenda"] li').length === 1);
    await fila.getByText("Se usa para: Sin definir").waitFor();
    await fila.getByRole("button", { name: "Editar" }).click(); await page.locator("#tipo-agenda-clase").selectOption("Cita");
    await page.screenshot({ path: `${CAP}/1440_contrato_categoria.png` });
    await page.getByRole("button", { name: "Guardar tipo" }).click(); await fila.getByText("Se usa para: Cita o audiencia").waitFor();
    ok("se define desde Configuración", (await api("GET", `/api/tipos-entrada-agenda/${propia.tipoEntradaAgendaId}`)).clasePredeterminada === "Cita");
    await fila.getByRole("button", { name: "Editar" }).click(); await page.locator("#tipo-agenda-clase").waitFor();
    ok("una vez definido no se puede quitar", (await page.locator("#tipo-agenda-clase option").allInnerTexts()).join() === "Tarea,Cita o audiencia,Vencimiento");
    await page.locator("#tipo-agenda-descripcion").fill("Otra"); await page.getByRole("button", { name: "Guardar tipo" }).click(); await page.locator("#tipo-agenda-clase").waitFor({ state: "detached" });
    ok("editar otro dato lo conserva", (await api("GET", `/api/tipos-entrada-agenda/${propia.tipoEntradaAgendaId}`)).clasePredeterminada === "Cita");
    const original = await api("GET", `/api/tipos-entrada-agenda/${TAREA}`);
    await api("PUT", `/api/tipos-entrada-agenda/${TAREA}`, { nombre: `GESTIONES ${sello}`, descripcion: original.descripcion, color: original.color });
    try {
      const titulo = T("categoría renombrada");
      await u.alta(); await u.campo("titulo").fill(titulo); await u.guardar(); await u.cerrado();
      ok("si se renombra la categoría de tareas, se sigue sugiriendo", (await unica(titulo)).tipoEntradaAgendaId === TAREA);
    } finally { await api("PUT", `/api/tipos-entrada-agenda/${TAREA}`, { nombre: original.nombre, descripcion: original.descripcion, color: original.color }); }
  });
}

// ---------- Sin fecha ----------
if (MODO === "prendida") {
  for (const [nombre, opts] of [["escritorio", { width: 1440, height: 900 }], ["tablet", { width: 768, height: 1024, movil: true }], ["celular", { width: 390, height: 844, movil: true }]]) {
    await bloque(`[${nombre}] tarea sin fecha`, async () => {
      const v = await abrir(opts), titulo = T(`sin fecha ${nombre}`);
      await v.alta(); await v.campo("titulo").fill(titulo); await v.chip("Sin fecha").click();
      const texto = await v.resumen();
      ok(`[${nombre}] explica los avisos y oculta la hora`, /Mientras no tenga fecha, no hay avisos/.test(texto) && !/\d{2}\/\d{2}\/\d{4}/.test(texto) && (await v.campo("horaInicio").count()) === 0, texto);
      const desborde = await v.page.locator("[data-slot=dialog-body]").first().evaluate((el) => el.scrollWidth - el.clientWidth);
      const pie = await v.dlg.getByRole("button", { name: /^Guardar/ }).boundingBox();
      ok(`[${nombre}] sin desplazamiento horizontal y con Guardar a la vista`, desborde <= 1 && pie.y + pie.height <= opts.height && pie.x + pie.width <= opts.width);
      await v.page.screenshot({ path: `${CAP}/${opts.width}_contrato_sin-fecha.png` });
      await v.guardar(); await v.cerrado();
      const e = await unica(titulo);
      ok(`[${nombre}] se guarda con fechaInicio null, como Tarea y sin avisos`, e.fechaInicio === null && e.clase === "Tarea" && (await avisos(e.entradaAgendaId)).length === 0, JSON.stringify(e));
      ok(`[${nombre}] el mensaje dice «sin fecha»`, await v.page.getByText(`Agendado: «${titulo}», sin fecha.`).isVisible());
      const grupo = v.page.locator("section[aria-labelledby=pendientes-sin-fecha]");
      await grupo.getByText(titulo, { exact: true }).waitFor();
      ok(`[${nombre}] aparece en el último grupo de Pendientes`, (await v.page.locator("section[aria-labelledby^=pendientes-]").last().getAttribute("aria-labelledby")) === "pendientes-sin-fecha");
      await grupo.scrollIntoViewIfNeeded(); await v.page.screenshot({ path: `${CAP}/${opts.width}_contrato_pendientes.png` });
      await v.ctx.close();
    });
  }
  await bloque("«Sin fecha» nunca sale de un campo vacío", async () => {
    const titulo = T("vacía"); await u.alta(); await u.campo("titulo").fill(titulo);
    await u.chip("Sin fecha").click(); await u.chip("Elegir fecha").click(); await u.guardar();
    ok("Sin fecha → Elegir fecha sin completar: no guarda", (await page.locator("#agenda-form-fechaInicio-error").isVisible()) && (await buscar(titulo)).length === 0);
    await u.campo("fechaInicio").fill(dia(2)); await u.campo("fechaInicio").fill(""); await u.guardar();
    ok("fecha borrada: no guarda", (await page.locator("#agenda-form-fechaInicio-error").isVisible()) && (await buscar(titulo)).length === 0);
    await u.descartar();
  });
  await bloque("datos que no pueden quedar sin fecha", async () => {
    const titulo = T("incompatible"); await u.alta(); await u.campo("titulo").fill(titulo); await u.campo("horaInicio").fill("10:00");
    await u.mas(); await page.locator("#agenda-recurrencia").selectOption("Diaria"); await u.chip("Sin fecha").click(); await u.guardar();
    ok("marca la hora y la repetición, y las conserva", (await page.locator("#agenda-form-horaInicio-error").isVisible()) && (await page.locator("#agenda-form-recurrencia-error").isVisible()) && (await u.campo("horaInicio").inputValue()) === "10:00" && (await buscar(titulo)).length === 0);
    await page.screenshot({ path: `${CAP}/1440_contrato_incompatible.png` });
    await u.chip("Hoy").click();
    ok("al elegir una fecha, los errores desaparecen", !(await page.locator("#agenda-form-horaInicio-error").isVisible()) && !(await page.locator("#agenda-form-recurrencia-error").isVisible()));
    await page.locator("#agenda-recurrencia").selectOption(""); await u.campo("horaInicio").fill("");
    await page.locator("#agenda-alta-recordatorio-cantidad").fill("45"); await u.dlg.getByRole("button", { name: "Agregar a la lista" }).click();
    await u.chip("Sin fecha").click(); await u.guardar();
    ok("un aviso agregado pide una fecha o quitarlo", (await page.locator("#agenda-form-avisos-error").isVisible()) && (await buscar(titulo)).length === 0);
    await u.descartar();
  });
  await bloque("cambiar de tipo con «Sin fecha»", async () => {
    const titulo = T("tipo y sin fecha"); await u.alta(); await u.campo("titulo").fill(titulo); await u.chip("Sin fecha").click();
    await u.tipo("Cita o audiencia"); const enCita = await u.chip("Sin fecha").count(); await u.guardar();
    ok("una cita no ofrece «Sin fecha» y pide elegirla", enCita === 0 && (await page.locator("#agenda-form-fechaInicio-error").isVisible()) && (await buscar(titulo)).length === 0);
    await u.tipo("Vencimiento"); await u.tipo("Tarea"); await u.guardar(); await u.cerrado();
    ok("al volver a Tarea se conserva la elección", (await unica(titulo)).fechaInicio === null);
  });
  await bloque("editar: quedar igual, asignar, quitar y volver a asignar la fecha", async () => {
    const titulo = T("ciclo"); const { entradaAgendaId: id } = await api("POST", "/api/agenda", entrada(titulo, { fechaInicio: null, clase: "Tarea", descripcion: "Nota" }));
    const leer = () => api("GET", `/api/agenda/${id}`);
    await u.detalle(titulo);
    ok("el detalle dice «Sin fecha»", /Fecha\s+Sin fecha/.test(await page.getByRole("dialog").locator("dl").first().innerText()));
    await page.getByRole("dialog").getByRole("button", { name: /^Avisos/ }).click();
    await page.getByText("no puede tener avisos nuevos").waitFor();
    ok("y no ofrece agregar avisos", (await page.getByRole("dialog").getByRole("button", { name: "Agregar aviso" }).count()) === 0);
    await page.screenshot({ path: `${CAP}/1440_contrato_detalle.png` });
    await page.getByRole("dialog").getByRole("button", { name: "Editar", exact: true }).click(); await u.campo("titulo").waitFor();
    ok("se abre con «Sin fecha» elegido", (await u.chip("Sin fecha").getAttribute("aria-pressed")) === "true");
    await u.campo("titulo").fill(`${titulo} B`); await u.guardar(); await u.cerrado();
    let e = await leer();
    ok("cambiar el título no le inventa una fecha", e.titulo === `${titulo} B` && e.fechaInicio === null && e.descripcion === "Nota" && e.clase === "Tarea", JSON.stringify(e));

    await u.editar(`${titulo} B`); await u.chip("Elegir fecha").click(); await u.campo("fechaInicio").fill(dia(6)); await u.campo("horaInicio").fill("15:00");
    const previo = await u.resumen();
    ok("al asignar la fecha anuncia los avisos y no pide confirmar", /automático/.test(previo) && (await page.locator("#agenda-form-mas").count()) === 1 && (await page.getByText("Entendido").count()) === 0, previo);
    await u.guardar(); await u.cerrado(); e = await leer(); let lista = await avisos(id);
    ok("se crean los automáticos, a la hora anunciada", e.fechaInicio === dia(6) && lista.length === 1 && lista[0].origen === "Categoria" && previo.includes(minutoAR(lista[0].fechaProgramadaUtc)), JSON.stringify(lista));

    await api("POST", `/api/recordatorios-agenda/entrada/${id}`, { baseCalculo: "Inicio", minutosAnticipacion: 33 });
    await u.editar(`${titulo} B`); await u.campo("horaInicio").fill(""); await u.chip("Sin fecha").click();
    await page.getByText("todos los avisos no vistos, también los agregados a mano").waitFor();
    const aQuitar = await u.resumen();
    ok("la lista los presenta como avisos que se van a quitar", /Avisos que se van a quitar/.test(aQuitar) && /Agregado a mano/.test(aQuitar) && !/Cuándo aparecerán/.test(aQuitar), aQuitar);
    await u.guardar();
    ok("quitar la fecha avisa qué se pierde y exige confirmarlo", (await page.locator("#agenda-form-confirmacionAvisos-error").isVisible()) && (await leer()).fechaInicio === dia(6) && (await avisos(id)).length === 2);
    await page.screenshot({ path: `${CAP}/1440_contrato_quitar-fecha.png` });
    await page.getByText("Entendido, se quitan los avisos.").click(); await u.guardar(); await u.cerrado(); e = await leer();
    ok("confirmado: queda sin fecha y sin avisos por ver", e.fechaInicio === null && (await avisos(id)).filter((a) => !a.atendido).length === 0, JSON.stringify(e));
    await u.editar(`${titulo} B`); await u.chip("Mañana").click(); await u.guardar(); await u.cerrado(); lista = await avisos(id);
    ok("al volver a asignarla se crean sólo los automáticos", (await leer()).fechaInicio === dia(1) && lista.length === 1 && lista[0].origen === "Categoria", JSON.stringify(lista));
  });
  await bloque("serie y regla", async () => {
    const serie = T("serie con fecha"); await api("POST", "/api/agenda", entrada(serie, { clase: "Tarea", recurrencia: { frecuencia: "Semanal", intervalo: 1, cantidadOcurrencias: 2 } }));
    await u.editar(serie); ok("una entrada de una serie no ofrece «Sin fecha»", (await u.chip("Sin fecha").count()) === 0);
    await u.dlg.getByRole("button", { name: "Cancelar" }).click(); await u.cerrado();
    const regla = await api("POST", "/api/reglas-vencimiento", { tipoEntradaAgendaId: VENC, nombre: T("regla"), descripcion: null, cantidadDias: 5, tipoComputo: "DiasCorridos", sentidoCalculo: "Despues", prioridadGenerada: "Normal", horaSugerida: null, activo: true });
    const { entrada: generada } = await api("POST", `/api/reglas-vencimiento/${regla.reglaVencimientoId}/aplicar`, { fechaBase: hoy, origenFechaBase: "Manual", entradaAgendaOrigenId: null, casoOrigenId: null, expedienteOrigenId: null, observacionOrigenId: null, claveIdempotencia: `qa-${sello}`, clienteIds: [], casoIds: [], expedienteIds: [], responsableIds: [] });
    await u.editar(T("regla")); const abierta = await u.clase();
    await u.tipo("Tarea"); await u.mas(); await u.campo("fechaVencimiento").fill(""); await u.chip("Sin fecha").click();
    await page.getByText("Entendido, se quitan los avisos.").click(); await u.guardar();
    await page.locator("#agenda-form-fechaInicio-error").waitFor();
    ok("generada por una regla: abre como Vencimiento y el rechazo de la API queda en la fecha", abierta === "vencimiento" && /regla/.test(await page.locator("#agenda-form-fechaInicio-error").innerText()) && (await api("GET", `/api/agenda/${generada.entradaAgendaId}`)).fechaVencimiento === dia(5));
    await u.descartar();
  });
  await bloque("calendario, Todas, ficha y panel", async () => {
    const c = await api("POST", "/api/clientes", { nombre: "Sin Fecha", apellido: `QA${sello}` });
    const abierta = T("vistas abierta"), hecha = T("vistas completada");
    await api("POST", "/api/agenda", entrada(abierta, { fechaInicio: null, clase: "Tarea", clienteIds: [c.clienteId] }));
    const { entradaAgendaId } = await api("POST", "/api/agenda", entrada(hecha, { fechaInicio: null, clase: "Tarea" }));
    await api("PATCH", `/api/agenda/${entradaAgendaId}/estado`, { estado: "Completada" });
    const filtrar = async () => { await page.locator("#agenda-busqueda").fill(T("vistas")); await page.getByRole("button", { name: "Buscar", exact: true }).click(); };
    await page.goto(`${BASE}/agenda`); await page.getByRole("button", { name: "Calendario", exact: true }).click(); await filtrar();
    await page.getByText("No hay nada agendado en este mes.").waitFor();
    ok("el calendario no las muestra ni falla", (await page.getByText(abierta, { exact: true }).locator("visible=true").count()) === 0);
    await page.getByRole("button", { name: "Todas", exact: true }).click();
    await page.getByText(hecha, { exact: true }).locator("visible=true").first().waitFor();
    ok("Todas muestra también la completada sin fecha", (await page.getByText(abierta, { exact: true }).locator("visible=true").count()) === 1);
    await page.screenshot({ path: `${CAP}/1440_contrato_todas.png` });
    await page.locator("[aria-controls=agenda-filtros-mas]").click(); await page.locator("#agenda-desde").fill(hoy); await page.locator("#agenda-hasta").fill(dia(3));
    await page.getByRole("button", { name: "Buscar", exact: true }).click(); await page.getByText("No hay nada en este período").waitFor();
    ok("con un rango elegido a mano no aparecen", true);
    await page.goto(`${BASE}/clientes/${c.clienteId}`);
    const ficha = page.locator("section[aria-labelledby=agenda-contexto-cliente]"); await ficha.getByText(abierta, { exact: true }).waitFor();
    ok("la ficha la muestra como «Sin fecha»", /Sin fecha/.test(await ficha.innerText()));
    const panel = await api("GET", "/api/panel/resumen").catch(() => null);
    await page.goto(`${BASE}/`); await page.locator("#panel-agenda").waitFor();
    ok("el panel carga y no la incluye", (await page.getByText(abierta, { exact: true }).count()) === 0 && (!panel || panel.agenda.elementosProximos.every((x) => x.fechaReferencia)));
  });
  // Queda para comprobarla con la opción apagada.
  await api("POST", "/api/agenda", entrada("QA PERSISTENTE sin fecha", { fechaInicio: null, clase: "Tarea" }));
}

if (MODO === "apagada") await bloque("entrada sin fecha que ya existía, con la opción apagada", async () => {
  const titulo = "QA PERSISTENTE sin fecha", [previa] = await buscar(titulo);
  if (!previa) throw new Error("Falta la entrada: corré antes MODO=prendida sobre la misma base.");
  await u.editar(titulo);
  ok("se abre, explica que hace falta una fecha y no ofrece «Sin fecha»", (await page.getByText("Para guardar cualquier cambio hay que elegir una").isVisible()) && (await u.chip("Sin fecha").count()) === 0);
  await u.campo("titulo").fill(`${titulo} ${sello}`); await u.guardar();
  ok("no guarda ni le inventa una fecha", (await page.locator("#agenda-form-fechaInicio-error").isVisible()) && (await api("GET", `/api/agenda/${previa.entradaAgendaId}`)).fechaInicio === null);
  await page.screenshot({ path: `${CAP}/1440_contrato_apagada.png` });
  await u.chip("Mañana").click(); await u.guardar(); await u.cerrado();
  const e = await api("GET", `/api/agenda/${previa.entradaAgendaId}`);
  ok("con una fecha elegida, se guarda", e.fechaInicio === dia(1) && e.titulo === `${titulo} ${sello}`, JSON.stringify(e));
});

ok("sin errores de JavaScript en ninguna pantalla", problemas.length === 0, problemas.join(" | "));
await navegador.close();
await configurar(TAREA, []);
const bien = resultados.filter((r) => r.ok).length;
console.log(`\nRESULTADO (${MODO}): ${bien}/${resultados.length} OK`);
fs.writeFileSync(path.join(OUT, `resultados-contrato-${MODO}.json`), JSON.stringify({ fecha: hoy, modo: MODO, total: resultados.length, ok: bien, resultados }, null, 2) + "\n");
process.exitCode = bien === resultados.length ? 0 : 1;
