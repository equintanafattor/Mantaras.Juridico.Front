# QA de navegación de Agenda y vista «Todas»

Corrida del 3 de diciembre de 2026 en `feat/agenda-navegacion`, creada desde `origin/main` en `e1a8d2a`.

Entorno:
- Build de producción del front, contra la API ASP.NET real de `origin/main` del backend (`f3d8eb6`), sin cambios.
- Base PostgreSQL 18 temporal, nueva y vacía, que solo aceptaba conexiones de loopback. Credenciales descartables.
- Chrome en escritorio (1440 × 900) y en un celular táctil emulado (390 × 844).

**Resultado: 38 de 38 verificaciones, 19 por tamaño de pantalla.** Ver [resultados](evidencia/resultados.json), [salida](evidencia/salida.txt), medidas ([escritorio](evidencia/escritorio-detalle.json), [celular](evidencia/movil-detalle.json)) y [capturas](evidencia/capturas/).

## Cambios

**Navegación del calendario.**
- Los controles del mes ya no están junto al selector de vista. Ahora quedan dentro del bloque del calendario, debajo del título del mes y justo encima de la grilla (o de la lista, en celular).
- Las flechas y el selector de mes tienen ancho fijo: 176 px en escritorio y 160 px en celular. «Hoy» va aparte, en el extremo derecho. Siempre se muestra y queda deshabilitado en el mes actual. Antes aparecía y desaparecía al lado de la flecha «siguiente», justo donde el usuario venía tocando.
- La carga ocurre debajo de los controles, así que no los mueve.

**Vista «Todas».**
- Pide toda la Agenda sin el rango del mes y no muestra controles mensuales.
- Mantiene búsqueda, responsable, estado, categoría, fichas vinculadas y desde/hasta, con la paginación del backend (20 por página).
- Al aplicar o limpiar filtros, o al cambiar de vista, vuelve a la página 1.
- El mes elegido se conserva al volver a Calendario.
- Si el usuario elige fechas, se respeta ese rango y las entradas sin fecha quedan afuera. El título pasa a «Del … al …».
- Se corrigió el texto de ayuda de las fechas, que decía «Sin fechas se muestra el mes elegido».

**Contrato con la API.** No hizo falta tocar el backend: en `GET /api/agenda` el rango es opcional. Sin `desde` ni `hasta`, la API ya incluye las entradas sin fecha. Sin `estado`, incluye las completadas y canceladas. `soloActivos=true` solo deja afuera las entradas dadas de baja, no las cerradas.

**Orden.** «Todas» usa `orden=Referencia`, el mismo que Pendientes:
1. Fecha de vencimiento, de fin o de inicio, de la más antigua a la más reciente.
2. Hora.
3. Prioridad, con las urgentes primero.
4. id.

Este orden es estable entre páginas, y las entradas sin fecha van al final. La API no ofrece orden descendente.

No se modificaron Pendientes ni los cálculos, avisos o datos de las entradas.

## Datos

[`preparar.mjs`](scripts/preparar.mjs) crea 26 entradas por la API ([datos](evidencia/datos.json)):
- De 2024 a 2028.
- 7 completadas y 3 canceladas, más algunas en curso y pospuestas.
- 2 sin fecha, una de ellas completada.

Para crear las entradas sin fecha, la API de QA se levantó con `Agenda__PermitirSinFecha=true`. Es solo un parámetro de alta. El listado no depende de él, y en producción no se cambió.

## Qué se verificó (en cada tamaño)

**Calendario.**
- Orden vertical de los elementos: título de la página, filtros, controles del mes y calendario.
- «Hoy» está deshabilitado en el mes actual y separado de «siguiente» por 46 px en celular y por 696 px en escritorio.
- Se avanzaron 14 meses con «siguiente», de diciembre de 2026 a febrero de 2028, cruzando el año.
  - En cada paso se midió la posición y el tamaño de «anterior», el selector, «siguiente» y «Hoy», tanto justo después del toque (con la consulta en curso) como después de la carga.
  - Siempre coincidieron con la posición inicial.
  - Se usa la posición de layout, porque el botón tocado baja 1 px como respuesta visual (`active:translate-y-px`) y eso no desplaza el control.
- «Hoy» vuelve a diciembre de 2026 y queda deshabilitado.
- Se retrocedió 3 meses y se eligieron 2025-06, 2024-11 y 2028-02 con el selector, sin que se movieran los controles.
- No hay desborde horizontal.

**Todas.**
- No muestra controles del mes.
- El pedido no lleva `desde`, `hasta` ni `incluirSinFecha`, y lleva `orden=Referencia&page=1&pageSize=20`. Responde 26 resultados.
- La página 1 empieza en 2024 e incluye completadas y canceladas.
- La página 2 trae 2027 y 2028, y las dos entradas sin fecha al final.
- Buscar «audiencia» desde la página 2 vuelve a la página 1. Hay 4 resultados, de 2024, 2025, 2026 y 2027.
- Filtrar por estado Completada da 7 resultados, incluida una sin fecha.
- Filtrar del 01/01/2026 al 31/12/2026 da 16 resultados, sin las entradas sin fecha, y titula el rango.
- «Limpiar filtros» vuelve a 26 resultados.
- No hay desborde horizontal.

**Volver a Calendario.**
- Conserva enero de 2027 (elegido antes de pasar a «Todas»).
- Los controles quedan en la misma posición.
- Pendientes no muestra controles del mes.
- No hubo errores de página.

## Verificaciones de código

| Comando | Resultado |
|---|---|
| `npm run build` | Pasa |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false` | Pasa |
| `npm run lint` | Pasa (0 errores, 5 advertencias que ya estaban en `docs/qa/relaciones-reglas-feriados/scripts/e2e.mjs`) |
| `git diff --check` | Pasa |
| `node --test tests/*.test.mjs` | 111 de 112. Es nueva `agenda-listado-todas.test.mjs`. |

### Fallo preexistente (no relacionado)

Falla «alta sin campos nuevos envía null explícito y preserva participantes». También falla en `origin/main` sin cambios. Ver [cobro-centrado-cliente](../cobro-centrado-cliente/fallo-preexistente-casos-administrativos.md).

## Cómo repetir

> Usar solo una base descartable, nueva y vacía. El script de preparación crea entradas.

1. Iniciar la API de `origin/main` en `http://localhost:5099`, con `ASPNETCORE_ENVIRONMENT=Production` y estas variables:
   - `ConnectionStrings__DefaultConnection`
   - `Jwt__Key`
   - `BootstrapAdmin__Email`
   - `BootstrapAdmin__Password`
   - `Agenda__PermitirSinFecha=true`
2. Ejecutar `QA_LOGIN_FILE=<json con email y password> node preparar.mjs datos.json`.
3. Compilar el front con `NEXT_PUBLIC_API_URL=http://localhost:5099` e iniciarlo con `npm run start` en el puerto 3000.
4. Ejecutar `QA_PLAYWRIGHT=<ruta a playwright> QA_LOGIN_FILE=... CHROMIUM_PATH=<chrome.exe> node e2e.mjs <carpeta-de-salida>`. El E2E no escribe datos, así que se puede repetir sobre la misma base.

Si se cambia la fecha del sistema, cambia el «mes actual». El script lo calcula en la zona horaria de Buenos Aires.
