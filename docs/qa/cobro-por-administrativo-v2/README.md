# QA — Cobro por administrativo (v2)

Rama `feat/cobro-por-administrativo-v2` en front y back, creada desde `origin/main` en esta PC. Es una reconstrucción: **la QA de la notebook no valida este código**. Todo lo que figura acá se probó sobre esta implementación.

Se probó contra la **API real** de esa rama (`http://localhost:5098`), sobre la base QA aislada `qa_cobro_v2`, con el front local en `http://localhost:3000`. No se usaron respuestas simuladas. Fecha: 2026-12-23.

| Suite | Resultado | Salida |
|---|---|---|
| Contrato HTTP front ↔ back | **62/62 OK** | [`salida-contrato.txt`](salida-contrato.txt) |
| Filas del Excel de Cobro | **9/9 OK** | [`salida-excel-filas.txt`](salida-excel-filas.txt) |
| Navegador, front nuevo, escritorio (1440×900) y celular (390×844, táctil) | **106/106 OK**, sin errores de consola | [`salida-ui.txt`](salida-ui.txt), [`resultados-ui.json`](resultados-ui.json), [`capturas/`](capturas/) |
| Navegador, **front publicado** (`origin/main`, `e052386`) contra el back nuevo, en los mismos dos tamaños | **38/38 OK**, sin errores de consola ni respuestas de error de la API | [`salida-front-publicado.txt`](salida-front-publicado.txt), [`resultados-front-publicado.json`](resultados-front-publicado.json), [`capturas/front-publicado/`](capturas/front-publicado/) |
| Navegador, **reglas de las rutas anteriores** (judicial con dos administrativos comunes y judicial con dos envíos vigentes), con los dos fronts turnándose, en los dos tamaños | **32/32 OK**, sin errores de consola fuera de los 400 esperados | [`salida-reglas.txt`](salida-reglas.txt), [`resultados-reglas.json`](resultados-reglas.json), [`capturas/reglas-anteriores/`](capturas/reglas-anteriores/) |
| Tests unitarios del front (`node --test tests/*.test.mjs`) | 151/152 | Falla 1 test previo, ver más abajo |

`tsc --noEmit` y `eslint src` corren sin errores. Todas las suites se repitieron después del último ajuste del back sobre las rutas anteriores (envío ambiguo y quitar con varios envíos).

Contrato del backend: `Mantaras.Juridico.Back/docs/brief-front-cobro-por-administrativo-v2.md`.

## Modelo

- Cada envío pertenece a un **administrativo** y a un **judicial**. Los envíos nuevos solo se registran en administrativos de tipo **SENTENCIA JUDICIAL** vinculados a ese judicial.
- El administrativo de cobro se crea **desde el judicial**:
  - el backend sugiere los datos: la carátula como título, los clientes de los administrativos del judicial y el tipo SENTENCIA JUDICIAL, que queda fijo;
  - el usuario los edita y elige la fase;
  - el vínculo con el judicial se crea automáticamente.
- Si el judicial ya tiene un administrativo de cobro, el front ofrece abrirlo en lugar de crear otro (409 con `casoId`).
- Cada envío tiene su propio seguimiento en Agenda. El plazo es de 30 días, de 120 o de otra cantidad entre 1 y 3650, contados en días **corridos** o **judiciales** desde la fecha de envío. Los judiciales no cuentan los fines de semana ni los días inhábiles activos.
- **Anular** un envío cancela su seguimiento, conserva fechas, avisos y auditoría, y no toca los demás envíos. Para corregir un envío, se anula y se registra uno nuevo.
- Los envíos anteriores a la migración no tienen plazo: se muestran como **«Plazo no registrado»**, con su fecha de Agenda tal cual. Los tres de producción están **retirados**: no se pueden anular ni reabrir, y no generan seguimientos nuevos.

## Listado y Excel: por qué no tienen las mismas filas

**El listado (`/cobro`) agrupa por administrativo.** Muestra una tarjeta por administrativo, con sus clientes, sus judiciales y, dentro de cada judicial, los envíos de ese administrativo.

- Aparecen **siempre** los administrativos SENTENCIA JUDICIAL, aunque todavía no tengan judicial ni envíos.
- Los administrativos de otro tipo aparecen solo con «Incluir anulados y retirados», y únicamente si tienen envíos históricos atribuidos. En ese caso se marcan como «solo historial».
- Un judicial compartido aparece una sola vez, bajo el administrativo al que pertenece el envío. Los demás administrativos del judicial se nombran como «También en».
- El contador del pie cuenta **administrativos**, no envíos.

**El Excel de Cobro tiene una fila por envío.** Si un administrativo tiene tres envíos, el archivo trae tres filas. Las columnas del administrativo y de los clientes se repiten en cada una.

**Qué se exporta de un administrativo sin envíos visibles:** una sola fila, con los datos del administrativo y de sus clientes, y con todas las columnas del envío vacías: documento, fecha de envío, plazo, vencimiento, estados, auditoría. Hay dos casos:

| Situación | Columnas del judicial | Columnas del envío |
|---|---|---|
| SENTENCIA JUDICIAL **con** judicial pero sin envíos | Carátulas y números de sus judiciales, unidos con «; » | Vacías |
| SENTENCIA JUDICIAL **sin** judicial vinculado | Vacías | Vacías |

«Sin envíos visibles» depende del filtro: sin «Incluir anulados y retirados», un administrativo SENTENCIA JUDICIAL que solo tiene envíos anulados o retirados sale en una fila vacía. Con el filtro activo, sale con una fila por cada envío histórico.

Un administrativo que **no** es SENTENCIA JUDICIAL y solo tiene envíos históricos no aparece en el Excel sin ese filtro, igual que en el listado. Backend confirmó estos tres comportamientos.

Lo demás:

- **Filtros:** el Excel usa los mismos que el listado (búsqueda, inactivos, vencidos e históricos) y exporta todos los resultados, no solo la página visible.
- **Selección de columnas:** funciona igual que en los otros listados. El servidor entrega el catálogo de 27 columnas, de las cuales 12 son predeterminadas.
- **Aviso en pantalla:** la ventana de exportación de Cobro aclara que hay una fila por envío y qué pasa con los administrativos sin envíos visibles.
- **Límite:** 5.000, que el backend cuenta tanto en administrativos como en filas.
- **Otros listados:** los Excel de Clientes, Administrativos y Judiciales no cambian. En Judiciales, «En cobro» ahora significa «tiene algún envío vigente».

Verificado en [`scripts/excel-filas.mjs`](scripts/excel-filas.mjs) ([salida](salida-excel-filas.txt)): una fila vacía para el SENTENCIA que solo tiene un envío retirado, tres filas con «Plazo no registrado» al incluir históricos, el envío del judicial compartido una sola vez, y una fila con judicial y envío vacíos para un SENTENCIA sin judicial. Ejemplos de archivos descargados desde la UI: [`excel/`](excel/).

## Compatibilidad entre versiones del front y del back

**Decisión (backend, a pedido de la usuaria):** durante la transición, el back nuevo **conserva las rutas anteriores** de Cobro junto a las nuevas. Así el front publicado sigue funcionando aunque el back se despliegue primero. El front nuevo no usa las rutas anteriores.

| Ruta anterior | Comportamiento en el back nuevo |
|---|---|
| `GET /api/expedientes/cobro` | Sigue listando una fila por judicial, con los mismos parámetros, incluido `incluirRetirados`. |
| `GET /api/expedientes/cobro/exportar` | Devuelve el archivo fijo de 13 columnas. Si se le pasa `columnas`, responde 400 `Exportacion.SeleccionNoDisponible`, igual que antes. |
| `PATCH /api/expedientes/{id}/quitar-de-cobro` | Con **un** envío vigente, lo retira. Con **dos o más**, responde 400 `Expedientes.QuitarDeCobroVariosEnvios` y no cambia nada: cada envío se gestiona desde su administrativo en el front nuevo. |
| `PUT /api/expedientes/{id}` con `envioCobro` | Con el mismo tipo y la misma fecha no cambia nada. Con otros datos responde 400 `Expedientes.EnvioCobroYaRegistrado`, aunque el envío existente esté anulado. Registra un envío nuevo solo si el administrativo es **inequívoco**: el único SENTENCIA JUDICIAL vinculado o, si no hay ninguno, el único administrativo vinculado. El plazo es de 120 días judiciales. Si no es inequívoco, responde 400 `Expedientes.EnvioCobroAdministrativoAmbiguo` y **no guarda nada** de la edición. |

- **Encabezado y log:** las respuestas de las rutas anteriores llevan `Link: </api/cobro>; rel="successor-version"` y quedan registradas en el log `Mantaras.Juridico.Cobro.RutasAnteriores`, para saber cuándo ya nadie las usa.
- **Campo de compatibilidad:** `envioCobro` es el envío vigente o, si no queda ninguno, el último retirado o anulado. Un envío anulado aparece como `retirado: true`, con `fechaRetiro` igual a la fecha de anulación. **El front nuevo no usa ese campo:** lee `estado` y `enviosCobro[]`, que conservan el dato real. El contrato lo verifica en el control «enviosCobro[] conserva el estado real del anulado».

| Combinación | Resultado |
|---|---|
| Front publicado + back nuevo | **Funciona.** El recorrido en navegador da 38/38: listado y filtros, registrar el envío desde el judicial, guardar el judicial sin duplicar el envío, quitar de cobro, incluir retirados, Excel fijo de 13 columnas y el escenario sintético con un judicial por fila. En los casos que el back rechaza (administrativo ambiguo, varios envíos vigentes), el front publicado muestra el mensaje del back en el diálogo, que sigue abierto, y no se guarda nada. |
| Front nuevo + back nuevo | **Funciona.** Es la combinación principal de esta QA. |
| Front nuevo + back viejo | No funciona: el listado de Cobro muestra «todavía no está disponible» (404) y el detalle judicial no ofrece crear el administrativo de cobro. No se pierden datos. **Por eso el back se despliega primero.** |

**Orden de despliegue:** primero el back, porque la migración corre al iniciar la API y las rutas anteriores mantienen funcionando el front publicado. Después, el front nuevo. Las rutas anteriores se quitan en una entrega posterior, cuando el log confirme que ya no se usan.

## Plan de recuperación

**No hay reversión sin pérdida.** Si algo falla después del despliegue, primero se **corrige hacia adelante**. Restaurar un backup es el último recurso y obliga a rescatar a mano lo que se escribió después.

**1. Si falla el front nuevo:** se vuelve a publicar el front anterior (`origin/main`, `e052386`) sobre el **mismo back nuevo**.
- Es la combinación probada en «Front publicado + back nuevo» (38/38 y 32/32) y no toca la base.
- Lo registrado con el front nuevo se conserva. Los envíos anulados y los administrativos con varios envíos no se pueden gestionar desde el front anterior, que muestra el error del back sin guardar nada, pero no se pierden.

**2. Si falla el back:** se corrige el back con una entrega nueva y se mantiene la base migrada.
- No se fuerza el `Down` de la migración. Falla a propósito si algún envío tiene anulación, plazo o clave, o si un judicial tiene más de un envío activo. Como el `PUT` anterior también guarda plazo y clave, cualquier envío registrado después del despliegue lo bloquea.
- El esquema anterior no puede representar varios envíos por judicial, anulaciones ni plazos distintos de 120 días judiciales.

**3. Solo si no hay forma de corregir hacia adelante: restaurar el backup previo al despliegue.** Eso borra **todo** lo escrito después, no solo Cobro: clientes, administrativos, judiciales, Agenda, avisos y usuarios. Para no perder esas escrituras:
1. Detener la API o dejarla sin escrituras, para que nada cambie durante la recuperación.
2. Tomar un backup completo de la base **en su estado actual**, antes de restaurar nada, y conservarlo hasta terminar.
3. Identificar las escrituras posteriores al despliegue a partir de ese backup. No hay una tabla de auditoría aparte:
   - **Tablas con auditoría** (`FechaCreacion`, `UsuarioCreacion`, `FechaModificacion` y `UsuarioModificacion`): Casos, Expedientes, Clientes, EnviosCobroExpedientes, EntradasAgenda, RecordatoriosAgenda, AgendaGeneracionesReglas, RecurrenciasAgenda, ReglasVencimiento, Juzgados, DiasInhabiles, OpcionesCatalogo, RelacionesFamiliares y los tipos.
   - **EnviosCobroExpedientes**, además: `FechaRetiro` y `UsuarioRetiro`, y `FechaAnulacion`, `UsuarioAnulacion` y `MotivoAnulacion`.
   - **Tablas de vínculo, sin fechas:** se comparan completas por clave entre los dos backups. Son CasosClientes, CasosExpedientes, EntradasAgendaCasos, EntradasAgendaClientes, EntradasAgendaExpedientes y EntradasAgendaResponsables.
   - **Bajas físicas:** solo aparecen comparando por clave.
4. Restaurar el backup previo sobre una base **nueva**, sin pisar la actual. Validarla antes de apuntar la API.
5. Volver a cargar las escrituras posteriores, con el sistema anterior o con un script revisado. Lo que solo existe en el modelo nuevo se tiene que convertir y decidir caso por caso, y queda registrado como cambio manual: varios envíos por judicial, anulaciones con motivo, plazos y administrativos de cobro.
6. Comparar conteos y muestras entre los dos backups y la base resultante antes de reabrir.

Este paso **no es una reversión sin pérdida**. Lo que no se pueda convertir al esquema anterior queda solo en el backup del paso 2. El back documenta el mismo plan en `docs/recuperacion-cobro-por-administrativo-v2.md`.

## Escenario de producción (réplica ficticia)

La copia del backup `mantaras-restore-20261218` no se usó ni se migró desde el front. El backend probó la migración sobre otra copia aislada.

La copia migrada **no se expuso al front**, porque contiene datos personales reales. En su lugar, el backend reprodujo el mismo escenario con datos ficticios en la base QA (búsqueda «SINTETICO 50D6»). Los ids de QA no coinciden con los de producción:

| Producción | Réplica QA |
|---|---|
| Caso 10 (sin tipo) y caso 30 (SENTENCIA JUDICIAL) | Casos 5 y 6 |
| Judicial 10, compartido por los casos 10 y 30 | Judicial 3 |
| Envío 1 (retirado, judicial 10) | Envío 5, atribuido al caso 6 |
| Envío 2 (retirado, judicial 1 inactivo, caso 1) | Envío 6, caso 7 |
| Envío 3 (retirado, judicial 22, caso 26) | Envío 7, caso 9 |

El front solo **leyó** esos ids. En escritorio y celular se verificó:

- **Sin históricos:** solo aparece el caso 6, sin envíos vigentes.
- **Con históricos:** aparecen los casos 6, 7 y 9. El 5 nunca aparece como fila.
- **Envío 1:** aparece una sola vez, en el caso 6, y su judicial muestra «También en» el caso 5.
- **Los tres retirados:**
  - muestran «Plazo no registrado» y «Retirado de cobro», con la fecha de Agenda;
  - no tienen botón «Anular»;
  - su entrada de Agenda no ofrece reabrirse.
- **Detalle del judicial 3:** no ofrece crear otro administrativo de cobro, no muestra «En cobro» y tiene el retirado en el historial.
- **Ficha del caso 7** (no es de cobro): solo muestra el historial, sin «Registrar envío».
- **Ficha del caso 5:** no muestra la tarjeta de cobro.

## Qué cubre cada suite

**Contrato HTTP** ([`scripts/contrato.mjs`](scripts/contrato.mjs)), con datos propios marcados «QA FRONT V2 …»:

- **Borrador:** título, fase vacía, tipo SENTENCIA JUDICIAL y cliente con su participación y su condición de principal.
- **Alta del administrativo de cobro:**
  - validaciones de fase y de tipo;
  - 201 con el vínculo automático;
  - 409 con `casoId` si se repite;
  - el borrador posterior avisa que ya existe.
- **Campo nuevo:** `esSentenciaJudicial` en el administrativo y en los `casos[]` del judicial.
- **Listado:** el SENTENCIA sin envíos aparece, y el administrativo original sin envíos no.
- **Envíos:**
  - plazos de 30 días corridos (vence el envío + 30), de 120 días judiciales y de 1 día judicial retroactivo, que queda vencido;
  - la respuesta trae todos los campos del contrato;
  - un reintento con la misma clave devuelve 200 y el mismo envío; la misma clave con otros datos devuelve 409;
  - validaciones de plazo (0, 3650 y 3651), fecha futura, tipo de días y clave;
  - rechazo en un administrativo que no es SENTENCIA y en un judicial no vinculado.
- **`PUT` del judicial:** con `envioCobro: null` devuelve 200 y conserva los envíos.
- **Anulación:**
  - la primera responde 200; las siguientes también y conservan la anulación original;
  - sin body responde 200, con un motivo de 501 caracteres 400 y si el envío no existe 404;
  - la entrada no se puede reabrir y los avisos se conservan.
- **Filtros:** vencidos, no vencidos y con o sin históricos.
- **Historial:** `GET /casos/{id}/envios-cobro` y `enviosCobro` en el detalle del judicial.
- **Excel:** catálogo de columnas y exportación con las columnas elegidas en orden (`X-Exportacion-Columnas`).
- **Rutas anteriores:**
  - `GET /api/expedientes/cobro` responde 200 con `Link` hacia la ruta nueva;
  - el `PUT` con `envioCobro` y el mismo tipo y fecha no crea envíos, y con otros datos responde 400;
  - `enviosCobro[]` conserva el estado real del anulado.

**Navegador** ([`scripts/ui.cjs`](scripts/ui.cjs)), en los dos tamaños de pantalla:

- **Réplica ficticia:** todo lo descrito en la sección anterior.
- **Alta desde el judicial:**
  - el borrador viene precargado;
  - sin fase, el formulario no se puede guardar;
  - se crea el administrativo con el título editado;
  - después ya no se ofrece crear otro.
- **Registro de envíos:**
  - sin un plazo elegido no se puede registrar;
  - con «Otra cantidad», el valor 0 muestra un error;
  - los envíos de 120 días judiciales, 30 corridos y 45 corridos quedan independientes;
  - el judicial muestra «En cobro».
- **Anulación:** un motivo de 501 caracteres la bloquea; después de anular quedan 2 vigentes, y el anulado pasa al historial con su motivo y sin botón «Anular».
- **Ficha del administrativo de cobro:** muestra los 3 envíos, la cantidad de vigentes y «Registrar envío».
- **Listado:** una sola fila para el administrativo de cobro, con «2 envíos vigentes» y el próximo vencimiento; sin históricos, el anulado no aparece.
- **Excel:**
  - la ventana de columnas tiene el aviso de «una fila por envío»;
  - se descarga un XLSX válido;
  - la ventana de columnas de Clientes, Administrativos y Judiciales sigue disponible.
- **Pantalla:** no hay desborde horizontal.

**Front publicado** ([`scripts/ui-publicado.cjs`](scripts/ui-publicado.cjs)): `origin/main` extraído con `git archive` a una carpeta aparte, con sus propias dependencias (`npm ci`) y contra el mismo back. Crea sus propios datos («QA PUBLICADO …») y no toca la rama de trabajo, los `.patch` ni los stashes. En escritorio y celular verifica:

- **Listado:** carga sin errores, y los filtros de vencidos e inactivos responden.
- **Envío desde el judicial:** se registra con el `PUT` anterior y el back lo guarda atribuido al administrativo vinculado, con 120 días judiciales.
- **Guardar el judicial:** sin cambios responde 200 y no duplica el envío.
- **Quitar de cobro:** responde 200 con `Link`. El judicial sale del listado y vuelve con «Incluir retirados», marcado «Retirado de cobro» y sin el botón «Quitar»; en el back, el envío queda Retirado y sin envíos nuevos.
- **Excel:** descarga directa del archivo fijo de 13 columnas.
- **Escenario sintético:** los judiciales 3, 4 y 5 aparecen una vez cada uno.

**Reglas de las rutas anteriores** ([`scripts/ui-reglas-anteriores.cjs`](scripts/ui-reglas-anteriores.cjs)), con datos propios («QA REGLAS …») creados por API. Para cada tamaño de pantalla prepara un judicial vinculado a dos administrativos comunes y otro con un administrativo de cobro y dos envíos vigentes (30 días corridos y 120 judiciales). Corre en tres fases, porque los dos fronts se turnan en el puerto 3000:

1. **Front publicado:**
   - «Registrar envío» en el judicial ambiguo: `PUT` → 400 `Expedientes.EnvioCobroAdministrativoAmbiguo`. El diálogo muestra «No pudimos registrar el envío» con el mensaje del back y sigue abierto. El judicial queda sin envíos y sin cambios.
   - «Quitar de cobro» en el judicial con dos vigentes: `PATCH` → 400 `Expedientes.QuitarDeCobroVariosEnvios`. El diálogo muestra el error, los dos envíos siguen vigentes y el judicial sigue en el listado.
2. **Front nuevo:** se anula el envío de 30 días desde la ficha del administrativo de cobro. Queda uno vigente y el anulado en el historial.
3. **Front publicado:**
   - «Quitar de cobro» → 200 y retira el envío que quedaba;
   - el judicial sale del listado y vuelve con «Incluir retirados», marcado «Retirado de cobro»;
   - `envioCobro` es el recién retirado, y `enviosCobro[]` conserva un Anulado y un Retirado.

El front nuevo no usa `quitar-de-cobro` ni manda `envioCobro` en el `PUT`: se verificó en el código, donde solo quedan las declaraciones de tipos.

## Cómo repetirla

Hace falta Node 22 o más reciente, y la API y el front levantados. El front se inicia con `NEXT_PUBLIC_API_URL=http://localhost:5098 npx next dev -p 3000`. Las credenciales de QA son un JSON local `{ "email", "password" }` que **no se versiona**.

```sh
node docs/qa/cobro-por-administrativo-v2/scripts/contrato.mjs http://localhost:5098 <credenciales.json>
node docs/qa/cobro-por-administrativo-v2/scripts/excel-filas.mjs http://localhost:5098 <credenciales.json>
PLAYWRIGHT_MODULE=<ruta a playwright> CHROMIUM_PATH=<chromium opcional> \
  node docs/qa/cobro-por-administrativo-v2/scripts/ui.cjs <credenciales.json> <carpeta-de-salida>
# Front publicado: git archive origin/main a otra carpeta, npm ci y next dev -p 3000 con la misma API.
PLAYWRIGHT_MODULE=<ruta a playwright> node docs/qa/cobro-por-administrativo-v2/scripts/ui-publicado.cjs <credenciales.json> <carpeta-de-salida>
# Reglas de las rutas anteriores: misma carpeta de salida en las tres fases, cambiando el front del puerto 3000 entre fases.
node docs/qa/cobro-por-administrativo-v2/scripts/ui-reglas-anteriores.cjs <credenciales.json> <carpeta> publicado-errores   # front publicado
node docs/qa/cobro-por-administrativo-v2/scripts/ui-reglas-anteriores.cjs <credenciales.json> <carpeta> nuevo-anular        # front nuevo
node docs/qa/cobro-por-administrativo-v2/scripts/ui-reglas-anteriores.cjs <credenciales.json> <carpeta> publicado-quitar    # front publicado
```

La API acepta solicitudes del front solo desde `http://localhost:3000`, así que el front nuevo y el publicado se prueban de a uno en ese puerto.

Cada corrida crea datos nuevos con un sello aleatorio, solo en la base QA. Los scripts nunca escriben sobre el escenario «SINTETICO 50D6».

## Revisión de privacidad de esta carpeta

- **Credenciales:** no hay credenciales ni tokens. Los scripts leen el usuario de QA desde un archivo pasado por parámetro, y se comprobó que el email, la contraseña, cualquier JWT y las rutas locales de la PC no aparecen en ningún script, salida, JSON ni Excel.
- **Datos personales:** no hay. La base QA tiene 21 clientes, todos ficticios («E2E …», «SINTETICO 50D6 …» y «ANTERIOR …», estos últimos de las pruebas del back), y un único usuario, «QA Cobro». Las capturas y los Excel solo muestran esos datos y los creados por los scripts («QA FRONT …», «QA PUBLICADO …» y «QA REGLAS …»).
- **Datos de producción:** no hay ningún dato de producción.

## Fallo preexistente

`tests/casos-administrativos.test.mjs`, en «alta sin campos nuevos envía null explícito y preserva participantes», falla igual en `origin/main` (`e052386`), porque espera un request sin `numeroBeneficio`. No tiene relación con esta rama y no se modificó.
