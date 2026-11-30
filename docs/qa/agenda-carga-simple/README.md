# QA: carga simple de Agenda

Fecha: 30/11/2026 · Rama: `feat/agenda-carga-simple` · Base: `551fbeb` (`origin/main`).

Incluye la carga simple y la integración con `AgendaCargaSimple` de backend: tareas sin fecha, reintentos sin duplicados y tipo de entrada guardado. También corrige las [listas que podían mostrar datos viejos después de guardar](#listas-con-datos-viejos-después-de-guardar) y valida la corrección de backend para los [vencimientos de entradas de regla](#vencimientos-de-entradas-de-regla). Elegir los avisos automáticos en el alta sigue pendiente de una decisión del estudio.

## Resultado

Las pruebas usan el navegador y la API real, con bases aisladas:

| API | Carga simple | Contrato | Respuestas demoradas | Vencimientos de regla |
|---|---|---|---|---|
| Corregida, `PermitirSinFecha` apagado | [142 de 142](resultados/carga-simple-apagada.txt) | [41 de 41](resultados/contrato-apagada.txt) | [33 de 33](resultados/respuestas-demoradas-apagada.txt) | [131 de 131](resultados/vencimiento-de-regla-apagada.txt) |
| Corregida, `PermitirSinFecha` prendido | [142 de 142](resultados/carga-simple-prendida.txt) | [77 de 77](resultados/contrato-prendida.txt) | [33 de 33](resultados/respuestas-demoradas-prendida.txt) | [131 de 131](resultados/vencimiento-de-regla-prendida.txt) |
| Anterior (`633c733`), **de la matriz previa** | [142 de 142](resultados/carga-simple-anterior.txt) | [7 de 7](resultados/contrato-anterior.txt) (compatibilidad) | [33 de 33](resultados/respuestas-demoradas-anterior.txt) | No corresponde: tiene el fallo original |

Los ocho resultados de la API corregida son de una misma ejecución, con la versión final del front. Las tres primeras pruebas usaron una base que empezó vacía. La última usó otra base, con casos dañados nuevos para esa ejecución. Con `633c733` no se repitieron las pruebas después de los cambios en la fecha de seguimiento. Un test unitario comprueba que, si `fechaVencimiento` no viene, el seguimiento se muestra como antes.

Los totales del contrato varían porque cada configuración admite funciones distintas. En [`resultados/`](resultados/) también están los JSON con el detalle.

| Control | Resultado |
|---|---|
| `npm run build`, `npx tsc --noEmit` y `npm run lint` | OK |
| `node --test tests/*.test.mjs` | 86 de 87; pasan los 43 de este cambio (25 de carga simple, 14 de actualización de datos y 4 de vencimientos sin definir). El que falla [ya fallaba antes](../avisos-claros/fallo-preexistente-casos-administrativos.md) y no tiene relación con Agenda |
| Credenciales en la evidencia | Ninguna: se buscaron la contraseña, la clave JWT, las conexiones y los tokens en la evidencia, el código y los tests |

**Versión de backend probada.** Es `93a77df` más la corrección, que todavía no tiene commit. Backend publicó la API fuera de los repos, y el front no modificó el repo de backend. Antes y después de la matriz se comparó la carpeta `src` de backend. Los dos valores coinciden con los que informó esa sesión, y no hay archivos sin seguimiento en `src`:

| | Valor |
|---|---|
| Huella SHA-256 de `src`, sin `bin` ni `obj` | `41a5efc42fcb96e72ae48dc55a2a286233d79e78d2a9e03b751241368671cb41` |
| Tree de `src` en Git | `0f24621eac36690f74497582a46350be3095d76f` |

Esto compara el código fuente. El front no volvió a compilar el ejecutable para comprobar que salió de ese código, pero sus respuestas incluyen el campo y la corrección. **Si `src` cambia, hay que acordar qué pruebas repetir.** Cuando la corrección tenga commit, `git rev-parse HEAD:src` tiene que devolver ese tree. Para comparar la huella, desde la raíz del repo de backend, en Git Bash y con los mismos finales de línea:

```bash
find src -type f -not -path '*/bin/*' -not -path '*/obj/*' | sort | xargs sha256sum | sha256sum
```

## Publicación

Antes de publicar, la corrección de backend tiene que tener un commit con el mismo tree de `src`. Su brief también pide hacer un backup y buscar las entradas afectadas con una consulta de solo lectura. **No se revisaron datos reales.**

1. **Backend, con la opción apagada.** Es el orden que pidió backend. Si el front se publica antes, también funciona, pero sin las funciones nuevas.
2. **Front.** No muestra «Sin fecha» mientras `permiteSinFecha` sea `false` o no venga en la respuesta.
3. **Prender `Agenda__PermitirSinFecha=true` y reiniciar la API.** No hay que volver a publicar el front. Si ya estaba abierto, puede hacer falta recargar la página.

> **Si se vuelve a `633c733` o `93a77df`, se pierde la corrección.** Se vuelve a poder quitar el vencimiento y, si hay entradas afectadas, vuelven los errores 500.

> **Cuando ya haya tareas sin fecha, no se puede volver a un front anterior**, aunque se apague la opción: la API las sigue devolviendo con `fechaInicio: null` y esas pantallas no lo admiten.

## Antes y después

| | Antes | Después |
|---|---|---|
| Al abrir | Había que elegir el tipo para ver el formulario | Abre en Tarea, con los tres tipos a la vista |
| Para guardar una tarea de hoy | Elegir Tarea, ir al título, escribir y guardar | Escribir y guardar: el foco ya está en el título |
| Fecha | Un campo de fecha, más fecha y hora límite | Hoy, Mañana o Elegir fecha, según el día de Argentina. Las tareas suman Sin fecha si la API lo permite |
| Hora de una tarea | En «Más opciones». Al volver a abrirla, pasaba a ser un Evento | A la vista y opcional. Sigue siendo una Tarea |
| Tipo | No se guardaba | Se guarda. Una tarea con categoría propia y fecha límite se vuelve a abrir como Tarea |
| Categoría y responsables | Siempre a la vista | En «Más opciones». La categoría sugerida no depende de su nombre si tiene un tipo definido en Configuración |
| Vencimiento | Había que elegir la fecha | También. Si la fecha se eligió antes o viene del calendario, se conserva. La fecha de inicio ahora se ve |
| Calcular plazo | Cerraba el formulario y se perdía lo cargado | Se abre encima. Si se cancela, no se pierde nada. Cliente, expedientes y responsables pasan al cálculo |
| Avisos | Para cambiarlos había que buscarlos en «Más opciones» | El resumen tiene un botón para agregarlos o cambiarlos. Al editar, muestra los avisos reales |
| Avisos que todavía no tienen fecha | Se mostraban como si no se fueran a crear | Se muestra cuánto antes aparecen y se explica que falta la fecha |
| Errores | Un mensaje por vez, al final del formulario | Todos juntos, cada uno en su campo, con el foco en el primero. También los que devuelve la API |
| Corte al guardar | Reintentar podía duplicar la entrada o toda la serie | Con la API nueva, reintentar desde el mismo formulario no duplica |
| Al editar | «Más opciones» se abría sola en algunos casos | Empieza plegado e indica qué hay cargado |
| Calendario | No se podía agregar desde un día | Cada día de la grilla tiene un «+». Se usan ese día y el cliente o expediente del filtro |

| Tamaño | Antes | Después |
|---|---|---|
| Escritorio (1440×900) | [al abrir](capturas/1440_antes_1-al-abrir.png) · [tarea](capturas/1440_antes_2-tarea.png) | [tarea](capturas/1440_despues_1-al-abrir.png) · [cita](capturas/1440_despues_2-cita.png) · [vencimiento](capturas/1440_despues_4-vencimiento-avisos.png) · [sin fecha](capturas/1440_contrato_sin-fecha.png) · [Pendientes](capturas/1440_contrato_pendientes.png) |
| Tablet (768×1024) | [al abrir](capturas/768_antes_1-al-abrir.png) · [tarea](capturas/768_antes_2-tarea.png) | [tarea](capturas/768_despues_1-al-abrir.png) · [cita](capturas/768_despues_2-cita.png) · [vencimiento](capturas/768_despues_4-vencimiento-avisos.png) · [sin fecha](capturas/768_contrato_sin-fecha.png) · [Pendientes](capturas/768_contrato_pendientes.png) |
| Celular (390×844) | [al abrir](capturas/390_antes_1-al-abrir.png) · [tarea](capturas/390_antes_2-tarea.png) | [tarea](capturas/390_despues_1-al-abrir.png) · [cita](capturas/390_despues_2-cita.png) · [vencimiento](capturas/390_despues_4-vencimiento-avisos.png) · [sin fecha](capturas/390_contrato_sin-fecha.png) · [Pendientes](capturas/390_contrato_pendientes.png) |

Las capturas del después son de la configuración con la opción prendida. Otras capturas:

- **Formulario:** [errores](capturas/390_despues_3-vencimiento-error.png), [«Más opciones»](capturas/390_despues_5-mas-opciones.png), [edición](capturas/1440_despues_6-edicion.png), [error de la API](capturas/1440_despues_7-error-api.png) y [Calcular plazo](capturas/1440_despues_8-calcular-plazo.png).
- **Sin fecha:** [datos incompatibles](capturas/1440_contrato_incompatible.png), [quitar la fecha](capturas/1440_contrato_quitar-fecha.png), [detalle](capturas/1440_contrato_detalle.png), [vista Todas](capturas/1440_contrato_todas.png) y [opción apagada con una tarea sin fecha](capturas/1440_contrato_apagada.png).
- **Reintentos y tipo:** [reintento](capturas/1440_contrato_reintento.png), [datos cambiados después del primer envío](capturas/1440_contrato_409.png) y [tipo de una categoría](capturas/1440_contrato_categoria.png).

## Cómo funciona

### Sin fecha

- **Solo para tareas, y siempre como elección explícita.** Un campo de fecha vacío o incompleto es un error: nunca se envía como `null`. En las ediciones siempre se envía `fechaInicio`, porque omitirla borraría la fecha.
- **No descarta datos.** Si hay una hora, otras fechas, repetición o avisos agregados, el formulario pide borrarlos o elegir una fecha.
- **Al quitar la fecha**, muestra los avisos que se van a quitar y pide confirmarlo. Al asignar la primera, anuncia los automáticos que se van a crear.
- **Dónde aparecen:**
  - En Pendientes, en un grupo al final.
  - En las fichas.
  - En «Todas», al final de cada mes. Si no, una tarea sin fecha ya completada no se vería en ninguna vista. Con un rango elegido a mano, no aparecen.
  - No aparecen en el calendario ni en las listas y los contadores de Agenda del panel.
- **Series:** no ofrecen «Sin fecha». Si una entrada generada por una regla se pasa a Tarea, la opción aparece, pero la API la rechaza y el error se muestra en la fecha.
- **Si se apaga la opción**, las tareas sin fecha que ya existen se pueden abrir, pero para guardar cambios hay que asignarles una.

### Reintentos

- Cada formulario de alta usa una sola clave y la conserva aunque se cambien los datos. Las ediciones no la envían.
- Si no queda claro si se guardó (corte de conexión, error 408 o 5xx, o respuesta cortada), se puede volver a guardar. Si no cambió nada, se envía exactamente lo mismo, aunque mientras tanto se haya desactivado la categoría.
- Si los datos cambiaron y el primer envío sí se había guardado, la API responde `409`. El formulario lo explica y no genera otra clave.
- **Al cerrar o recargar, se pierde la clave.** Al cerrar, el formulario avisa que desde otro se podría duplicar. Al recargar, el navegador solo muestra su advertencia general.
- La API anterior ignora la clave. El front la reconoce porque no informa `permiteSinFecha`; en ese caso pide revisar la Agenda antes de reintentar.

### Tipo de entrada

- Al abrir una entrada se usa el tipo guardado. Si no tiene, se deduce de la clase de su categoría o, si tampoco tiene, del nombre de la categoría y las fechas.
- Un tipo deducido no se guarda al editar otro dato. Solo se guarda si se cambia el tipo.
- Si falta la fecha que exige el tipo guardado, se abre como Tarea sin cambiar ese tipo. Así no hay que inventar una fecha para editar otro dato.
- El tipo de cada categoría se define en Configuración, en «Se usa para». La API permite cambiarlo, pero no quitarlo.

## Qué se probó

Los guardados se verificaron consultando la API, no solo la pantalla.

**En los tres tamaños:** tarea rápida, tarea para mañana con hora, cita, vencimiento, alta desde el calendario y tarea sin fecha. También se revisó que no haya desplazamiento horizontal y que Guardar quede a la vista.

**Solo en escritorio:**

- **Otros accesos:** calendario filtrado por cliente y fichas de cliente, expediente administrativo y expediente judicial.
- **Hora de Argentina:** a las 23:30 de Argentina, con el navegador en la zona horaria de Madrid, Hoy y Mañana usan el día argentino.
- **Avisos:** automáticos y personalizados. Las fechas del resumen coinciden con las que creó la API. Si falla la consulta, no dice «Sin aviso».
- **Cambio de tipo:** se conservan fechas, horas, notas y prioridad. También la elección de «Sin fecha» al volver a Tarea.
- **Edición:** tres entradas con repetición, todas las fechas, notas, prioridad, asociaciones y responsables múltiples, y un aviso manual. Al cambiar solo el título, no cambia nada más: tampoco el tipo sin guardar ni las otras entradas de la serie.
- **Sin fecha:** crear, editar sin asignar fecha, asignarla, quitarla y volver a asignarla, con sus avisos. También series, reglas, vistas, ficha y panel.
- **Reintentos:** la API guarda y la respuesta se pierde, llega como error 500 o llega cortada. Se probó con tarea, serie, vencimiento, aviso agregado, datos cambiados (`409`) y categoría desactivada durante un corte de 31 segundos.
- **Tipo:** categoría propia, cambio de tipo, entrada anterior sin tipo, configuración y categoría renombrada.
- **Otros errores:** cliente dado de baja mientras se carga, corte antes de que el pedido llegue a la API, hora a medio escribir y aviso sin agregar.
- **Envíos repetidos, descarte y Calcular plazo:** dos clics y otro envío generan un solo `POST`. También se probaron las confirmaciones al cerrar y el cálculo, sin pérdidas ni duplicados.

## Problemas encontrados y corregidos

1. **Cita que termina otro día.** Solo decía «Hasta 12:00» y parecía terminar el mismo día. Ahora incluye la fecha.
2. **Plazo creado que no se podía cerrar.** «Cerrar» y Escape no respondían mientras se actualizaba la Agenda.
3. **«Sin fecha» seguía activo después de tocar «Elegir fecha».** Si no se completaba la fecha, se guardaba sin fecha. Ahora hay que completarla.
4. **Avisos que se iban a quitar.** Aparecían como «Cuándo aparecerán los avisos». Ahora el título es «Avisos que se van a quitar».
5. **Datos viejos después de guardar.** Ver [la sección](#listas-con-datos-viejos-después-de-guardar).
6. **Fechas de respaldo presentadas como plazos.** Ver [Vencimientos de entradas de regla](#vencimientos-de-entradas-de-regla). «Ver seguimiento» podía decir «Atrasada: era para el…»; se encontró al revisar las capturas.

**Fallas del script o del entorno:**

- La primera corrida se descartó porque usó el servidor de desarrollo. En otra, el script no esperó a que cargaran los avisos.
- En una matriz anterior, el contrato tuvo dos fallas. Con la API anterior, el script tocó la X en lugar de «Cerrar»: se corrigió el script. Con la opción apagada, una lista quedó desactualizada: era un problema real y se explica en [su sección](#listas-con-datos-viejos-después-de-guardar).
- En los vencimientos de regla, dos verificaciones del script eran incorrectas. Una no encontraba las tarjetas del listado general en celular, y por eso no se llegó a probar la ficha en ese tamaño. La otra encontraba «120 días» en las notas fijas de la regla. Se corrigieron y se repitió todo con casos nuevos.
- El script del contrato espera a que se aplique la búsqueda de Categorías, para que la fila no cambie al abrirla. El cruce con el guardado se prueba aparte, en `respuestas-demoradas.mjs`.

## Listas con datos viejos después de guardar

### El fallo

El dato se guardaba bien, pero la pantalla podía mostrar el anterior. Pasaba en este orden:

1. Salía la primera consulta de una pantalla o una búsqueda nueva.
2. La API la leía antes de que se guardara un cambio.
3. Su respuesta llegaba después del guardado y la pantalla la mostraba como actualizada.

**Causa.** `useInvalidarAgenda` usaba solo `invalidateQueries`. Con TanStack Query 5.101.4, eso reemplaza una consulta en curso **solo si ya tiene datos** (`Query.fetch`). Si no tiene, reutiliza el pedido anterior al guardado. También pasa cuando una búsqueda nueva muestra la lista anterior, como en cobro: `placeholderData` no cuenta como dato de esa búsqueda.

El fallo ya existía y no era solo de Categorías. Con el hook anterior, **las 10 situaciones probadas mostraban datos viejos** ([13 de 33 verificaciones](resultados/respuestas-demoradas-sin-corregir.txt)):

| Dónde | Situaciones | Qué se veía |
|---|---|---|
| Categorías | Primera carga y búsqueda nueva | Faltaba la categoría creada o no aparecía el cambio |
| Agenda | Primera carga de Pendientes, Calendario y Todas, y búsqueda nueva en Pendientes | Faltaba la entrada recién creada, con riesgo de cargarla otra vez |
| Panel | Primera carga | El contador de Hoy incluía una tarea ya completada |
| Expedientes | Primera carga y búsqueda nueva en cobro, y ficha del judicial | Un seguimiento completado seguía como «Pendiente · Vencido» |

De las 20 verificaciones que fallaron, 10 revisan lo que se ve en pantalla y 10, que se vuelva a consultar. En los 10 casos se comprobó que el cruce realmente ocurrió.

### La solución

`useInvalidarAgenda` usa ahora [`invalidarConsultas`](../../../src/features/agenda/lib/invalidarConsultas.ts). Primero cancela las consultas en curso que todavía no tienen datos. Después invalida todo, como antes, y las que están en pantalla se vuelven a pedir.

- **Alcance:** las mismas claves de siempre: `agenda`, `panel` y `expedientes`. No cambia ninguna pantalla ni los demás hooks.
- **Sin parpadeos ni errores falsos:** los dos pasos van juntos, sin `await`. Si se separaran, la consulta quedaría un instante inactiva y sin datos, y el panel podría verse vacío.
- **No cambia:**
  - Las consultas con datos los siguen mostrando mientras se actualizan.
  - Las que están en pausa sin conexión hacen un pedido nuevo al volver.
  - La vista previa de feriados no se vuelve a pedir, porque está fuera de esas claves.
- **Si falla la consulta nueva,** se muestra el error con la opción de reintentar, no el dato viejo.

### Cómo se comprobó

- **En el navegador:** [`respuestas-demoradas.mjs`](scripts/respuestas-demoradas.mjs) lee la consulta en la API antes de guardar y entrega esa respuesta después. En cada caso comprueba que el cruce ocurrió, que se volvió a consultar y que la pantalla muestra lo guardado. También revisa que el panel no quede vacío y que cobro siga mostrando la lista anterior durante una búsqueda.
- **En expedientes:** el seguimiento se completa desde Agenda y se cambia de pantalla mientras se guarda. El diálogo de cobro vuelve a invalidar expedientes por su cuenta y habría ocultado el fallo.
- **Tests unitarios:** los 14 de [`invalidar-consultas.test.mjs`](../../../tests/invalidar-consultas.test.mjs) usan el `QueryClient` real. Incluyen guardados seguidos, el orden que usa el registro de envíos de cobro, errores, consultas deshabilitadas y falta de conexión.
- **Los tests detectan el fallo:** se corrieron también con dos versiones defectuosas. Con el código anterior fallan 10. Con un `await` entre los dos pasos, fallan 9 y otro no termina.

La prueba sin corregir se hizo con la API nueva y la opción apagada. Después se ajustó el script en dos casos, Calendario y Todas: ahora filtran por un texto único para no depender de los datos de la base. El cruce y las verificaciones son los mismos. Con el hook corregido, la primera versión del script también dio 33 de 33.

### Fuera de esta corrección

Los hooks que guardan clientes, expedientes y otros datos llaman a `invalidateQueries` directamente, sin usar `useInvalidarAgenda`. **Podrían tener el mismo problema.** No se probaron ni se cambiaron para no ampliar esta corrección.

## Vencimientos de entradas de regla

### El fallo y la corrección de backend

Hasta `93a77df`, una edición podía quitar solo el vencimiento de una entrada generada por una regla, incluido el seguimiento de cobro. Los casos dañados se crearon con esa versión y con la misma edición (`PUT`), sin SQL. Con ellos, el detalle del judicial, el listado general, el de cobro y el reintento de la regla [devuelven 500](resultados/vencimiento-de-regla-fallo-original.txt).

La API corregida no permite quitar ese vencimiento. Si ya faltaba, deja consultar y editar la entrada sin tener que inventarlo.

### La fecha de respaldo no es un vencimiento

Cuando falta el vencimiento, la API usa la fecha de fin o de inicio de la entrada para evitar el error. **No está validada como vencimiento.**

- **Reintento de una regla:** se puede distinguir, porque `entrada.fechaVencimiento` es `null`. El front usaba `fechaCalculada`, que puede ser la de respaldo; ahora usa el vencimiento de la entrada.
- **Cobro:** `fechaSeguimiento` no permitía distinguirla. Se acordó con backend agregar **`envioCobro.fechaVencimiento`**, que siempre viene y es `null` si falta. Si no viene, la API es `633c733` o `93a77df`: esas versiones devuelven la fecha guardada o fallan, pero nunca usan una de respaldo.

Los días, `seguimientoVencido`, el orden y los filtros siguen usando la fecha de respaldo, para no ocultar ningún caso. El front decide qué mostrar según `fechaVencimiento`:

| Dónde | Si falta el vencimiento |
|---|---|
| Listado de cobro (tabla y tarjetas) y ficha | «Vencimiento sin definir» y «Fecha en Agenda, solo como referencia». No muestran «Vencido», los días ni «120 días hábiles». Tampoco las advertencias del cálculo |
| Filtros de cobro | El caso puede aparecer en «Plazo vencido», pero sin esa etiqueta. Un aviso explica que se ordenan y filtran por una fecha que no confirma cuándo vencen |
| Ver seguimiento, desde cobro o la ficha | «Vencimiento sin definir» en lugar de «Atrasada: era para el…». La fecha se muestra como «Fecha en Agenda (referencia)» |
| Resultado de la regla y mensaje de Agenda | Dicen que falta el vencimiento y no muestran ninguna fecha |
| Edición | «Fecha límite» queda vacía: la fecha de respaldo no se copia |

Cuando se carga el vencimiento, todo se muestra como siempre y ya no se puede quitar.

### Qué se probó

[`vencimiento-de-regla.mjs`](scripts/vencimiento-de-regla.mjs) se corrió en **escritorio (1440×900) y celular (390×844)**, con la opción apagada y prendida. Cada combinación usó sus propios casos dañados. Los guardados se verificaron consultando la API:

- **Quitar solo el vencimiento** de una entrada de regla y de un seguimiento de cobro: la API responde `400`. El error aparece junto a «Fecha límite», a la vista y con el foco en el campo. Se conservan el título, las notas, el tipo y el campo vacío, y no se guarda nada.
- **Cambiarlo por otra fecha:** se guarda junto con el resto de los cambios.
- **Entradas manuales** (un vencimiento y una tarea con fecha límite): se puede cambiar y quitar.
- **Seguimiento sin vencimiento**, con una fecha de respaldo pasada, una futura y uno completado: listado general, cobro, sus dos filtros, ficha, detalle y, en el de fecha pasada, edición de la carátula. Se comparó con uno que conserva su vencimiento. Ninguna pantalla recibió un error 500.
- **Entradas que ya no tenían vencimiento:** se pueden editar sin cargarlo. También se puede cargar, y después ya no se puede quitar.
- **Reintentos:**
  - **De casos dañados, por API:** la regla devuelve la misma entrada, y repetir el envío de cobro no duplica el seguimiento, esté abierto o completado.
  - **De casos nuevos, en pantalla:** se pierde la primera respuesta después de que la API guardó. Se reintenta y no se duplica nada.
  - **De una regla dañada, en pantalla:** se usa su clave original y el resultado no muestra la fecha de respaldo.

Al terminar, una consulta de solo lectura en la base de prueba no encontró envíos activos, generaciones ni claves duplicados.

Capturas: rechazo en la [regla](capturas/390_vencimiento_1-regla-rechazo.png) y en [cobro](capturas/390_vencimiento_2-cobro-rechazo.png), listado de cobro en [escritorio](capturas/1440_vencimiento_3-cobro-sin-definir.png) y [celular](capturas/390_vencimiento_3-cobro-sin-definir.png), [filtro de vencidos](capturas/390_vencimiento_4-filtro-vencidos.png), [ficha](capturas/1440_vencimiento_5-ficha-sin-definir.png), [detalle](capturas/390_vencimiento_8-detalle-sin-definir.png), [resultado de la regla](capturas/390_vencimiento_6-regla-sin-definir.png) y [vencimiento cargado](capturas/1440_vencimiento_7-cobro-cargado.png).

### Para tener en cuenta

- **Agenda y panel:** si se abre desde ahí, una entrada de regla sin vencimiento puede seguir apareciendo como «Atrasada: era para el…» o con «Fecha del evento». Muestran la fecha guardada en la entrada, no la que backend calcula como respaldo. **El contrato no informa que la entrada viene de una regla**, así que el front no puede distinguirla de una manual. **Se decidió no distinguirlas** (30/11/2026), así que no hace falta otro campo. El tipo no alcanza: puede faltar en las entradas anteriores o haber cambiado al editar.
- **Log de la API:** en la corrida de vencimientos con la opción apagada, hay una línea `fail:` de conexión de Entity Framework. No tiene una excepción asociada, el middleware no registró un error y ninguna respuesta fue 5xx. Coincide con una consulta que el navegador cancela mientras se abre la conexión, pero no se comprobó que sea la causa. No hay otras líneas `fail:` en los logs de la API corregida de esa matriz.

## Límites

- El celular y la tablet se emularon en Chrome. No se probó en dispositivos reales, con el teclado en pantalla ni en Safari.
- La prueba de respuestas demoradas se hizo solo en escritorio. El cambio está en la actualización de datos, no en el diseño.
- Los vencimientos de regla se probaron en escritorio y celular, pero no en tablet.
- No se probó con una copia de datos reales, ni con las versiones publicadas del front y la API.
- En celular, el calendario muestra solo los días con actividad. Para agregar en otro día hay que usar «Agregar» y «Elegir fecha».
- En el alta se pueden sumar avisos. Los automáticos se quitan o reprograman después de guardar, desde el detalle.
- Si se cambia el tipo al editar y la categoría es de otro tipo, se ofrece cambiarla. No se cambia sola.
- Calcular plazo no usa el título, las notas ni las fechas del formulario, porque los datos salen de la regla. Si ya hay datos que no se van a usar, se avisa antes de abrirlo.

## Cómo repetir las pruebas

Se usaron PostgreSQL 18 temporales, con bases que la API migró al arrancar. La API corrió en modo Production para no leer los user-secrets. Para la última matriz, backend preparó la API, dos bases aisladas y credenciales descartables, todo fuera de los repos. El front inició y detuvo solo su servidor y las API. No se usaron datos reales.

> **Usar solo bases descartables.** Los scripts crean datos, y los de contrato y carga simple reemplazan los avisos automáticos de algunas categorías. Al terminar los dejan vacíos; no restauran los anteriores.

1. Crear dos bases vacías: una para la API anterior y otra para la nueva, que se usa con la opción prendida y apagada.
2. Iniciar la API en `http://localhost:5099` con `ASPNETCORE_ENVIRONMENT=Production`, `ConnectionStrings__DefaultConnection`, `Jwt__Key`, `BootstrapAdmin__Email` y `BootstrapAdmin__Password`. En la nueva, agregar `Agenda__PermitirSinFecha=true` o `false`.
3. Compilar el front con `NEXT_PUBLIC_API_URL=http://localhost:5099` e iniciarlo con `npm run start`. El puerto 3000 tiene que estar libre: si no, la prueba puede usar otro servidor.
4. Copiar [`respuestas-demoradas.mjs`](scripts/respuestas-demoradas.mjs), [`contrato-backend.mjs`](scripts/contrato-backend.mjs) y [`carga-simple.mjs`](scripts/carga-simple.mjs) a una carpeta que tenga `playwright` instalado. Se necesita Google Chrome.
5. Con cada configuración, ejecutar, usando una carpeta de salida distinta para cada prueba:

```bash
QA_EMAIL=... QA_PASSWORD=... node respuestas-demoradas.mjs <carpeta-de-salida>
QA_EMAIL=... QA_PASSWORD=... MODO=prendida node contrato-backend.mjs <carpeta-de-salida>   # o MODO=anterior, MODO=apagada
QA_EMAIL=... QA_PASSWORD=... node carga-simple.mjs <carpeta-de-salida>
```

`MODO=apagada` se ejecuta después de `MODO=prendida`, **con la misma base**: revisa una tarea sin fecha que quedó de esa prueba. Al terminar le asigna una fecha. Para repetirlo, hay que ejecutar otra vez `MODO=prendida`.

Los vencimientos de regla necesitan **una base aparte**, la API `93a77df` y la corregida. No hay que usar las dos API a la vez con la misma base:

```bash
# 1. Con la API 93a77df: crea los casos dañados y comprueba los errores 500
QA_EMAIL=... QA_PASSWORD=... PASO=preparar CASOS=casos.json node vencimiento-de-regla.mjs
# 2. Con la API corregida y la misma base, una vez por configuración (MODO=prendida o MODO=apagada)
QA_EMAIL=... QA_PASSWORD=... PASO=verificar MODO=apagada CASOS=casos.json node vencimiento-de-regla.mjs <carpeta-de-salida>
```

La prueba modifica sus casos. Para repetir una configuración, hay que prepararlos otra vez.

Las credenciales se leen solo de las variables de entorno.

Las capturas del «antes» se tomaron en `551fbeb`, con el servidor de desarrollo y la API anterior. Los scripts no las generan, y en ellas se ven los botones de desarrollo.
