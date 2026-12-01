// Ejecutar solo con una API local conectada a una base aislada.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)(process.env.QA_PLAYWRIGHT ?? "playwright");
const out = process.argv[2];
const apiUrl = "http://localhost:5099";
const front = "http://localhost:3000";
const login = process.env.QA_LOGIN_FILE
  ? JSON.parse(await fs.readFile(process.env.QA_LOGIN_FILE, "utf8"))
  : { email: process.env.QA_EMAIL, password: process.env.QA_PASSWORD };
const auth = await fetch(apiUrl + "/api/auth/login", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(login),
});
assert.equal(auth.status, 200, "Login de QA");
const session = await auth.json();
const headers = { Authorization: `Bearer ${session.accessToken}`, "Content-Type": "application/json" };
const api = async (url, method = "GET", body, status = 200) => {
  const response = await fetch(apiUrl + url, { method, headers, body: JSON.stringify(body) });
  assert.equal(response.status, status, `${method} ${url}`);
  return status === 204 ? null : response.json();
};
const expediente = id => `/api/expedientes/${id}`;
const quitar = id => `${expediente(id)}/quitar-de-cobro`;
const entrada = id => `/api/agenda/${id}`;
const estado = (id, valor, status) => api(`${entrada(id)}/estado`, "PATCH", { estado: valor }, status);
const avisosAbiertos = "/api/recordatorios-agenda?estado=Vencido&soloEntradasAbiertas=true&pageSize=100";
const panel = () => api("/api/panel/resumen");
const retiroError = "No se puede reabrir este seguimiento porque el expediente fue retirado de cobro.";
const marca = Date.now().toString(36).toUpperCase();
const resultados = [];

async function verificar(nombre, fn) {
  await fn();
  resultados.push({ nombre, ok: true });
  console.log(`OK ${nombre}`);
}

const inicio = async (sello, movil) => {
  const cliente = await api("/api/clientes", "POST", {
    nombre: "Prueba", apellido: sello, dni: String(Date.now()).slice(-8),
  }, 201);
  const caso = await api("/api/casos", "POST", {
    titulo: sello, faseInterna: "Preadministrativa",
    clientes: [{ clienteId: cliente.clienteId, tipoParticipacion: "Titular", esPrincipal: true }],
  }, 201);
  const crear = async (nombre, padre) => {
    const datos = {
      casoIds: [caso.casoId], expedientePadreId: padre ?? null,
      tipoExpediente: padre ? "Incidente" : "Principal",
      caratula: `${sello} ${nombre}`, numeroExpediente: `${sello}-${nombre}`,
    };
    const judicial = await api("/api/expedientes", "POST", datos, 201);
    return { id: judicial.expedienteId, datos };
  };
  const enviar = async (judicial, fechaEnvio) => (await api(expediente(judicial.id), "PUT", {
    ...judicial.datos, envioCobro: { tipoDocumento: "Cedula", fechaEnvio },
  })).envioCobro;
  const sinEnvio = await crear("SINENVIO");
  const completado = await crear("COMPLETADO", sinEnvio.id);
  completado.envio = await enviar(completado, "2025-01-15");
  await estado(completado.envio.entradaAgendaId, "Completada");
  const inactivo = await crear("INACTIVO", sinEnvio.id);
  inactivo.envio = await enviar(inactivo, "2025-01-15");
  await estado(inactivo.envio.entradaAgendaId, "Cancelada");
  await api(expediente(inactivo.id), "DELETE", undefined, 204);
  await api(quitar(inactivo.id), "PATCH");
  for (let i = 0; i < 19; i++) {
    const judicial = await crear(`RELLENO${i}`, sinEnvio.id);
    const envio = await enviar(judicial, "2025-01-15");
    await estado(envio.entradaAgendaId, "Completada");
  }
  const abierto = await crear("ABIERTO", sinEnvio.id);
  abierto.envio = await enviar(abierto, "2025-02-03");
  const entradaId = abierto.envio.entradaAgendaId;
  const aviso = await api(`/api/recordatorios-agenda/entrada/${entradaId}`, "POST", {
    baseCalculo: "Vencimiento", minutosAnticipacion: 120,
  }, 201);

  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const context = await browser.newContext({
      viewport: movil ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: movil, hasTouch: movil, deviceScaleFactor: 1, locale: "es-AR",
    });
    await context.addInitScript(datos => sessionStorage.setItem("mantaras.auth.session", datos), JSON.stringify(session));
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const etiqueta = movil ? "Celular" : "Escritorio";
    const check = (nombre, fn) => verificar(`${etiqueta} · ${nombre}`, fn);
    const fila = id => page.locator(`[data-expediente-id="${id}"]:visible`);
    const dialog = page.getByRole("dialog");
    const quitarBoton = scope => scope.getByRole("button", { name: "Quitar de cobro", exact: true });
    const toggle = page.getByRole("checkbox", { name: "Incluir retirados" });
    const verPagina = texto => page.getByText(texto, { exact: false }).waitFor();
    const avisoVisible = page.locator(`[data-aviso-id="${aviso.recordatorioAgendaId}"]`);
    const respuesta = (ruta, filtro = () => true) => page.waitForResponse(r => {
      const url = new URL(r.url());
      return url.pathname === ruta && r.ok() && filtro(url.searchParams);
    });
    const abrirRuta = async (ruta, espera) => {
      await Promise.all([espera, page.goto(front + ruta)]);
    };
    const navegador = (ruta, nombre) => page.locator(`a[href="${ruta}"]:visible`).filter({ hasText: nombre }).first();
    const navegar = async (ruta, nombre, espera) => {
      const enlace = navegador(ruta, nombre);
      if (!await enlace.isVisible()) await page.getByRole("button", { name: /menú/i }).click();
      const [resultado] = await Promise.all([espera, enlace.click()]);
      if (movil && await dialog.isVisible()) {
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
      }
      return resultado;
    };
    const captura = (nombre, scope = page) => out && scope.screenshot({ path: path.join(out, `${etiqueta.toLowerCase()}-${nombre}.png`) });
    const panelAntes = await panel();

    await check("Agenda y panel muestran el aviso abierto antes del retiro", async () => {
      await abrirRuta("/agenda", respuesta("/api/agenda", p => p.get("soloAbiertas") === "true"));
      await avisoVisible.waitFor();
      await navegar("/", "Inicio", respuesta("/api/panel/resumen"));
      await avisoVisible.waitFor();
    });

    let parches = 0;
    page.on("request", req => {
      if (req.method() === "PATCH" && req.url().endsWith("/quitar-de-cobro")) parches++;
    });
    await navegar("/cobro", "Cobro", respuesta("/api/expedientes/cobro"));
    await page.getByRole("textbox", { name: "Buscar expedientes de cobro" }).fill(sello);
    await verPagina("21 expedientes de cobro · Página 1 de 2");
    await check("filtro desactivado y cambio desde página 2 reinicia en página 1", async () => {
      assert.equal(await toggle.isChecked(), false);
      await page.getByRole("button", { name: "Siguiente" }).click();
      await fila(abierto.id).waitFor();
      await toggle.check();
      await verPagina("21 expedientes de cobro · Página 1 de 2");
      await toggle.uncheck();
      await page.getByRole("button", { name: "Siguiente" }).click();
      await fila(abierto.id).waitFor();
      assert.equal(await page.locator("[data-expediente-id]:visible").count(), 1);
    });

    await check("cancelar la confirmación no envía PATCH", async () => {
      await quitarBoton(fila(abierto.id)).click();
      await dialog.getByText("El expediente dejará de aparecer en Cobro y se cancelará su seguimiento pendiente. Se conservará el historial").waitFor();
      await captura("confirmacion", dialog);
      await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(parches, 0);
      await fila(abierto.id).waitFor();
    });

    const patchUrl = apiUrl + quitar(abierto.id);
    await check("error real 400 permanece visible y permite reintentar", async () => {
      // Reenvía la petición al mismo backend, a un expediente real sin envío.
      await page.route(patchUrl, async route => {
        const response = await route.fetch({ url: apiUrl + quitar(sinEnvio.id) });
        assert.equal(response.status(), 400);
        assert.equal((await response.json()).errors[0].code, "Expedientes.EnvioCobroNoRegistrado");
        await route.fulfill({ response });
      }, { times: 1 });
      await quitarBoton(fila(abierto.id)).click();
      await quitarBoton(dialog).click();
      await dialog.getByRole("alert").waitFor();
      assert.equal(await quitarBoton(dialog).isEnabled(), true);
      await captura("error", dialog);
    });

    await check("retiro desde el listado bloquea repetición y corrige la última página", async () => {
      let liberar;
      const espera = new Promise(resolve => { liberar = resolve; });
      await page.route(patchUrl, async route => {
        await espera;
        await route.continue();
      }, { times: 1 });
      try {
        await quitarBoton(dialog).click();
        const cargando = dialog.getByRole("button", { name: "Quitando de cobro…" });
        await cargando.waitFor();
        assert.equal(await cargando.isDisabled(), true);
        assert.equal(await dialog.getByRole("button", { name: "Cancelar", exact: true }).isDisabled(), true);
        await cargando.dispatchEvent("click");
        await page.keyboard.press("Escape");
        assert.equal(await dialog.isVisible(), true);
        assert.equal(parches, 2);
      } finally {
        liberar();
      }
      await dialog.waitFor({ state: "hidden" });
      await verPagina("20 expedientes de cobro · Página 1 de 1");
      assert.equal(await fila(abierto.id).count(), 0);
    });

    await check("la API cancela el abierto y el reintento conserva autor y fecha", async () => {
      const actual = (await api(expediente(abierto.id))).envioCobro;
      assert.equal(actual.retirado, true);
      assert.equal(actual.estadoSeguimiento, "Cancelada");
      assert.equal(actual.usuarioRetiro, "Operador QA");
      assert.match(actual.fechaRetiro, /Z$/);
      const repetido = await api(quitar(abierto.id), "PATCH");
      assert.deepEqual([repetido.usuarioRetiro, repetido.fechaRetiro], [actual.usuarioRetiro, actual.fechaRetiro]);
      const rechazo = await estado(entradaId, "Pendiente", 400);
      assert.equal(rechazo.errors[0].code, "Agenda.SeguimientoRetiradoDeCobro");
      assert.equal(rechazo.errors[0].message, retiroError);
      assert.deepEqual((await api(entrada(entradaId))).transicionesPermitidas, []);
    });

    await check("combinación de búsqueda, retirados, inactivos y estado", async () => {
      await toggle.check();
      await verPagina("21 expedientes de cobro · Página 1 de 2");
      await page.getByRole("checkbox", { name: "Incluir inactivos" }).check();
      await verPagina("22 expedientes de cobro · Página 1 de 2");
      const filtro = page.getByRole("combobox", { name: "Filtrar por estado del seguimiento" });
      await filtro.selectOption("vencidos");
      await verPagina("No hay expedientes de cobro");
      await filtro.selectOption("pendientes");
      await verPagina("22 expedientes de cobro · Página 1 de 2");
      await page.getByRole("button", { name: "Siguiente" }).click();
      await fila(abierto.id).getByText("Retirado de cobro").waitFor();
      assert.equal(await quitarBoton(fila(abierto.id)).count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      await fila(abierto.id).getByRole("button", { name: "Ver seguimiento" }).click();
      await dialog.getByRole("button", { name: "Editar", exact: true }).waitFor();
      assert.equal(await dialog.getByRole("button", { name: "Reabrir", exact: true }).count(), 0);
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await fila(abierto.id).getByRole("link", { name: /Abrir expediente judicial/ }).click();
      await page.getByText(/Retirado el .+ por Operador QA/).waitFor();
    });

    await check("Agenda, avisos y panel se actualizan al volver por navegación interna", async () => {
      const respuestaAgenda = await navegar("/agenda", "Agenda", respuesta("/api/agenda", p => p.get("soloAbiertas") === "true"));
      assert.equal((await respuestaAgenda.json()).items.some(x => x.entradaAgendaId === entradaId), false);
      const avisos = await api(avisosAbiertos);
      assert.equal(avisos.items.some(x => x.recordatorioAgendaId === aviso.recordatorioAgendaId), false);
      assert.equal(await avisoVisible.count(), 0);
      assert.equal((await api(`/api/recordatorios-agenda?entradaAgendaId=${entradaId}`)).items.some(x => x.recordatorioAgendaId === aviso.recordatorioAgendaId), true);
      const respuestaPanel = await navegar("/", "Inicio", respuesta("/api/panel/resumen"));
      const actual = await respuestaPanel.json();
      assert.equal(actual.agenda.atrasados + actual.agenda.vencidos, panelAntes.agenda.atrasados + panelAntes.agenda.vencidos - 1);
      assert.equal(actual.agenda.elementosProximos.some(x => x.entradaAgendaId === entradaId), false);
      assert.equal(await avisoVisible.count(), 0);
    });

    await check("retiro desde la ficha de un completado conserva el estado y oculta Reabrir", async () => {
      await abrirRuta(`/expedientes/${completado.id}`, respuesta(expediente(completado.id)));
      await quitarBoton(page).click();
      await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(parches, 2);
      await quitarBoton(page).click();
      await quitarBoton(dialog).click();
      await dialog.waitFor({ state: "hidden" });
      const auditoria = page.getByText(/Retirado el .+ por Operador QA/);
      await auditoria.waitFor();
      await captura("ficha-retirada", auditoria.locator("xpath=.."));
      const envio = (await api(expediente(completado.id))).envioCobro;
      assert.equal(envio.retirado, true);
      assert.equal(envio.estadoSeguimiento, "Completada");
      assert.equal(parches, 3);
      await page.getByRole("button", { name: "Ver seguimiento" }).click();
      await dialog.getByRole("button", { name: "Editar", exact: true }).waitFor();
      assert.equal(await dialog.getByRole("button", { name: "Reabrir", exact: true }).count(), 0);
      assert.deepEqual((await api(entrada(envio.entradaAgendaId))).transicionesPermitidas, []);
    });

    await check("Agenda muestra el error de reapertura simultánea y actualiza el detalle", async () => {
      const carrera = await crear("CARRERA", sinEnvio.id);
      const envio = await enviar(carrera, "2026-03-10");
      const id = envio.entradaAgendaId;
      await estado(id, "Completada");
      await page.goto(front + "/agenda");
      await page.getByRole("button", { name: "Todas", exact: true }).click();
      await page.getByLabel("Mes", { exact: true }).fill(envio.fechaSeguimiento.slice(0, 7));
      const item = page.getByRole("article").filter({ has: page.locator(`a[href="/expedientes/${carrera.id}"]`) });
      await item.getByRole("heading").getByRole("button").click();
      const reabrir = dialog.getByRole("button", { name: "Reabrir", exact: true });
      await page.route(apiUrl + entrada(id) + "/estado", async route => {
        await api(quitar(carrera.id), "PATCH");
        await route.continue();
      }, { times: 1 });
      await reabrir.click();
      await dialog.getByRole("alert").getByText(retiroError, { exact: false }).waitFor();
      assert.equal(await reabrir.count(), 0);
      assert.equal((await api(entrada(id))).estado, "Completada");
      await captura("reapertura-rechazada", dialog);
    });
  } finally {
    await browser.close();
  }
};

if (out) await fs.mkdir(out, { recursive: true });
try {
  for (const movil of [false, true]) await inicio(`QA${marca}${movil ? "M" : "E"}`, movil);
  console.log(`${resultados.length}/${resultados.length} verificaciones agrupadas`);
} finally {
  if (out) await fs.writeFile(path.join(out, "resultados.json"), JSON.stringify({ marca, resultados }, null, 2) + "\n");
}
