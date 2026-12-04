// QA de feat/agenda-estados-simples contra la API real en una base aislada (crea datos).
// Requiere la API con POST /api/agenda/{id}/posponer y Agenda__PermitirSinFecha=true (solo para crear entradas sin fecha).
// Uso: QA_PLAYWRIGHT=<ruta a playwright> QA_LOGIN_FILE=<json con email y password> CHROMIUM_PATH=<chrome.exe> node e2e.mjs <salida>
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)(process.env.QA_PLAYWRIGHT ?? "playwright");
const out = process.argv[2]; await fs.mkdir(`${out}/capturas`, { recursive: true });
const apiUrl = "http://localhost:5099", front = "http://localhost:3000";
const login = JSON.parse(await fs.readFile(process.env.QA_LOGIN_FILE, "utf8"));
const auth = await fetch(apiUrl + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(login) });
assert.equal(auth.status, 200, "login de QA");
const session = await auth.json();
const H = { Authorization: `Bearer ${session.accessToken}`, "Content-Type": "application/json" };
const api = async (u, m = "GET", b, st = 200) => {
  const r = await fetch(apiUrl + u, { method: m, headers: H, body: b === undefined ? undefined : JSON.stringify(b) });
  const t = await r.text();
  assert.equal(r.status, st, `${m} ${u}: ${t}`);
  return t ? JSON.parse(t) : null;
};
const HOY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
const dias = n => { const d = new Date(`${HOY}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dm = f => `${f.slice(8, 10)}/${f.slice(5, 7)}${f.slice(0, 4) === HOY.slice(0, 4) ? "" : `/${f.slice(0, 4)}`}`;
const opciones = await api("/api/agenda/opciones");
assert.equal(opciones.permiteSinFecha, true, "La API de QA debe permitir entradas sin fecha");
const tipo = (opciones.tipos ?? opciones.tiposEntrada).find(t => t.activo !== false);
const tipoId = tipo.tipoEntradaAgendaId ?? tipo.id;
const resultados = [], datos = {};

async function sembrar(sello) {
  const cliente = await api("/api/clientes", "POST", { nombre: "QA", apellido: sello, dni: String(Date.now()).slice(-8) }, 201);
  const base = { tipoEntradaAgendaId: tipoId, prioridad: "Normal", descripcion: null, horaInicio: null, fechaFin: null, horaFin: null, fechaVencimiento: null, horaVencimiento: null, clienteIds: [], casoIds: [], expedienteIds: [], responsableIds: [] };
  const crear = async (clave, titulo, extra, estado) => {
    const e = await api("/api/agenda", "POST", { ...base, clase: "Tarea", titulo: `${sello} ${titulo}`, ...extra }, 201);
    if (estado) await api(`/api/agenda/${e.entradaAgendaId}/estado`, "PATCH", { estado });
    return [clave, e.entradaAgendaId];
  };
  const venc = f => ({ clase: "Vencimiento", fechaInicio: f, fechaVencimiento: f });
  const ids = Object.fromEntries(await Promise.all([
    crear("vencida", "vencida pendiente", { ...venc(dias(-5)), clienteIds: [cliente.clienteId] }),
    crear("vencidaEnCurso", "vencida en curso", venc(dias(-3)), "EnCurso"),
    crear("pasadaPospuesta", "tarea pasada pospuesta", { fechaInicio: dias(-4) }, "Pospuesta"),
    crear("pronto", "tarea en tres dias", { fechaInicio: dias(3) }),
    crear("adelante", "tarea en diez dias", { fechaInicio: dias(10) }),
    crear("sinFecha", "sin fecha", { fechaInicio: null }),
    crear("completadaVencida", "completada con limite pasado", venc(dias(-6)), "Completada"),
    crear("cancelada", "cancelada pasada", { fechaInicio: dias(-2) }, "Cancelada"),
    crear("completar", "completar directo", { fechaInicio: dias(1) }, "EnCurso"),
    crear("posponer", "posponer vencimiento", { ...venc(dias(2)), fechaInicio: dias(1) }),
    crear("posponerPasada", "posponer tarea pasada", { fechaInicio: dias(-1) }, "Pospuesta"),
    crear("cancelar", "cancelar desde menu", { fechaInicio: dias(4) }),
    crear("editar", "editar desde menu", { fechaInicio: dias(5) }),
    crear("ficha", "completar desde ficha", { fechaInicio: dias(6), clienteIds: [cliente.clienteId] }),
  ]));
  // Posponer mueve los avisos no vistos y deja intactos los vistos.
  const aviso = await api(`/api/recordatorios-agenda/entrada/${ids.posponer}`, "POST", { baseCalculo: "Vencimiento", minutosAnticipacion: 1440 }, 201);
  const visto = await api(`/api/recordatorios-agenda/entrada/${ids.posponer}`, "POST", { baseCalculo: "Vencimiento", minutosAnticipacion: 4320 }, 201);
  await api(`/api/recordatorios-agenda/${visto.recordatorioAgendaId}/atender`, "PATCH");
  // Un aviso que, aun movido, queda en el pasado: el diálogo lo advierte.
  const avisoPasado = await api(`/api/recordatorios-agenda/entrada/${ids.posponerPasada}`, "POST", { baseCalculo: "Inicio", minutosAnticipacion: 14400 }, 201);
  // Entrada generada por una regla: no se pospone.
  const regla = await api("/api/reglas-vencimiento", "POST", { tipoEntradaAgendaId: tipoId, nombre: `${sello} regla`, descripcion: null, cantidadDias: 10, tipoComputo: "DiasCorridos", sentidoCalculo: "Despues", prioridadGenerada: "Normal", horaSugerida: null, activo: true }, 201);
  const aplicada = await api(`/api/reglas-vencimiento/${regla.reglaVencimientoId}/aplicar`, "POST", { fechaBase: HOY, origenFechaBase: "Manual", entradaAgendaOrigenId: null, casoOrigenId: null, expedienteOrigenId: null, observacionOrigenId: null, claveIdempotencia: crypto.randomUUID(), clienteIds: [], casoIds: [], expedienteIds: [], responsableIds: [] }, 201);
  ids.regla = aplicada.entrada.entradaAgendaId;
  // Cobro: un seguimiento abierto y vencido, y otro retirado de cobro.
  const caso = await api("/api/casos", "POST", { titulo: `${sello} caso`, faseInterna: "Preadministrativa", clientes: [{ clienteId: cliente.clienteId, tipoParticipacion: "Titular", esPrincipal: true }] }, 201);
  const judicial = async (nombre, padre) => {
    const d = { casoIds: [caso.casoId], expedientePadreId: padre ?? null, tipoExpediente: padre ? "Incidente" : "Principal", caratula: `${sello} ${nombre}`, numeroExpediente: `${sello}-${nombre}` };
    const j = await api("/api/expedientes", "POST", d, 201);
    const envio = (await api(`/api/expedientes/${j.expedienteId}`, "PUT", { ...d, envioCobro: { tipoDocumento: "Cedula", fechaEnvio: "2025-01-15" } })).envioCobro;
    return { id: j.expedienteId, envio };
  };
  const cobro = await judicial("COBRO");
  const retirado = await judicial("RETIRADO", cobro.id);
  await api(`/api/expedientes/${retirado.id}/quitar-de-cobro`, "PATCH");
  return { sello, cliente: cliente.clienteId, ids, aviso, visto, avisoPasado, regla: { id: regla.reglaVencimientoId, titulo: aplicada.entrada.titulo }, cobro, retirado };
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const movil of [false, true]) {
    const etiqueta = movil ? "Celular" : "Escritorio", tag = movil ? "movil" : "escritorio";
    const sello = `QAES${Date.now().toString(36).toUpperCase()}`;
    const d = await sembrar(sello); datos[tag] = d;
    const ctx = await browser.newContext({ viewport: movil ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: movil, hasTouch: movil, deviceScaleFactor: 1, locale: "es-AR" });
    await ctx.addInitScript(s => sessionStorage.setItem("mantaras.auth.session", s), JSON.stringify(session));
    const page = await ctx.newPage(); page.setDefaultTimeout(20000);
    const errores = []; page.on("pageerror", e => errores.push(String(e)));
    const mutaciones = []; page.on("request", r => { const u = new URL(r.url()); if (u.origin === apiUrl && r.method() !== "GET" && r.method() !== "OPTIONS") mutaciones.push(`${r.method()} ${u.pathname}`); });
    const check = async (nombre, fn) => {
      try { await fn(); resultados.push({ nombre: `${etiqueta} · ${nombre}`, ok: true }); console.log(`OK ${etiqueta} · ${nombre}`); }
      catch (e) { resultados.push({ nombre: `${etiqueta} · ${nombre}`, ok: false, error: String(e.message ?? e) }); console.log(`FALLA ${etiqueta} · ${nombre}: ${e.message}`); await foto(`falla-${resultados.length}`); }
    };
    // Espera a que terminen las animaciones (apertura de diálogos, giro del chevron) antes de capturar.
    const foto = async n => { await page.waitForTimeout(400); return page.screenshot({ path: `${out}/capturas/${tag}-${n}.png`, fullPage: false }); };
    const tocar = loc => movil ? loc.tap() : loc.click();
    const sinDesborde = async () => { const m = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth })); assert.ok(m.scroll <= m.client, `desborde horizontal ${JSON.stringify(m)}`); };
    const entradaApi = id => api(`/api/agenda/${id}`);
    const fila = titulo => page.locator("article").filter({ has: page.getByRole("button", { name: `${sello} ${titulo}`, exact: true }) });
    const buscar = async () => { await page.locator("#agenda-busqueda").fill(sello); await tocar(page.getByRole("button", { name: "Buscar", exact: true })); };
    const vista = async nombre => tocar(page.getByRole("group", { name: "Vista de Agenda" }).getByRole("button", { name: nombre, exact: true }));
    const dialogo = () => page.getByRole("dialog").last();
    const abrirDetalle = async titulo => { await tocar(page.getByRole("button", { name: `${sello} ${titulo}`, exact: true }).first()); await dialogo().getByRole("button", { name: "Más acciones" }).waitFor(); };
    const cerrarDetalle = async () => { await tocar(dialogo().getByRole("button", { name: "Cerrar", exact: true }).last()); await page.getByRole("dialog").waitFor({ state: "detached" }); };
    const esperarProximas = () => page.getByRole("heading", { name: /Vencidas o con fecha pasada/ }).waitFor();

    await page.goto(`${front}/agenda`);
    await check("la vista se llama «Próximas» y no hay vista «Pendientes»", async () => {
      const grupo = page.getByRole("group", { name: "Vista de Agenda" });
      assert.equal(await grupo.getByRole("button", { name: "Próximas", exact: true }).getAttribute("aria-pressed"), "true");
      assert.equal(await grupo.getByRole("button", { name: "Pendientes", exact: true }).count(), 0);
    });
    await buscar(); await esperarProximas();
    await page.getByRole("heading", { name: /Vencidas o con fecha pasada/ }).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -80));
    await foto("proximas");
    await check("Próximas conserva abiertas vencidas, con fecha pasada, futuras y sin fecha; no muestra cerradas", async () => {
      for (const t of ["vencida pendiente", "vencida en curso", "tarea pasada pospuesta", "tarea en tres dias", "tarea en diez dias", "sin fecha", "completar directo"]) assert.equal(await fila(t).count(), 1, t);
      for (const t of ["completada con limite pasado", "cancelada pasada"]) assert.equal(await fila(t).count(), 0, t);
      const titulos = await page.locator("main h2").allInnerTexts();
      for (const g of ["Vencidas o con fecha pasada", "Próximos 7 días", "Más adelante", "Sin fecha"]) assert.ok(titulos.some(x => x.toLowerCase().startsWith(g.toLowerCase())), `grupo ${g}: ${titulos}`);
    });
    await check("una sola advertencia «Venció el DD/MM», sin Pendiente, Atrasada ni Vencida", async () => {
      const a = await fila("vencida pendiente").innerText(), b = await fila("vencida en curso").innerText();
      assert.ok(a.includes(`Venció el ${dm(dias(-5))}`), a); assert.ok(b.includes(`Venció el ${dm(dias(-3))}`), b);
      for (const texto of [a, b]) { assert.equal(texto.match(/Venció/g).length, 1, texto); assert.ok(!/Atrasad|Vencida|Pendiente|En curso/.test(texto), texto); }
    });
    await check("EnCurso y Pospuesta históricas se presentan como pendientes; fecha pasada sin límite no se marca", async () => {
      const c = await fila("tarea pasada pospuesta").innerText();
      assert.ok(!/Atrasad|Venci|Vence|Pospuesta|En curso/.test(c), c);
      const main = await page.locator("main").innerText();
      assert.ok(!/Atrasad|En curso|Pospuesta|Iniciar/.test(main), "textos viejos en Próximas");
    });
    await check("sin desborde horizontal en Próximas", sinDesborde);

    await check("detalle: Pendiente, Completar directo y Posponer/Editar/Cancelar en el menú; sin Iniciar ni En curso", async () => {
      await abrirDetalle("vencida en curso");
      const dlg = dialogo();
      assert.ok((await dlg.innerText()).includes("Pendiente"));
      assert.equal(await dlg.getByRole("button", { name: "Completar", exact: true }).count(), 1);
      await tocar(dlg.getByRole("button", { name: "Más acciones" }));
      const menu = dlg.getByRole("group", { name: "Más acciones" });
      const botones = (await menu.getByRole("button").allInnerTexts()).map(x => x.trim());
      assert.deepEqual(botones, ["Posponer…", "Editar", "Cancelar (ya no corresponde)"]);
      assert.ok(!/Iniciar|En curso|Retomar|Volver a pendiente/.test(await dlg.innerText()));
      if (movil) for (const b of await menu.getByRole("button").all()) assert.ok((await b.boundingBox()).height >= 40, "botón táctil < 40 px");
      await foto("detalle-menu");
      await cerrarDetalle();
    });

    await check("Completar directo desde la lista (desde En curso) y Deshacer", async () => {
      await tocar(fila("completar directo").getByRole("button", { name: /^Completar/ }));
      await page.getByRole("status").filter({ hasText: "Completada:" }).waitFor();
      assert.equal((await entradaApi(d.ids.completar)).estado, "Completada");
      await fila("completar directo").waitFor({ state: "detached" });
      await tocar(page.getByRole("button", { name: "Deshacer" }));
      await page.getByRole("status").filter({ hasText: "Se volvió a abrir" }).waitFor();
      assert.equal((await entradaApi(d.ids.completar)).estado, "Pendiente");
      await fila("completar directo").waitFor();
    });

    await check("Posponer un vencimiento: valida la fecha, una sola llamada atómica, mueve el aviso sin ver y no el visto", async () => {
      const antes = await entradaApi(d.ids.posponer);
      const avisos = async () => Object.fromEntries((await api(`/api/recordatorios-agenda?entradaAgendaId=${d.ids.posponer}&pageSize=50`)).items.map(a => [a.recordatorioAgendaId, a]));
      const avisosAntes = await avisos();
      await abrirDetalle("posponer vencimiento");
      await tocar(dialogo().getByRole("button", { name: "Más acciones" }));
      await tocar(dialogo().getByRole("button", { name: "Posponer…" }));
      const pos = page.getByRole("dialog", { name: "Posponer" });
      await pos.waitFor();
      assert.ok((await pos.innerText()).includes("Fecha límite actual"));
      const boton = pos.getByRole("button", { name: "Posponer", exact: true });
      // La misma fecha o una anterior a hoy no se aceptan.
      await pos.locator("#posponer-fecha").fill(antes.fechaVencimiento);
      await pos.getByText(/^La nueva fecha tiene que ser posterior a la actual/).waitFor();
      assert.equal(await boton.isDisabled(), true);
      await pos.locator("#posponer-fecha").fill(dias(-1));
      await pos.getByText(/^La nueva fecha (tiene que ser posterior|no puede ser anterior)/).waitFor();
      assert.equal(await boton.isDisabled(), true);
      const nueva = dias(9);
      mutaciones.length = 0;
      await pos.locator("#posponer-fecha").fill(nueva);
      await pos.getByText("Se mueve 1 aviso sin ver 7 días, a la misma hora.").waitFor();
      await pos.getByText("El aviso ya visto no cambia.").waitFor();
      assert.equal(await pos.getByText(/quedan? con fecha pasada/).count(), 0);
      await foto("posponer-dialogo");
      await tocar(boton);
      await dialogo().getByRole("status").filter({ hasText: "Pospuesta para el" }).waitFor();
      assert.ok((await dialogo().getByRole("status").innerText()).includes("Se movió 1 aviso"));
      assert.deepEqual(mutaciones, [`POST /api/agenda/${d.ids.posponer}/posponer`]);
      const despues = await entradaApi(d.ids.posponer);
      assert.equal(despues.estado, "Pendiente");
      assert.equal(despues.fechaVencimiento, nueva);
      assert.equal(despues.fechaInicio, dias(8), "el inicio se corre los mismos días");
      const avisosDespues = await avisos();
      const movido = avisosDespues[d.aviso.recordatorioAgendaId], visto = avisosDespues[d.visto.recordatorioAgendaId];
      assert.equal(Date.parse(movido.fechaProgramadaUtc) - Date.parse(avisosAntes[d.aviso.recordatorioAgendaId].fechaProgramadaUtc), 7 * 86_400_000, "aviso sin ver: +7 días, misma hora");
      assert.equal(movido.origen, avisosAntes[d.aviso.recordatorioAgendaId].origen);
      assert.equal(visto.fechaProgramadaUtc, avisosAntes[d.visto.recordatorioAgendaId].fechaProgramadaUtc, "aviso visto intacto");
      assert.equal(visto.atendido, true);
      await cerrarDetalle();
      await fila("posponer vencimiento").waitFor();
      assert.ok((await page.locator("section", { has: page.getByRole("heading", { name: /Más adelante/ }) }).innerText()).includes("posponer vencimiento"), "se refrescó Próximas");
    });

    await check("Posponer una tarea pasada que estaba Pospuesta: advierte el aviso que queda en el pasado y queda Pendiente", async () => {
      await abrirDetalle("posponer tarea pasada");
      await tocar(dialogo().getByRole("button", { name: "Más acciones" }));
      await tocar(dialogo().getByRole("button", { name: "Posponer…" }));
      const pos = page.getByRole("dialog", { name: "Posponer" });
      await tocar(pos.getByRole("button", { name: "Mañana" }));
      await pos.getByText("Se mueve 1 aviso sin ver 2 días, a la misma hora.").waitFor();
      await pos.getByRole("status").filter({ hasText: "1 aviso queda con fecha pasada" }).waitFor();
      await foto("posponer-advertencia");
      await tocar(pos.getByRole("button", { name: "Posponer", exact: true }));
      await dialogo().getByRole("status").filter({ hasText: "Pospuesta para el" }).waitFor();
      const e = await entradaApi(d.ids.posponerPasada);
      assert.equal(e.estado, "Pendiente"); assert.equal(e.fechaInicio, dias(1)); assert.equal(e.fechaVencimiento, null);
      await cerrarDetalle();
    });

    await check("Cancelar desde el menú", async () => {
      await abrirDetalle("cancelar desde menu");
      await tocar(dialogo().getByRole("button", { name: "Más acciones" }));
      await tocar(dialogo().getByRole("button", { name: "Cancelar (ya no corresponde)" }));
      await dialogo().getByRole("status").filter({ hasText: "Quedó cancelada" }).waitFor();
      assert.equal((await entradaApi(d.ids.cancelar)).estado, "Cancelada");
      assert.equal(await dialogo().getByRole("button", { name: "Reabrir" }).count(), 1);
      await cerrarDetalle();
      await fila("cancelar desde menu").waitFor({ state: "detached" });
    });

    await check("Editar desde el menú", async () => {
      await abrirDetalle("editar desde menu");
      await tocar(dialogo().getByRole("button", { name: "Más acciones" }));
      await tocar(dialogo().getByRole("button", { name: "Editar" }));
      const titulo = page.locator("#agenda-form-titulo");
      await titulo.fill(`${sello} editar desde menu editada`);
      await tocar(page.getByRole("dialog").last().getByRole("button", { name: "Guardar cambios" }));
      await fila("editar desde menu editada").waitFor();
      assert.equal((await entradaApi(d.ids.editar)).titulo, `${sello} editar desde menu editada`);
    });

    await vista("Todas"); await page.getByRole("heading", { name: "Todas las entradas" }).waitFor();
    await check("Todas: cerradas sin advertencia de vencimiento, sin controles del mes y con paginación del backend", async () => {
      await fila("completada con limite pasado").waitFor();
      const t = await fila("completada con limite pasado").innerText();
      assert.ok(t.includes("Completada") && !/Venció|Vencida|Atrasad/.test(t), t);
      const c = await fila("cancelada pasada").innerText();
      assert.ok(c.includes("Cancelada") && !/Venció|Vencida|Atrasad/.test(c), c);
      assert.equal(await page.locator("#agenda-periodo").count(), 0);
      await sinDesborde();
    });
    await check("filtro «Pendiente»: trae todas las abiertas (también En curso y Pospuesta) con soloAbiertas, sin estados anteriores", async () => {
      await page.locator("#agenda-busqueda").fill(sello);
      await tocar(page.getByRole("button", { name: "Más filtros" }).first());
      const opciones = (await page.locator("#agenda-estado option").allInnerTexts()).map(x => x.trim());
      assert.deepEqual(opciones, ["Todos", "Pendiente", "Completada", "Cancelada"]);
      const pedidos = []; const escuchar = r => { const u = new URL(r.url()); if (u.origin === apiUrl && u.pathname === "/api/agenda") pedidos.push(Object.fromEntries(u.searchParams)); };
      page.on("request", escuchar);
      await page.locator("#agenda-estado").selectOption("Pendiente");
      await tocar(page.getByRole("button", { name: "Buscar", exact: true }));
      await fila("vencida en curso").waitFor();
      page.off("request", escuchar);
      assert.ok(pedidos.some(p => p.soloAbiertas === "true" && !p.estado), JSON.stringify(pedidos));
      assert.equal(await fila("tarea pasada pospuesta").count(), 1);
      for (const t of ["completada con limite pasado", "cancelada pasada", "cancelar desde menu"]) assert.equal(await fila(t).count(), 0, t);
      await foto("filtro-pendiente");
      await page.locator("#agenda-estado").selectOption("");
      await tocar(page.getByRole("button", { name: "Buscar", exact: true }));
      await fila("cancelada pasada").waitFor();
    });

    await check("seguimiento retirado de cobro: sin Reabrir ni Posponer", async () => {
      const id = d.retirado.envio.entradaAgendaId;
      const e = await entradaApi(id);
      assert.ok(!e.transicionesPermitidas.includes("Pendiente") || ["Pendiente", "EnCurso", "Pospuesta"].includes(e.estado));
      assert.equal(e.puedePosponer, false);
      // Se abre el detalle desde la ficha del judicial retirado (la lista de Agenda puede tener muchos seguimientos).
      await page.goto(`${front}/expedientes/${d.retirado.id}`);
      await tocar(page.getByRole("button", { name: "Ver seguimiento" }));
      await dialogo().getByRole("button", { name: "Más acciones" }).waitFor();
      assert.equal(await dialogo().getByRole("button", { name: "Reabrir" }).count(), 0);
      await tocar(dialogo().getByRole("button", { name: "Más acciones" }));
      assert.equal(await dialogo().getByRole("button", { name: "Posponer…" }).count(), 0);
      await foto("retirado-detalle");
      await cerrarDetalle();
    });

    await check("cobro: seguimiento vencido con una sola advertencia y sin Posponer (interfaz y API)", async () => {
      await page.goto(`${front}/cobro`);
      await page.getByPlaceholder(/Buscar por cliente/).fill(sello);
      // En escritorio el listado es una tabla y las tarjetas quedan ocultas: se toma la fila visible.
      const filaCobro = page.locator("tr:visible, article:visible").filter({ hasText: `${sello} COBRO` }).first();
      await filaCobro.waitFor();
      const t = await filaCobro.innerText();
      assert.equal((t.match(/Venció/g) ?? []).length, 1, t);
      assert.ok(!/Vencido\b|Pendiente|En curso/.test(t), t);
      await foto("cobro-vencido");
      await tocar(filaCobro.getByRole("button", { name: "Ver seguimiento" }));
      await tocar(dialogo().getByRole("button", { name: "Más acciones" }));
      await dialogo().getByRole("button", { name: "Editar" }).waitFor();
      assert.equal(await dialogo().getByRole("button", { name: "Posponer…" }).count(), 0);
      await cerrarDetalle();
      const id = d.cobro.envio.entradaAgendaId;
      assert.equal((await entradaApi(id)).puedePosponer, false);
      const r = await fetch(`${apiUrl}/api/agenda/${id}/posponer`, { method: "POST", headers: H, body: JSON.stringify({ fecha: dias(20) }) });
      assert.equal(r.status, 400); assert.ok((await r.text()).includes("Agenda.PosponerSeguimientoCobro"));
      await sinDesborde();
    });

    await check("entrada generada por regla: sin Posponer (interfaz y API)", async () => {
      await page.goto(`${front}/agenda`);
      await vista("Todas");
      await page.locator("#agenda-busqueda").fill(`${sello} regla`);
      await tocar(page.getByRole("button", { name: "Buscar", exact: true }));
      await tocar(page.getByRole("button", { name: d.regla.titulo, exact: true }).first());
      await tocar(dialogo().getByRole("button", { name: "Más acciones" }));
      await dialogo().getByRole("button", { name: "Editar" }).waitFor();
      assert.equal(await dialogo().getByRole("button", { name: "Posponer…" }).count(), 0);
      await cerrarDetalle();
      assert.equal((await entradaApi(d.ids.regla)).puedePosponer, false);
      for (const [metodo, url] of [["POST", `/api/agenda/${d.ids.regla}/posponer`], ["GET", `/api/agenda/${d.ids.regla}/posponer/vista-previa?fecha=${dias(30)}`]]) {
        const r = await fetch(apiUrl + url, { method: metodo, headers: H, body: metodo === "POST" ? JSON.stringify({ fecha: dias(30) }) : undefined });
        assert.equal(r.status, 400, url); assert.ok((await r.text()).includes("Agenda.PosponerGeneradaPorRegla"), url);
      }
    });

    await check("ficha del cliente: advertencia única y Completar refresca la ficha", async () => {
      await page.goto(`${front}/clientes/${d.cliente}`);
      const seccion = page.locator("section", { has: page.getByRole("heading", { name: /^Agenda/ }) });
      await fila("vencida pendiente").waitFor();
      const texto = await seccion.innerText();
      assert.ok(texto.includes(`Venció el ${dm(dias(-5))}`) && !/Atrasad|Vencida/.test(texto), texto);
      await tocar(fila("completar desde ficha").getByRole("button", { name: /^Completar/ }));
      await fila("completar desde ficha").waitFor({ state: "detached" });
      assert.equal((await entradaApi(d.ids.ficha)).estado, "Completada");
      await sinDesborde();
    });

    await check("panel: «Con fecha pasada» en lugar de «Atrasadas» y enlace «Ver próximas»", async () => {
      await page.goto(`${front}/`);
      const panel = page.locator("section[aria-labelledby=panel-agenda]");
      await panel.waitFor();
      const t = await panel.innerText();
      assert.ok(t.includes("Con fecha pasada") && !/Atrasad/.test(t), t);
      await panel.getByRole("link", { name: "Ver próximas" }).waitFor();
      await foto("panel");
      await sinDesborde();
    });

    await check("Calendario: botón Hoy fijo y navegación estable", async () => {
      await page.goto(`${front}/agenda`);
      await vista("Calendario");
      const hoy = page.getByRole("button", { name: "Hoy", exact: true });
      assert.equal(await hoy.isDisabled(), true);
      const antes = await hoy.boundingBox();
      await tocar(page.getByRole("button", { name: "Mes siguiente" }));
      const despues = await hoy.boundingBox();
      assert.deepEqual([Math.round(antes.x), Math.round(antes.y)], [Math.round(despues.x), Math.round(despues.y)]);
      assert.equal(await hoy.isDisabled(), false);
      await tocar(hoy); assert.equal(await hoy.isDisabled(), true);
      assert.ok(!/Atrasad/.test(await page.locator("main").innerText()));
      await sinDesborde();
    });

    await check("sin errores de página", async () => assert.deepEqual(errores, []));
    await ctx.close();
  }
} finally { await browser.close(); }
await fs.writeFile(`${out}/resultados.json`, JSON.stringify({ hoy: HOY, total: resultados.length, ok: resultados.filter(r => r.ok).length, resultados }, null, 1));
await fs.writeFile(`${out}/datos.json`, JSON.stringify(datos, null, 1));
const fallas = resultados.filter(r => !r.ok).length;
console.log(`${resultados.length - fallas} de ${resultados.length} verificaciones`);
process.exit(fallas ? 1 : 0);
