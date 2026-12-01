# QA: carga simple de avisos

Corrida del 1 de diciembre de 2026 en `feat/carga-aviso-simple`, sobre `main` en `fbedad0`. Se usó el build de producción del front y la API real (backend `fa97b85`) con un PostgreSQL temporal y una base nueva, en escritorio (1440 × 900) y en celular táctil emulado (390 × 844).

**Resultado: 81 de 81 comprobaciones**, 40 en escritorio y 41 en celular, que suma la altura táctil. Ver [resultados](resultados.json) y [salida](salida.txt). Las fechas se leen de la API y se comparan con un cálculo que no usa el código del front.

## Qué cambia

| Dónde | Antes | Después |
|---|---|---|
| Agregar un aviso desde el detalle | «Antes de», «Anticipación» y «Unidad», con 30 minutos antes del inicio | «Cuándo»: El mismo día, 1 día antes u Otra anticipación. No viene nada elegido |
| Reprogramar | Siempre se abría con 30 minutos antes del inicio | Se abre con la anticipación que da la fecha actual del aviso. Si la fecha no cambia, no se puede guardar |
| Avisos al crear una entrada | «Agregar a la lista» | «Agregar aviso». «Descartar» solo aparece si hay algo elegido |
| Fecha de referencia | Siempre empezaba en el inicio | En los vencimientos empieza en la fecha límite. En los demás casos, en el inicio. Siempre se ve y se puede cambiar en «Más opciones del aviso» |
| Horario que ya pasó | El selector no lo advertía | El selector lo advierte, sin desplegar nada |

- **Hora:** la API recibe la fecha de referencia y los minutos de anticipación, no una hora. Por eso no hay campo de hora. «El mismo día» envía 0 minutos y «1 día antes», 1440. La hora que se muestra es la del resultado. Si la referencia no tiene hora, la API sigue usando las 9:00.
- **Avisos existentes:** la API informa la fecha del aviso, pero no la anticipación original. El formulario muestra una equivalente solo si da exactamente la misma fecha con los datos actuales de la entrada. Puede no ser la original. Si ninguna la da, lo advierte, no elige nada y conserva la fecha.
- **Sin cambios:** la API, los cálculos, los avisos automáticos y los demás campos de la entrada. Configuración › Avisos automáticos conserva su formulario: sus capturas de antes y después son idénticas byte por byte, y también se probó el guardado.

## Series y reglas

**Resultado: 64 de 64 comprobaciones**, 32 por tamaño, en otra base nueva y con la misma API. Ver [resultados](resultados-serie-regla.json) y [salida](salida-serie-regla.txt).

Antes y después de cada alta o reprogramación hecha desde el detalle se compararon **todas las filas de las 28 tablas** de la base, sin contar las de usuarios y roles (`AspNet*`). La lista de tablas está en los resultados.

- **Serie semanal de tres entradas, creada desde la interfaz:** el aviso automático se creó en las tres. El agregado en el alta, solo en la primera, como antes. Después se agregaron tres avisos y se reprogramó el automático en la segunda.
- **Entrada generada por una regla:** la regla se aplicó por API. Desde el detalle se agregaron dos avisos y se reprogramaron el de la regla y el de la categoría. Los avisos de otra entrada de la misma regla siguieron iguales.
- **Al agregar:** apareció solo ese aviso, con la fecha esperada y origen `Manual`.
- **Al reprogramar:** en ese aviso cambiaron solo la fecha y la auditoría de modificación. Conservó su origen (`Categoria` o `Regla`), su identificador y su nombre. No cambió ninguna otra fila, incluidas las de otros avisos, las entradas, la serie y la regla.

## Capturas

| | Escritorio | Celular |
|---|---|---|
| Agregar desde el detalle | [antes](capturas/escritorio-antes-1-agregar-detalle.png) · [después](capturas/escritorio-despues-1-agregar-detalle.png) | [antes](capturas/celular-antes-1-agregar-detalle.png) · [después](capturas/celular-despues-1-agregar-detalle.png) |
| Reprogramar un aviso de 2 días | [antes](capturas/escritorio-antes-2-reprogramar.png) · [después](capturas/escritorio-despues-2-reprogramar.png) | [antes](capturas/celular-antes-2-reprogramar.png) · [después](capturas/celular-despues-2-reprogramar.png) |
| Al crear una entrada | [antes](capturas/escritorio-antes-3-alta.png) · [después](capturas/escritorio-despues-3-alta.png) | [antes](capturas/celular-antes-3-alta.png) · [después](capturas/celular-despues-3-alta.png) |
| Configuración de automáticos (sin cambios) | [antes](capturas/escritorio-antes-4-configuracion-automaticos.png) · [después](capturas/escritorio-despues-4-configuracion-automaticos.png) | [antes](capturas/celular-antes-4-configuracion-automaticos.png) · [después](capturas/celular-despues-4-configuracion-automaticos.png) |
| Opción rápida | [después](capturas/escritorio-despues-5-opcion-rapida.png) | [después](capturas/celular-despues-5-opcion-rapida.png) |
| Otra anticipación | [después](capturas/escritorio-despues-6-otra-anticipacion.png) | [después](capturas/celular-despues-6-otra-anticipacion.png) |
| Más opciones | [después](capturas/escritorio-despues-7-mas-opciones.png) | [después](capturas/celular-despues-7-mas-opciones.png) |
| Horario que ya pasó | [después](capturas/escritorio-despues-8-horario-pasado.png) | [después](capturas/celular-despues-8-horario-pasado.png) |
| Aviso sin anticipación equivalente | [después](capturas/escritorio-despues-9-sin-equivalente.png) | [después](capturas/celular-despues-9-sin-equivalente.png) |
| Aviso elegido y sin agregar | [después](capturas/escritorio-despues-10-alta-sin-agregar.png) | [después](capturas/celular-despues-10-alta-sin-agregar.png) |
| Reprogramar el automático de una serie | [después](capturas/escritorio-despues-11-serie-reprogramar.png) | [después](capturas/celular-despues-11-serie-reprogramar.png) |
| Reprogramar el aviso de una regla | [después](capturas/escritorio-despues-12-regla-reprogramar.png) | [después](capturas/celular-despues-12-regla-reprogramar.png) |

## Otros controles

- `npm run build`, `node node_modules/typescript/bin/tsc --noEmit --incremental false`, `npm run lint` y `git diff --check`: OK.
- `node --test tests/*.test.mjs`: 96 de 97, con dos pruebas nuevas. Falla «alta sin campos nuevos envía null explícito y preserva participantes», que ya [fallaba en main](../cobro-centrado-cliente/fallo-preexistente-casos-administrativos.md).

No se probó en un celular físico, con un lector de pantalla ni con datos de producción.

## Repetir

Compilar el front con `NEXT_PUBLIC_API_URL=http://localhost:5099` y servirlo en `http://localhost:3000`. Iniciar la API en `http://localhost:5099` con una **base aislada**: los scripts crean datos. Instalar Playwright o indicar su ruta en `QA_PLAYWRIGHT`. Para usar Chrome local, indicar `CHROMIUM_PATH`. Pasar la cuenta de QA con `QA_EMAIL` y `QA_PASSWORD`, o con `QA_LOGIN_FILE` (un JSON fuera del repositorio). Para `serie-regla.mjs` también hacen falta `psql` y `QA_DB_URL`, la URL de esa misma base. El script solo lee la base y exige que sea local y que su nombre termine en `_qa`. Las capturas 1 a 4 de «antes» se toman con `fbedad0`, cambiando `despues` por `antes`.

```text
node docs/qa/aviso-simple/scripts/capturas.mjs despues docs/qa/aviso-simple/capturas
node docs/qa/aviso-simple/scripts/qa.mjs docs/qa/aviso-simple
node docs/qa/aviso-simple/scripts/serie-regla.mjs docs/qa/aviso-simple
```
