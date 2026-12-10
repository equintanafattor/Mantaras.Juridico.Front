// QA de feat/cliente-desde-administrativo contra la API real en una base aislada (crea datos).
// Uso: QA_PLAYWRIGHT=<ruta a playwright o playwright-core> QA_LOGIN_FILE=<json con email y password, fuera del repo>
//      CHROMIUM_PATH=<chrome.exe> node e2e.mjs <carpeta-de-salida>
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)(process.env.QA_PLAYWRIGHT ?? "playwright");
const out = process.argv[2];
await fs.mkdir(`${out}/capturas`, { recursive: true });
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
const dniUnico = () => String(Date.now() * 1000 + Math.floor(Math.random() * 1000)).slice(-8);
const resultados = [], datos = {};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const movil of [false, true]) {
    const etiqueta = movil ? "Celular" : "Escritorio", tag = movil ? "movil" : "escritorio";
    const sello = `QACA${Date.now().toString(36).toUpperCase()}`;
    // Cliente existente que se agrega antes de crear el nuevo (participante adicional).
    const existente = await api("/api/clientes", "POST", { nombre: "Existente", apellido: sello, dni: dniUnico() }, 201);
    const d = (datos[tag] = { sello, existente: existente.clienteId });

    const ctx = await browser.newContext({ viewport: movil ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: movil, hasTouch: movil, deviceScaleFactor: 1, locale: "es-AR" });
    await ctx.addInitScript((s) => sessionStorage.setItem("mantaras.auth.session", s), JSON.stringify(session));
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    const errores = [];
    page.on("pageerror", (e) => errores.push(String(e)));
    const mutaciones = [];
    page.on("request", (r) => { const u = new URL(r.url()); if (u.origin === apiUrl && !["GET", "OPTIONS"].includes(r.method())) mutaciones.push(`${r.method()} ${u.pathname}`); });
    const creados = [];
    page.on("response", async (r) => { const u = new URL(r.url()); if (u.origin === apiUrl && r.request().method() === "POST" && u.pathname === "/api/clientes" && r.status() === 201) creados.push(await r.json()); });
    const contar = (m) => mutaciones.filter((x) => x === m).length;

    const foto = async (n) => { await page.waitForTimeout(350); await page.screenshot({ path: `${out}/capturas/${tag}-${n}.png` }); };
    const check = async (nombre, fn) => {
      try { await fn(); resultados.push({ nombre: `${etiqueta} · ${nombre}`, ok: true }); console.log(`OK ${etiqueta} · ${nombre}`); }
      catch (e) { resultados.push({ nombre: `${etiqueta} · ${nombre}`, ok: false, error: String(e.message ?? e) }); console.log(`FALLA ${etiqueta} · ${nombre}: ${e.message}`); await foto(`falla-${resultados.length}`); }
    };
    const tocar = (loc) => (movil ? loc.tap() : loc.click());
    const sinDesborde = async (sel) => {
      const m = await page.evaluate((s) => {
        const doc = { scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth };
        const els = s ? [...document.querySelectorAll(s)].map((e) => ({ scroll: e.scrollWidth, client: e.clientWidth })) : [];
        return { doc, els };
      }, sel);
      assert.ok(m.doc.scroll <= m.doc.client, `desborde del documento ${JSON.stringify(m.doc)}`);
      for (const e of m.els) assert.ok(e.scroll <= e.client + 1, `desborde del diálogo ${JSON.stringify(e)}`);
    };
    const dlgCaso = () => page.getByRole("dialog", { name: "Nuevo expediente administrativo" });
    const dlgCliente = () => page.getByRole("dialog", { name: "Nuevo cliente" });
    const confirmacion = () => page.getByRole("alertdialog");
    const valoresCaso = async () => ({
      titulo: await page.locator("#caso-titulo").inputValue(),
      anses: await page.locator("#caso-anses").inputValue(),
      beneficio: await page.locator("#caso-numero-beneficio").inputValue(),
      busqueda: await page.locator("#buscar-cliente").inputValue(),
    });
    const participantes = () => dlgCaso().locator('article[id^="participante-caso-"]');
    const llenarCliente = async (campos) => { for (const [k, v] of Object.entries(campos)) await page.locator(`#nuevo-cliente-${k}`).fill(v); };

    const crearBtn = dlgCaso().getByRole("button", { name: "Crear cliente" });
    const guardarCaso = () => dlgCaso().getByRole("button", { name: "Guardar expediente administrativo" });
    const participacion = (id) => dlgCaso().locator(`#participacion-${id}`);
    const roles = async () => {
      const r = {};
      for (const a of await participantes().all()) {
        const id = Number((await a.getAttribute("id")).split("-").pop());
        r[id] = [await participacion(id).inputValue(), (await a.getByText("Principal", { exact: true }).count()) === 1];
      }
      return r;
    };
    const foco = () => page.evaluate(() => ({ id: document.activeElement?.id ?? "", texto: document.activeElement?.textContent?.trim() ?? "" }));
    const crearCliente = async (campos) => {
      await tocar(crearBtn);
      await dlgCliente().waitFor();
      await llenarCliente(campos);
      await tocar(dlgCliente().getByRole("button", { name: "Guardar cliente" }));
      await dlgCliente().waitFor({ state: "detached" });
      await page.waitForTimeout(250);
      return creados.at(-1).clienteId;
    };
    const casoApi = async (casoId) => {
      const det = await api(`/api/casos/${casoId}`);
      return { det, clientes: Object.fromEntries(det.clientes.map((c) => [c.clienteId, [c.tipoParticipacion, c.esPrincipal]])) };
    };

    // ── 1. Alta desde Expedientes administrativos, sin principal previo ──
    await page.goto(`${front}/casos`);
    await tocar(page.getByRole("button", { name: "Nuevo expediente administrativo" }));
    await dlgCaso().waitFor();
    const datosCaso = { titulo: `${sello} Reajuste`, anses: "024-00012345/0", beneficio: "00-0-1234567-0" };
    await page.locator("#caso-titulo").fill(datosCaso.titulo);
    await page.locator("#caso-anses").fill(datosCaso.anses);
    await page.locator("#caso-numero-beneficio").fill(datosCaso.beneficio);
    // Búsqueda que no coincide con el cliente que se va a crear.
    const busquedaPrevia = `sin-coincidencia-${sello}`;
    await page.locator("#buscar-cliente").fill(busquedaPrevia);
    await dlgCaso().getByText("No se encontraron clientes activos para esa búsqueda.").waitFor();

    await check("«Crear cliente» aparece junto al buscador del nuevo administrativo", async () => {
      assert.equal(await crearBtn.count(), 1);
      if (movil) assert.ok((await crearBtn.boundingBox()).height >= 40, "alto táctil");
      await sinDesborde('[data-slot="dialog-content"]');
    });
    await foto("01-administrativo-con-datos");

    await tocar(crearBtn);
    await dlgCliente().waitFor();
    await check("abre el alta de cliente existente, con la aclaración y el foco dentro", async () => {
      await dlgCliente().getByText("Si después cancelás el administrativo, el cliente igual queda registrado.", { exact: false }).waitFor();
      assert.equal(await dlgCliente().locator("#nuevo-cliente-nombre").count(), 1);
      assert.equal(await dlgCliente().getByRole("button", { name: "Guardar cliente" }).isDisabled(), true, "sin nombre y apellido no se guarda");
      const dentro = await page.evaluate(() => document.activeElement?.closest('[role="dialog"]')?.textContent.includes("Nuevo cliente") === true);
      assert.ok(dentro, "foco dentro del alta de cliente");
      assert.equal(await dlgCaso().count(), 1, "el administrativo sigue abierto debajo");
      await sinDesborde('[data-slot="dialog-content"]');
    });
    await foto("02-alta-cliente-anidada");

    await check("Cancelar (vacío) vuelve al administrativo sin perder datos", async () => {
      await tocar(dlgCliente().getByRole("button", { name: "Cancelar" }));
      await dlgCliente().waitFor({ state: "detached" });
      assert.deepEqual(await valoresCaso(), { ...datosCaso, busqueda: busquedaPrevia });
      assert.equal(await participantes().count(), 0);
      await page.waitForTimeout(200);
      assert.equal((await foco()).texto, "Crear cliente", "el foco vuelve a «Crear cliente»");
    });

    await check("Escape con datos pide confirmar el descarte y cierra sólo el alta de cliente", async () => {
      await tocar(crearBtn);
      await dlgCliente().waitFor();
      await llenarCliente({ nombre: "Descartable" });
      await page.keyboard.press("Escape");
      await confirmacion().waitFor();
      await foto("03-confirmar-descarte");
      await tocar(confirmacion().getByRole("button", { name: "Seguir editando" }));
      await confirmacion().waitFor({ state: "detached" });
      assert.equal(await page.locator("#nuevo-cliente-nombre").inputValue(), "Descartable");
      await page.keyboard.press("Escape");
      await confirmacion().waitFor();
      await tocar(confirmacion().getByRole("button", { name: "Descartar cambios" }));
      await dlgCliente().waitFor({ state: "detached" });
      assert.equal(await dlgCaso().count(), 1, "el administrativo no se cerró");
      assert.deepEqual(await valoresCaso(), { ...datosCaso, busqueda: busquedaPrevia });
    });

    await check("Escape sin datos cierra sólo el alta de cliente", async () => {
      await tocar(crearBtn);
      await dlgCliente().waitFor();
      await page.keyboard.press("Escape");
      await dlgCliente().waitFor({ state: "detached" });
      await page.waitForTimeout(300);
      assert.equal(await dlgCaso().count(), 1);
      assert.deepEqual(await valoresCaso(), { ...datosCaso, busqueda: busquedaPrevia });
    });

    const nombreNuevo = { nombre: "Nueva", apellido: `Persona ${sello}` };
    await check("DNI duplicado: el alta se rechaza, queda abierta con sus datos y el error visible", async () => {
      await tocar(crearBtn);
      await dlgCliente().waitFor();
      const dniExistente = (await api(`/api/clientes/${d.existente}`)).dni;
      await llenarCliente({ ...nombreNuevo, dni: dniExistente, email: "nueva@example.test" });
      await tocar(dlgCliente().getByRole("button", { name: "Guardar cliente" }));
      await dlgCliente().getByRole("alert").getByText("Ya existe un cliente con el DNI informado.").waitFor();
      assert.equal(await page.locator("#nuevo-cliente-dni").inputValue(), dniExistente);
      assert.equal(await page.locator("#nuevo-cliente-email").inputValue(), "nueva@example.test");
      assert.equal(contar("POST /api/casos"), 0);
      await foto("04-dni-duplicado");
    });

    await check("email inválido: la validación existente del formulario impide el envío", async () => {
      const antes = contar("POST /api/clientes");
      await llenarCliente({ dni: dniUnico(), email: "no-es-email" });
      await tocar(dlgCliente().getByRole("button", { name: "Guardar cliente" }));
      await page.waitForTimeout(500);
      assert.equal(await page.locator("#nuevo-cliente-email").evaluate((e) => e.matches(":invalid")), true);
      assert.equal(contar("POST /api/clientes"), antes, "no se envía");
      assert.equal(await dlgCliente().count(), 1);
      assert.equal(await page.locator("#nuevo-cliente-nombre").inputValue(), nombreNuevo.nombre);
    });

    await check("doble clic al guardar: una sola solicitud de alta y no se guarda el administrativo", async () => {
      const antes = contar("POST /api/clientes");
      d.dniNuevo = dniUnico();
      await llenarCliente({ dni: d.dniNuevo, email: "nueva@example.test" });
      // Demora la respuesta real para ampliar la ventana de «Guardando...».
      await page.route(`${apiUrl}/api/clientes`, async (route) => { if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 900)); await route.continue(); });
      const guardar = dlgCliente().getByRole("button", { name: "Guardar cliente" });
      if (movil) {
        // Dos toques seguidos sobre el mismo punto, sin esperar a que cambie el botón.
        const b = await guardar.boundingBox();
        const x = b.x + b.width / 2, y = b.y + b.height / 2;
        await Promise.all([page.touchscreen.tap(x, y), page.touchscreen.tap(x, y)]);
      } else await guardar.dblclick();
      await dlgCliente().getByRole("button", { name: "Guardando..." }).waitFor();
      await page.keyboard.press("Escape"); // no debe cerrar mientras guarda
      assert.equal(await dlgCliente().count(), 1, "no se cierra durante el guardado");
      await foto("05-guardando");
      await dlgCliente().waitFor({ state: "detached" });
      await page.unroute(`${apiUrl}/api/clientes`);
      assert.equal(contar("POST /api/clientes") - antes, 1, `POST /api/clientes: ${contar("POST /api/clientes") - antes}`);
      d.nuevo = creados.at(-1).clienteId;
      assert.ok(Number.isInteger(d.nuevo) && d.nuevo > 0);
      assert.equal(contar("POST /api/casos"), 0, "crear el cliente no guarda el administrativo");
    });

    await check("1 · sin principal previo: el nuevo queda principal y Titular, visible pese a la búsqueda previa", async () => {
      assert.deepEqual(await roles(), { [d.nuevo]: ["Titular", true] });
      assert.deepEqual(await valoresCaso(), { ...datosCaso, busqueda: busquedaPrevia });
      const tarjeta = dlgCaso().locator(`#participante-caso-${d.nuevo}`);
      await tarjeta.getByText(`Persona ${sello}, Nueva`, { exact: false }).waitFor();
      assert.match(await tarjeta.textContent(), new RegExp(`DNI ${d.dniNuevo}`));
      await dlgCaso().getByRole("status").getByText("quedó como cliente principal", { exact: false }).waitFor();
      assert.equal((await foco()).texto, "Crear cliente", "el foco vuelve a «Crear cliente»");
      assert.equal(await guardarCaso().isDisabled(), false);
      await sinDesborde('[data-slot="dialog-content"]');
    });
    await foto("06-sin-principal-previo");

    // Participante adicional elegido desde el buscador, con un rol propio.
    await page.locator("#buscar-cliente").fill(sello);
    const resultado = dlgCaso().locator("div.rounded-lg.border.p-3").filter({ hasText: `${sello}, Existente` });
    await resultado.waitFor();
    await tocar(resultado.getByRole("button", { name: "Agregar" }));
    await participacion(d.existente).waitFor();
    await participacion(d.existente).selectOption("Heredero");
    await page.locator("#buscar-cliente").fill(busquedaPrevia);

    await check("2 · con principal: lo conserva, agrega al nuevo sin rol y exige elegirlo", async () => {
      d.segundo = await crearCliente({ nombre: "Segunda", apellido: `Persona ${sello}`, dni: dniUnico() });
      assert.deepEqual(await roles(), { [d.nuevo]: ["Titular", true], [d.existente]: ["Heredero", false], [d.segundo]: ["", false] });
      const sel = participacion(d.segundo);
      assert.equal(await sel.getAttribute("aria-invalid"), "true");
      await dlgCaso().getByText("Elegí la participación para poder guardar.").waitFor();
      assert.equal(await guardarCaso().isDisabled(), true, "no se puede guardar sin elegir la participación");
      assert.equal((await foco()).id, `participacion-${d.segundo}`, "el foco va al selector a completar");
      await dlgCaso().getByRole("status").getByText("Elegí su participación", { exact: false }).waitFor();
      const opciones = await sel.locator("option").allTextContents();
      assert.deepEqual(opciones, ["Elegí la participación", "Titular", "Cónyuge", "Continuador", "Heredero", "Otro"]);
      assert.deepEqual(await valoresCaso(), { ...datosCaso, busqueda: busquedaPrevia });
      await sinDesborde('[data-slot="dialog-content"]');
      await foto("07-con-principal-elegir-rol");
      await sel.selectOption("Conyuge");
      assert.equal(await guardarCaso().isDisabled(), false);
      assert.equal(await dlgCaso().getByText("Elegí la participación para poder guardar.").count(), 0);
      assert.equal(await sel.locator("option", { hasText: "Elegí la participación" }).count(), 0, "la opción vacía desaparece");
    });

    await check("4 · cambio explícito del principal al nuevo cliente, conservando los roles", async () => {
      await tocar(dlgCaso().locator(`#participante-caso-${d.segundo}`).getByRole("button", { name: "Marcar principal" }));
      assert.deepEqual(await roles(), { [d.nuevo]: ["Titular", false], [d.existente]: ["Heredero", false], [d.segundo]: ["Conyuge", true] });
      await foto("08-principal-explicito");
    });

    await check("5 · guardado y consulta: el administrativo tiene las asociaciones elegidas", async () => {
      await tocar(guardarCaso());
      await dlgCaso().waitFor({ state: "detached" });
      assert.equal(contar("POST /api/casos"), 1);
      const lista = await api(`/api/casos?page=1&pageSize=10&busqueda=${encodeURIComponent(sello)}&soloActivos=true`);
      const caso = lista.items.find((c) => c.titulo === datosCaso.titulo);
      assert.ok(caso, "caso creado");
      d.caso1 = caso.casoId;
      const { det, clientes } = await casoApi(caso.casoId);
      assert.equal(det.numeroExpedienteAnses, datosCaso.anses);
      assert.equal(det.numeroBeneficio, datosCaso.beneficio);
      assert.deepEqual(clientes, { [d.nuevo]: ["Titular", false], [d.existente]: ["Heredero", false], [d.segundo]: ["Conyuge", true] });
      // La pantalla de detalle muestra al principal elegido.
      await page.goto(`${front}/casos/${caso.casoId}`);
      await page.getByText(`Persona ${sello}, Segunda`, { exact: false }).first().waitFor();
    });

    // ── Cliente creado y administrativo cancelado ──
    await page.goto(`${front}/casos`);
    await check("cliente creado y administrativo cancelado: el cliente permanece y no se crea el caso", async () => {
      const casosAntes = contar("POST /api/casos");
      await tocar(page.getByRole("button", { name: "Nuevo expediente administrativo" }));
      await dlgCaso().waitFor();
      assert.equal(await page.locator("#caso-titulo").inputValue(), "", "el formulario arranca limpio");
      await page.locator("#caso-titulo").fill(`${sello} Cancelado`);
      d.queda = await crearCliente({ nombre: "Queda", apellido: `Creado ${sello}`, dni: dniUnico() });
      await tocar(dlgCaso().getByRole("button", { name: "Cancelar" }));
      await dlgCaso().waitFor({ state: "detached" });
      assert.equal(contar("POST /api/casos"), casosAntes);
      const c = await api(`/api/clientes/${d.queda}`);
      assert.equal(c.activo, true);
      assert.equal(c.casos.length, 0);
      // Disponible para un nuevo administrativo.
      await tocar(page.getByRole("button", { name: "Nuevo expediente administrativo" }));
      await dlgCaso().waitFor();
      await page.locator("#buscar-cliente").fill(`Creado ${sello}`);
      await dlgCaso().getByText(`Creado ${sello}, Queda`, { exact: false }).waitFor();
      await tocar(dlgCaso().getByRole("button", { name: "Cancelar" }));
      await dlgCaso().waitFor({ state: "detached" });
    });

    // ── 3. Desde la ficha del cliente (cliente precargado) ──
    await check("3 · desde la ficha: el precargado sigue principal; el nuevo exige rol y se guarda", async () => {
      await page.goto(`${front}/clientes/${d.existente}`);
      await tocar(page.getByRole("button", { name: "Nuevo expediente", exact: true }));
      await dlgCaso().waitFor();
      const promesa = () => dlgCaso().getByText("quedará asociado como titular y cliente principal", { exact: false });
      await promesa().waitFor();
      assert.deepEqual(await roles(), { [d.existente]: ["Titular", true] });
      await page.locator("#caso-titulo").fill(`${sello} Desde ficha`);
      d.desdeFicha = await crearCliente({ nombre: "Desde", apellido: `Ficha ${sello}`, cuil: `27-${dniUnico()}-4` });
      assert.deepEqual(await roles(), { [d.existente]: ["Titular", true], [d.desdeFicha]: ["", false] });
      assert.equal(await promesa().count(), 1, "la descripción sigue siendo cierta");
      assert.equal(await guardarCaso().isDisabled(), true);
      assert.equal((await foco()).id, `participacion-${d.desdeFicha}`);
      assert.equal(await page.locator("#caso-titulo").inputValue(), `${sello} Desde ficha`);
      await foto("09-desde-ficha");
      // Una elección explícita de «Titular» es válida aunque ya haya un titular.
      await participacion(d.desdeFicha).selectOption("Titular");
      await tocar(guardarCaso());
      await dlgCaso().waitFor({ state: "detached" });
      const c = await api(`/api/clientes/${d.desdeFicha}`);
      const caso = c.casos.find((x) => x.titulo === `${sello} Desde ficha`);
      assert.ok(caso && !caso.esPrincipal, "vinculado como participante no principal");
      const { clientes } = await casoApi(caso.casoId);
      assert.deepEqual(clientes, { [d.existente]: ["Titular", true], [d.desdeFicha]: ["Titular", false] });
      await sinDesborde();
    });

    // ── Regresión del alta habitual de clientes ──
    await check("regresión: el alta habitual de clientes funciona y no muestra la aclaración", async () => {
      await page.goto(`${front}/clientes`);
      await tocar(page.getByRole("button", { name: "Nuevo cliente" }));
      await dlgCliente().waitFor();
      assert.equal(await dlgCliente().locator('[data-slot="aviso-nuevo-cliente"]').count(), 0);
      // Sin cambios: Cancelar con datos cierra sin confirmación, como antes.
      await llenarCliente({ nombre: "Borrador" });
      await tocar(dlgCliente().getByRole("button", { name: "Cancelar" }));
      await dlgCliente().waitFor({ state: "detached" });
      assert.equal(await confirmacion().count(), 0);
      await tocar(page.getByRole("button", { name: "Nuevo cliente" }));
      await dlgCliente().waitFor();
      assert.equal(await page.locator("#nuevo-cliente-nombre").inputValue(), "", "el formulario arranca limpio");
      const antes = contar("POST /api/clientes");
      await llenarCliente({ nombre: "Habitual", apellido: `Alta ${sello}`, dni: dniUnico() });
      await tocar(dlgCliente().getByRole("button", { name: "Guardar cliente" }));
      await dlgCliente().waitFor({ state: "detached" });
      assert.equal(contar("POST /api/clientes") - antes, 1);
      await page.getByPlaceholder("Nombre, apellido, DNI o CUIL...").fill(`Alta ${sello}`);
      await page.getByText(`Alta ${sello}, Habitual`, { exact: false }).locator("visible=true").first().waitFor();
      // Se mide con el listado ya filtrado: sin filtrar, un nombre largo desborda las tarjetas
      // de celular (defecto preexistente de ClientesScreen, ver el informe).
      await page.getByText("1 cliente · Página 1 de 1").waitFor();
      await sinDesborde();
    });
    await foto("10-alta-habitual");

    await check("sin errores de página", async () => assert.deepEqual(errores, []));
    d.mutaciones = mutaciones;
    await ctx.close();
  }
} finally {
  await browser.close();
}
await fs.writeFile(`${out}/resultados.json`, JSON.stringify({ fecha: new Date().toISOString(), total: resultados.length, ok: resultados.filter((r) => r.ok).length, resultados }, null, 2));
await fs.writeFile(`${out}/datos.json`, JSON.stringify(datos, null, 2));
const fallas = resultados.filter((r) => !r.ok).length;
console.log(`\n${resultados.length - fallas} de ${resultados.length} verificaciones`);
process.exit(fallas ? 1 : 0);
