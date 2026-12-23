// QA de navegador de las reglas ajustadas de las rutas anteriores de Cobro (PUT con envioCobro y PATCH quitar-de-cobro).
// Se corre en tres fases, porque la API acepta solo el origen http://localhost:3000 y los dos fronts se turnan en ese puerto:
//   node ui-reglas-anteriores.cjs <credenciales.json> <dir-salida> publicado-errores   (front publicado en :3000)
//   node ui-reglas-anteriores.cjs <credenciales.json> <dir-salida> nuevo-anular        (front nuevo en :3000)
//   node ui-reglas-anteriores.cjs <credenciales.json> <dir-salida> publicado-quitar    (front publicado en :3000)
// Variables opcionales: PLAYWRIGHT_MODULE, CHROMIUM_PATH, FRONT_URL (default http://localhost:3000), API_URL (default http://localhost:5098).
// El archivo de credenciales es un JSON { "email", "password" } local: no se versiona.
// Crea datos propios marcados «QA REGLAS …». No escribe sobre el escenario «SINTETICO 50D6».
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const cred = JSON.parse(fs.readFileSync(process.argv[2], "utf8").replace(/^\uFEFF/, ""));
const OUT = process.argv[3];
const FASE = process.argv[4];
fs.mkdirSync(OUT, { recursive: true });
const ESTADO = path.join(OUT, "datos-reglas.json");
const BASE = process.env.FRONT_URL || "http://localhost:3000";
const API = process.env.API_URL || "http://localhost:5098";
const VIEWPORTS = {
  escritorio: { width: 1440, height: 900, isMobile: false, hasTouch: false },
  celular: { width: 390, height: 844, isMobile: true, hasTouch: true },
};
const resultados = [];
const erroresConsola = [];

function control(vp, nombre, ok, detalle = "") {
  resultados.push({ fase: FASE, vp, nombre, ok: Boolean(ok), detalle });
  console.log(`${ok ? "OK  " : "FALLA"} [${FASE} · ${vp}] ${nombre}${detalle && !ok ? ` — ${detalle}` : ""}`);
}
async function intentar(vp, nombre, fn) {
  try { await fn(); } catch (e) { control(vp, nombre, false, String(e.message).split("\n")[0]); }
}
async function quieto(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(300);
}

let token = "";
async function api(metodo, ruta, body) {
  const r = await fetch(`${API}${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const texto = await r.text();
  let json; try { json = texto ? JSON.parse(texto) : undefined; } catch { json = texto; }
  return { status: r.status, json };
}
const hoyAR = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());

// Datos propios por tamaño de pantalla.
async function preparar(vp) {
  const marca = `QA REGLAS ${vp.toUpperCase()} ${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const cliente = (await api("GET", "/api/clientes?page=1&pageSize=1&soloActivos=true")).json.items[0];
  const casoBase = (titulo) => ({
    numeroExpedienteAnses: null, numeroBeneficio: null, tipoBeneficioId: null, tipoExpedienteAdministrativoId: null,
    titulo, faseInterna: "Judicial", tipoTramite: null,
    clientes: [{ clienteId: cliente.clienteId, tipoParticipacion: "Titular", esPrincipal: true }],
  });
  const judicial = (sufijo) => ({ numeroExpediente: `${marca}-${sufijo}`, caratula: `${marca} ${sufijo} c/ ANSES s/ cobro`, juzgadoId: null, fechaInicio: null, estadoLegal: null, tipoTramite: null });

  // A) Ambiguo: un judicial vinculado a dos administrativos comunes, sin SENTENCIA.
  const a = (await api("POST", "/api/casos/con-expediente-principal", { caso: casoBase(`${marca} comun 1`), expediente: judicial("AMBIGUO") })).json;
  const b = (await api("POST", "/api/casos", casoBase(`${marca} comun 2`))).json;
  const vinculo = await api("POST", `/api/casos/${b.casoId}/expedientes/${a.expedienteId}`);
  if (vinculo.status >= 300) throw new Error(`vínculo ${vinculo.status}`);

  // B) Dos envíos vigentes registrados con el circuito nuevo.
  const c = (await api("POST", "/api/casos/con-expediente-principal", { caso: casoBase(`${marca} original`), expediente: judicial("DOS-ENVIOS") })).json;
  const borrador = (await api("GET", `/api/expedientes/${c.expedienteId}/administrativo-cobro/borrador`)).json;
  const cobro = (await api("POST", `/api/expedientes/${c.expedienteId}/administrativo-cobro`, {
    numeroExpedienteAnses: null, numeroBeneficio: null, tipoBeneficioId: null, tipoExpedienteAdministrativoId: borrador.tipoExpedienteAdministrativoId,
    titulo: `${marca} cobro`, faseInterna: "Judicial", tipoTramite: null,
    clientes: borrador.clientes.map((x) => ({ clienteId: x.clienteId, tipoParticipacion: x.tipoParticipacion, esPrincipal: x.esPrincipal })),
  })).json;
  const envio = async (plazoCantidad, tipoDias) => (await api("POST", `/api/casos/${cobro.casoId}/envios-cobro`, {
    expedienteId: c.expedienteId, tipoDocumento: "Cedula", fechaEnvio: hoyAR, plazoCantidad, tipoDias, claveSolicitud: crypto.randomUUID(),
  })).json;
  const e30 = await envio(30, "Corridos");
  const e120 = await envio(120, "Judiciales");

  return {
    marca,
    ambiguo: { expedienteId: a.expedienteId, casos: [a.casoId, b.casoId] },
    dosEnvios: { expedienteId: c.expedienteId, casoCobroId: cobro.casoId, anular: e30.envioCobroExpedienteId, queda: e120.envioCobroExpedienteId },
  };
}

(async () => {
  token = (await (await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cred) })).json()).accessToken;
  const estado = FASE === "publicado-errores" ? {} : JSON.parse(fs.readFileSync(ESTADO, "utf8"));
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

  for (const [vp, opciones] of Object.entries(VIEWPORTS)) {
    const context = await browser.newContext({ viewport: { width: opciones.width, height: opciones.height }, isMobile: opciones.isMobile, hasTouch: opciones.hasTouch });
    const page = await context.newPage();
    page.on("console", (m) => { if (m.type() === "error" && !/status of 400/.test(m.text())) erroresConsola.push(`[${vp}] ${m.text()}`); });
    page.on("pageerror", (e) => erroresConsola.push(`[${vp}] pageerror ${e.message}`));
    const foto = (n, full = false) => page.screenshot({ path: path.join(OUT, `reglas-${FASE}-${vp}-${n}.png`), fullPage: full });
    const fila = (expedienteId) => page.locator(`[data-expediente-id="${expedienteId}"]`).filter({ visible: true });

    await page.goto(`${BASE}/login`);
    await page.locator("input[type=email]").fill(cred.email);
    await page.locator("input[type=password]").fill(cred.password);
    await page.locator("button[type=submit]").click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });

    const buscarCobroPublicado = async (texto, extra = "") => {
      await page.goto(`${BASE}/cobro`); await quieto(page);
      if (extra === "retirados") await page.getByLabel("Incluir retirados").check();
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/expedientes/cobro?") && r.url().includes("busqueda=QA"), { timeout: 15000 }),
        page.getByLabel("Buscar expedientes de cobro").fill(texto),
      ]);
      await quieto(page);
    };

    if (FASE === "publicado-errores") {
      estado[vp] = await preparar(vp);
      const d0 = estado[vp];

      await intentar(vp, "registrar envío en judicial con dos administrativos comunes", async () => {
        const antes = (await api("GET", `/api/expedientes/${d0.ambiguo.expedienteId}`)).json;
        await page.goto(`${BASE}/expedientes/${d0.ambiguo.expedienteId}`); await quieto(page);
        const card = page.locator('section[data-seccion="cobro"]');
        await card.getByRole("button", { name: "Registrar envío" }).click();
        const d = page.getByRole("dialog");
        await d.getByRole("heading", { name: "Registrar envío de cobro" }).waitFor();
        const [respuesta] = await Promise.all([
          page.waitForResponse((r) => r.url().includes(`/api/expedientes/${d0.ambiguo.expedienteId}`) && r.request().method() === "PUT", { timeout: 15000 }),
          d.getByRole("button", { name: "Registrar envío" }).click(),
        ]);
        const cuerpo = await respuesta.json().catch(() => ({}));
        control(vp, "PUT → 400 Expedientes.EnvioCobroAdministrativoAmbiguo", respuesta.status() === 400 && cuerpo.errors?.[0]?.code === "Expedientes.EnvioCobroAdministrativoAmbiguo", `${respuesta.status()} ${cuerpo.errors?.[0]?.code}`);
        const alerta = d.getByRole("alert");
        await alerta.waitFor({ timeout: 10000 });
        const texto = await alerta.textContent();
        control(vp, "el diálogo muestra el error y pide registrar desde el administrativo", /No pudimos registrar el envío/.test(texto) && /administrativo/i.test(texto), texto.slice(0, 160));
        control(vp, "el diálogo sigue abierto", await d.isVisible());
        await foto("01-ambiguo-error");
        await d.getByRole("button", { name: "Cancelar" }).click();
        const despues = (await api("GET", `/api/expedientes/${d0.ambiguo.expedienteId}`)).json;
        control(vp, "no se guardó nada: sin envíos y el judicial sin modificar", despues.enCobro === false && (despues.enviosCobro ?? []).length === 0 && (antes.fechaModificacion === undefined || despues.fechaModificacion === antes.fechaModificacion) && despues.caratula === antes.caratula, `${despues.enviosCobro?.length} envíos, mod ${antes.fechaModificacion}→${despues.fechaModificacion}`);
        await quieto(page);
        control(vp, "la tarjeta sigue sin envío registrado", await card.getByRole("button", { name: "Registrar envío" }).isVisible());
      });

      await intentar(vp, "quitar de cobro con dos envíos vigentes", async () => {
        await buscarCobroPublicado(d0.marca);
        const f = fila(d0.dosEnvios.expedienteId);
        control(vp, "el judicial aparece una vez en el listado publicado", (await f.count()) === 1);
        await f.getByRole("button", { name: "Quitar de cobro" }).click();
        const d = page.getByRole("dialog");
        await d.getByRole("heading", { name: "Quitar de cobro" }).waitFor();
        const [respuesta] = await Promise.all([
          page.waitForResponse((r) => r.url().includes(`/api/expedientes/${d0.dosEnvios.expedienteId}/quitar-de-cobro`), { timeout: 15000 }),
          d.getByRole("button", { name: "Quitar de cobro" }).click(),
        ]);
        const cuerpo = await respuesta.json().catch(() => ({}));
        control(vp, "PATCH → 400 Expedientes.QuitarDeCobroVariosEnvios", respuesta.status() === 400 && cuerpo.errors?.[0]?.code === "Expedientes.QuitarDeCobroVariosEnvios", `${respuesta.status()} ${cuerpo.errors?.[0]?.code}`);
        const alerta = d.getByRole("alert");
        await alerta.waitFor({ timeout: 10000 });
        control(vp, "el diálogo muestra el error", (await alerta.textContent()).length > 10, await alerta.textContent());
        await foto("02-quitar-varios-error");
        await d.getByRole("button", { name: "Cancelar" }).click();
        const envios = (await api("GET", `/api/casos/${d0.dosEnvios.casoCobroId}/envios-cobro`)).json;
        control(vp, "no se tocó nada: siguen 2 vigentes", envios.filter((e) => e.estado === "Vigente").length === 2, envios.map((e) => e.estado).join(","));
        await quieto(page);
        control(vp, "el judicial sigue en el listado sin retirar", (await fila(d0.dosEnvios.expedienteId).count()) === 1 && (await fila(d0.dosEnvios.expedienteId).getByText("Retirado de cobro").count()) === 0);
      });
    }

    if (FASE === "nuevo-anular") {
      const d0 = estado[vp];
      await intentar(vp, "anular uno de los dos envíos desde el front nuevo", async () => {
        await page.goto(`${BASE}/casos/${d0.dosEnvios.casoCobroId}`); await quieto(page);
        const card = page.locator('section[data-seccion="cobro"]');
        await card.waitFor(); await quieto(page);
        const objetivo = card.locator(`[data-envio-id="${d0.dosEnvios.anular}"]`);
        await objetivo.getByRole("button", { name: "Anular envío" }).click();
        const d = page.getByRole("dialog");
        await d.getByLabel("Motivo (opcional)").fill("Duplicado (QA reglas)");
        await d.getByRole("button", { name: "Anular envío" }).click();
        await d.waitFor({ state: "hidden", timeout: 15000 });
        await quieto(page);
        control(vp, "queda 1 vigente y el anulado en el historial", (await card.locator('[data-estado-envio="Vigente"]').count()) === 1 && (await card.locator('[data-estado-envio="Anulado"]').count()) === 1);
        await card.scrollIntoViewIfNeeded(); await foto("03-anulado-en-front-nuevo");
      });
    }

    if (FASE === "publicado-quitar") {
      const d0 = estado[vp];
      await intentar(vp, "quitar de cobro con un solo vigente", async () => {
        await buscarCobroPublicado(d0.marca);
        const f = fila(d0.dosEnvios.expedienteId);
        await f.getByRole("button", { name: "Quitar de cobro" }).click();
        const d = page.getByRole("dialog");
        await d.getByRole("heading", { name: "Quitar de cobro" }).waitFor();
        const [respuesta] = await Promise.all([
          page.waitForResponse((r) => r.url().includes(`/api/expedientes/${d0.dosEnvios.expedienteId}/quitar-de-cobro`), { timeout: 15000 }),
          d.getByRole("button", { name: "Quitar de cobro" }).click(),
        ]);
        const cuerpo = await respuesta.json().catch(() => ({}));
        control(vp, "PATCH → 200 con el envío que quedaba, ahora retirado", respuesta.status() === 200 && cuerpo.envioCobroExpedienteId === d0.dosEnvios.queda && cuerpo.retirado === true, `${respuesta.status()} ${cuerpo.envioCobroExpedienteId}`);
        await d.waitFor({ state: "hidden", timeout: 15000 });
        await quieto(page);
        control(vp, "sin «Incluir retirados» sale del listado", (await fila(d0.dosEnvios.expedienteId).count()) === 0);
        await buscarCobroPublicado(d0.marca, "retirados");
        const r = fila(d0.dosEnvios.expedienteId);
        control(vp, "con «Incluir retirados» vuelve como «Retirado de cobro»", (await r.count()) === 1 && await r.getByText("Retirado de cobro").isVisible());
        const det = (await api("GET", `/api/expedientes/${d0.dosEnvios.expedienteId}`)).json;
        control(vp, "envioCobro de compatibilidad = el recién retirado (120 días judiciales)", det.envioCobro?.envioCobroExpedienteId === d0.dosEnvios.queda && det.envioCobro?.retirado === true, `${det.envioCobro?.envioCobroExpedienteId}`);
        control(vp, "enviosCobro[] conserva un Anulado y un Retirado", det.enviosCobro.map((e) => e.estado).sort().join(",") === "Anulado,Retirado", det.enviosCobro.map((e) => e.estado).join(","));
        await foto("04-retirado-tras-anular", true);
      });
    }

    await context.close();
  }

  await browser.close();
  if (FASE === "publicado-errores") fs.writeFileSync(ESTADO, JSON.stringify(estado, null, 2));
  const fallas = resultados.filter((r) => !r.ok);
  console.log(`\n${resultados.length - fallas.length}/${resultados.length} controles OK`);
  console.log(`errores de consola (sin contar los 400 esperados): ${erroresConsola.length}`);
  erroresConsola.slice(0, 10).forEach((e) => console.log("  " + e.slice(0, 220)));
  const previo = fs.existsSync(path.join(OUT, "resultados-reglas.json")) ? JSON.parse(fs.readFileSync(path.join(OUT, "resultados-reglas.json"), "utf8")) : [];
  fs.writeFileSync(path.join(OUT, "resultados-reglas.json"), JSON.stringify([...previo.filter((r) => r.fase !== FASE), ...resultados], null, 2));
  process.exit(fallas.length ? 1 : 0);
})();
