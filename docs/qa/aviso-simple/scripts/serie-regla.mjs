// QA en una entrada recurrente y en otra generada por una regla. Uso: QA_DB_URL=... node serie-regla.mjs <carpeta de salida>
// QA_DB_URL apunta a la base aislada que usa la API. Sólo se lee: se comparan todas sus filas
// (salvo las tablas de usuarios y roles) antes y después de cada acción hecha en pantalla.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { abrirAlta, abrirPagina, api, avisos, chromium, dia, FRONT, hoy, opciones, TAMANOS, utc } from "./comun.mjs";

const out = process.argv[2], db = process.env.QA_DB_URL;
if (!["localhost", "127.0.0.1"].includes(new URL(db).hostname) || !new URL(db).pathname.endsWith("_qa")) throw new Error("QA_DB_URL tiene que ser una base local terminada en _qa.");
const sql = consulta => JSON.parse(execFileSync("psql", ["-X", "-tA", "-v", "ON_ERROR_STOP=1", "-d", db, "-c", consulta], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: { ...process.env, PGCLIENTENCODING: "UTF8", PGOPTIONS: "-c default_transaction_read_only=on" } }));
const TABLAS = sql("select json_agg(table_name order by table_name) from information_schema.tables where table_schema='public' and table_type='BASE TABLE' and table_name not like 'AspNet%'");
const foto = () => new Map(TABLAS.map(tabla => [tabla, sql(`select coalesce(json_agg(row_to_json(t)::text), '[]') from "${tabla}" t`)]));
/** Filas que aparecieron o desaparecieron entre dos fotos. Una fila modificada figura en las dos listas. */
function diferencias(antes, despues) {
  const nuevas = [], previas = [];
  for (const tabla of TABLAS) {
    const a = new Set(antes.get(tabla)), b = new Set(despues.get(tabla));
    for (const fila of b) if (!a.has(fila)) nuevas.push({ tabla, fila: JSON.parse(fila) });
    for (const fila of a) if (!b.has(fila)) previas.push({ tabla, fila: JSON.parse(fila) });
  }
  return { nuevas, previas };
}
const resumen = ({ nuevas, previas }) => JSON.stringify({ nuevas: nuevas.map(x => x.tabla), previas: previas.map(x => x.tabla) });

const resultados = [];
function ok(nombre, condicion, detalle = "") {
  resultados.push({ nombre, ok: !!condicion, detalle: String(detalle) });
  console.log(`${condicion ? "OK  " : "FALLA"} ${nombre}${condicion || detalle === "" ? "" : ` — ${detalle}`}`);
}
const instante = aviso => Date.parse(aviso.fechaProgramadaUtc);

async function circuito(browser, tamano) {
  const page = await abrirPagina(browser, tamano);
  const t = texto => `[${tamano.nombre}] ${texto}`;
  const sello = `${tamano.movil ? "C" : "E"}${Date.now().toString(36).toUpperCase()}`;
  const opcion = (scope, nombre) => scope.getByRole("button", { name: nombre, exact: true });
  const captura = async nombre => {
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, "capturas", `${tamano.nombre}-despues-${nombre}.png`) });
  };
  const abrirDetalle = async (titulo, indice, id) => {
    await page.goto(`${FRONT}/agenda`);
    await page.getByRole("button", { name: titulo, exact: true }).locator("visible=true").nth(indice).click();
    const d = page.getByRole("dialog").first();
    await d.getByText(`N.º ${id} ·`).waitFor(); // Es esa entrada y no otra de la serie.
    await d.getByRole("button", { name: /^Avisos/ }).click();
    await d.getByText(/^\d+ avisos?$/).waitFor();
    return d;
  };

  /** Agrega desde el detalle y comprueba que lo único distinto en la base sea ese aviso. */
  async function agregar(d, caso, id, elegir, esperado) {
    const antes = foto();
    await elegir(d);
    await d.getByRole("button", { name: "Agregar aviso", exact: true }).click();
    await d.getByText("Aviso agregado.").waitFor();
    const dif = diferencias(antes, foto()), fila = dif.nuevas[0]?.fila;
    ok(t(`${caso}: se crea sólo ese aviso; ninguna otra fila cambia`), dif.nuevas.length === 1 && dif.previas.length === 0 && dif.nuevas[0].tabla === "RecordatoriosAgenda" && fila.EntradaAgendaId === id, resumen(dif));
    const aviso = (await avisos(id)).find(x => x.recordatorioAgendaId === fila?.RecordatorioAgendaId);
    ok(t(`${caso}: la API devuelve la fecha esperada y origen Manual`), aviso && instante(aviso) === esperado && aviso.origen === "Manual" && aviso.origenId === null, JSON.stringify(aviso));
  }

  /** Reprograma y comprueba que en la base sólo cambien la fecha y la auditoría de ese aviso. */
  async function reprogramar(d, caso, aviso, inicial, elegir, esperado, nombreCaptura) {
    const antes = foto();
    await page.locator(`[data-aviso-id="${aviso.recordatorioAgendaId}"]`).getByRole("button", { name: "Reprogramar" }).click();
    const r = page.getByRole("dialog").last(), boton = page.getByRole("button", { name: "Reprogramar aviso" });
    await boton.waitFor();
    const actual = `${await r.getByLabel("Anticipación", { exact: true }).inputValue()} ${await r.getByLabel("Unidad").inputValue()}`;
    ok(t(`${caso}: se abre con su anticipación equivalente (${inicial}) y sin cambios no se puede guardar`), actual === inicial && await boton.isDisabled(), actual);
    if (nombreCaptura) await captura(nombreCaptura);
    ok(t(`${caso}: abrirlo no cambia ninguna fila`), (dif => dif.nuevas.length + dif.previas.length === 0)(diferencias(antes, foto())));
    await elegir(r);
    await boton.click();
    await d.getByText("Aviso reprogramado.").waitFor();
    const dif = diferencias(antes, foto()), [nueva, previa] = [dif.nuevas[0]?.fila, dif.previas[0]?.fila];
    const campos = nueva && previa ? Object.keys(nueva).filter(campo => JSON.stringify(nueva[campo]) !== JSON.stringify(previa[campo])).sort() : [];
    ok(t(`${caso}: cambia sólo ese aviso; ninguna otra fila cambia`), dif.nuevas.length === 1 && dif.previas.length === 1 && dif.nuevas[0].tabla === "RecordatoriosAgenda" && nueva.RecordatorioAgendaId === aviso.recordatorioAgendaId && previa.RecordatorioAgendaId === aviso.recordatorioAgendaId, resumen(dif));
    ok(t(`${caso}: en ese aviso cambian sólo la fecha y la auditoría`), campos.join() === "FechaModificacion,FechaProgramadaUtc,UsuarioModificacion", campos.join());
    const final = (await avisos(aviso.entradaAgendaId)).find(x => x.recordatorioAgendaId === aviso.recordatorioAgendaId);
    ok(t(`${caso}: queda en la fecha esperada y conserva el origen ${aviso.origen}`), instante(final) === esperado && ["origen", "origenId", "origenNombre", "fechaCreacion"].every(campo => final[campo] === aviso[campo]), JSON.stringify(final));
  }
  const otra = (cantidad, unidad) => async scope => {
    await opcion(scope, "Otra anticipación").click();
    await scope.getByLabel("Unidad").selectOption(unidad);
    await scope.getByLabel("Anticipación", { exact: true }).fill(String(cantidad));
  };
  const rapida = nombre => scope => opcion(scope, nombre).click();

  // ---------- Entrada recurrente ----------
  // La categoría sugerida para una cita tiene un aviso automático de 2 días antes: se crea en cada repetición.
  const categoria = opciones.tiposEntrada.find(x => x.clasePredeterminada === "Cita" && x.activo);
  await api(`/api/recordatorios-predeterminados/tipos-entrada/${categoria.id}`, "PUT", { recordatorios: [{ baseCalculo: "Inicio", minutosAnticipacion: 2880 }] });
  const tituloSerie = `QA ${sello} SERIE`;
  let d = await abrirAlta(page, { clase: "Cita o audiencia", titulo: tituloSerie, fecha: dia(10), hora: "10:00" });
  await d.getByLabel("Categoría", { exact: true }).selectOption(String(categoria.id));
  await d.getByLabel("Repetir").selectOption("Semanal");
  await d.getByLabel(/Cantidad total/).fill("3");
  const alta = d.getByRole("region", { name: "Avisos al guardar" });
  await opcion(alta, "1 día antes").click();
  await alta.getByRole("button", { name: "Agregar aviso" }).click();
  await d.getByRole("button", { name: "Guardar", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  const filas = foto().get("EntradasAgenda").map(x => JSON.parse(x)).filter(x => x.Titulo === tituloSerie).sort((a, b) => a.FechaInicio.localeCompare(b.FechaInicio));
  const ids = filas.map(x => x.EntradaAgendaId), serieId = filas[0]?.RecurrenciaAgendaId;
  ok(t("serie: el alta crea tres entradas semanales de la misma serie"), filas.map(x => x.FechaInicio).join() === [dia(10), dia(17), dia(24)].join() && serieId && filas.every(x => x.RecurrenciaAgendaId === serieId), JSON.stringify(filas.map(x => [x.FechaInicio, x.RecurrenciaAgendaId])));
  const porEntrada = await Promise.all(ids.map(avisos));
  const automatico = (lista, fecha) => lista.some(x => x.origen === "Categoria" && x.origenId === categoria.id && instante(x) === utc(fecha, "10:00"));
  ok(t("serie: el automático se crea en las tres, 2 días antes de cada una"), [dia(8), dia(15), dia(22)].every((fecha, i) => automatico(porEntrada[i], fecha)));
  ok(t("serie: «1 día antes» elegido en el alta se crea sólo en la primera"), porEntrada.map(x => x.length).join() === "2,1,1" && porEntrada[0].some(x => x.origen === "Manual" && instante(x) === utc(dia(9), "10:00")), porEntrada.map(x => x.length).join());

  d = await abrirDetalle(tituloSerie, 1, ids[1]);
  await agregar(d, "segunda repetición, «1 día antes»", ids[1], rapida("1 día antes"), utc(dia(16), "10:00"));
  await agregar(d, "segunda repetición, «El mismo día»", ids[1], rapida("El mismo día"), utc(dia(17), "10:00"));
  await agregar(d, "segunda repetición, 3 horas", ids[1], otra(3, "Horas"), utc(dia(17), "07:00"));
  await reprogramar(d, "segunda repetición, automático de la categoría a 5 días", porEntrada[1][0], "2 Dias", otra(5, "Dias"), utc(dia(12), "10:00"), "11-serie-reprogramar");

  // ---------- Entrada generada por una regla ----------
  // La categoría avisa 2 días antes; la regla, 2 horas antes. Otra entrada de la misma regla sirve de control.
  const tipo = await api("/api/tipos-entrada-agenda", "POST", { nombre: `QA ${sello} plazo`, descripcion: null, color: null });
  const tipoId = tipo.tipoEntradaAgendaId ?? tipo.id;
  await api(`/api/recordatorios-predeterminados/tipos-entrada/${tipoId}`, "PUT", { recordatorios: [{ baseCalculo: "Inicio", minutosAnticipacion: 2880 }] });
  const tituloRegla = `QA ${sello} REGLA`;
  const { reglaVencimientoId: reglaId } = await api("/api/reglas-vencimiento", "POST", { tipoEntradaAgendaId: tipoId, nombre: tituloRegla, descripcion: null, cantidadDias: 10, tipoComputo: "DiasCorridos", sentidoCalculo: "Despues", prioridadGenerada: "Normal", horaSugerida: "14:00:00", activo: true });
  await api(`/api/recordatorios-predeterminados/reglas-vencimiento/${reglaId}`, "PUT", { recordatorios: [{ baseCalculo: "Vencimiento", minutosAnticipacion: 120 }] });
  const aplicar = async (fechaBase, clave) => (await api(`/api/reglas-vencimiento/${reglaId}/aplicar`, "POST", { fechaBase, origenFechaBase: "Manual", entradaAgendaOrigenId: null, casoOrigenId: null, expedienteOrigenId: null, observacionOrigenId: null, claveIdempotencia: `${sello}-${clave}`, clienteIds: [], casoIds: [], expedienteIds: [], responsableIds: [] })).entrada;
  const generada = await aplicar(hoy, "a");
  const control = await aplicar(dia(5), "b");
  const deRegla = await avisos(generada.entradaAgendaId);
  const porOrigen = origen => deRegla.find(x => x.origen === origen);
  ok(t("regla: genera el vencimiento 10 días después a las 14:00, con un aviso de la categoría y otro de la regla"), generada.fechaVencimiento === dia(10) && generada.horaVencimiento === "14:00:00" && deRegla.length === 2
    && instante(porOrigen("Categoria")) === utc(dia(8), "14:00") && porOrigen("Categoria").origenId === tipoId && instante(porOrigen("Regla")) === utc(dia(10), "12:00") && porOrigen("Regla").origenId === reglaId, JSON.stringify([generada.fechaVencimiento, generada.horaVencimiento, deRegla]));
  const avisosControl = JSON.stringify(await avisos(control.entradaAgendaId));

  d = await abrirDetalle(generada.titulo, 0, generada.entradaAgendaId);
  const referencia = await d.locator("[data-referencia-aviso]").innerText();
  ok(t("regla: la referencia visible es la fecha límite a las 14:00"), referencia === `Según la fecha límite: ${dia(10).split("-").reverse().join("/")}, 14:00.`, referencia);
  await agregar(d, "regla, «1 día antes»", generada.entradaAgendaId, rapida("1 día antes"), utc(dia(9), "14:00"));
  await agregar(d, "regla, 45 minutos", generada.entradaAgendaId, otra(45, "Minutos"), utc(dia(10), "13:15"));
  await reprogramar(d, "aviso de la regla a 4 horas", porOrigen("Regla"), "2 Horas", otra(4, "Horas"), utc(dia(10), "10:00"), "12-regla-reprogramar");
  await reprogramar(d, "aviso de la categoría en la entrada de regla a 3 días", porOrigen("Categoria"), "2 Dias", otra(3, "Dias"), utc(dia(7), "14:00"));
  ok(t("regla: los avisos de otra entrada de la misma regla siguen iguales"), JSON.stringify(await avisos(control.entradaAgendaId)) === avisosControl);

  const serie = foto().get("RecurrenciasAgenda").map(x => JSON.parse(x)).filter(x => x.RecurrenciaAgendaId === serieId);
  ok(t("al terminar, la serie y sus tres entradas siguen registradas"), serie.length === 1 && foto().get("EntradasAgenda").map(x => JSON.parse(x)).filter(x => x.RecurrenciaAgendaId === serieId).length === 3);
  await page.context().close();
}

for (const tabla of ["EntradasAgenda", "RecordatoriosAgenda", "RecurrenciasAgenda"]) if (!TABLAS.includes(tabla)) throw new Error(`No existe la tabla ${tabla}: ${TABLAS.join()}`);
console.log(`Tablas comparadas: ${TABLAS.length}`);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
let interrumpida;
try { for (const tamano of TAMANOS) await circuito(browser, tamano); }
catch (error) { interrumpida = error; console.log(`INTERRUMPIDA: ${error.stack}`); }
finally { await browser.close(); }
const pasaron = resultados.filter(x => x.ok).length;
console.log(`\n${pasaron} de ${resultados.length}${interrumpida ? " (corrida interrumpida)" : ""}`);
fs.writeFileSync(path.join(out, "resultados-serie-regla.json"), JSON.stringify({ fecha: hoy, completa: !interrumpida, tablasComparadas: TABLAS, pasaron, total: resultados.length, resultados }, null, 2) + "\n");
process.exitCode = interrumpida || pasaron !== resultados.length ? 1 : 0;
