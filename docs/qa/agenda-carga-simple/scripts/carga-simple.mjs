// QA real de la carga simple de Agenda contra una API con base aislada (:5099) y el front en :3000.
// Uso: QA_EMAIL=... QA_PASSWORD=... node carga-simple.mjs <carpeta-salida>
// Cada guardado se verifica por API. Crea sus propios datos, marcados con un sello por corrida.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = "http://localhost:3000", API = "http://localhost:5099";
const OUT = path.resolve(process.argv[2] ?? "salida-carga-simple"), CAP = path.join(OUT, "capturas");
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
  try { await fn(); } catch (e) { ok(`${nombre}: se completó sin excepciones`, false, e.message.split("\n").slice(0, 3).join(" | ")); }
}

const sello = Date.now().toString(36).toUpperCase().slice(-6);
const T = (s) => `QA ${sello} ${s}`;
const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
const dia = (n) => { const d = new Date(`${hoy}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ddmm = (iso) => iso.split("-").reverse().join("/");
const buscar = async (titulo) => (await api("GET", `/api/agenda?busqueda=${encodeURIComponent(titulo)}&page=1&pageSize=100&soloActivos=true&incluirVencimientos=true`)).items.filter((x) => x.titulo === titulo);
const unica = async (titulo) => { const l = await buscar(titulo); if (l.length !== 1) throw new Error(`Se esperaba 1 «${titulo}» y hay ${l.length}`); return api("GET", `/api/agenda/${l[0].entradaAgendaId}`); };
const avisos = async (id) => (await api("GET", `/api/recordatorios-agenda?entradaAgendaId=${id}&page=1&pageSize=50`)).items;
const minutoAR = (iso) => new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

// ---------- Datos ----------
const cliente = await api("POST", "/api/clientes", { nombre: "Ana", apellido: `QA${sello}` });
const cliente2 = await api("POST", "/api/clientes", { nombre: "Beto", apellido: `QA${sello}` });
const participantes = [{ clienteId: cliente.clienteId, tipoParticipacion: "Titular", esPrincipal: true }];
const caso = await api("POST", "/api/casos", { titulo: T("caso 1"), faseInterna: "Preadministrativa", clientes: participantes });
const caso2 = await api("POST", "/api/casos", { titulo: T("caso 2"), faseInterna: "Preadministrativa", clientes: participantes });
const nuevoExp = (c, n) => api("POST", "/api/expedientes", { casoIds: [c.casoId], expedientePadreId: null, tipoExpediente: "Principal", numeroExpediente: `${sello}${n}/2026`, caratula: T(`carátula ${n}`), juzgado: null, fechaInicio: dia(-30), estadoLegal: null, tipoTramite: null });
const exp = await nuevoExp(caso, 1), exp2 = await nuevoExp(caso2, 2);
// Segundo responsable, con una contraseña descartable que no se guarda.
await api("POST", "/api/usuarios", { nombre: `QA Responsable ${sello}`, email: `qa-${sello.toLowerCase()}@local.test`, password: `Qa1!${crypto.randomUUID()}`, rol: "Usuario" });
const { tiposEntrada, responsables, permiteSinFecha = false } = await api("GET", "/api/agenda/opciones");
const tipo = (re) => tiposEntrada.find((t) => t.activo && re.test(t.nombre)).id;
const TAREA = tipo(/tarea/i), EVENTO = tipo(/audiencia/i), VENC = tipo(/venc/i);
const configurar = (id, recordatorios) => api("PUT", `/api/recordatorios-predeterminados/tipos-entrada/${id}`, { recordatorios });
await configurar(TAREA, []);
await configurar(EVENTO, [{ baseCalculo: "Inicio", minutosAnticipacion: 1440 }]);
await configurar(VENC, [{ baseCalculo: "Vencimiento", minutosAnticipacion: 2880 }, { baseCalculo: "Vencimiento", minutosAnticipacion: 60 }]);
const regla = await api("POST", "/api/reglas-vencimiento", { tipoEntradaAgendaId: VENC, nombre: T("regla"), descripcion: null, cantidadDias: 10, tipoComputo: "DiasCorridos", sentidoCalculo: "Despues", prioridadGenerada: "Alta", horaSugerida: null, activo: true });
await api("PUT", `/api/recordatorios-predeterminados/reglas-vencimiento/${regla.reglaVencimientoId}`, { recordatorios: [{ baseCalculo: "Vencimiento", minutosAnticipacion: 4320 }] });

// ---------- Utilidades de pantalla ----------
const navegador = await chromium.launch({ channel: "chrome" });
const problemas = [];
async function abrir({ width = 1440, height = 900, movil = false, timezoneId = "America/Argentina/Buenos_Aires", sesionCliente = sesion, reloj } = {}) {
  const ctx = await navegador.newContext({ viewport: { width, height }, hasTouch: movil, isMobile: movil, locale: "es-AR", timezoneId });
  await ctx.addInitScript((s) => sessionStorage.setItem("mantaras.auth.session", s), JSON.stringify(sesionCliente));
  const page = await ctx.newPage();
  if (reloj) await page.clock.setFixedTime(reloj);
  page.on("pageerror", (e) => problemas.push(`pageerror: ${e.message}`));
  const dlg = page.getByRole("dialog").first();
  const campo = (c) => page.locator(`#agenda-form-${c}`);
  return {
    ctx, page, dlg, campo,
    async alta(url = "/agenda") {
      await page.goto(`${BASE}${url}`);
      await page.getByRole("button", { name: "Agregar", exact: true }).first().click();
      await campo("titulo").waitFor();
      await page.waitForTimeout(400);
    },
    tipo: (nombre) => page.locator("label").filter({ has: page.locator("input[name=agenda-clase]") }).filter({ hasText: nombre }).click(),
    clase: () => page.locator("input[name=agenda-clase]:checked").getAttribute("value"),
    mas: async () => { const b = page.locator("[aria-controls=agenda-form-mas]"); if ((await b.getAttribute("aria-expanded")) === "false") await b.click(); },
    guardar: () => dlg.getByRole("button", { name: /^Guardar/ }).click(),
    cerrado: () => page.getByRole("dialog").first().waitFor({ state: "detached", timeout: 15000 }),
    resumen: () => page.locator("section[aria-labelledby=agenda-form-resumen-avisos]").first(),
    // Texto del resumen de avisos, una vez que respondió la consulta («Buscando…» es un estado válido, pero transitorio).
    async textoResumen() {
      await page.waitForFunction(() => { const e = document.querySelector("section[aria-labelledby=agenda-form-resumen-avisos]"); return e && !/Buscando/.test(e.textContent); });
      return page.locator("section[aria-labelledby=agenda-form-resumen-avisos]").first().innerText();
    },
    async editar(titulo) {
      await page.goto(`${BASE}/agenda`);
      await page.getByRole("button", { name: "Pendientes", exact: true }).click();
      await page.locator("#agenda-busqueda").fill(titulo);
      await page.getByRole("button", { name: "Buscar", exact: true }).click();
      await page.getByText(titulo, { exact: true }).locator("visible=true").first().click();
      await page.getByRole("dialog").getByRole("button", { name: "Editar", exact: true }).click();
      await campo("titulo").waitFor();
    },
  };
}
const elegirFecha = async (u, campo, fecha) => { await u.dlg.getByRole("button", { name: "Elegir fecha" }).click(); await u.campo(campo).fill(fecha); };
const vincular = async (u, tipoRelacion, texto, elegir = texto) => {
  await u.page.locator("#agenda-form-relacion-tipo").selectOption(tipoRelacion);
  await u.dlg.getByRole("button", { name: /^Buscar (cliente|expediente)/ }).click();
  await u.dlg.getByLabel("Buscar por nombre, DNI o número").fill(texto);
  await u.dlg.getByRole("button", { name: "Buscar", exact: true }).click();
  await u.dlg.locator("ul button").filter({ hasText: elegir }).first().click();
};

// ---------- Tres tamaños: tarea, cita y vencimiento ----------
for (const [nombre, opts] of [["escritorio", { width: 1440, height: 900 }], ["tablet", { width: 768, height: 1024, movil: true }], ["celular", { width: 390, height: 844, movil: true }]]) {
  const u = await abrir(opts), { page } = u, t = (s) => `[${nombre}] ${s}`;
  const foto = (n) => page.screenshot({ path: `${CAP}/${opts.width}_despues_${n}.png` });
  const geometria = async (que) => {
    const pie = await u.dlg.getByRole("button", { name: /^Guardar/ }).boundingBox(), cancelar = await u.dlg.getByRole("button", { name: "Cancelar" }).boundingBox();
    const dentro = (b) => b && b.x >= 0 && b.y >= 0 && b.x + b.width <= opts.width && b.y + b.height <= opts.height;
    ok(t(`${que}: Guardar y Cancelar dentro de la pantalla`), dentro(pie) && dentro(cancelar), JSON.stringify({ pie, cancelar }));
    const desborde = await page.locator("[data-slot=dialog-body]").first().evaluate((el) => el.scrollWidth - el.clientWidth);
    ok(t(`${que}: sin desplazamiento horizontal`), desborde <= 1, desborde);
  };

  await bloque(t("tarea rápida"), async () => {
    await u.alta();
    ok(t("abre como Tarea y con los tres tipos a la vista"), (await u.clase()) === "tarea" && (await page.locator("input[name=agenda-clase]").count()) === 3);
    ok(t("el foco inicial está en el título"), (await page.evaluate(() => document.activeElement?.id)) === "agenda-form-titulo");
    ok(t("«Más opciones» arranca plegado"), !(await page.locator("#agenda-form-mas").isVisible()));
    ok(t("ofrece «Sin fecha» sólo si la API lo permite"), (await u.dlg.getByText("Sin fecha", { exact: true }).count()) === (permiteSinFecha ? 1 : 0));
    await geometria("tarea"); await foto("1-al-abrir");
    const titulo = T(`tarea ${nombre}`);
    await page.keyboard.type(titulo); await u.guardar(); await u.cerrado();
    const e = await unica(titulo);
    ok(t("sólo título y Guardar: tarea para hoy, sin hora ni fechas agregadas"), e.tipoEntradaAgendaId === TAREA && e.fechaInicio === hoy && !e.horaInicio && !e.fechaFin && !e.fechaVencimiento, JSON.stringify(e));
  });

  await bloque(t("tarea para mañana con hora"), async () => {
    const titulo = T(`mañana ${nombre}`);
    await u.alta(); await u.campo("titulo").fill(titulo);
    await u.dlg.getByRole("button", { name: "Mañana", exact: true }).click(); await u.campo("horaInicio").fill("15:30");
    ok(t("elegir hora no cambia el tipo"), (await u.clase()) === "tarea");
    await u.guardar(); await u.cerrado();
    const e = await unica(titulo);
    ok(t("se guarda para mañana a las 15:30 como tarea"), e.fechaInicio === dia(1) && e.horaInicio === "15:30:00" && e.tipoEntradaAgendaId === TAREA, JSON.stringify(e));
    await u.editar(titulo);
    ok(t("al volver a abrirla sigue siendo Tarea"), (await u.clase()) === "tarea", await u.clase());
    ok(t("al editar el foco también va al título"), (await page.evaluate(() => document.activeElement?.id)) === "agenda-form-titulo");
    await u.dlg.getByRole("button", { name: "Cancelar" }).click(); await u.cerrado();
  });

  await bloque(t("cita"), async () => {
    const titulo = T(`cita ${nombre}`);
    await u.alta(); await u.tipo("Cita o audiencia"); await u.campo("titulo").fill(titulo);
    await elegirFecha(u, "fechaInicio", dia(5)); await u.campo("horaInicio").fill("10:00"); await u.campo("horaFin").fill("09:00");
    await u.guardar();
    ok(t("fin anterior al inicio: error junto a «Hasta» y con foco"), (await page.locator("#agenda-form-horaFin-error").isVisible()) && (await page.evaluate(() => document.activeElement?.id)) === "agenda-form-horaFin");
    await u.campo("horaFin").fill("11:00");
    await vincular(u, "cliente", `QA${sello}`, "Ana");
    ok(t("cita: anuncia el aviso automático con fecha y hora"), (await u.textoResumen()).includes(ddmm(dia(4))) && (await u.textoResumen()).includes("10:00"), await u.textoResumen());
    await geometria("cita"); await foto("2-cita");
    await u.guardar(); await u.cerrado();
    const e = await unica(titulo);
    ok(t("cita guardada de 10 a 11, con su cliente y categoría"), e.tipoEntradaAgendaId === EVENTO && e.fechaInicio === dia(5) && e.fechaFin === dia(5) && e.horaInicio === "10:00:00" && e.horaFin === "11:00:00" && e.clienteIds.join() === String(cliente.clienteId), JSON.stringify(e));
  });

  await bloque(t("vencimiento"), async () => {
    const titulo = T(`vencimiento ${nombre}`);
    await u.alta(); await u.tipo("Vencimiento"); await u.campo("titulo").fill(titulo);
    const pendiente = await u.textoResumen();
    ok(t("sin fecha: lista los avisos sin inventar el día y sin decir «Sin aviso»"), /2 días antes/.test(pendiente) && /cuando elijas la fecha/.test(pendiente) && !/Sin aviso/.test(pendiente) && !/\d{2}\/\d{2}\/\d{4}/.test(pendiente), pendiente);
    await u.guardar();
    ok(t("sin fecha no guarda: error junto a «¿Cuándo vence?»"), (await page.locator("#agenda-form-fechaVencimiento-error").innerText()) === "Elegí cuándo vence." && (await buscar(titulo)).length === 0);
    ok(t("el título escrito se conserva tras el error"), (await u.campo("titulo").inputValue()) === titulo);
    await foto("3-vencimiento-error");
    await elegirFecha(u, "fechaVencimiento", dia(20)); await u.campo("horaVencimiento").fill("12:00");
    const texto = await u.textoResumen();
    await page.locator("[aria-controls=agenda-form-mas]").scrollIntoViewIfNeeded(); await geometria("vencimiento"); await foto("4-vencimiento-avisos");
    await u.guardar(); await u.cerrado();
    const e = await unica(titulo), reales = await avisos(e.entradaAgendaId);
    ok(t("vencimiento guardado con fecha y hora límite"), e.tipoEntradaAgendaId === VENC && e.fechaVencimiento === dia(20) && e.horaVencimiento === "12:00:00" && e.fechaInicio === hoy && !e.horaInicio, JSON.stringify(e));
    ok(t("el resumen coincide con los avisos que creó la API"), reales.length === 2 && reales.every((a) => texto.includes(minutoAR(a.fechaProgramadaUtc))), `${texto} / ${reales.map((a) => minutoAR(a.fechaProgramadaUtc))}`);
  });

  await bloque(t("más opciones"), async () => {
    await u.alta(); await u.mas(); await page.locator("#agenda-form-descripcion").scrollIntoViewIfNeeded();
    await geometria("más opciones"); await foto("5-mas-opciones");
    await u.dlg.getByRole("button", { name: "Cancelar" }).click(); await u.cerrado();
  });

  await bloque(t("calendario"), async () => {
    await page.goto(`${BASE}/agenda`); await page.getByRole("button", { name: "Calendario", exact: true }).click();
    // En celular la lista muestra los días con actividad: hoy siempre tiene la tarea recién creada.
    const fecha = nombre === "celular" ? hoy : `${hoy.slice(0, 8)}15`;
    await page.getByRole("button", { name: `Agregar el ${ddmm(fecha)}`, exact: true }).locator("visible=true").first().click();
    await u.campo("titulo").waitFor();
    ok(t("el alta toma el día del calendario"), (await page.locator("[data-fecha-elegida]").getAttribute("data-fecha-elegida")) === fecha);
    const titulo = T(`calendario ${nombre}`); await u.campo("titulo").fill(titulo);
    await u.tipo("Vencimiento");
    ok(t("ese día se conserva al pasar a Vencimiento"), (await page.locator("[data-fecha-elegida]").getAttribute("data-fecha-elegida")) === fecha);
    await u.tipo("Tarea"); await u.guardar(); await u.cerrado();
    ok(t("se guarda en el día del calendario"), (await unica(titulo)).fechaInicio === fecha);
  });
  await u.ctx.close();
}

const u = await abrir(), { page } = u;

// ---------- Orígenes ----------
await bloque("calendario con filtro de cliente", async () => {
  await page.goto(`${BASE}/agenda`); await page.getByRole("button", { name: "Calendario", exact: true }).click();
  await page.locator("[aria-controls=agenda-filtros-mas]").click();
  await page.locator("#agenda-filtros-mas").getByRole("button", { name: "Seleccionar" }).first().click();
  await page.getByLabel("Buscar cliente").fill(`QA${sello}`);
  await page.locator("#agenda-filtros-mas").getByRole("button", { name: "Buscar", exact: true }).click();
  await page.locator("#agenda-filtros-mas ul button").filter({ hasText: `QA${sello}, Ana` }).click();
  await page.getByRole("button", { name: "Buscar", exact: true }).first().click();
  const fecha = `${hoy.slice(0, 8)}16`;
  await page.getByRole("button", { name: `Agregar el ${ddmm(fecha)}`, exact: true }).locator("visible=true").first().click();
  const titulo = T("calendario con cliente"); await u.campo("titulo").fill(titulo);
  await u.guardar(); await u.cerrado();
  const e = await unica(titulo);
  ok("calendario filtrado: precarga el cliente y el día", e.fechaInicio === fecha && e.clienteIds.join() === String(cliente.clienteId), JSON.stringify(e));
});
for (const [nombre, url, campo, id] of [["cliente", `/clientes/${cliente.clienteId}`, "clienteIds", cliente.clienteId], ["expediente administrativo", `/casos/${caso.casoId}`, "casoIds", caso.casoId], ["expediente judicial", `/expedientes/${exp.expedienteId}`, "expedienteIds", exp.expedienteId]]) {
  await bloque(`ficha de ${nombre}`, async () => {
    await page.goto(`${BASE}${url}`);
    await page.locator("section[aria-labelledby^=agenda-contexto]").getByRole("button", { name: "Agregar", exact: true }).click();
    const titulo = T(`ficha ${nombre}`); await u.campo("titulo").fill(titulo);
    await u.guardar(); await u.cerrado();
    const e = await unica(titulo);
    ok(`ficha de ${nombre}: queda vinculada`, e[campo].join() === String(id) && e.fechaInicio === hoy, JSON.stringify(e));
  });
}

// ---------- Fechas de Argentina ----------
await bloque("hoy y mañana de Argentina cerca de la medianoche", async () => {
  // 23:30 del día en Argentina con la computadora en Madrid, donde ya es el día siguiente.
  const reloj = new Date(`${dia(1)}T02:30:00Z`);
  const v = await abrir({ timezoneId: "Europe/Madrid", reloj, sesionCliente: { ...sesion, expiraEnUtc: new Date(reloj.getTime() + 3600e3).toISOString() } });
  for (const [boton, esperado] of [["Hoy", hoy], ["Mañana", dia(1)]]) {
    const titulo = T(`medianoche ${boton}`);
    await v.alta(); await v.campo("titulo").fill(titulo); await v.dlg.getByRole("button", { name: boton, exact: true }).click();
    await v.guardar(); await v.cerrado();
    ok(`23:30 en Argentina desde otra zona: «${boton}» es ${esperado}`, (await unica(titulo)).fechaInicio === esperado);
  }
  await v.ctx.close();
});

// ---------- Avisos ----------
await bloque("avisos automáticos y personalizados", async () => {
  const titulo = T("avisos");
  await u.alta();
  ok("categoría sin avisos: lo dice y ofrece agregar", /Sin aviso/.test(await u.textoResumen()) && (await u.resumen().getByRole("button", { name: "Agregar aviso" }).isVisible()));
  await u.tipo("Cita o audiencia"); await u.campo("titulo").fill(titulo); await elegirFecha(u, "fechaInicio", dia(8));
  await u.resumen().getByRole("button", { name: "Cambiar avisos" }).click();
  await page.locator("#agenda-alta-recordatorio-cantidad").waitFor({ state: "visible" });
  ok("«Cambiar avisos» lleva a la configuración de avisos", await page.locator("#agenda-alta-recordatorio-cantidad").isVisible());
  await page.locator("#agenda-alta-recordatorio-cantidad").fill("45");
  await u.guardar();
  ok("aviso a medio agregar: error junto a los avisos, no guarda", (await page.locator("#agenda-form-avisos-error").isVisible()) && (await buscar(titulo)).length === 0);
  await u.dlg.getByRole("button", { name: "Agregar a la lista" }).click();
  const texto = await u.textoResumen();
  ok("el resumen distingue automático y agregado, aclara las 9:00 y el canal", /automático/.test(texto) && /agregado por vos/.test(texto) && /9:00/.test(texto) && /no por correo ni WhatsApp/.test(texto), texto);
  await u.guardar(); await u.cerrado();
  const reales = await avisos((await unica(titulo)).entradaAgendaId);
  ok("la API creó el automático y el personalizado, a la hora anunciada", reales.map((a) => a.origen).sort().join() === "Categoria,Manual" && reales.every((a) => texto.includes(minutoAR(a.fechaProgramadaUtc))), JSON.stringify(reales.map((a) => [a.origen, minutoAR(a.fechaProgramadaUtc)])));
});
await bloque("no se pueden consultar los avisos automáticos", async () => {
  await page.route("**/recordatorios-predeterminados/**", (r) => r.abort());
  await u.alta(); await u.tipo("Vencimiento");
  await page.getByText("No pudimos consultar los avisos automáticos").waitFor({ timeout: 20000 });
  ok("si falla la consulta, no dice «Sin aviso»", !/Sin aviso/.test(await u.textoResumen()));
  await page.unroute("**/recordatorios-predeterminados/**");
  await u.dlg.getByRole("button", { name: "Cancelar" }).click(); await u.cerrado();
});

// ---------- Cambio de tipo ----------
await bloque("cambiar de tipo conserva lo cargado", async () => {
  const titulo = T("cambio de tipo");
  await u.alta(); await u.tipo("Cita o audiencia"); await u.campo("titulo").fill(titulo); await elegirFecha(u, "fechaInicio", dia(6));
  await u.campo("horaInicio").fill("10:00"); await u.campo("horaFin").fill("11:30");
  await u.mas(); await u.campo("descripcion").fill("Nota que no se pierde"); await u.campo("prioridad").selectOption("Alta");
  await u.tipo("Vencimiento");
  ok("a Vencimiento: muestra las horas conservadas y avisa dónde están", (await u.campo("horaFin").inputValue()) === "11:30" && (await page.getByText("Las otras fechas y horas se conservan").isVisible()));
  await u.tipo("Tarea"); await u.guardar(); await u.cerrado();
  const e = await unica(titulo);
  ok("tras tres cambios de tipo se guardó todo", e.fechaInicio === dia(6) && e.horaInicio === "10:00:00" && e.horaFin === "11:30:00" && e.descripcion === "Nota que no se pierde" && e.prioridad === "Alta" && e.tipoEntradaAgendaId === TAREA, JSON.stringify(e));
});

// ---------- Edición ----------
const comparable = ({ fechaModificacion, ...resto }) => JSON.stringify({ ...resto, _: undefined, fechaModificacion: undefined, clienteIds: [...resto.clienteIds].sort(), casoIds: [...resto.casoIds].sort(), expedienteIds: [...resto.expedienteIds].sort(), responsableIds: [...resto.responsableIds].sort(), clientes: 0, casos: 0, expedientes: 0, responsables: 0, titulo: 0 }) + (fechaModificacion ? "" : "");
for (const [nombre, tipoId, extra] of [["cita", EVENTO, {}], ["tarea", TAREA, {}], ["vencimiento", VENC, {}]]) {
  await bloque(`edición de ${nombre} recurrente con todo cargado`, async () => {
    const titulo = T(`completa ${nombre}`);
    const creada = await api("POST", "/api/agenda", { tipoEntradaAgendaId: tipoId, titulo, descripcion: "Notas largas\ncon dos líneas", prioridad: "Urgente", fechaInicio: dia(3), horaInicio: "10:15:30", fechaFin: dia(4), horaFin: "12:00:00", fechaVencimiento: dia(6), horaVencimiento: "09:30:00", clienteIds: [cliente.clienteId, cliente2.clienteId], casoIds: [caso.casoId, caso2.casoId], expedienteIds: [exp.expedienteId, exp2.expedienteId], responsableIds: responsables.map((r) => r.id), recurrencia: { frecuencia: "Semanal", intervalo: 1, cantidadOcurrencias: 3 }, ...extra });
    const id = creada.entradaAgendaId;
    await api("POST", `/api/recordatorios-agenda/entrada/${id}`, { baseCalculo: "Inicio", minutosAnticipacion: 77 });
    const antes = await api("GET", `/api/agenda/${id}`), avisosAntes = JSON.stringify((await avisos(id)).map((a) => [a.recordatorioAgendaId, a.fechaProgramadaUtc, a.estado]).sort());
    const hermanas = async () => JSON.stringify((await buscar(titulo)).filter((x) => x.entradaAgendaId !== id).sort((a, b) => a.entradaAgendaId - b.entradaAgendaId));
    const hermanasAntes = await hermanas();

    // Pendientes ordena por fecha: la primera coincidencia es la primera ocurrencia.
    await page.goto(`${BASE}/agenda`); await page.getByRole("button", { name: "Pendientes", exact: true }).click();
    await page.locator("#agenda-busqueda").fill(titulo); await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await page.getByText(titulo, { exact: true }).locator("visible=true").first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Editar", exact: true }).click(); await u.campo("titulo").waitFor();
    ok(`${nombre}: se abre con su tipo`, (await u.clase()) === (nombre === "cita" ? "evento" : nombre), await u.clase());
    const boton = await page.locator("[aria-controls=agenda-form-mas]").innerText();
    ok(`${nombre}: plegado, avisa qué hay cargado`, !(await page.locator("#agenda-form-mas").isVisible()) && /notas/.test(boton) && /responsable/.test(boton) && /urgente/.test(boton) && /otras fechas/.test(boton), boton);
    await page.waitForFunction(() => !/Buscando/.test(document.querySelector("section[aria-labelledby=agenda-form-resumen-avisos]")?.textContent ?? ""));
    const listado = await u.textoResumen();
    ok(`${nombre}: muestra los avisos reales`, (await avisos(id)).filter((a) => !a.atendido).every((a) => listado.includes(minutoAR(a.fechaProgramadaUtc))), listado);
    ok(`${nombre}: la prueba usa varios responsables`, antes.responsableIds.length >= 2);
    if (nombre === "cita") ok("cita que termina otro día: «Hasta» muestra esa fecha", await u.dlg.getByText(`Hasta (el ${ddmm(dia(4))})`, { exact: true }).isVisible());
    if (nombre === "cita") await page.screenshot({ path: `${CAP}/1440_despues_6-edicion.png` });
    await u.campo("titulo").fill(`${titulo} editada`); await u.guardar(); await u.cerrado();
    const despues = await api("GET", `/api/agenda/${id}`);
    ok(`${nombre}: cambia el título y conserva todo lo demás, incluida la repetición`, despues.titulo === `${titulo} editada` && despues.recurrenciaAgendaId === antes.recurrenciaAgendaId && !!antes.recurrenciaAgendaId && comparable(antes) === comparable(despues), `${comparable(antes)} <> ${comparable(despues)}`);
    ok(`${nombre}: sus avisos no cambiaron`, JSON.stringify((await avisos(id)).map((a) => [a.recordatorioAgendaId, a.fechaProgramadaUtc, a.estado]).sort()) === avisosAntes);
    ok(`${nombre}: las otras ocurrencias no cambiaron`, (await hermanas()) === hermanasAntes && JSON.parse(hermanasAntes).length === 2);
  });
}
await bloque("edición: cambio de fecha y de tipo", async () => {
  const titulo = T("edición con cambios");
  const { entradaAgendaId: id } = await api("POST", "/api/agenda", { tipoEntradaAgendaId: TAREA, titulo, descripcion: "Nota", prioridad: "Normal", fechaInicio: hoy, horaInicio: "10:00:00", fechaFin: null, horaFin: null, fechaVencimiento: null, horaVencimiento: null, clienteIds: [cliente.clienteId], casoIds: [], expedienteIds: [], responsableIds: [] });
  await u.editar(titulo);
  await u.dlg.getByRole("button", { name: "Mañana", exact: true }).click(); await u.guardar();
  ok("cambiar la fecha pide confirmar los avisos, junto a la casilla", await page.locator("#agenda-form-confirmacionAvisos-error").isVisible());
  await u.dlg.getByText("Entendido, voy a revisar los avisos.").click();
  await u.tipo("Cita o audiencia");
  ok("cambiar el tipo no cambia la categoría sin avisar", await page.getByText("La categoría sigue siendo «Tarea interna»").isVisible());
  await page.getByRole("button", { name: /^Usar «/ }).click(); await u.guardar(); await u.cerrado();
  const e = await api("GET", `/api/agenda/${id}`);
  ok("guarda la fecha y la categoría elegidas y conserva el resto", e.fechaInicio === dia(1) && e.horaInicio === "10:00:00" && e.tipoEntradaAgendaId === EVENTO && e.descripcion === "Nota" && e.clienteIds.length === 1, JSON.stringify(e));
});

// ---------- Errores, doble clic y descarte ----------
await bloque("error real de la API junto al campo", async () => {
  const baja = await api("POST", "/api/clientes", { nombre: "Baja", apellido: `QA${sello}` });
  const titulo = T("cliente dado de baja");
  await u.alta(); await u.campo("titulo").fill(titulo); await vincular(u, "cliente", `QA${sello}`, "Baja");
  await api("DELETE", `/api/clientes/${baja.clienteId}`);
  await u.guardar(); await page.locator("#agenda-form-clientes-error").waitFor();
  ok("el rechazo de la API aparece en «Cliente o expediente» y conserva lo escrito", /inactivos/.test(await page.locator("#agenda-form-clientes-error").innerText()) && (await u.campo("titulo").inputValue()) === titulo);
  await page.screenshot({ path: `${CAP}/1440_despues_7-error-api.png` });
  await u.dlg.getByRole("button", { name: /^Quitar QA/ }).click(); await u.guardar(); await u.cerrado();
  ok("se corrige y se guarda una sola vez", (await buscar(titulo)).length === 1);
});
await bloque("sin conexión", async () => {
  const titulo = T("sin conexión");
  await u.alta(); await u.campo("titulo").fill(titulo); await u.campo("horaInicio").fill("16:45");
  await page.route("**/api/agenda", (r) => r.request().method() === "POST" ? r.abort() : r.continue());
  await u.guardar(); await page.getByText("No pudimos confirmar si se guardó").waitFor();
  ok("conserva lo escrito y advierte sobre duplicados", (await u.campo("titulo").inputValue()) === titulo && (await u.campo("horaInicio").inputValue()) === "16:45");
  await page.unroute("**/api/agenda"); await u.guardar(); await u.cerrado();
  ok("al volver la conexión se guarda", (await unica(titulo)).horaInicio === "16:45:00");
});
await bloque("doble clic y Enter repetido", async () => {
  const titulo = T("doble clic"); let posts = 0;
  await page.route("**/api/agenda", async (r) => { if (r.request().method() === "POST") { posts++; await new Promise((f) => setTimeout(f, 1200)); } await r.continue(); });
  await u.alta(); await u.campo("titulo").fill(titulo);
  await page.evaluate(() => { const f = document.querySelector("#agenda-form-titulo").closest("form"), b = f.querySelector("button[type=submit]"); b.click(); b.click(); f.requestSubmit(); });
  await page.getByRole("button", { name: "Guardando…" }).waitFor();
  ok("mientras guarda, Guardar y Cancelar quedan deshabilitados", (await page.getByRole("button", { name: "Guardando…" }).isDisabled()) && (await u.dlg.getByRole("button", { name: "Cancelar" }).isDisabled()));
  await page.keyboard.press("Escape");
  ok("Escape no cierra mientras guarda", await page.getByRole("button", { name: "Guardando…" }).isVisible());
  await u.cerrado(); await page.unroute("**/api/agenda");
  ok("tres envíos seguidos: un solo POST y una sola entrada", posts === 1 && (await buscar(titulo)).length === 1, `${posts} POST`);
});
await bloque("hora a medio escribir", async () => {
  const titulo = T("hora incompleta");
  await u.alta(); await u.campo("titulo").fill(titulo); await u.campo("horaInicio").click(); await page.keyboard.type("10"); await u.guardar();
  await page.waitForTimeout(300);
  ok("no se guarda en silencio sin la hora", (await page.locator("#agenda-form-horaInicio-error").isVisible()) && (await buscar(titulo)).length === 0);
  await u.dlg.getByRole("button", { name: "Cancelar" }).click();
  await page.getByRole("button", { name: "Descartar cambios" }).click(); await u.cerrado();
});
await bloque("descartar cambios", async () => {
  await u.alta(); await u.tipo("Vencimiento"); await u.tipo("Tarea"); await page.keyboard.press("Escape"); await u.cerrado();
  ok("sin datos cargados cierra sin preguntar", true);
  const titulo = T("descartada");
  await u.alta(); await u.campo("titulo").fill(titulo); await page.keyboard.press("Escape");
  await page.getByText("¿Descartar los cambios?").waitFor();
  await page.getByRole("button", { name: "Seguir en el formulario" }).click();
  ok("«Seguir en el formulario» conserva lo escrito", (await u.campo("titulo").inputValue()) === titulo);
  await u.dlg.getByRole("button", { name: "Cancelar" }).click(); await page.getByRole("button", { name: "Descartar cambios" }).click(); await u.cerrado();
  ok("descartar no guarda nada", (await buscar(titulo)).length === 0);
});

// ---------- Calcular plazo ----------
await bloque("calcular plazo", async () => {
  await page.goto(`${BASE}/clientes/${cliente.clienteId}`);
  await page.locator("section[aria-labelledby^=agenda-contexto]").getByRole("button", { name: "Agregar", exact: true }).click();
  const titulo = T("no se usa en la regla"); await u.campo("titulo").fill(titulo); await vincular(u, "expediente", `${sello}1/2026`);
  ok("«Calcular plazo» sólo está en Vencimiento", (await u.dlg.getByRole("button", { name: "Calcular plazo" }).count()) === 0);
  await u.tipo("Vencimiento");
  const abrirRegla = async () => { page.once("dialog", (d) => d.accept()); await u.dlg.getByRole("button", { name: "Calcular plazo" }).click(); await page.locator("#aplicar-regla").waitFor(); };
  await abrirRegla();
  const reglas = page.getByRole("dialog").last();
  await reglas.getByRole("button", { name: "Cancelar" }).click(); await page.locator("#aplicar-regla").waitFor({ state: "detached" });
  ok("cancelar el cálculo vuelve al formulario con todo lo cargado", (await u.campo("titulo").inputValue()) === titulo && (await u.clase()) === "vencimiento" && (await u.dlg.getByRole("button", { name: /^Quitar QA/ }).count()) === 2);
  await abrirRegla();
  await page.locator("#aplicar-regla").selectOption(String(regla.reglaVencimientoId)); await page.locator("#aplicar-fecha-base").fill(hoy);
  await reglas.getByText("3 días antes").waitFor();
  const texto = await reglas.locator("section[aria-labelledby=agenda-form-resumen-avisos]").innerText();
  ok("anuncia los avisos de la regla y de la categoría sin inventar fechas", /3 días antes/.test(texto) && /2 días antes/.test(texto) && /1 hora antes/.test(texto) && /se conoce cuando el sistema calcula/.test(texto) && !/Sin aviso/.test(texto) && !/\d{2}\/\d{2}\/\d{4}/.test(texto), texto);
  await page.screenshot({ path: `${CAP}/1440_despues_8-calcular-plazo.png` });
  // La actualización de la agenda demora 3 s: con el resultado ya confirmado, igual se tiene que poder cerrar.
  await page.route("**/api/agenda?**", async (r) => { await new Promise((f) => setTimeout(f, 3000)); await r.continue().catch(() => {}); });
  await reglas.getByRole("button", { name: "Calcular y agendar" }).click(); await reglas.getByRole("button", { name: "Listo" }).waitFor();
  await page.keyboard.press("Escape");
  await page.locator("#agenda-form-titulo").waitFor({ state: "detached", timeout: 2000 });
  ok("con el plazo creado se puede cerrar aunque la agenda siga actualizándose", true);
  await page.unroute("**/api/agenda?**");
  const e = await unica(T("regla"));
  ok("crea el vencimiento calculado con cliente y expediente", e.fechaVencimiento === dia(10) && e.clienteIds.join() === String(cliente.clienteId) && e.expedienteIds.join() === String(exp.expedienteId), JSON.stringify(e));
  ok("tiene los tres avisos anunciados", (await avisos(e.entradaAgendaId)).length === 3);
  ok("al cerrar no vuelve al formulario ni duplica", (await buscar(titulo)).length === 0);
});

ok("sin errores de JavaScript en ninguna pantalla", problemas.length === 0, problemas.join(" | "));
await navegador.close();
await configurar(EVENTO, []); await configurar(VENC, []);
const bien = resultados.filter((r) => r.ok).length;
console.log(`\nRESULTADO: ${bien}/${resultados.length} OK`);
fs.writeFileSync(path.join(OUT, "resultados.json"), JSON.stringify({ fecha: hoy, total: resultados.length, ok: bien, resultados }, null, 2) + "\n");
process.exitCode = bien === resultados.length ? 0 : 1;
