# Propuesta de contrato: elegir columnas en la exportación Excel

Estado: **confirmado por backend** en `Mantaras.Juridico.Back/docs/brief-front-excel-columnas.md` (rama `feat/excel-columnas`, sin desplegar). Ese documento manda: catálogo expuesto por el servidor, encabezado `X-Exportacion-Columnas` y Cobro sin selección (`400 Exportacion.SeleccionNoDisponible`). Lo que sigue es la propuesta original, que se conserva como antecedente. La verificación del frontend está en [docs/qa/excel-columnas](qa/excel-columnas/README.md).

El endpoint actual (`ExportacionesController`, commit `255502e`) genera columnas fijas. Además ignora los parámetros que no conoce, así que hoy un `columnas=…` se descartaría en silencio y saldría el archivo estándar. Por eso el frontend **no envía la selección** hasta que backend confirme el soporte: cada configuración tiene `seleccionEnServidor: false` y, mientras tanto, el botón exporta directo las columnas actuales, sin modal.

## Parámetro

Se agrega a los cuatro GET existentes, sin cambiar los filtros, el orden, el límite de 5000 filas ni los errores actuales:

- `/api/clientes/exportar`
- `/api/casos/exportar`
- `/api/expedientes/exportar`
- `/api/expedientes/cobro/exportar`

| Caso | Comportamiento pedido |
| --- | --- |
| Sin `columnas` | Igual que hoy: las columnas fijas actuales. Así el cambio es compatible. |
| `columnas=dni&columnas=cuil` (clave repetida; en ASP.NET, `string[] Columnas`) | Solo esas columnas. Se escriben en el orden del catálogo de abajo y los duplicados se ignoran. |
| Una clave desconocida para ese listado | `400` con `Exportacion.ColumnaDesconocida`, y el mensaje nombra la clave. **No ignorarla.** |
| `columnas` presente pero sin ninguna clave válida (por ejemplo, `columnas=`) | `400` con `Exportacion.SinColumnas`. El frontend ya exige al menos una columna, pero el servidor también tiene que validarlo. |

El frontend ya muestra el mensaje de cualquier `400` dentro de la modal.

## Exclusiones

No se exponen, en ningún listado: `Cliente.ClaveSeguridadSocial`, contraseñas, tokens ni otros datos de usuarios y sesión. Los montos de la hoja resumen (haber inicial, movilidad, retroactivo) tampoco entran en esta propuesta, porque no forman parte de los listados. Si se quieren, se tratan aparte.

## Catálogo propuesto

**Actual** = la columna ya está en el archivo de hoy. Las claves son las que el frontend tiene en `src/lib/exportaciones/columnas.ts`.

### Clientes (`ClienteResponse`)

| Clave | Encabezado | Origen | Actual |
| --- | --- | --- | :-: |
| cliente | Cliente | NombreCompleto | ✓ |
| dni | DNI | Dni | ✓ |
| cuil | CUIL | Cuil | ✓ |
| fechaNacimiento | Fecha de nacimiento | FechaNacimiento (solo fecha) | |
| telefono | Teléfono | Telefono | ✓ |
| celular | Celular | Celular | ✓ |
| email | Correo electrónico | Email | ✓ |
| domicilio | Domicilio | Domicilio | |
| localidad | Localidad | Localidad | |
| provincia | Provincia | Provincia | |
| derivadoPor | Derivado por | DerivadoPor | |
| derivadoPorTelefono | Teléfono de quien derivó | DerivadoPorTelefono | |
| derivadoPorEmail | Correo de quien derivó | DerivadoPorEmail | |
| fechaAlta | Fecha de alta | FechaCreacion, en hora argentina (solo fecha) | |
| estado | Estado | Activo → Activo / Inactivo | ✓ |

### Administrativos (`CasoResponse`)

| Clave | Encabezado | Origen | Actual |
| --- | --- | --- | :-: |
| expedienteAdministrativo | Expediente administrativo | Titulo | ✓ |
| clientePrincipal | Cliente principal | Clientes[EsPrincipal].NombreCompleto | ✓ |
| dniPrincipal | DNI del principal | Clientes[EsPrincipal].Dni | |
| cuilPrincipal | CUIL del principal | Clientes[EsPrincipal].Cuil | |
| clientes | Clientes y participación | «Nombre (Participación)» separados por «; » | |
| numeroExpedienteAnses | N.º expediente ANSES | NumeroExpedienteAnses | ✓ |
| numeroBeneficio | N.º beneficio | NumeroBeneficio | ✓ |
| tipoExpediente | Tipo de expediente | TipoExpedienteAdministrativoNombre | ✓ |
| tipoBeneficio | Tipo de beneficio | TipoBeneficioNombre | ✓ |
| tipoTramite | Tipo de trámite | TipoTramite | |
| fase | Fase | FaseInterna | ✓ |
| fechaAlta | Fecha de alta | FechaCreacion, en hora argentina | |
| fechaModificacion | Última modificación | FechaModificacion, en hora argentina | |
| estado | Estado | Activo | ✓ |

### Judiciales (`ExpedienteListadoResponse`)

| Clave | Encabezado | Origen | Actual |
| --- | --- | --- | :-: |
| caratula | Carátula | Caratula | ✓ |
| numeroExpediente | N.º expediente | NumeroExpediente | ✓ |
| juzgado | Juzgado | JuzgadoNombre | ✓ |
| tipo | Tipo | TipoExpediente | ✓ |
| estadoLegal | Estado legal | EstadoLegal | ✓ |
| fechaInicio | Fecha de inicio | FechaInicio | ✓ |
| tipoTramite | Tipo de trámite | TipoTramite | |
| clientes | Clientes | Clientes[].NombreCompleto separados por «; » | |
| clientePrincipal | Cliente principal | Clientes[ClienteId == ClientePrincipalId] | |
| administrativos | Expedientes administrativos | Casos[].Titulo separados por «; » | |
| numeroBeneficio | N.º beneficio | Casos[].NumeroBeneficio, sin repetir, separados por «; » | |
| enCobro | En cobro | Sí / No. Propuesta: tiene EnvioCobro y no está retirado (a confirmar) | |
| fechaAlta | Fecha de alta | FechaCreacion, en hora argentina | |
| fechaModificacion | Última modificación | FechaModificacion, en hora argentina | |
| estado | Estado | Activo | ✓ |

Una aclaración sobre el tipo: hoy el archivo escribe `TipoExpediente.ToString()` (por ejemplo, «Apelacion»). Convendría escribirlo con tilde, como en la pantalla.

### Cobro (`ExpedienteCobroResponse`): solo las columnas actuales

Cobro se está rediseñando en otra rama. El frontend mantiene su configuración aparte, en `src/lib/exportaciones/columnasCobro.ts`, y por ahora ofrece **solo las 13 columnas que el endpoint ya entrega**, con estas claves. No se proponen columnas nuevas hasta que el rediseño se integre. Con eso, la selección de Cobro consiste solo en elegir entre las columnas existentes.

| Clave | Encabezado |
| --- | --- |
| clientes | Clientes |
| clientePrincipal | Cliente principal |
| caratula | Carátula |
| numeroExpediente | N.º expediente |
| documento | Documento |
| fechaEnvio | Fecha de envío |
| vencimiento | Vencimiento |
| fechaAgendaReferencia | Fecha en Agenda (referencia) |
| estadoSeguimiento | Estado del seguimiento |
| estadoJudicial | Estado del judicial |
| retirado | Retirado de cobro |
| fechaRetiro | Fecha de retiro |
| retiradoPor | Retirado por |

## Preguntas para backend

1. ¿Están de acuerdo con usar la clave repetida, o prefieren `columnas=a,b`? El frontend cambia una sola función (`consultaExportacion`).
2. ¿El catálogo lo mantiene cada lado por separado (como ahora), o backend expone `GET /api/{listado}/exportar/columnas` para que el frontend lo lea? Con un endpoint de catálogo, el frontend dejaría de duplicar las claves.
3. ¿Agregan un encabezado de confirmación (por ejemplo, `X-Exportacion-Columnas` con las claves aplicadas, expuesto por CORS) para que el frontend detecte un servidor que no aplicó la selección?
4. En Judiciales, ¿cómo se define «En cobro»?
5. `LibroExcel` comenta que las proyecciones tienen menos de 26 columnas. El máximo propuesto es 15, pero conviene confirmar que la letra de columna del autofiltro siga siendo correcta.

## Para activarlo en el frontend

Cuando el endpoint esté desplegado, poner `seleccionEnServidor: true` en la configuración del listado que corresponda. Recién ahí el botón abre la modal de columnas y envía `columnas`. Antes de dar la funcionalidad por terminada se prueba en el navegador, en escritorio y en celular: marcar y quitar todas, cero columnas, filtros, errores, y que las columnas del archivo coincidan exactamente con la selección.
