# Brief para backend: carga simple de Agenda

## Estado de la integración (front, 30/11/2026)

Backend respondió con `AgendaCargaSimple`, y el front ya integró los puntos 1 a 3. El código de backend coincide con su brief.

| # | Estado |
|---|---|
| 1. Tareas sin fecha | Integrado. «Sin fecha» aparece solo si `permiteSinFecha` es `true` |
| 2. Evitar duplicados | Integrado. Se usa una clave por alta, también después de un `409` |
| 3. Guardar el tipo | Integrado, incluida la clase predeterminada de las categorías, que se edita en Configuración |
| 4. Elegir los avisos automáticos en el alta | Falta la decisión del estudio |

Para tener en cuenta en backend:

- **Versión probada:** `93a77df` más la corrección de vencimientos de regla, que todavía no tiene commit. El tree de `src` es `0f24621eac36690f74497582a46350be3095d76f`, y la huella está en el [informe de QA](qa/agenda-carga-simple/README.md). Si `src` cambia, hay que acordar qué pruebas repetir.
- **Corrección de vencimientos de regla:** front la validó en escritorio y celular, con la opción apagada y prendida. `envioCobro.fechaVencimiento` tiene que venir siempre, con `null` si falta. Así el front no presenta la fecha de respaldo como un vencimiento.
- **`permiteSinFecha` tiene que venir siempre, aunque sea `false`.** Si no viene, el front asume que la API es la anterior y no asegura que se pueda reintentar sin duplicar.
- **Si ya hay tareas sin fecha, no se puede volver a un front anterior**, aunque se apague la opción.

El front también corrigió las listas que podían mostrar datos viejos después de guardar. No requiere cambios en backend: puede cancelar una consulta en curso y volver a pedirla.

**Decidido (30/11/2026), sin cambios:** en Agenda y el panel, una entrada de regla sin vencimiento puede aparecer como atrasada según la fecha guardada. El contrato no permite distinguirla de una manual. Se decidió no distinguirla, así que no hay que agregar ningún campo.

No hay pedidos nuevos para backend. **Lo que sigue es el pedido original** y describe la situación anterior a estos cambios.

## Pedido original

Rama de front: `feat/agenda-carga-simple`. Contratos revisados y probados contra el backend `633c733` (mismo contenido que `origin/main`) el 30/11/2026.

El front funciona con la API actual y no necesita cambios para salir. Los puntos 1 a 3 no se pueden resolver bien desde el front.

| # | Necesidad | Prioridad sugerida | Qué pasa mientras tanto |
|---|---|---|---|
| 1 | Tareas sin fecha | Alta: es parte del pedido original | No se ofrece «Sin fecha» |
| 2 | Evitar duplicados al reintentar un alta | Alta | El formulario avisa que hay que revisar la Agenda antes de reintentar |
| 3 | Guardar el tipo de entrada | Media | El tipo se deduce de la categoría y las fechas |
| 4 | Elegir los avisos automáticos en el alta | Baja: definir con el estudio | Se crean siempre; se cambian después, desde el detalle |

## 1. Tareas sin fecha

**Situación actual.** `GuardarEntradaAgendaRequest.FechaInicio` es `DateOnly` y el validador exige un valor. Respuestas reales de `POST /api/agenda`:

- Sin el campo: `400`, `FechaInicio: "La fecha de inicio es obligatoria."`
- Con `fechaInicio: null`: `400`, `$.fechaInicio: "The JSON value could not be converted to System.DateOnly"`

El front no envía una fecha ficticia para evitar esta validación.

**Propuesta.** Permitir `fechaInicio: null` solo si no hay hora de inicio, fecha de fin, vencimiento ni repetición. `POST /api/agenda/vencimientos` sigue exigiendo la fecha de vencimiento.

No alcanza con cambiar el validador. También hay que definir:

- **Base:** la columna pasa a aceptar `null`, con su migración.
- **Avisos:** los que tienen base `Inicio` no se pueden calcular. Hay que definir qué pasa con ellos si después se asigna una fecha.
- **Listado:** cómo se ordenan estas entradas, si aparecen con `soloAbiertas=true` y qué pasa con los filtros `desde` y `hasta`. Propuesta: incluirlas cuando no hay filtro de fechas y mostrarlas al final.
- **Pendientes:** hoy pide hasta 30 días hacia adelante, así que un filtro de fechas las dejaría afuera. Hace falta una forma de incluirlas, por ejemplo `incluirSinFecha=true`.
- **Estados y panel:** nunca están atrasadas ni vencidas y no suman en «Hoy» ni «Próximas».
- **Respuestas:** `fechaInicio` pasa a aceptar `null` en el listado y en el detalle. En el panel, `fechaReferencia` también, si se incluyen ahí.

**Publicación.** Primero el front tiene que aceptar `null` en las respuestas (listado, calendario, detalle y panel). Después se habilita en la API y al final se muestra «Sin fecha». Si la API devuelve `null` antes, las pantallas actuales pueden fallar.

## 2. Evitar duplicados al reintentar un alta

**Situación actual.** Si se corta la conexión después de que la API guardó, pero antes de que llegue la respuesta, el front no puede saber si la entrada existe. Reintentar `POST /api/agenda` o `POST /api/agenda/vencimientos` crea otra. Con repetición, se duplica toda la serie.

El front ya evita el doble clic y los envíos repetidos. Esto no cubre un corte de conexión.

**Propuesta.** Aceptar una `claveIdempotencia` opcional en los dos endpoints, como ya hace `POST /api/reglas-vencimiento/{id}/aplicar`:

- Misma clave y mismos datos: devolver la entrada ya creada.
- Misma clave y datos distintos: `409`.
- Sin clave: todo sigue como ahora.

## 3. Guardar el tipo de entrada

**Situación actual.** Tarea, cita o audiencia y vencimiento existen solo en el formulario. La API guarda la categoría, que es configurable. Al editar, el front deduce el tipo en este orden:

1. Si el nombre de la categoría contiene «tarea», es tarea.
2. Si contiene «audiencia», «reuni», «turno» o «llamad», es cita.
3. Si tiene fecha de vencimiento, es vencimiento.
4. Si tiene fecha u hora de fin, es cita; si no, es tarea.

Limitaciones:

- En un alta, la categoría sugerida también se busca por nombre. Si se renombran o desactivan todas las de un tipo, hay que elegir una a mano.
- Con una categoría propia, una tarea con fecha límite se vuelve a abrir como vencimiento. No se pierden datos, pero cambia el formulario.

**Propuesta.** Agregar `clase` (`Tarea` | `Cita` | `Vencimiento`) a la entrada, y una clase predeterminada a cada categoría que informe `GET /api/agenda/opciones`. En las entradas existentes puede quedar en `null`; en ese caso el front seguiría deduciéndola.

## 4. Elegir los avisos automáticos en el alta (a definir con el estudio)

**Situación actual.** Al crear una entrada se agregan siempre los avisos automáticos de su categoría y, si se usa una regla, también los de la regla. En el alta solo se pueden sumar otros. Para quitar o reprogramar uno automático, hay que guardar y abrir el detalle.

**Decisión pendiente.** ¿Se tiene que poder quitar un aviso automático antes de guardar? Si se decide que sí, la API tiene que recibir esa elección de forma explícita. Crear la entrada y borrar los avisos después no es seguro: si falla a mitad de camino, queda a medias.

## Comportamiento que el front ya respeta

- La fecha límite y la de fin no pueden ser anteriores al inicio.
- Una hora de fin o límite necesita su fecha. Si solo hay hora de fin, se envía como fecha de fin la del inicio.
- Si no hay hora, los avisos se calculan desde las 9:00 de Argentina. Si dos coinciden en fecha y hora, se crea uno solo.
- En un vencimiento nuevo, el inicio sigue siendo hoy, o la fecha de vencimiento si es anterior. Ahora se muestra en pantalla y se puede cambiar.
- Al editar se envía `recurrencia: null`. La API conserva la serie y cambia solo esa entrada.
- La fecha de un plazo calculado con una regla la define la API. Antes de calcularla, el front muestra la anticipación de cada aviso, no una fecha estimada.
