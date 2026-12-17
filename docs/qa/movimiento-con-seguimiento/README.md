# Alta de movimiento con seguimiento

17 de diciembre de 2026 · Front `feat/movimiento-con-seguimiento`, base `origin/main` en `b847220`. Pruebas contra la compilación local de la rama homónima de backend en desarrollo, con la migración `20261217211948_SeguimientoMovimiento` y PostgreSQL 16 temporal. Los cambios de ambos repositorios estaban sin publicar.

## Cierre de integración del 17/12/2026

**Integración verificada** en la rama local `feat/movimiento-con-seguimiento` de ambos repositorios. Sigue pendiente el teclado nativo en celular físico. Chrome emuló pantalla táctil y altura reducida.

Las bases Git fueron Front `b847220ea4920b0957fb40b209ab9ca319a3323b` y Back `a8e299c2db36543f85ade156acf4785a8adba61f`. Ambas incluían cambios locales sin commit. En Front, `docs/qa/movimiento-con-seguimiento/sha256.txt` identifica los ocho archivos del cambio y los dos scripts al cierre.

Se conservaron las DLL del último recorrido de Chrome en la base aislada `mov_final`. Se recompiló la API actual en otro directorio con `dotnet build --no-restore --no-incremental`. Las cuatro DLL coincidieron byte por byte por SHA-256, incluida Infrastructure que contiene la migración. La base nueva de cierre confirmó la última migración `20261217211948_SeguimientoMovimiento` en `__EFMigrationsHistory`.

| Archivo de backend | SHA-256 |
| --- | --- |
| Mantaras.Juridico.Api.dll | `281B0448321B8F90AEEC14470ACEB9F51D6203F882151C7574CC37B7C7F054C9` |
| Mantaras.Juridico.Application.dll | `2528A83E4E6B4BADD28245188251300C45040EB506F7EF7DFA02E34D730E93BB` |
| Mantaras.Juridico.Domain.dll | `85485AEB20670E48BE0772202524BB025DEF1756A5093CEAED1CFA5CD8353367` |
| Mantaras.Juridico.Infrastructure.dll | `4A368BFD94561FF8676F82172018E038AF0418CAF4B3BD666E6046F8119A3C4E` |
| 20261217211948_SeguimientoMovimiento.cs | `7473A296FB512E201BDEE83111C1EC1A758446E34250174D924605F4A50E93B4` |
| 20261217211948_SeguimientoMovimiento.Designer.cs | `0C1104BD8641F74FA89AD84815295BAB5B81A73813E8F71014832408D6D45A25` |
| SeguimientoMovimientoTests.cs al cierre | `D7B9DD687BB06E0A1B2DA3D354965A6B6B7BA0B2DBBFFB8224B6408B247AEB0E` |

### Evidencia por vía de prueba

| Vía | Resultado |
| --- | --- |
| Chrome en escritorio y celular emulado, API real | Pasaron fecha exacta en administrativo y judicial, días hábiles en administrativo, feria, cruce de año, calendario incompleto, avisos manuales y automáticos, deduplicación y confirmaciones por fechas pasadas. El cambio de calendario exigió confirmar la nueva fecha. El doble clic y la pérdida de respuesta seguida de reintento conservaron un único registro. |
| HTTP desde el recorrido de Chrome | Los GET de historial, detalle y avisos verificaron movimiento de origen, tarea pendiente, vencimiento y avisos. Se comprobó el enlace al expediente y la visibilidad en panel, Agenda y ficha administrativa. |
| Tests de backend sobre PostgreSQL | La suite completa previa pasó 213/213. En el cierre, backend registró 5/5 pruebas de SeguimientoMovimientoTests sobre la base nueva mov_test_cierre_17. Se agregó Judicial_Habiles_Consulta_Posterior (04/01/2030 a 07/01/2030) y se reforzaron los conteos de avisos en concurrencia y reversión. |
| HTTP y SQL adicionales, base nueva | En judicial se forzó un error al insertar avisos mediante la restricción temporal `fallo_cierre`. HTTP 500 y conteos antes y después de 0 movimientos, 0 entradas y 0 avisos. Retirada la restricción, tres POST simultáneos con la misma clave dieron 201 y los mismos IDs. SQL confirmó 1 movimiento, 1 entrada y 2 avisos. |
| GET posteriores al reintento judicial | Expediente 1, movimiento 2, entrada 2, Tarea Pendiente, base 18/12/2026, dos hábiles, vencimiento 22/12/2026. Aviso de categoría el 21 y manual el 22 a las 09:00 de Buenos Aires. |

Los identificadores de las dos bases son independientes. La evidencia se conserva en Front, en `docs/qa/movimiento-con-seguimiento/`. El recorrido original está en `qa.mjs` y `resultados.json`. El complemento está en `cierre.mjs` y `cierre.json`. Este último requiere una base desechable vacía y migrada, con la API y psql dirigidos al mismo clúster temporal. Modifica una restricción de la tabla de avisos.

[Resultados HTTP y SQL](cierre.json) · [Prueba de cierre](cierre.mjs) · [Huellas de Front](sha256.txt)

## Contrato probado

Para administrativos se usa `/api/casos/{id}/observaciones` y para judiciales `/api/expedientes/{id}/observaciones`. La vista previa hace POST a la misma ruta con el sufijo `/seguimiento/vista-previa`. Envía `fechaMovimiento` y `seguimiento`, sin escritura. La categoría surge de la sugerencia de Tarea de Agenda en `GET /api/agenda/opciones`. Si no hay una sugerencia activa, se informa y se bloquea el alta combinada.

- El objeto incluye `tipoEntradaAgendaId`, `titulo`, y una de dos alternativas, `fechaExacta` o `fechaBase` con `diasHabiles` (1 a 36500). El backend resuelve los días hábiles. El aviso opcional lleva `baseCalculo` y `minutosAnticipacion`.
- El resumen devuelve `fechaCalculada`, `avisosAutomaticos`, `avisoManualCreado`, `advertencias` y `advertenciasFechas`. Para obtener horarios se usan los predeterminados activos de `/api/recordatorios-predeterminados/tipos-entrada/{id}` y la lógica existente de avisos de Agenda. La API informa la cantidad, sin los instantes individuales. La aplicación pide confirmación explícita para plazos o avisos pasados.
- El único POST de escritura agrega `texto` y envía dentro de `seguimiento` la `fechaConfirmada` y una `claveIdempotencia` UUID conservada hasta el éxito en el formulario montado. Devuelve 201 con `seguimiento.entradaAgendaId`. Sin seguimiento se omite el objeto. Los clientes mantienen el flujo anterior.
- Un 409 `Seguimiento.FechaCambiada` reemplaza la vista con `vistaPrevia` y requiere confirmar de nuevo. Ante pérdida de respuesta se debe reintentar con los mismos datos. Una clave ya usada con otro contenido da 409. El detalle de Agenda toma `observacionOrigenId`, `fechaBaseMovimiento`, `diasHabilesMovimiento` y las relaciones del expediente.
- Se invalidan historial, Agenda, panel, casos, expedientes y clientes. Para publicar en el futuro, actualizar primero la API. La anterior podría ignorar el campo de seguimiento.

## Resultados

[Script de Chrome](qa.mjs) y [resultados con identificadores de prueba](resultados.json). Ambas corridas finales pasaron. Cada una registró nueve POST de alta, incluidos un conflicto de calendario y un reintento. Se verificaron siete movimientos y seis tareas por recorrido.

| Comprobación | Escritorio 1440 × 900 | Celular táctil emulado 390 × 844 |
| --- | --- | --- |
| Alta simple sin objeto adicional, opción inicialmente apagada, cliente sin opción ni copia | Pasó | Pasó |
| Administrativo y judicial con fecha exacta en domingo, 06/01/2030 | [Captura](escritorio-exacta.png) | [Captura](celular-exacta.png) |
| Aviso automático y manual coincidente, una sola fecha programada | [Captura](escritorio-aviso.png) | [Captura](celular-aviso.png) |
| Movimiento retroactivo, base editada conservada, feria, cruce de año y advertencias de cobertura | [Captura](escritorio-habiles.png) | [Captura](celular-habiles.png) |
| Feriado agregado tras calcular, rechazo, cancelación y nueva confirmación | [04 al 07/01/2041](escritorio-conflicto.png) | [04 al 07/01/2047](celular-conflicto.png) |
| Vencimiento pasado con dos avisos distintos y confirmación cancelada y aceptada | [Captura](escritorio-pasado.png) | [Captura](celular-pasado.png) |
| Doble clic, pérdida de respuesta luego de persistir, reintento idéntico y mismos IDs | [Captura](escritorio-error.png) | [Captura](celular-error.png) |
| Vence hoy con aviso automático pasado, cancelación sin escritura y aceptación | Pasó | Pasó |
| Historial actualizado, Ver seguimiento, detalle, enlace al movimiento y asociación. Tarea visible al entrar a panel, Agenda y ficha administrativa | Pasó | Pasó |

El script aborta en Chrome una respuesta real ya procesada para simular un fallo de transporte. Comprueba el ancho del documento y del formulario en las capturas. Para el reintento móvil reduce la altura a 415 px. Esto aproxima el área disponible con teclado abierto. Queda pendiente validar un teclado nativo en dispositivo físico. Las capturas de formulario completo pueden incluir la cabecera fija superpuesta al reconstruir el área fuera de pantalla. Las visitas al panel y Agenda comprueban el resultado al navegar, sin medir tiempos de actualización en pestañas simultáneas.

## Controles

- `npm run build` pasó con acceso a Google Fonts. El primer intento restringido falló al descargar las fuentes. El build de QA usó la URL temporal sin editar el entorno del proyecto.
- `tsc --noEmit` y `git diff --check` pasaron.
- `npm run lint` dio cero errores y los mismos cinco avisos de variables sin usar de la línea 236 de `docs/qa/relaciones-reglas-feriados/scripts/e2e.mjs` que antes de editar.
- `node --experimental-strip-types --test tests/*.test.mjs` pasó 132 de 133. En una extracción limpia de `origin/main` se reprodujo el fallo de `tests/casos-administrativos.test.mjs:14`. La implementación ya incluye `numeroBeneficio: null` y el objeto esperado lo omite.

## Repetición

Usar exclusivamente una base descartable con la API en loopback puerto 5179 y el front compilado para esa API en localhost puerto 3000. La prueba modifica avisos predeterminados y crea datos de calendario. Configurar `QA_PLAYWRIGHT` con la ruta de playwright-core, `QA_EMAIL` y `QA_PASSWORD` con una cuenta de prueba, y `QA_YEAR=2040` en una base nueva. Ejecutar `node docs/qa/movimiento-con-seguimiento/qa.mjs` con Chrome disponible. Cambiar el año si ya se usaron esas fechas. Los servicios temporales de esta corrida se detuvieron al finalizar.
