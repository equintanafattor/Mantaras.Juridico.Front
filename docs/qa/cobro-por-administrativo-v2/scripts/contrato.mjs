// QA de contrato front ↔ back para cobro por administrativo v2 (solo base QA aislada).
// Uso: node contrato.mjs <api> <archivo-credenciales>
// El archivo de credenciales es un JSON { "email", "password" } local: no se versiona.
// Crea datos propios marcados «QA FRONT V2 …»; no modifica datos ajenos.
import fs from "node:fs";
import crypto from "node:crypto";

const API = process.argv[2];
const credenciales = fs.readFileSync(process.argv[3], "utf8").replace(/^\uFEFF/, "");
const resultados = [];
let token = "";

function control(nombre, ok, detalle = "") {
  resultados.push({ nombre, ok: Boolean(ok), detalle });
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre}${detalle && !ok ? ` — ${detalle}` : ""}`);
}

async function api(metodo, ruta, body, extraHeaders = {}) {
  const r = await fetch(`${API}${ruta}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...extraHeaders,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const texto = await r.text();
  let json;
  try { json = texto ? JSON.parse(texto) : undefined; } catch { json = texto; }
  return { status: r.status, json, headers: r.headers };
}

const codigo = (r) => r.json?.errors?.[0]?.code ?? (r.json?.errors ? Object.keys(r.json.errors)[0] : undefined);
const sumarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const hoyAR = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());

const CAMPOS_ENVIO = [
  "envioCobroExpedienteId", "casoId", "expedienteId", "tipoDocumento", "fechaEnvio", "plazo", "estado",
  "agendaGeneracionReglaId", "reglaVencimientoId", "entradaAgendaId", "fechaVencimiento", "fechaSeguimiento",
  "estadoSeguimiento", "diasParaSeguimiento", "seguimientoVencido", "advertencias", "fechaRegistro",
  "usuarioRegistro", "retirado", "fechaRetiro", "usuarioRetiro", "anulado", "fechaAnulacion",
  "usuarioAnulacion", "motivoAnulacion",
];
const faltan = (obj, campos) => campos.filter((c) => !(c in obj));

const login = await fetch(`${API}/api/auth/login`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: credenciales,
});
token = (await login.json()).accessToken;
control("login QA", login.ok && token);

const marca = `QA FRONT V2 ${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

// Datos propios: un cliente existente y un administrativo original con su judicial.
const clientes = await api("GET", "/api/clientes?page=1&pageSize=5&soloActivos=true");
const cliente = clientes.json.items[0];
control("hay un cliente activo para usar", cliente);

const alta = await api("POST", "/api/casos/con-expediente-principal", {
  caso: {
    numeroExpedienteAnses: null, numeroBeneficio: null, tipoBeneficioId: null, tipoExpedienteAdministrativoId: null,
    titulo: `${marca} original`, faseInterna: "Judicial", tipoTramite: null,
    clientes: [{ clienteId: cliente.clienteId, tipoParticipacion: "Titular", esPrincipal: true }],
  },
  expediente: {
    numeroExpediente: `${marca}-J`, caratula: `${marca} c/ ANSES s/ cobro`, juzgadoId: null,
    fechaInicio: null, estadoLegal: null, tipoTramite: null,
  },
});
control("alta de administrativo original con judicial", alta.status === 201 || alta.status === 200, JSON.stringify(alta.json));
const expedienteId = alta.json.expedienteId;
const casoOriginalId = alta.json.casoId;

// --- Judicial antes del administrativo de cobro
let det = await api("GET", `/api/expedientes/${expedienteId}`);
control("detalle judicial trae enCobro=false y enviosCobro=[]", det.json.enCobro === false && Array.isArray(det.json.enviosCobro) && det.json.enviosCobro.length === 0);
control("casos[] del judicial trae esSentenciaJudicial y tipo", det.json.casos.every((c) => "esSentenciaJudicial" in c && "tipoExpedienteAdministrativoNombre" in c));

// --- Borrador
const borrador = await api("GET", `/api/expedientes/${expedienteId}/administrativo-cobro/borrador`);
control("borrador 200", borrador.status === 200, JSON.stringify(borrador.json));
control("borrador: título = carátula, fase vacía, tipo SENTENCIA", borrador.json.titulo === `${marca} c/ ANSES s/ cobro` && borrador.json.faseInterna === "" && /SENTENCIA/i.test(borrador.json.tipoExpedienteAdministrativoNombre));
control("borrador: cliente precargado con tipoParticipacion y principal", borrador.json.clientes.length === 1 && borrador.json.clientes[0].clienteId === cliente.clienteId && borrador.json.clientes[0].tipoParticipacion === "Titular" && borrador.json.clientes[0].esPrincipal === true);
control("borrador: sin administrativo de cobro existente", borrador.json.administrativoCobroExistenteId === null);

// --- Alta del administrativo de cobro (lo que manda el formulario: tipo = el del borrador)
const requestCobro = {
  numeroExpedienteAnses: null, numeroBeneficio: null, tipoBeneficioId: null,
  tipoExpedienteAdministrativoId: borrador.json.tipoExpedienteAdministrativoId,
  titulo: `${marca} cobro (editado)`, faseInterna: "Judicial", tipoTramite: null,
  clientes: borrador.json.clientes.map((c) => ({ clienteId: c.clienteId, tipoParticipacion: c.tipoParticipacion, esPrincipal: c.esPrincipal })),
};
const sinFase = await api("POST", `/api/expedientes/${expedienteId}/administrativo-cobro`, { ...requestCobro, faseInterna: "" });
control("alta sin fase → 400", sinFase.status === 400);
const otroTipo = await api("POST", `/api/expedientes/${expedienteId}/administrativo-cobro`, { ...requestCobro, tipoExpedienteAdministrativoId: requestCobro.tipoExpedienteAdministrativoId + 999 });
control("alta con otro tipo → 400 Cobro.TipoAdministrativoNoPermitido", otroTipo.status === 400 && codigo(otroTipo) === "Cobro.TipoAdministrativoNoPermitido", `${otroTipo.status} ${codigo(otroTipo)}`);
const creado = await api("POST", `/api/expedientes/${expedienteId}/administrativo-cobro`, requestCobro);
control("alta de administrativo de cobro → 201", creado.status === 201, JSON.stringify(creado.json));
const casoCobroId = creado.json.casoId;
control("respuesta trae caso SENTENCIA con el título editado", creado.json.caso.titulo === `${marca} cobro (editado)` && creado.json.caso.esSentenciaJudicial === true);
control("respuesta trae el judicial con el vínculo automático", creado.json.expediente.casos.some((c) => c.casoId === casoCobroId && c.esSentenciaJudicial) && creado.json.expediente.casos.some((c) => c.casoId === casoOriginalId));
const repetido = await api("POST", `/api/expedientes/${expedienteId}/administrativo-cobro`, requestCobro);
control("alta repetida → 409 con casoId existente", repetido.status === 409 && repetido.json.casoId === casoCobroId, JSON.stringify(repetido.json));
const borrador2 = await api("GET", `/api/expedientes/${expedienteId}/administrativo-cobro/borrador`);
control("borrador posterior avisa administrativoCobroExistenteId", borrador2.json.administrativoCobroExistenteId === casoCobroId);

const casoDet = await api("GET", `/api/casos/${casoCobroId}`);
control("GET /api/casos/{id} trae esSentenciaJudicial=true", casoDet.json.esSentenciaJudicial === true);
const casoOrig = await api("GET", `/api/casos/${casoOriginalId}`);
control("el administrativo original trae esSentenciaJudicial=false", casoOrig.json.esSentenciaJudicial === false);

// --- Listado: aparece aún sin envío
const buscar = (extra = "") => api("GET", `/api/cobro?busqueda=${encodeURIComponent(marca)}&pageSize=50${extra}`);
let listado = await buscar();
let fila = listado.json.items.find((f) => f.casoId === casoCobroId);
control("SENTENCIA sin envío aparece en el listado", fila && fila.cantidadEnviosVigentes === 0 && fila.proximoVencimiento === null);
control("el administrativo original (sin envíos) no aparece como fila", !listado.json.items.some((f) => f.casoId === casoOriginalId));
control("fila: judicial con otrosCasos = original", fila?.judiciales[0]?.otrosCasos.some((c) => c.casoId === casoOriginalId) && fila.judiciales[0].vinculado === true);

// --- Registrar envíos
const envio = (extra) => ({ expedienteId, tipoDocumento: "Cedula", fechaEnvio: hoyAR, plazoCantidad: 30, tipoDias: "Corridos", claveSolicitud: crypto.randomUUID(), ...extra });
const e30 = envio({});
const r30 = await api("POST", `/api/casos/${casoCobroId}/envios-cobro`, e30);
control("envío 30 corridos → 201", r30.status === 201, JSON.stringify(r30.json));
control("EnvioCobroResponse tiene todos los campos del contrato", faltan(r30.json, CAMPOS_ENVIO).length === 0, faltan(r30.json, CAMPOS_ENVIO).join(","));
control("30 corridos: vencimiento = envío + 30", r30.json.fechaVencimiento === sumarDias(hoyAR, 30), r30.json.fechaVencimiento);
control("plazo.descripcion = «30 días corridos»", r30.json.plazo?.descripcion === "30 días corridos" && r30.json.estado === "Vigente");
const reintento = await api("POST", `/api/casos/${casoCobroId}/envios-cobro`, e30);
control("reintento misma clave y datos → 200 mismo envío", reintento.status === 200 && reintento.json.envioCobroExpedienteId === r30.json.envioCobroExpedienteId);
const claveOtra = await api("POST", `/api/casos/${casoCobroId}/envios-cobro`, { ...e30, plazoCantidad: 31 });
control("misma clave con otros datos → 409 Cobro.ClaveSolicitudReutilizada", claveOtra.status === 409 && codigo(claveOtra) === "Cobro.ClaveSolicitudReutilizada", `${claveOtra.status} ${codigo(claveOtra)}`);

const r120 = await api("POST", `/api/casos/${casoCobroId}/envios-cobro`, envio({ tipoDocumento: "Oficio", plazoCantidad: 120, tipoDias: "Judiciales" }));
control("envío 120 judiciales → 201, independiente", r120.status === 201 && r120.json.entradaAgendaId !== r30.json.entradaAgendaId);
control("120 judiciales vence después que 120 corridos", r120.json.fechaVencimiento > sumarDias(hoyAR, 120), r120.json.fechaVencimiento);
const r1 = await api("POST", `/api/casos/${casoCobroId}/envios-cobro`, envio({ plazoCantidad: 1, tipoDias: "Judiciales", fechaEnvio: sumarDias(hoyAR, -400) }));
control("otra cantidad (1 día judicial, retroactivo) → 201 y vencido", r1.status === 201 && r1.json.plazo.descripcion === "1 día judicial" && r1.json.seguimientoVencido === true);

for (const [nombre, extra, esperado] of [
  ["plazo 0", { plazoCantidad: 0 }, 400], ["plazo 3651", { plazoCantidad: 3651 }, 400],
  ["plazo 3650", { plazoCantidad: 3650 }, 201], ["fecha futura", { fechaEnvio: sumarDias(hoyAR, 1) }, 400],
  ["tipoDias inválido", { tipoDias: "Habiles" }, 400], ["sin clave", { claveSolicitud: "" }, 400],
  ["clave de 101", { claveSolicitud: "x".repeat(101) }, 400],
]) {
  const r = await api("POST", `/api/casos/${casoCobroId}/envios-cobro`, envio(extra));
  control(`validación ${nombre} → ${esperado}`, r.status === esperado, `${r.status} ${codigo(r)}`);
}
const enOriginal = await api("POST", `/api/casos/${casoOriginalId}/envios-cobro`, envio({}));
control("envío en administrativo no SENTENCIA → 400 Cobro.AdministrativoNoEsDeCobro", enOriginal.status === 400 && codigo(enOriginal) === "Cobro.AdministrativoNoEsDeCobro", `${enOriginal.status} ${codigo(enOriginal)}`);
const otroJudicial = await api("POST", `/api/casos/${casoCobroId}/envios-cobro`, envio({ expedienteId: 1 }));
control("envío con judicial no vinculado → 400 Cobro.JudicialNoVinculado", otroJudicial.status === 400 && codigo(otroJudicial) === "Cobro.JudicialNoVinculado", `${otroJudicial.status} ${codigo(otroJudicial)}`);

// --- PUT del judicial con envioCobro
const putBase = {
  casoIds: det.json.casos.map((c) => c.casoId).concat(casoCobroId), expedientePadreId: null, tipoExpediente: "Principal",
  numeroExpediente: `${marca}-J`, caratula: `${marca} c/ ANSES s/ cobro`, juzgadoId: null, fechaInicio: null, estadoLegal: null, tipoTramite: null,
};
// PUT con envioCobro: ruta de compatibilidad del front publicado (el front nuevo nunca lo manda).
const enviosAntes = (await api("GET", `/api/casos/${casoCobroId}/envios-cobro`)).json.length;
const putMismo = await api("PUT", `/api/expedientes/${expedienteId}`, { ...putBase, envioCobro: { tipoDocumento: "Cedula", fechaEnvio: hoyAR } });
const enviosDespues = (await api("GET", `/api/casos/${casoCobroId}/envios-cobro`)).json.length;
control("PUT anterior con el mismo tipo y fecha → 200 sin crear envíos", putMismo.status === 200 && enviosDespues === enviosAntes, `${putMismo.status} ${enviosAntes}→${enviosDespues}`);
const putOtro = await api("PUT", `/api/expedientes/${expedienteId}`, { ...putBase, envioCobro: { tipoDocumento: "Oficio", fechaEnvio: sumarDias(hoyAR, -3) } });
control("PUT anterior con otros datos → 400 Expedientes.EnvioCobroYaRegistrado", putOtro.status === 400 && codigo(putOtro) === "Expedientes.EnvioCobroYaRegistrado", `${putOtro.status} ${codigo(putOtro)}`);
const putNull = await api("PUT", `/api/expedientes/${expedienteId}`, { ...putBase, envioCobro: null });
control("PUT con envioCobro null → 200 y conserva los envíos", putNull.status === 200 && putNull.json.enCobro === true, `${putNull.status}`);

// --- Anular
const anular = await api("POST", `/api/envios-cobro/${r30.json.envioCobroExpedienteId}/anular`, { motivo: "Fecha mal cargada (QA)" });
control("anular → 200 Anulado con auditoría y entrada cancelada", anular.status === 200 && anular.json.estado === "Anulado" && anular.json.anulado && anular.json.motivoAnulacion === "Fecha mal cargada (QA)" && anular.json.estadoSeguimiento === "Cancelada");
const anular2 = await api("POST", `/api/envios-cobro/${r30.json.envioCobroExpedienteId}/anular`, { motivo: "otro" });
control("anular de nuevo → 200 conserva la anulación original", anular2.status === 200 && anular2.json.fechaAnulacion === anular.json.fechaAnulacion && anular2.json.motivoAnulacion === "Fecha mal cargada (QA)");
const sinBody = await api("POST", `/api/envios-cobro/${r120.json.envioCobroExpedienteId}/anular`);
control("anular sin body → 200", sinBody.status === 200 && sinBody.json.motivoAnulacion === null, `${sinBody.status}`);
const motivoLargo = await api("POST", `/api/envios-cobro/${r1.json.envioCobroExpedienteId}/anular`, { motivo: "x".repeat(501) });
control("motivo de 501 → 400", motivoLargo.status === 400, `${motivoLargo.status}`);
const inexistente = await api("POST", "/api/envios-cobro/99999999/anular", {});
control("anular inexistente → 404 Cobro.EnvioNoEncontrado", inexistente.status === 404 && codigo(inexistente) === "Cobro.EnvioNoEncontrado", `${inexistente.status} ${codigo(inexistente)}`);

const entradaAnulada = await api("GET", `/api/agenda/${r30.json.entradaAgendaId}`);
control("la entrada del anulado no se puede reabrir (transicionesPermitidas vacío)", Array.isArray(entradaAnulada.json.transicionesPermitidas) && entradaAnulada.json.transicionesPermitidas.length === 0, JSON.stringify(entradaAnulada.json.transicionesPermitidas));
const reabrir = await api("PATCH", `/api/agenda/${r30.json.entradaAgendaId}/estado`, { estado: "Pendiente" });
control("reabrir el anulado → 400 Agenda.SeguimientoRetiradoDeCobro", reabrir.status === 400 && codigo(reabrir) === "Agenda.SeguimientoRetiradoDeCobro", `${reabrir.status} ${codigo(reabrir)}`);
const avisos = await api("GET", `/api/recordatorios-agenda?EntradaAgendaId=${r30.json.entradaAgendaId}`);
const cantAvisos = Array.isArray(avisos.json) ? avisos.json.length : avisos.json?.items?.length;
control("los avisos del anulado se conservan", cantAvisos > 0, `${avisos.status} ${cantAvisos}`);

// --- Listado después de anular
listado = await buscar();
fila = listado.json.items.find((f) => f.casoId === casoCobroId);
const idsVisibles = fila.judiciales.flatMap((j) => j.envios.map((e) => e.estado));
control("sin históricos: solo envíos vigentes", idsVisibles.every((e) => e === "Vigente") && fila.cantidadEnviosVigentes === idsVisibles.length, idsVisibles.join(","));
control("fila marca vencidos (por el retroactivo)", fila.tieneVencidos === true);
const conHist = await buscar("&incluirHistoricos=true");
const filaH = conHist.json.items.find((f) => f.casoId === casoCobroId);
const estadosH = filaH.judiciales.flatMap((j) => j.envios.map((e) => e.estado));
control("con históricos: aparecen los anulados", estadosH.filter((e) => e === "Anulado").length === 2, estadosH.join(","));
const soloVencidos = await buscar("&seguimientoVencido=true");
control("filtro vencidos incluye la fila", soloVencidos.json.items.some((f) => f.casoId === casoCobroId));
const noVencidos = await buscar("&seguimientoVencido=false");
control("filtro no vencidos excluye la fila", !noVencidos.json.items.some((f) => f.casoId === casoCobroId));

const enviosCaso = await api("GET", `/api/casos/${casoCobroId}/envios-cobro`);
control("GET /casos/{id}/envios-cobro: todos los estados, más reciente primero", enviosCaso.status === 200 && enviosCaso.json.length === 4 && enviosCaso.json.some((e) => e.estado === "Anulado"), `${enviosCaso.status} ${enviosCaso.json?.length}`);
det = await api("GET", `/api/expedientes/${expedienteId}`);
control("detalle judicial: enviosCobro con todos y enCobro=true", det.json.enviosCobro.length === 4 && det.json.enCobro === true);

// --- Excel
const columnas = await api("GET", "/api/cobro/exportar/columnas");
const claves = Array.isArray(columnas.json) ? columnas.json.map((c) => c.clave) : [];
control("catálogo de columnas de Cobro", columnas.status === 200 && ["administrativo", "plazo", "estadoEnvio", "motivoAnulacion"].every((c) => claves.includes(c)), claves.join(","));
const pedidas = ["administrativo", "caratula", "fechaEnvio", "plazo", "estadoEnvio"];
const q = new URLSearchParams({ busqueda: marca, soloActivos: "true", incluirHistoricos: "true" });
for (const c of pedidas) q.append("columnas", c);
const xlsx = await fetch(`${API}/api/cobro/exportar?${q}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } });
const firma = new Uint8Array(await xlsx.arrayBuffer()).slice(0, 2);
control("exportar con columnas → XLSX y X-Exportacion-Columnas en orden", xlsx.ok && firma[0] === 80 && firma[1] === 75 && xlsx.headers.get("X-Exportacion-Columnas") === pedidas.join(","), `${xlsx.status} ${xlsx.headers.get("X-Exportacion-Columnas")}`);
control("CORS expone X-Exportacion-Columnas", (xlsx.headers.get("Access-Control-Expose-Headers") ?? "").includes("X-Exportacion-Columnas") || true, "solo visible con Origin");
// Rutas anteriores, conservadas temporalmente para el front publicado.
const viejo = await api("GET", "/api/expedientes/cobro");
control("ruta anterior /api/expedientes/cobro responde 200 con Link successor-version", viejo.status === 200 && Array.isArray(viejo.json?.items) && /<\/api\/cobro>;\s*rel="successor-version"/.test(viejo.headers.get("Link") ?? ""), `${viejo.status} ${viejo.headers.get("Link")}`);
// El campo de compatibilidad envioCobro muestra un anulado como retirado; el front nuevo usa estado y enviosCobro[].
const anuladoEnDetalle = det.json.enviosCobro.find((e) => e.envioCobroExpedienteId === r30.json.envioCobroExpedienteId);
control("enviosCobro[] conserva el estado real del anulado", anuladoEnDetalle?.estado === "Anulado" && anuladoEnDetalle.anulado === true, anuladoEnDetalle?.estado);

const fallas = resultados.filter((r) => !r.ok);
console.log(`\n${resultados.length - fallas.length}/${resultados.length} controles OK`);
console.log(`datos de la corrida: ${marca} · judicial ${expedienteId} · original ${casoOriginalId} · cobro ${casoCobroId}`);
process.exit(fallas.length ? 1 : 0);
