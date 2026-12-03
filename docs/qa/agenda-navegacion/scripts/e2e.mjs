// QA de feat/agenda-navegacion contra la API real en una base aislada sembrada con preparar.mjs.
// Uso: QA_PLAYWRIGHT=... QA_LOGIN_FILE=... CHROMIUM_PATH=... node e2e.mjs <salida>
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)(process.env.QA_PLAYWRIGHT);
const out = process.argv[2]; await fs.mkdir(out, { recursive: true });
const apiUrl = "http://localhost:5099", front = "http://localhost:3000";
const login = JSON.parse(await fs.readFile(process.env.QA_LOGIN_FILE, "utf8"));
const auth = await fetch(apiUrl + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(login) });
assert.equal(auth.status, 200);
const session = await auth.json();
const resultados = [];
const MES_ACTUAL = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
const nombreMes = mes => { const [a, m] = mes.split("-").map(Number); return new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(a, m - 1, 1))); };
const sumarMes = (mes, n) => { const [a, m] = mes.split("-").map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const movil of [false, true]) {
    const etiqueta = movil ? "Celular" : "Escritorio", tag = movil ? "movil" : "escritorio";
    const ctx = await browser.newContext({ viewport: movil ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: movil, hasTouch: movil, deviceScaleFactor: 1, locale: "es-AR" });
    await ctx.addInitScript(d => sessionStorage.setItem("mantaras.auth.session", d), JSON.stringify(session));
    const page = await ctx.newPage(); page.setDefaultTimeout(20000);
    const errores = []; page.on("pageerror", e => errores.push(String(e)));
    const pedidos = []; page.on("request", r => { const u = new URL(r.url()); if (u.origin === apiUrl && u.pathname === "/api/agenda") pedidos.push(Object.fromEntries(u.searchParams)); });
    const detalle = {};
    const check = async (nombre, fn) => { const r = await fn(); if (r !== undefined) detalle[nombre] = r; resultados.push({ nombre: `${etiqueta} · ${nombre}`, ok: true }); console.log(`OK ${etiqueta} · ${nombre}`); };
    const foto = n => page.screenshot({ path: `${out}/${tag}-${n}.png`, fullPage: false });
    const tocar = loc => movil ? loc.tap() : loc.click();
    const anterior = page.getByRole("button", { name: "Mes anterior" }), siguiente = page.getByRole("button", { name: "Mes siguiente" });
    const hoy = page.getByRole("button", { name: "Hoy", exact: true }), selector = page.locator("#agenda-periodo");
    const titulo = page.locator("#agenda-mes-titulo");
    // Posición de layout (offset*), que no incluye transformaciones: el botón tocado baja 1 px como
    // respuesta visual (active:translate-y-px) y eso no es un desplazamiento del control.
    const cajas = () => page.evaluate(() => {
      const caja = el => { let x = 0, y = 0; for (let e = el; e; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } return { x, y, w: el.offsetWidth, h: el.offsetHeight }; };
      const grupo = document.querySelector('[aria-label="Elegir mes"]');
      return { anterior: caja(grupo.querySelector('[aria-label="Mes anterior"]')), selector: caja(document.querySelector("#agenda-periodo")), siguiente: caja(grupo.querySelector('[aria-label="Mes siguiente"]')), hoy: caja([...grupo.querySelectorAll("button")].find(b => b.textContent.trim() === "Hoy")) };
    });
    const sinDesborde = async () => { const d = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth })); assert.ok(d.scroll <= d.client, `desborde horizontal ${JSON.stringify(d)}`); return d; };
    const esperarMes = async mes => { await titulo.filter({ hasText: new RegExp(`^${nombreMes(mes)}$`, "i") }).waitFor(); assert.equal(await selector.inputValue(), mes); };

    await page.goto(`${front}/agenda`);
    await tocar(page.getByRole("button", { name: "Calendario", exact: true }));
    await esperarMes(MES_ACTUAL);
    await page.getByLabel("Cargando calendario").waitFor({ state: "detached" });
    let base;
    await check("controles del mes debajo del encabezado y los filtros, justo encima del calendario", async () => {
      const y = async loc => (await loc.boundingBox()).y;
      const h1 = await y(page.getByRole("heading", { level: 1, name: "Agenda" })), filtros = await y(page.getByRole("form", { name: "Filtros de Agenda" }));
      const nav = await y(page.getByRole("group", { name: "Elegir mes" })), cal = await y(page.getByRole("region", { name: "Calendario mensual" }));
      assert.ok(h1 < filtros && filtros < nav && nav < cal, JSON.stringify({ h1, filtros, nav, cal }));
      assert.equal(await page.getByRole("group", { name: "Vista de Agenda" }).locator("#agenda-periodo").count(), 0);
      return { h1, filtros, nav, calendario: cal };
    });
    await check("«Hoy» siempre visible, separado de las flechas y deshabilitado en el mes actual", async () => {
      base = await cajas();
      assert.equal(await hoy.isDisabled(), true);
      const separacion = base.hoy.x - (base.siguiente.x + base.siguiente.w);
      assert.ok(separacion >= 16, `separación ${separacion}`);
      return { cajas: base, separacionPx: separacion };
    });
    await foto("calendario-mes-actual");
    await check("avanzar 14 meses (cambia de año) sin que se muevan los controles, ni durante la carga", async () => {
      let mes = MES_ACTUAL; const medidas = [];
      for (let i = 0; i < 14; i++) {
        await tocar(siguiente); mes = sumarMes(mes, 1);
        const durante = await cajas();                    // inmediatamente, con la consulta en curso
        await esperarMes(mes);
        await page.getByLabel("Cargando calendario").waitFor({ state: "detached" });
        const despues = await cajas();
        for (const c of [durante, despues]) for (const k of ["anterior", "selector", "siguiente", "hoy"]) assert.deepEqual(c[k], base[k], `${mes} ${k}`);
        medidas.push(mes);
      }
      assert.equal(await hoy.isDisabled(), false);
      return { recorrido: medidas };
    });
    await foto("calendario-avanzado");
    await check("volver al mes actual con «Hoy»", async () => {
      await tocar(hoy); await esperarMes(MES_ACTUAL);
      assert.equal(await hoy.isDisabled(), true);
      assert.deepEqual(await cajas(), base);
    });
    await check("retroceder y elegir mes con el selector sin mover los controles", async () => {
      for (let i = 0; i < 3; i++) { await tocar(anterior); await esperarMes(sumarMes(MES_ACTUAL, -(i + 1))); assert.deepEqual(await cajas(), base); }
      for (const mes of ["2025-06", "2024-11", "2028-02"]) { await selector.fill(mes); await esperarMes(mes); await page.getByLabel("Cargando calendario").waitFor({ state: "detached" }); assert.deepEqual(await cajas(), base); }
    });
    await check("el calendario de febrero de 2028 muestra su entrada", async () => { await page.getByText("QA 2028 febrero renovar poder").locator("visible=true").first().waitFor(); });
    await check("sin desborde horizontal en Calendario", sinDesborde);

    // Mes que se debe conservar al volver de «Todas».
    await selector.fill("2027-01"); await esperarMes("2027-01"); await page.getByLabel("Cargando calendario").waitFor({ state: "detached" });
    const desdePedidos = pedidos.length;
    await tocar(page.getByRole("button", { name: "Todas", exact: true }));
    const listado = page.locator('section[aria-labelledby="agenda-todas-titulo"]');
    const items = listado.locator(".divide-y > *");
    const estado = page.getByRole("status").filter({ hasText: /resultado/ });
    await check("Todas oculta los controles del mes", async () => {
      await listado.waitFor();
      assert.equal(await selector.count(), 0); assert.equal(await siguiente.count(), 0); assert.equal(await hoy.count(), 0);
    });
    await check("Todas pide toda la Agenda: sin rango del mes, con orden de referencia y paginación del backend", async () => {
      await estado.filter({ hasText: "26 resultados" }).waitFor();
      const p = pedidos.slice(desdePedidos).at(-1);
      assert.equal(p.desde, undefined); assert.equal(p.hasta, undefined); assert.equal(p.incluirSinFecha, undefined);
      assert.equal(p.orden, "Referencia"); assert.equal(p.page, "1"); assert.equal(p.pageSize, "20");
      assert.equal(await items.count(), 20);
      return { pedido: p };
    });
    await check("página 1: años distintos (2024, 2025, 2026) y entradas cerradas", async () => {
      for (const t of ["QA 2024 audiencia preliminar", "QA 2024 presentar alegato", "QA 2025 reunión con cliente", "QA 2026 enero llamar al perito"]) await listado.getByText(t, { exact: true }).waitFor();
      const textos = await items.allInnerTexts();
      assert.match(textos[0], /QA 2024 audiencia preliminar/);
      return { primeras: textos.slice(0, 3).map(t => t.split("\n")[0]) };
    });
    await check("sin desborde horizontal en Todas", sinDesborde);
    await foto("todas-pagina-1");
    await check("página 2: 2027, 2028 y las entradas sin fecha al final", async () => {
      await tocar(page.getByRole("button", { name: "Siguiente" }));
      await page.getByText("Página 2 de 2").waitFor();
      assert.equal(pedidos.at(-1).page, "2");
      const textos = (await items.allInnerTexts()).map(t => t.replace(/\s+/g, " "));
      assert.equal(textos.length, 6);
      for (const t of ["QA 2027 enero audiencia de conciliación", "QA 2027 marzo vencimiento de prueba", "QA 2028 febrero renovar poder", "QA sin fecha pedir documentación", "QA sin fecha archivar copias"]) assert.ok(textos.some(x => x.includes(t)), t);
      assert.ok(textos.slice(-2).every(x => x.includes("QA sin fecha")), "sin fecha al final");
      return { pagina2: textos.map(t => t.slice(0, 60)) };
    });
    await items.last().scrollIntoViewIfNeeded(); await foto("todas-pagina-2"); await page.evaluate(() => window.scrollTo(0, 0));
    await check("buscar desde la página 2 vuelve a la página 1 y encuentra entradas de varios años", async () => {
      await page.locator("#agenda-busqueda").fill("audiencia");
      await tocar(page.getByRole("button", { name: "Buscar", exact: true }));
      await estado.filter({ hasText: "4 resultados" }).waitFor();
      const p = pedidos.at(-1); assert.equal(p.page, "1"); assert.equal(p.busqueda, "audiencia"); assert.equal(p.desde, undefined);
      assert.equal(await page.getByText(/Página \d de/).count(), 0);
      return { titulos: (await items.allInnerTexts()).map(t => t.split("\n")[0]) };
    });
    await foto("todas-busqueda");
    await check("filtro de estado Completada (incluye una sin fecha)", async () => {
      await page.locator("#agenda-busqueda").fill("");
      await tocar(page.getByRole("button", { name: /Más filtros/ }));
      await page.locator("#agenda-estado").selectOption("Completada");
      await tocar(page.getByRole("button", { name: "Buscar", exact: true }));
      await estado.filter({ hasText: "7 resultados" }).waitFor();
      assert.equal(pedidos.at(-1).estado, "Completada");
      await listado.getByText("QA sin fecha archivar copias").waitFor();
    });
    await check("rango de fechas elegido por el usuario: excluye las sin fecha y titula el rango", async () => {
      await page.locator("#agenda-estado").selectOption("");
      await page.locator("#agenda-desde").fill("2026-01-01"); await page.locator("#agenda-hasta").fill("2026-12-31");
      await tocar(page.getByRole("button", { name: "Buscar", exact: true }));
      await page.getByRole("heading", { name: "Del 01/01/2026 al 31/12/2026" }).waitFor();
      await estado.filter({ hasText: "16 resultados" }).waitFor();
      const p = pedidos.at(-1); assert.equal(p.desde, "2026-01-01"); assert.equal(p.hasta, "2026-12-31"); assert.equal(p.incluirSinFecha, undefined);
    });
    await foto("todas-rango");
    await check("limpiar filtros vuelve a mostrar todo", async () => {
      await tocar(page.getByRole("button", { name: "Limpiar filtros" }));
      await estado.filter({ hasText: "26 resultados" }).waitFor();
      await page.getByRole("heading", { name: "Todas las entradas" }).waitFor();
    });
    await check("volver a Calendario conserva el mes elegido (enero de 2027)", async () => {
      await tocar(page.getByRole("button", { name: "Calendario", exact: true }));
      await esperarMes("2027-01");
      await page.getByLabel("Cargando calendario").waitFor({ state: "detached" });
      assert.deepEqual(await cajas(), base);
      await page.getByText("QA 2027 enero audiencia de conciliación").locator("visible=true").first().waitFor();
    });
    await foto("calendario-conservado");
    await check("Pendientes sin controles del mes", async () => {
      await tocar(page.getByRole("button", { name: "Pendientes", exact: true }));
      await page.getByRole("button", { name: "Pendientes", exact: true, pressed: true }).waitFor();
      assert.equal(await selector.count(), 0); assert.equal(await hoy.count(), 0);
    });
    await check("sin errores de página", async () => { assert.deepEqual(errores, []); });
    await fs.writeFile(`${out}/${tag}-detalle.json`, JSON.stringify(detalle, null, 1));
    await ctx.close();
  }
} finally {
  await browser.close();
  await fs.writeFile(`${out}/resultados.json`, JSON.stringify(resultados, null, 1));
  console.log(`${resultados.filter(r => r.ok).length} verificaciones correctas`);
}
