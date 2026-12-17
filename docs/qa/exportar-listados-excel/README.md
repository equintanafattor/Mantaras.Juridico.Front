# Exportar listados a Excel

## Límite real y coincidencia con backend

Se recompilaron el frontend y el backend actuales y se conectaron en loopback a PostgreSQL aislado. El código de backend usado por el navegador corresponde a `255502e9854b9e5a16e4dd695294c6487e909401`. Los blobs de implementación del commit coinciden con las huellas registradas antes de la prueba. El contrato solo recibió una nota de resultados después de compilar. [Huellas del código probado](codigo-probado.json)

En escritorio y celular emulado, Clientes devolvió el error real HTTP 400 `Exportacion.LimiteSuperado` sobre más de 5000 filas sintéticas. La pantalla mostró el mensaje del servidor y el navegador registró cero descargas. Al filtrar por «Érica» y reintentar sin recargar la página, Chrome descargó un XLSX de 42 filas de datos. ExcelJS abrió y verificó el archivo. [Resultados](limite-real.json) · [Escritorio](limite-real-1440.png) · [Celular](limite-real-390.png)

La [prueba reproducible](limite-real.mjs) usa un frontend en el puerto 3000 y una API local en el 5099. La base aislada debe tener más de 5000 clientes activos y entre 1 y 5000 coincidencias para «Érica». Requiere Chrome, Playwright y ExcelJS, y lee las credenciales de QA desde un archivo fuera del repositorio.

## Corrida inicial

17/12/2026 · Front `feat/exportar-listados-excel`, base `origin/main` en `a882b8a`. API .NET 8 compilada desde la rama local homónima. PostgreSQL 16 temporal en loopback, base nueva `xl_front` con migraciones y datos sintéticos. Servicios detenidos al finalizar.

## Contrato

Se usó `Mantaras.Juridico.Back/docs/brief-front-exportar-listados-excel.md` (SHA-256 `27F56CA9CCE4542A5A43A301D9D768FC7E3456442B5E694376FAA89234119943`). GET autenticado, orden del servidor, sin paginación. Todos admiten `busqueda` y `soloActivos`. Se usa el nombre de Content-Disposition, con preferencia por filename*. El máximo del servidor es 5000 filas.

| GET | Otros filtros | Columnas | Total | Con filtros | Sin resultados |
| --- | --- | ---: | ---: | ---: | ---: |
| /api/clientes/exportar | — | 7 | 23 | 10 | 0 |
| /api/casos/exportar | faseInterna | 8 | 23 | 10 | 0 |
| /api/expedientes/exportar | casoId, juzgadoId | 7 | 23 | 1 | 0 |
| /api/expedientes/cobro/exportar | seguimientoVencido, incluirRetirados | 13 | 23 | 10 | 0 |

## Recorrido y evidencia

Chrome con Playwright sobre el build de producción a 1440 × 880 y 390 × 880 con emulación táctil. Se repitió la tabla completa en ambos tamaños. Las capturas PNG se identifican por ancho y listado. Se comprobó que el documento no tuviera desborde horizontal. No se usó un celular físico.

- [Resultados](resultados.json). Se crearon 23 clientes, cada uno con un administrativo, un judicial y un envío a cobro. Se exportó el total, luego se incluyeron inactivos y se buscó Demo1 con fase Preadministrativa, administrativo Demo10 y juzgado PruebaExcel o seguimiento vencido con retirados según correspondía. Se repitió con InexistenteZZZ. El campo query registra el **listado**. En cada descarga se compararon los parámetros enviados con esa consulta quitando page y pageSize.
- Se descomprimió la hoja XML de cada XLSX y se compararon todos los encabezados en orden con el contrato, el número de filas y la secuencia de nombres, títulos o carátulas con la API. Sin resultados se conservaron los encabezados. No aparecieron columnas adicionales ni indicios de claves o tokens en la hoja. DNI, CUIL y contacto están previstos en el contrato. No se cotejó cada celda individual.
- Se dispararon dos clics consecutivos por exportación y se verificaron una única petición y el botón deshabilitado con Exportando… mientras se demoraba la respuesta real. Las capturas de error corresponden a una validación 400 simulada.
- [Reintentos en Clientes](reintentos.json). Desde la página 2 se forzó una validación real alterando soloActivos a un valor inválido en tránsito. Luego se simuló JSON con estado 200 y nombre XLSX. Ningún error generó archivo. El reintento descargó 23 filas sin refrescar el listado. Al escribir Demo10 y exportar inmediatamente se mantuvo la consulta anterior. No se generaron 5001 registros ni celdas de longitud extrema.
- [Estados de Cobro](estados.json). Después de la primera ronda se desactivó Demo21 y se retiró Demo22. En ambos tamaños se obtuvieron 21 filas por defecto, 22 al incluir inactivos y 23 al sumar retirados.

## Validación del repositorio

- `npm run build` y `tsc --noEmit` pasaron.
- `npm run lint` dio 0 errores y las mismas 5 advertencias de variables sin uso en `docs/qa/relaciones-reglas-feriados/scripts/e2e.mjs` que la base.
- `node --test tests/*.test.mjs` dio 132 de 133 tanto antes como después. Falló en ambas ejecuciones «alta sin campos nuevos envía null explícito y preserva participantes».
