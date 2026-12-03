// QA de feat/relaciones-reglas-feriados contra la API real en una base aislada.
// Requiere: preparar-anterior.mjs y preparar-regla-anterior.mjs corridos con la API anterior.
// Uso: QA_PLAYWRIGHT=... QA_LOGIN_FILE=... CHROMIUM_PATH=... node e2e.mjs <salida>
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)(process.env.QA_PLAYWRIGHT);
const out = process.argv[2]; await fs.mkdir(out, { recursive: true });
const apiUrl = "http://localhost:5099", front = "http://localhost:3000";
const login = JSON.parse(await fs.readFile(process.env.QA_LOGIN_FILE, "utf8"));
const anterior = JSON.parse(await fs.readFile("anterior.json", "utf8"));
const reglaAnterior = JSON.parse(await fs.readFile("regla-anterior.json", "utf8"));
const auth = await fetch(apiUrl + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(login) });
assert.equal(auth.status, 200);
const session = await auth.json();
const H = { Authorization: `Bearer ${session.accessToken}`, "Content-Type": "application/json" };
const api = async (url, method = "GET", body, status = 200) => {
  const r = await fetch(apiUrl + url, { method, headers: H, body: body && JSON.stringify(body) });
  assert.equal(r.status, status, `${method} ${url} → ${r.status}`);
  return r.status === 204 ? null : r.json();
};
const resultados = [];
const marca = Date.now().toString(36).toUpperCase();

async function datosVinculo(sello) {
  let n = 0;
  const persona = async (apellido) => api("/api/clientes", "POST", { nombre: "Prueba", apellido: `${sello} ${apellido}`, dni: `${String(Date.now()).slice(-6)}${n++}`.slice(-8) }, 201);
  const x = await persona("X"), y = await persona("Y"), p = await persona("P"), q = await persona("Q");
  const caso = (titulo, clientes) => api("/api/casos", "POST", { titulo: `${sello} ${titulo}`, faseInterna: "Preadministrativa", clientes }, 201);
  const titular = (c, esPrincipal = true) => ({ clienteId: c.clienteId, tipoParticipacion: "Titular", esPrincipal });
  const a = await caso("ADM-A", [titular(x)]), b = await caso("ADM-B", [titular(x)]);
  const c = await caso("ADM-C", [titular(x), { clienteId: y.clienteId, tipoParticipacion: "Conyuge", esPrincipal: false }]);
  const dd = await caso("ADM-D", [titular(p)]), e = await caso("ADM-E", [titular(q)]);
  const exp = (nombre, casoIds, padre) => api("/api/expedientes", "POST", { casoIds, expedientePadreId: padre ?? null, tipoExpediente: padre ? "Incidente" : "Principal", caratula: `${sello} ${nombre}`, numeroExpediente: `${sello}-${nombre}`, juzgadoId: null, fechaInicio: null, estadoLegal: null, tipoTramite: null }, 201);
  const j1 = await exp("J1", [a.casoId]);
  const pb = await exp("PB", [b.casoId]);
  const j2 = await exp("J2", [b.casoId, c.casoId], pb.expedienteId);
  const j3 = await exp("J3", [dd.casoId, e.casoId]);
  return { a, b, c, j1, pb, j2, j3, x, y, p, q };
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const movil of [false, true]) {
    const etiqueta = movil ? "Celular" : "Escritorio", tag = movil ? "movil" : "escritorio";
    const ctx = await browser.newContext({ viewport: movil ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: movil, hasTouch: movil, deviceScaleFactor: 1, locale: "es-AR" });
    await ctx.addInitScript(d => sessionStorage.setItem("mantaras.auth.session", d), JSON.stringify(session));
    const page = await ctx.newPage(); page.setDefaultTimeout(20000);
    const errores = []; page.on("pageerror", e => errores.push(String(e)));
    const check = async (nombre, fn) => { await fn(); resultados.push({ nombre: `${etiqueta} · ${nombre}`, ok: true }); console.log(`OK ${etiqueta} · ${nombre}`); };
    const foto = n => page.screenshot({ path: `${out}/${tag}-${n}.png`, fullPage: false });
    const tocar = loc => movil ? loc.tap() : loc.click();

    // ---------- 1. Vincular judicial existente ----------
    const d = await datosVinculo(`QA${marca}${movil ? "M" : "E"}`);
    await check("vincular: el detalle del administrativo ofrece crear y vincular", async () => {
      await page.goto(`${front}/casos/${d.a.casoId}`);
      await page.getByRole("button", { name: "Nuevo expediente judicial" }).waitFor();
      await page.getByRole("button", { name: "Vincular judicial existente" }).waitFor();
      await foto("vincular-01-detalle");
    });
    const dialogo = page.getByRole("dialog", { name: "Vincular judicial existente" });
    await check("vincular: busca y distingue carátula, número y administrativo; marca los ya vinculados", async () => {
      await tocar(page.getByRole("button", { name: "Vincular judicial existente" }));
      await dialogo.waitFor();
      await dialogo.getByLabel("Buscar expediente judicial").fill(d.j1.numeroExpediente.slice(0, -3));
      const filaJ1 = dialogo.locator(`[data-expediente-id="${d.j1.expedienteId}"]`);
      const filaJ2 = dialogo.locator(`[data-expediente-id="${d.j2.expedienteId}"]`);
      await filaJ1.waitFor(); await filaJ2.waitFor();
      await filaJ1.getByText("Ya vinculado").waitFor();
      assert.equal(await filaJ1.locator("input[type=radio]").isDisabled(), true, "J1 no se puede elegir");
      const texto = await filaJ2.innerText();
      assert.ok(texto.includes(d.j2.caratula) && texto.includes(d.j2.numeroExpediente) && texto.includes(d.b.titulo) && texto.includes(d.c.titulo), texto);
      // Cliente como dato secundario, con el criterio de principal del backend.
      const nombreX = `${d.x.apellido}, ${d.x.nombre}`, nombreY = `${d.y.apellido}, ${d.y.nombre}`;
      const clienteJ2 = await filaJ2.locator("[data-cliente]").innerText();
      assert.equal(clienteJ2, `Cliente: ${nombreX} (DNI ${d.x.dni}) · también ${nombreY}`);
      const filaJ3 = dialogo.locator(`[data-expediente-id="${d.j3.expedienteId}"]`);
      const clienteJ3 = await filaJ3.locator("[data-cliente]").innerText();
      assert.ok(clienteJ3.startsWith("2 clientes, sin principal único:") && clienteJ3.includes(`${d.p.apellido}, ${d.p.nombre}`) && clienteJ3.includes(`${d.q.apellido}, ${d.q.nombre}`), clienteJ3);
      const estilo = loc => loc.evaluate(el => ({ size: parseFloat(getComputedStyle(el).fontSize), weight: getComputedStyle(el).fontWeight }));
      const titulo = await estilo(filaJ2.getByText(d.j2.caratula, { exact: true })), secundario = await estilo(filaJ2.locator("[data-cliente]"));
      assert.ok(secundario.size < titulo.size && Number(secundario.weight) < Number(titulo.weight), "el cliente es información secundaria");
      const listado = await api(`/api/expedientes?busqueda=${encodeURIComponent(d.j3.numeroExpediente)}&soloActivos=true&page=1&pageSize=10`);
      const j3api = listado.items.find(i => i.expedienteId === d.j3.expedienteId);
      assert.equal(j3api.clientePrincipalId, null, "sin principal inequívoco el backend no lo inventa");
      assert.equal(j3api.clientes.length, 2);
      await foto("vincular-02-resultados");
    });
    await check("vincular: un error de la API se muestra y permite elegir otro", async () => {
      await dialogo.getByLabel("Buscar expediente judicial").fill(d.pb.numeroExpediente);
      const filaPB = dialogo.locator(`[data-expediente-id="${d.pb.expedienteId}"]`);
      await filaPB.waitFor();
      await tocar(filaPB);
      const resp = page.waitForResponse(r => r.url().endsWith(`/api/casos/${d.a.casoId}/expedientes/${d.pb.expedienteId}`));
      await tocar(dialogo.getByRole("button", { name: "Vincular judicial" }));
      assert.equal((await resp).status(), 400);
      await dialogo.getByRole("alert").waitFor();
      await foto("vincular-03-error");
    });
    await check("vincular: confirma y conserva los otros vínculos; refresca ambas fichas", async () => {
      await dialogo.getByLabel("Buscar expediente judicial").fill(d.j2.numeroExpediente);
      const filaJ2 = dialogo.locator(`[data-expediente-id="${d.j2.expedienteId}"]`);
      await filaJ2.waitFor(); await tocar(filaJ2);
      await dialogo.getByText("Sus otros vínculos se conservan").waitFor();
      const resp = page.waitForResponse(r => r.url().endsWith(`/api/casos/${d.a.casoId}/expedientes/${d.j2.expedienteId}`));
      const refresco = page.waitForResponse(r => new URL(r.url()).pathname === `/api/casos/${d.a.casoId}` && r.request().method() === "GET");
      await tocar(dialogo.getByRole("button", { name: "Vincular judicial" }));
      assert.equal((await resp).status(), 201);
      await refresco;
      await dialogo.waitFor({ state: "hidden" });
      await page.getByRole("status").filter({ hasText: "Se vinculó" }).waitFor();
      await page.locator(`a[href="/expedientes/${d.j2.expedienteId}"]`).first().waitFor();
      await foto("vincular-04-detalle-actualizado");
      const caso = await api(`/api/casos/${d.a.casoId}`);
      assert.deepEqual(caso.expedientes.map(e => e.expedienteId).sort((x, y) => x - y), [d.j1.expedienteId, d.j2.expedienteId].sort((x, y) => x - y));
      const j2 = await api(`/api/expedientes/${d.j2.expedienteId}`);
      assert.deepEqual(j2.casos.map(c => c.casoId).sort((x, y) => x - y), [d.a.casoId, d.b.casoId, d.c.casoId].sort((x, y) => x - y));
      assert.equal(j2.expedientePadreId, d.pb.expedienteId, "conserva el padre");
      await page.goto(`${front}/expedientes/${d.j2.expedienteId}`);
      for (const c of [d.a, d.b, d.c]) await page.locator(`a[href="/casos/${c.casoId}"]`).first().waitFor();
      await foto("vincular-05-detalle-judicial");
    });
    await check("vincular: al reabrir, el recién vinculado figura como ya vinculado", async () => {
      await page.goto(`${front}/casos/${d.a.casoId}`);
      await tocar(page.getByRole("button", { name: "Vincular judicial existente" }));
      await dialogo.getByLabel("Buscar expediente judicial").fill(d.j2.numeroExpediente);
      const filaJ2 = dialogo.locator(`[data-expediente-id="${d.j2.expedienteId}"]`);
      await filaJ2.getByText("Ya vinculado").waitFor();
      await tocar(dialogo.getByRole("button", { name: "Cancelar" }));
      await dialogo.waitFor({ state: "hidden" });
    });

    // ---------- 2. Descartar cambios ----------
    const advertencia = page.locator('[data-slot="confirmar-descarte"]');
    await check("descartar: advertencia ámbar con icono, etiqueta y acciones; seguir editando conserva lo cargado", async () => {
      await page.goto(`${front}/agenda/configuracion`);
      await tocar(page.getByRole("button", { name: "Nueva regla" }));
      await page.locator("#regla-nombre").fill(`QA borrador ${marca}`);
      await page.keyboard.press("Escape");
      await advertencia.waitFor();
      assert.equal(await advertencia.getAttribute("role"), "alertdialog");
      await advertencia.getByText("Cambios sin guardar", { exact: true }).waitFor();
      await advertencia.getByRole("heading", { name: "¿Descartar los cambios?" }).waitFor();
      assert.equal(await advertencia.locator("svg").first().isVisible(), true);
      const fondo = await advertencia.locator('[data-slot="dialog-header"]').evaluate(e => getComputedStyle(e).backgroundColor);
      assert.notEqual(fondo, "rgba(0, 0, 0, 0)", "encabezado con fondo de advertencia");
      await advertencia.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished)));
      const visual = await advertencia.evaluate(el => {
        // Los colores llegan en oklch(): se convierten a sRGB pintándolos en un canvas.
        const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        const rgb = c => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data; return { r, g, b, a: Math.round((a / 255) * 100) / 100 }; };
        const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        // Un fondo semitransparente se compone sobre el fondo opaco del diálogo.
        const sobre = (c, base) => { const f = rgb(c), b = rgb(base); return { r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a) }; };
        const ratio = (texto, fondoTexto, base = getComputedStyle(el).backgroundColor) => { const [x, y] = [lum(sobre(texto, fondoTexto)), lum(sobre(fondoTexto, base))].sort((m, n) => n - m); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
        const header = el.querySelector('[data-slot="dialog-header"]'), titulo = el.querySelector('[data-slot="dialog-title"]'), etiqueta = header.querySelector("p"), desc = el.querySelector('[data-slot="dialog-description"]');
        const fondoHeader = getComputedStyle(header).backgroundColor, fondo = getComputedStyle(el).backgroundColor;
        const botones = [...el.querySelectorAll("button")].filter(b => b.textContent.trim()).map(b => ({ texto: b.textContent.trim(), contraste: ratio(getComputedStyle(b).color, getComputedStyle(b).backgroundColor) }));
        return { opacidad: getComputedStyle(el).opacity, fondoAlfa: rgb(fondo).a, fondoHeader, borde: getComputedStyle(el).boxShadow, titulo: ratio(getComputedStyle(titulo).color, fondoHeader), etiqueta: ratio(getComputedStyle(etiqueta).color, fondoHeader), descripcion: ratio(getComputedStyle(desc).color, fondo), botones };
      });
      assert.equal(visual.opacidad, "1"); assert.equal(visual.fondoAlfa, 1, "el diálogo es opaco");
      for (const [k, v] of [["titulo", visual.titulo], ["etiqueta", visual.etiqueta], ["descripcion", visual.descripcion]]) assert.ok(v >= 4.5, `${k} contraste ${v}`);
      for (const b of visual.botones) assert.ok(b.contraste >= 4.5, `${b.texto} contraste ${b.contraste}`);
      await fs.writeFile(`${out}/${tag}-descartar-visual.json`, JSON.stringify(visual, null, 1));
      const foco = await page.evaluate(() => document.activeElement?.textContent);
      assert.equal(foco, "Seguir editando", "el foco queda en la acción segura");
      await foto("descartar-01-advertencia");
      await tocar(advertencia.getByRole("button", { name: "Seguir editando" }));
      await advertencia.waitFor({ state: "hidden" });
      assert.equal(await page.locator("#regla-nombre").inputValue(), `QA borrador ${marca}`);
    });
    await check("descartar: descartar cambios cierra sin guardar", async () => {
      await page.keyboard.press("Escape");
      await tocar(advertencia.getByRole("button", { name: "Descartar cambios" }));
      await page.getByRole("dialog").first().waitFor({ state: "hidden" });
      const reglas = await api("/api/reglas-vencimiento?soloActivas=false");
      assert.ok(!(reglas.items ?? reglas).some(r => r.nombre === `QA borrador ${marca}`));
    });
    await check("descartar: el formulario de agenda usa la misma advertencia", async () => {
      await page.goto(`${front}/agenda`);
      await tocar(page.getByRole("button", { name: /Agregar a la agenda|Agregar/ }).first());
      const form = page.getByRole("dialog", { name: "Agregar a la agenda" });
      await form.waitFor();
      await form.getByRole("textbox").first().fill(`QA agenda ${marca}`);
      await page.keyboard.press("Escape");
      await advertencia.waitFor();
      await advertencia.getByRole("button", { name: "Seguir editando" }).waitFor();
      await advertencia.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished)));
      assert.equal(await advertencia.evaluate(el => getComputedStyle(el).opacity), "1");
      await foto("descartar-02-agenda");
      await tocar(advertencia.getByRole("button", { name: "Descartar cambios" }));
      await form.waitFor({ state: "hidden" });
    });
    await check("descartar: la baja de un administrativo no usa la advertencia ámbar", async () => {
      await page.goto(`${front}/casos/${d.c.casoId}`);
      await tocar(page.getByRole("button", { name: "Dar de baja" }));
      await page.getByText("¿Dar de baja el expediente administrativo?").waitFor();
      assert.equal(await advertencia.count(), 0);
    });

    // ---------- 3. Hora de reglas con minutos ----------
    const hora = movil ? "14:45" : "08:30", tecleo = hora.replace(":", "");
    const nombreRegla = `QA hora ${marca} ${tag}`;
    let reglaId;
    await check(`reglas: escribir ${hora}, guardar y reabrir conserva los minutos`, async () => {
      await page.goto(`${front}/agenda/configuracion`);
      await tocar(page.getByRole("button", { name: "Nueva regla" }));
      await page.locator("#regla-nombre").fill(nombreRegla);
      await page.locator("#regla-tipo").selectOption({ index: 1 });
      await page.locator("#regla-dias").fill("10");
      await page.locator("#regla-computo").selectOption("DiasCorridos");
      const campo = page.locator("#regla-hora");
      assert.equal(await campo.getAttribute("step"), "60");
      await campo.click({ position: { x: 14, y: 12 } }); await page.keyboard.type(tecleo);
      assert.equal(await campo.inputValue(), hora);
      await foto("reglas-01-hora");
      await tocar(page.getByRole("button", { name: "Guardar regla" }));
      await page.getByText("Regla guardada").waitFor();
      const r = (await api("/api/reglas-vencimiento?soloActivas=false")).find?.(x => x.nombre === nombreRegla) ?? ((await api("/api/reglas-vencimiento?soloActivas=false")).items ?? []).find(x => x.nombre === nombreRegla);
      assert.equal(r.horaSugerida, `${hora}:00`); reglaId = r.reglaVencimientoId;
      const li = page.locator("li").filter({ hasText: nombreRegla });
      await li.getByText(`Hora: ${hora}`).waitFor();
      await tocar(li.getByRole("button", { name: "Editar regla" }));
      assert.equal(await page.locator("#regla-hora").inputValue(), hora);
      await foto("reglas-02-reabierta");
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").first().waitFor({ state: "hidden" });
    });
    await check("reglas: aplicar genera la entrada con esos minutos y no toca lo generado antes", async () => {
      const ap = await api(`/api/reglas-vencimiento/${reglaId}/aplicar`, "POST", { fechaBase: "2026-12-10", origenFechaBase: "Manual", entradaAgendaOrigenId: null, casoOrigenId: null, expedienteOrigenId: null, observacionOrigenId: null, claveIdempotencia: `qa-${marca}-${tag}`, clienteIds: [], casoIds: [], expedienteIds: [], responsableIds: [] }, 201);
      assert.equal(ap.entrada.horaVencimiento, `${hora}:00`);
      // Cambiar la hora no recalcula la entrada ya generada.
      const actual = await api(`/api/reglas-vencimiento/${reglaId}`);
      const { reglaVencimientoId, tipoEntradaNombre, codigo, fechaCreacion, fechaModificacion, ...resto } = actual;
      await api(`/api/reglas-vencimiento/${reglaId}`, "PUT", { ...resto, horaSugerida: "17:10:00" });
      const entrada = await api(`/api/agenda/${ap.entrada.entradaAgendaId}`);
      assert.equal(entrada.horaVencimiento, `${hora}:00`);
    });
    await check("reglas: la regla heredada con segundos no cambia al editar otro dato", async () => {
      await page.goto(`${front}/agenda/configuracion`);
      const li = page.locator("li").filter({ hasText: "QA regla heredada con segundos" });
      await li.getByText("Hora: 09:15").waitFor();
      await tocar(li.getByRole("button", { name: "Editar regla" }));
      assert.equal(await page.locator("#regla-hora").inputValue(), "09:15");
      await page.locator("#regla-descripcion").fill(`Editada ${tag}`);
      await tocar(page.getByRole("button", { name: "Guardar regla" }));
      await page.getByText("Regla guardada").waitFor();
      assert.equal((await api(`/api/reglas-vencimiento/${reglaAnterior.reglaId}`)).horaSugerida, "09:15:30");
      assert.equal((await api(`/api/agenda/${reglaAnterior.entradaId}`)).horaVencimiento, reglaAnterior.horaEntrada);
    });

    // ---------- 4. Feriados con ArgentinaDatos ----------
    const contarDias = async () => { const dias = (await api("/api/dias-inhabiles?anio=2026&pageSize=100&soloActivos=false")).items; return { dias, fechas: new Set(dias.map(x => x.fecha)) }; };
    const antes = await contarDias();
    const importar = page.getByRole("dialog", { name: "Importar feriados nacionales" });
    await check("feriados: vista previa con la fuente real, sin «fuente oficial» ni fecha de publicación inexistente", async () => {
      await page.goto(`${front}/agenda/configuracion`);
      await tocar(page.getByRole("button", { name: "Importar feriados nacionales" }));
      await importar.waitFor();
      const intro = await importar.innerText();
      assert.ok(!/oficial|Ministerio/i.test(intro), intro);
      const consulta = page.waitForResponse(r => r.url().includes("/importacion-nacional/2026/vista-previa"));
      await tocar(importar.getByRole("button", { name: "2026", exact: true }));
      const vista = await (await consulta).json();
      assert.equal(vista.fuente.codigo, "argentinadatos.com");
      assert.equal(vista.fechaPublicacionFuente, null);
      await importar.getByText("Feriados nacionales 2026").waitFor();
      const enlace = importar.getByRole("link", { name: new RegExp(vista.fuente.nombre.replace(/[()]/g, ".")) }).first();
      assert.equal(await enlace.getAttribute("href"), new URL(vista.fuente.url).href);
      const texto = await importar.innerText();
      assert.ok(!/fuente oficial/i.test(texto), "sin fuente oficial");
      assert.ok(!texto.includes("Publicado:"), "omite la publicación que el proveedor no informa");
      if (!movil) assert.ok(texto.includes("Este año se importó antes con"), "avisa el proveedor anterior");
      else assert.ok(!texto.includes("Este año se importó antes con"), "sin aviso si la última fue con el mismo proveedor");
      for (const t of ["Nuevos", "Ya cargados", "Conflictos"]) assert.ok(texto.includes(t), t);
      await foto("feriados-01-vista-previa");
      await fs.writeFile(`${out}/${tag}-vista-previa.json`, JSON.stringify(vista, null, 1));
    });
    await check("feriados: confirmar sobre el año ya cargado no duplica y conserva los ajustes manuales", async () => {
      const boton = importar.getByRole("button", { name: /^Importar \d+ d[ií]as?$|^Confirmar sin cambios$/ });
      const conf = page.waitForResponse(r => r.url().endsWith("/importacion-nacional/2026") && r.request().method() === "POST");
      await tocar(boton);
      const res = await (await conf).json();
      assert.equal(res.fuente.codigo, "argentinadatos.com");
      await importar.getByRole("status").first().waitFor();
      const texto = await importar.innerText();
      assert.ok(!/fuente oficial/i.test(texto));
      await foto("feriados-02-resultado");
      await tocar(importar.getByRole("button", { name: "Listo" }));
      const despues = await contarDias();
      assert.equal(despues.dias.length, despues.fechas.size, "una fila por fecha");
      for (const f of antes.fechas) assert.ok(despues.fechas.has(f), `conserva ${f}`);
      const mayo = despues.dias.find(x => x.diaInhabilId === anterior.mayo.id);
      assert.equal(mayo.descripcion, anterior.mayo.descripcion, "ajuste manual intacto");
      assert.equal(mayo.fuente, "argentina.gob.ar", "procedencia histórica");
      const julio = despues.dias.find(x => x.diaInhabilId === anterior.julioDesactivado);
      assert.equal(julio.activo, false, "desactivado a mano sigue inactivo");
      await fs.writeFile(`${out}/${tag}-resultado-importacion.json`, JSON.stringify(res, null, 1));
    });
    await check("feriados: repetir la importación no agrega ni cambia nada", async () => {
      const previa = await contarDias();
      await tocar(page.getByRole("button", { name: "Importar feriados nacionales" }));
      await importar.waitFor();
      const consulta = page.waitForResponse(r => r.url().includes("/importacion-nacional/2026/vista-previa"));
      await tocar(importar.getByRole("button", { name: "2026", exact: true }));
      const vista = await (await consulta).json();
      assert.equal(vista.resumen.nuevos, 0); assert.equal(vista.resumen.actualizables, 0);
      await tocar(importar.getByRole("button", { name: "Confirmar sin cambios" }));
      await importar.getByText(/sincronizados sin cambios|ya estaba aplicada/).waitFor(); await foto("feriados-02b-repetida");
      await tocar(importar.getByRole("button", { name: "Listo" }));
      const despues = await contarDias();
      assert.equal(despues.dias.length, previa.dias.length);
      assert.deepEqual(despues.dias.map(x => `${x.diaInhabilId}|${x.fecha}|${x.descripcion}|${x.activo}`).sort(), previa.dias.map(x => `${x.diaInhabilId}|${x.fecha}|${x.descripcion}|${x.activo}`).sort());
    });
    await check("feriados: listado y cobertura muestran la fuente de cada día y el historial", async () => {
      await page.reload();
      const panel = page.locator('section[aria-label="Días inhábiles"]');
      await panel.getByText("Historial de importaciones").waitFor();
      const texto = await panel.innerText();
      assert.ok(!/fuente oficial/i.test(texto), "sin fuente oficial en el panel");
      assert.ok(texto.includes("Ministerio del Interior (argentina.gob.ar)"), "días anteriores conservan su fuente");
      await tocar(panel.getByText("Historial de importaciones"));
      const hist = await panel.locator("details").filter({ hasText: "Historial de importaciones" }).innerText();
      assert.ok(/ArgentinaDatos/i.test(hist) && /argentina\.gob\.ar/.test(hist), hist);
      await foto("feriados-03-panel");
    });
    assert.deepEqual(errores, [], `errores de página: ${errores.join(" | ")}`);
    await ctx.close();
  }
} finally {
  await browser.close();
  await fs.writeFile(`${out}/resultados.json`, JSON.stringify(resultados, null, 1));
}
console.log(`${resultados.length} verificaciones OK`);
