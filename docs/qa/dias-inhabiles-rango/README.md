# QA: días inhábiles por período

Fecha: 01/12/2026 · Rama: `feat/dias-inhabiles-rango` · Base: `2ff17e5` (`origin/main`).

## Resultado

| Control | Resultado |
|---|---|
| Navegador y API real, en 1440×900 y 390×844 (emulado) | [129 de 129](salida.txt) ([JSON](resultados.json)) |
| `npm run build`, `npx tsc --noEmit` y `npm run lint` | OK |
| `node --test tests/*.test.mjs` | 94 de 95. Pasan los 8 nuevos. El que falla es de casos administrativos y [ya fallaba antes](../avisos-claros/fallo-preexistente-casos-administrativos.md); ni ese test ni el código de casos y catálogos cambian en esta rama |
| Credenciales en la evidencia | Ninguna |

**Corridas con la versión final:** se hicieron tres, cada una con una base nueva y vacía. Dos dieron 129 de 129, y la evidencia guardada es de la última. La otra se cortó antes de la primera prueba: `argentina.gob.ar` no respondió a tiempo, la API devolvió `503 FuenteNoDisponible` y no se pudieron importar los feriados 2026 que usa la prueba.

**Corridas anteriores:**

- Las dos primeras dieron 120 de 121, con una comprobación distinta fallada en cada una. El script leía la pantalla antes de que terminara de cargar el año filtrado. Se corrigió la espera y tres corridas seguidas dieron 121 de 121.
- Aun así, una captura de celular mostró un fallo real: el mensaje de error quedaba debajo del pie fijo. Ahora la pantalla se desplaza hasta el error. Se agregaron 8 comprobaciones de posición, 4 por tamaño, porque `isVisible()` no detecta ese caso.

## Contrato con backend

Se acordó con la sesión de backend: `POST /api/dias-inhabiles/rango`. El detalle está en su brief, `docs/brief-front-dias-inhabiles-rango.md`, en el repo de backend.

- **Solicitud:** `fechaDesde`, `fechaHasta` y `descripcion`. Las dos fechas están incluidas, con un máximo de **366 días**. El front valida lo mismo antes de enviar. La sesión de backend informó que el máximo quedó confirmado.
- **Respuesta:** siempre `200`, con `totalDias`, `agregados`, `omitidosActivos`, `omitidosInactivos` y `omitidos`. La pantalla muestra esas cantidades, no las que calcula el formulario.
- **Errores de validación:** llegan como `ValidationProblemDetails`. El cliente de API ya los convertía en mensajes.
- **Altas simultáneas:** este endpoint no responde `409` por eso. Lo probó backend; el front no lo repitió.

**Versión de backend probada.** Es `cf25826` más los cambios de la carga por rango, que al probar no tenían commit. No hay migración. Se compiló una copia de `src` fuera de los repos, sin modificar el repo de backend. La huella de `src` era la misma al copiarlo y al terminar las pruebas:

`c7b0a2ec4eecbad1371d12dd5aaa34492dd2a1154d20f27e8cb3a7192fd3700d`

Para compararla, desde la raíz del repo de backend, en Git Bash y con los mismos finales de línea:

```bash
find src -type f -not -path '*/bin/*' -not -path '*/obj/*' | sort | xargs sha256sum | sha256sum
```

Si `src` cambia, hay que acordar qué pruebas repetir. **El backend se publica antes que el front:** sin el endpoint nuevo, «Guardar período» da error. La carga de un día no cambia.

## Qué se probó

Los mismos recorridos en escritorio y celular, con fechas distintas. Los guardados se verificaron consultando la API, no solo la pantalla.

- **Formulario:** abre en «Un día» y al pasar a «Un período» conserva la descripción. Muestra las explicaciones pedidas. Con fechas invertidas o más de 366 días, avisa y no envía nada. Si hay datos cargados, pide confirmar antes de cerrar.
- **Mes completo, con una fecha activa y otra inactiva ya cargadas:** antes de guardar muestra 31 días. Se agregan 29 y se omiten 2. En la base quedan 31 fechas, incluidas las dos puntas, y los dos registros anteriores no cambian en ningún campo. El resultado nombra la fecha inactiva que no se reactivó.
- **Guardado:** tres clics en el mismo instante hacen un solo envío. Mientras guarda, el botón, Cancelar y los campos quedan bloqueados, y Escape no cierra.
- **Repetición:** agrega 0, no da error y la base no cambia.
- **Cruce de año (22 días):** se guardan los días de los dos años. El panel avisa que el listado muestra uno solo, y al cambiar el filtro aparecen los del otro.
- **Feriados importados:** 2026 se importó de la fuente oficial y se desactivó uno de sus feriados. Al cargar el mes completo, los feriados importados no cambian en ningún campo y el inactivo se informa como feriado nacional.
- **Listado, cobertura y calendario:**
  - El listado se actualiza sin recargar.
  - Los años sin importar conservan la advertencia, que suma las fechas manuales. 2026 sigue figurando como importado.
  - El calendario se abrió antes de guardar. Se volvió a abrir sin recargar, dentro de los 30 segundos en que usa los datos en caché, y mostró los 30 días activos del mes, sin la fecha inactiva.
- **Errores:** se muestran por encima del pie, también al repetir el mismo.
  - **`400` real:** se cambió el envío para invertir las fechas y la API lo rechazó. Se muestra su mensaje y no se pierde lo cargado.
  - **Respuesta perdida:** la API guardó, pero el navegador no recibió la respuesta. El mensaje explica que se puede reintentar, y el reintento no duplica.
- **Edición individual:** no ofrece período. Editar o desactivar un día no cambia los demás. El alta de un solo día funciona como antes, también su `409`.
- **Celular:** no hay desplazamiento horizontal en el formulario ni en el resultado. Guardar queda a la vista, y en el formulario las opciones y los botones miden 40 px o más.
- **Errores inesperados:** no hubo errores de JavaScript, respuestas 4xx fuera de las provocadas, respuestas 5xx ni líneas `fail` o `crit` en el log de la API, en las dos corridas completas.

## Capturas

| | Escritorio | Celular |
|---|---|---|
| Un día | [ver](capturas/1440_01-un-dia.png) | [ver](capturas/390_01-un-dia.png) |
| Fechas invertidas | [ver](capturas/1440_02-fechas-invertidas.png) | [ver](capturas/390_02-fechas-invertidas.png) |
| Mes completo, antes de guardar | [ver](capturas/1440_03-mes-completo.png) | [formulario](capturas/390_03-mes-completo.png) · [explicación](capturas/390_04-mes-completo-explicacion.png) |
| Guardando | [ver](capturas/1440_05-guardando.png) | [ver](capturas/390_05-guardando.png) |
| Resultado con omitidos | [ver](capturas/1440_06-resultado-mes.png) | [ver](capturas/390_06-resultado-mes.png) |
| Panel: listado y cobertura | [ver](capturas/1440_07-panel-actualizado.png) | [ver](capturas/390_07-panel-actualizado.png) |
| Repetición | [ver](capturas/1440_08-repeticion.png) | [ver](capturas/390_08-repeticion.png) |
| Cruce de año | [ver](capturas/1440_09-cruce-de-anio.png) | [ver](capturas/390_09-cruce-de-anio.png) |
| Feriado importado inactivo | [ver](capturas/1440_10-importado-inactivo.png) | [ver](capturas/390_10-importado-inactivo.png) |
| Calendario actualizado | [ver](capturas/1440_11-calendario.png) | [ver](capturas/390_11-calendario.png) |
| Respuesta perdida | [ver](capturas/1440_12-respuesta-perdida.png) | [ver](capturas/390_12-respuesta-perdida.png) |
| Edición de un día | [ver](capturas/1440_13-edicion.png) | [ver](capturas/390_13-edicion.png) |

## Para tener en cuenta

- **Conviene importar los feriados antes de cargar la feria.** Si un feriado cae en una fecha ya cargada a mano, la importación posterior no cambia su descripción ni su origen. El formulario lo avisa.
- **Después de perder una respuesta,** el reintento no distingue los días que guardó el primer envío de los que ya existían: todos figuran como omitidos. El mensaje de error lo aclara.
- **Los vencimientos ya creados no se recalculan.**

## Límites

- El celular se emuló en Chrome. No se probó en dispositivos reales, con el teclado en pantalla ni en Safari. Tampoco en tablet.
- No se probaron un `500` real, el cálculo de plazos con la feria cargada ni las altas simultáneas. Backend probó los cálculos y la simultaneidad, y el rollback en sus tests; el `500` por HTTP tampoco lo probó.
- La carga por rango simultánea con una importación de feriados la prueba backend, antes de publicar.
- No se usaron datos reales ni las versiones publicadas.

## Cómo repetir las pruebas

Se usó un PostgreSQL 18 temporal que solo aceptaba conexiones locales. La API corrió en modo Production, para no leer los user-secrets, y con credenciales descartables generadas al azar. Se necesita acceso a `argentina.gob.ar`.

> **Usar solo una base descartable, nueva y vacía en cada corrida.** El script crea y desactiva días inhábiles, e importa los feriados 2026.

1. Iniciar la API en `http://localhost:5099` con `ASPNETCORE_ENVIRONMENT=Production`, `ConnectionStrings__DefaultConnection`, `Jwt__Key`, `BootstrapAdmin__Email`, `BootstrapAdmin__Password` y `BootstrapAdmin__Nombre`. Al arrancar, crea la base y aplica las migraciones.
2. Compilar el front con `NEXT_PUBLIC_API_URL=http://localhost:5099` e iniciarlo con `npm run start`, con el puerto 3000 libre.
3. Copiar [`rango.mjs`](scripts/rango.mjs) a una carpeta con `playwright` instalado. Se necesita Google Chrome. Ejecutar:

```bash
QA_EMAIL=... QA_PASSWORD=... node rango.mjs <carpeta-de-salida>
```

Las credenciales se leen solo de las variables de entorno.
