// QA funcional contra la API real. Uso: node qa.mjs <carpeta de salida>
// Cada fecha se lee de la API y se compara con un instante calculado aparte del código del front.
import fs from "node:fs";
import path from "node:path";
import { abrirAlta, abrirAvisos, abrirPagina, api, avisar, avisos, chromium, crearEntrada, datosEntrada, dia, FRONT, hoy, TAMANOS, utc } from "./comun.mjs";

const out = process.argv[2];
const resultados = [];
function ok(nombre, condicion, detalle = "") {
  resultados.push({ nombre, ok: !!condicion, detalle: String(detalle) });
  console.log(`${condicion ? "OK  " : "FALLA"} ${nombre}${condicion || detalle === "" ? "" : ` — ${detalle}`}`);
}
const instantes = lista => lista.map(item => Date.parse(item.fechaProgramadaUtc)).sort((a, b) => a - b);
const iguales = (a, b) => JSON.stringify(a) === JSON.stringify([...b].sort((x, y) => x - y));

async function circuito(browser, tamano) {
  const page = await abrirPagina(browser, tamano);
  const t = texto => `[${tamano.nombre}] ${texto}`;
  const sello = `${tamano.movil ? "C" : "E"}${Date.now().toString(36).toUpperCase()}`;
  const escrituras = [];
  page.on("request", r => { if (r.url().includes("/api/") && !["GET", "OPTIONS"].includes(r.method())) escrituras.push({ metodo: r.method(), ruta: new URL(r.url()).pathname, body: r.postDataJSON() }); });
  // Espera a que terminen las animaciones y lleva a la vista lo que la captura tiene que mostrar.
  const captura = async (nombre, foco) => {
    await foco?.evaluate(el => el.scrollIntoView({ block: "end" }));
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, "capturas", `${tamano.nombre}-despues-${nombre}.png`) });
  };
  const botonAgregar = scope => scope.getByRole("button", { name: "Agregar aviso", exact: true });
  const opcion = (scope, nombre) => scope.getByRole("button", { name: nombre, exact: true });
  const activa = async (scope, nombre) => (await opcion(scope, nombre).getAttribute("aria-pressed")) === "true";
  const referencia = scope => scope.locator("[data-referencia-aviso]").innerText();
  const sinDesborde = () => page.evaluate(() => [document.documentElement, ...document.querySelectorAll("[role=dialog], [role=dialog] *")].every(el => !/auto|scroll/.test(getComputedStyle(el).overflowX) || el.scrollWidth <= el.clientWidth + 1) && document.documentElement.scrollWidth <= innerWidth + 1);
  const agregar = async detalle => {
    const respuesta = page.waitForResponse(r => r.request().method() === "POST" && r.url().includes("/api/recordatorios-agenda/entrada/"));
    await detalle.getByRole("button", { name: "Agregar aviso", exact: true }).click();
    const r = await respuesta;
    if (r.ok()) await detalle.getByText("Aviso agregado.").waitFor();
    return r.status();
  };

  // ---------- Agregar desde el detalle ----------
  const venc = await crearEntrada("Vencimiento", `QA ${sello} VENC`, { fechaInicio: dia(0), fechaVencimiento: dia(10), horaVencimiento: "15:30:00" });
  let d = await abrirAvisos(page, venc.titulo);
  ok(t("detalle: muestra las tres opciones y ninguna viene elegida"), !(await activa(d, "El mismo día")) && !(await activa(d, "1 día antes")) && !(await activa(d, "Otra anticipación")));
  ok(t("detalle: un vencimiento toma la fecha límite, no el inicio"), /fecha límite: \d{2}\/\d{2}\/\d{4}, 15:30/.test(await referencia(d)), await referencia(d));
  ok(t("detalle: sin campo de hora, y la referencia y las explicaciones empiezan plegadas"), await d.locator("input[type=time]").count() === 0 && !(await d.locator("#agenda-aviso-base").isVisible()) && !(await d.getByText("Podés avisar hasta 365 días antes").isVisible()));
  let antes = escrituras.length;
  await d.getByRole("button", { name: "Agregar aviso", exact: true }).click();
  await d.getByRole("alert").getByText("Elegí cuándo avisar.").waitFor();
  ok(t("detalle: sin elegir, muestra el error y no envía nada"), escrituras.length === antes);

  await opcion(d, "1 día antes").click();
  ok(t("detalle: al elegir una opción desaparece el error"), await d.getByText("Elegí cuándo avisar.").count() === 0);
  ok(t("detalle: la vista previa muestra la fecha que resulta"), (await d.getByText(/^Aparecerá el/).innerText()).includes(`${dia(9).split("-").reverse().join("/")}, 15:30`));
  await captura("5-opcion-rapida", botonAgregar(d));
  ok(t("«1 día antes» se guarda"), await agregar(d) === 201);
  ok(t("«1 día antes» envía 1440 minutos desde la fecha límite"), JSON.stringify(escrituras.at(-1).body) === JSON.stringify({ baseCalculo: "Vencimiento", minutosAnticipacion: 1440 }), JSON.stringify(escrituras.at(-1).body));
  ok(t("«1 día antes» resulta el día anterior a las 15:30"), iguales(instantes(await avisos(venc.entradaAgendaId)), [utc(dia(9), "15:30")]));
  ok(t("después de agregar, el formulario se reinicia"), !(await activa(d, "1 día antes")));

  await opcion(d, "1 día antes").click();
  const repetido = await agregar(d);
  ok(t("aviso repetido: la API lo rechaza"), repetido >= 400 && repetido < 500, repetido);
  await d.getByRole("alert").getByText(/Ya existe un recordatorio activo/).waitFor();
  ok(t("aviso repetido: el error de la API queda visible y no se duplica"), (await avisos(venc.entradaAgendaId)).length === 1);

  await opcion(d, "El mismo día").click();
  await agregar(d);
  await opcion(d, "Otra anticipación").click();
  await d.getByLabel("Anticipación", { exact: true }).fill("3");
  await d.getByLabel("Unidad").selectOption("Horas");
  await captura("6-otra-anticipacion", botonAgregar(d));
  await agregar(d);
  await opcion(d, "Otra anticipación").click();
  await d.getByLabel("Anticipación", { exact: true }).fill("45");
  await d.getByLabel("Unidad").selectOption("Minutos");
  await agregar(d);
  ok(t("«El mismo día» (15:30), 3 horas (12:30) y 45 minutos (14:45) resultan en las fechas esperadas"),
    iguales(instantes(await avisos(venc.entradaAgendaId)), [utc(dia(9), "15:30"), utc(dia(10), "15:30"), utc(dia(10), "12:30"), utc(dia(10), "14:45")]));

  const sinHora = await crearEntrada("Cita", `QA ${sello} SINHORA`, { fechaInicio: dia(8), fechaVencimiento: dia(20), horaVencimiento: "11:00:00" });
  d = await abrirAvisos(page, sinHora.titulo);
  ok(t("cita sin hora: usa el inicio del evento y dice «sin hora»"), /inicio del evento: .*sin hora/.test(await referencia(d)), await referencia(d));
  await opcion(d, "El mismo día").click();
  await agregar(d);
  ok(t("cita sin hora: se mantiene el cálculo actual de la API (9:00)"), iguales(instantes(await avisos(sinHora.entradaAgendaId)), [utc(dia(8), "09:00")]));
  await d.getByText("Más opciones del aviso").click();
  await d.locator("#agenda-aviso-base").selectOption("Vencimiento");
  await opcion(d, "1 día antes").click();
  ok(t("al cambiar la referencia en Más opciones, el texto visible también cambia"), /fecha límite: .*11:00/.test(await referencia(d)), await referencia(d));
  await captura("7-mas-opciones", botonAgregar(d));
  await agregar(d);
  ok(t("la otra referencia calcula desde la fecha límite"), iguales(instantes(await avisos(sinHora.entradaAgendaId)), [utc(dia(8), "09:00"), utc(dia(19), "11:00")]));

  const deHoy = await crearEntrada("Cita", `QA ${sello} HOY`, { fechaInicio: hoy, horaInicio: "23:59:00" });
  d = await abrirAvisos(page, deHoy.titulo);
  await opcion(d, "1 día antes").click();
  ok(t("si el horario ya pasó, lo advierte fuera de lo plegado"), await d.getByText(/Ese horario ya pasó/).isVisible() && await d.locator("details").getByText(/Ese horario ya pasó/).count() === 0);
  await captura("8-horario-pasado", botonAgregar(d));
  ok(t("detalle: sin desplazamiento horizontal"), await sinDesborde());
  if (tamano.movil) {
    const altos = await d.locator("[role=group] button, summary").evaluateAll(els => els.filter(el => el.offsetParent).map(el => el.getBoundingClientRect().height));
    ok(t("botones y «Más opciones» tienen al menos 40 px de alto"), altos.length >= 4 && altos.every(alto => alto >= 40), altos.join());
  }

  // ---------- Reprogramar avisos existentes ----------
  // Un automático con una anticipación que no es una opción rápida, y otros tres agregados a mano.
  const categoria = await api("/api/tipos-entrada-agenda", "POST", { nombre: `QA ${sello}`, descripcion: null, color: null });
  const tipoId = categoria.tipoEntradaAgendaId ?? categoria.id;
  await api(`/api/recordatorios-predeterminados/tipos-entrada/${tipoId}`, "PUT", { recordatorios: [{ baseCalculo: "Inicio", minutosAnticipacion: 2880 }] });
  const cita = await crearEntrada("Cita", `QA ${sello} CITA`, { tipoEntradaAgendaId: tipoId, fechaInicio: dia(12), horaInicio: "10:00:00" });
  const automatico = (await avisos(cita.entradaAgendaId))[0];
  const deUnDia = await avisar(cita.entradaAgendaId, "Inicio", 1440);
  const enElMomento = await avisar(cita.entradaAgendaId, "Inicio", 0);
  const de90 = await avisar(cita.entradaAgendaId, "Inicio", 90);
  const original = instantes(await avisos(cita.entradaAgendaId));
  const reprogramar = async aviso => {
    await page.locator(`[data-aviso-id="${aviso.recordatorioAgendaId}"]`).getByRole("button", { name: "Reprogramar" }).click();
    const dialogo = page.getByRole("dialog").last();
    await dialogo.getByRole("button", { name: "Reprogramar aviso" }).waitFor();
    return dialogo;
  };
  d = await abrirAvisos(page, cita.titulo);
  antes = escrituras.length;
  const anticipacion = async dialogo => [await dialogo.getByLabel("Anticipación", { exact: true }).inputValue(), await dialogo.getByLabel("Unidad").inputValue()].join(" ");
  for (const [aviso, nombre, esperado] of [[automatico, "Otra anticipación", "2 Dias"], [deUnDia, "1 día antes"], [enElMomento, "El mismo día"], [de90, "Otra anticipación", "90 Minutos"]]) {
    const r = await reprogramar(aviso);
    const valor = esperado ? await anticipacion(r) : "";
    ok(t(`reprogramar: se abre con su configuración equivalente (${esperado ?? nombre}) y sin cambios no se puede guardar`),
      await activa(r, nombre) && (!esperado || valor === esperado) && await r.getByRole("button", { name: "Reprogramar aviso" }).isDisabled() && await r.getByText("Es la fecha que ya tiene el aviso.").isVisible(), valor);
    await r.getByRole("button", { name: "Cancelar" }).click();
    await page.getByRole("button", { name: "Reprogramar aviso" }).waitFor({ state: "hidden" });
  }
  ok(t("reprogramar: abrir y cancelar no envía nada y conserva todas las fechas"), escrituras.length === antes && iguales(instantes(await avisos(cita.entradaAgendaId)), original));

  let r = await reprogramar(automatico);
  await r.getByLabel("Anticipación", { exact: true }).fill("5");
  const guardado = page.waitForResponse(x => x.request().method() === "PUT" && x.url().includes("/api/recordatorios-agenda/"));
  await r.getByRole("button", { name: "Reprogramar aviso" }).click();
  await guardado;
  await d.getByText("Aviso reprogramado.").waitFor();
  const movido = (await avisos(cita.entradaAgendaId)).find(x => x.recordatorioAgendaId === automatico.recordatorioAgendaId);
  ok(t("reprogramar a 5 días: cambia sólo ese aviso y conserva su origen automático"), Date.parse(movido.fechaProgramadaUtc) === utc(dia(7), "10:00") && movido.origen === "Categoria"
    && iguales(instantes((await avisos(cita.entradaAgendaId)).filter(x => x.recordatorioAgendaId !== automatico.recordatorioAgendaId)), [deUnDia, enElMomento, de90].map(x => Date.parse(x.fechaProgramadaUtc))));

  r = await reprogramar(de90);
  await opcion(r, "1 día antes").click();
  await r.getByRole("button", { name: "Reprogramar aviso" }).click();
  await r.getByRole("alert").getByText(/Ya existe un recordatorio activo/).waitFor();
  ok(t("reprogramar sobre la fecha de otro aviso: el error de la API queda visible y no cambia nada"), Date.parse((await avisos(cita.entradaAgendaId)).find(x => x.recordatorioAgendaId === de90.recordatorioAgendaId).fechaProgramadaUtc) === utc(dia(12), "08:30"));

  // La entrada se adelantó: el aviso queda después del inicio y ninguna anticipación da su fecha.
  const movida = await crearEntrada("Cita", `QA ${sello} MOVIDA`, { fechaInicio: dia(15), horaInicio: "10:00:00" });
  const viejo = await avisar(movida.entradaAgendaId, "Inicio", 1440);
  await api(`/api/agenda/${movida.entradaAgendaId}`, "PUT", datosEntrada("Cita", movida.titulo, { fechaInicio: dia(9), horaInicio: "10:00:00" }));
  d = await abrirAvisos(page, movida.titulo);
  r = await reprogramar(viejo);
  ok(t("aviso sin equivalente: lo advierte y no elige nada"), await r.getByText(/ninguna anticipación da la fecha de este aviso/).isVisible() && !(await activa(r, "El mismo día")) && !(await activa(r, "1 día antes")) && !(await activa(r, "Otra anticipación")));
  await captura("9-sin-equivalente");
  antes = escrituras.length;
  await r.getByRole("button", { name: "Reprogramar aviso" }).click();
  await r.getByRole("alert").getByText("Elegí cuándo avisar.").waitFor();
  ok(t("aviso sin equivalente: confirmar sin elegir no envía nada y conserva la fecha"), escrituras.length === antes && iguales(instantes(await avisos(movida.entradaAgendaId)), [utc(dia(14), "10:00")]));
  ok(t("reprogramar: sin desplazamiento horizontal"), await sinDesborde());

  // ---------- Alta de una entrada ----------
  const tituloCita = `QA ${sello} ALTA`;
  d = await abrirAlta(page, { clase: "Cita o audiencia", titulo: tituloCita, fecha: dia(14), hora: "16:00" });
  const seccion = d.getByRole("region", { name: "Avisos al guardar" });
  ok(t("alta: cita según el inicio del evento, con su hora"), /inicio del evento: .*16:00/.test(await referencia(seccion)), await referencia(seccion));
  await opcion(seccion, "1 día antes").click();
  antes = escrituras.length;
  await d.getByRole("button", { name: "Guardar", exact: true }).click();
  await d.getByText("Quedó un aviso sin agregar: tocá «Agregar aviso» o «Descartar».").waitFor();
  ok(t("alta: un aviso elegido y sin agregar no se pierde en silencio"), escrituras.length === antes && await d.getByText(/Quedó un aviso sin agregar/).isVisible());
  await captura("10-alta-sin-agregar", d.getByText(/Quedó un aviso sin agregar/));
  await seccion.getByRole("button", { name: "Agregar aviso" }).click();
  await opcion(seccion, "1 día antes").click();
  await seccion.getByRole("button", { name: "Agregar aviso" }).click();
  ok(t("alta: avisa si ya está en la lista"), await seccion.getByText("Este aviso ya está en la lista.").isVisible());
  await opcion(seccion, "Otra anticipación").click();
  await seccion.getByLabel("Unidad").selectOption("Dias");
  await seccion.getByLabel("Anticipación", { exact: true }).fill("366");
  await seccion.getByRole("button", { name: "Agregar aviso" }).click();
  ok(t("alta: una anticipación de más de 365 días muestra el error"), await seccion.getByText("La anticipación no puede superar 365 días.").isVisible());
  await seccion.getByLabel("Anticipación", { exact: true }).fill("2");
  await seccion.getByLabel("Unidad").selectOption("Horas");
  await seccion.getByRole("button", { name: "Agregar aviso" }).click();
  await opcion(seccion, "El mismo día").click();
  await seccion.getByRole("button", { name: "Descartar" }).click();
  ok(t("alta: Descartar limpia la elección y se oculta"), !(await activa(seccion, "El mismo día")) && await seccion.getByRole("button", { name: "Descartar" }).count() === 0);
  ok(t("alta: sin desplazamiento horizontal"), await sinDesborde());
  await d.getByRole("button", { name: "Guardar", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  const alta = escrituras.find(x => x.metodo === "POST" && x.body?.titulo === tituloCita);
  const guardada = (await api(`/api/agenda?page=1&pageSize=50&busqueda=${encodeURIComponent(tituloCita)}`)).items.find(x => x.titulo === tituloCita);
  ok(t("alta: guarda los dos avisos con las fechas esperadas"), iguales(instantes(await avisos(guardada.entradaAgendaId)), [utc(dia(13), "16:00"), utc(dia(14), "14:00")]));
  ok(t("alta: los demás datos de la entrada no cambian"), alta.body.clase === "Cita" && alta.body.fechaInicio === dia(14) && alta.body.horaInicio === "16:00:00" && alta.body.fechaVencimiento === null && alta.body.recurrencia == null, JSON.stringify(alta.body));

  d = await abrirAlta(page, { clase: "Vencimiento", titulo: `QA ${sello} ALTA VENC` });
  const seccionVenc = d.getByRole("region", { name: "Avisos al guardar" });
  ok(t("alta: un vencimiento sin fecha límite indica que falta"), /fecha límite: falta indicarla/.test(await referencia(seccionVenc)), await referencia(seccionVenc));
  await opcion(seccionVenc, "1 día antes").click();
  await seccionVenc.getByRole("button", { name: "Agregar aviso" }).click();
  ok(t("alta: sin fecha límite no agrega el aviso y muestra el error"), await seccionVenc.getByText(/necesita una fecha de vencimiento/).isVisible());

  // ---------- Configuración de avisos automáticos: mismo formulario y mismo guardado ----------
  await page.goto(`${FRONT}/agenda/configuracion`);
  await page.locator("#agenda-config-tipo").selectOption(String(tipoId));
  await page.getByRole("region", { name: "Avisos automáticos por categoría" }).getByRole("button", { name: "Configurar avisos" }).click();
  d = page.getByRole("dialog");
  await d.getByText("2 días antes del inicio").waitFor();
  await d.getByLabel("Antes de").selectOption("Vencimiento");
  await d.getByLabel("Anticipación", { exact: true }).fill("3");
  await d.getByLabel("Unidad").selectOption("Horas");
  await d.getByRole("button", { name: "Agregar a la lista" }).click();
  await d.getByRole("button", { name: "Guardar configuración" }).click();
  await d.waitFor({ state: "hidden" });
  const config = (await api(`/api/recordatorios-predeterminados/tipos-entrada/${tipoId}`)).filter(x => x.activo).map(x => `${x.baseCalculo} ${x.minutosAnticipacion}`).sort().join();
  ok(t("configuración de automáticos: conserva el formulario y guarda como antes"), config === "Inicio 2880,Vencimiento 180", config);
  await page.context().close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
let interrumpida;
try { for (const tamano of TAMANOS) await circuito(browser, tamano); }
catch (error) { interrumpida = error; console.log(`INTERRUMPIDA: ${error.message}`); }
finally { await browser.close(); }
const pasaron = resultados.filter(x => x.ok).length;
console.log(`\n${pasaron} de ${resultados.length}${interrumpida ? " (corrida interrumpida)" : ""}`);
fs.writeFileSync(path.join(out, "resultados.json"), JSON.stringify({ fecha: hoy, front: FRONT, completa: !interrumpida, pasaron, total: resultados.length, resultados }, null, 2) + "\n");
process.exitCode = interrumpida || pasaron !== resultados.length ? 1 : 0;
