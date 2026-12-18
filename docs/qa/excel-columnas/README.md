# Selección de columnas en la exportación Excel

18/12/2026 · Front `feat/excel-columnas` (sin commit) sobre `origin/main` `7048a35`. La API es `Mantaras.Juridico.Back`, rama `feat/excel-columnas`, con el árbol de trabajo sin commit y el contrato en `docs/brief-front-excel-columnas.md`. La levantó la sesión de backend en `http://localhost:5099`, entorno QA, sin user-secrets y conectada solo a la base aislada `qa_excel_columnas` (contenedor `mantaras-qa-excel-columnas`). No se usó la copia restaurada de producción. Front en `http://localhost:3000` (`next dev`).

## Qué cambia

- **Clientes, Administrativos y Judiciales** (`seleccionEnServidor: true`): «Exportar Excel» abre una modal.
  - El catálogo de columnas se lee de `GET /api/{listado}/exportar/columnas`; el front no lo duplica.
  - Todas las columnas arrancan marcadas. Hay botones Marcar todas / Quitar todas, un contador y Descargar.
  - Con cero columnas, Descargar queda deshabilitado y aparece un aviso.
  - Se envía `columnas` repetida junto con la búsqueda y los filtros vigentes.
  - El archivo solo se entrega si `X-Exportacion-Columnas` coincide exactamente con lo pedido, en el mismo orden.
- **Cobro** (`seleccionEnServidor: false`): descarga directa como antes, sin modal ni `columnas`, con sus 13 columnas.

## Recorrido

[qa.mjs](qa.mjs) usa Chrome con Playwright a 1440 × 880 (escritorio) y a 390 × 844 con emulación táctil (celular). No se usó un celular físico. Antes de exportar, cada listado se filtra con «Incluir inactivos» y la búsqueda «QACOL». Para cada uno, en ambos tamaños:

1. El catálogo responde 500 simulado: aparece el aviso y Descargar queda deshabilitado. Reintentar carga las columnas.
2. Todas las columnas arrancan marcadas, con los encabezados y el orden del servidor, y sin desborde horizontal.
3. Quitar todas: 0 columnas, aviso y Descargar deshabilitado.
4. Marcar todas: todas marcadas y Descargar habilitado.
5. **400 real**: se agrega en tránsito `columnas=claveInexistenteQA`. El servidor responde `Exportacion.ColumnaDesconocida`, la modal muestra el mensaje y no se descarga nada.
6. Se quita `X-Exportacion-Columnas` de una respuesta real: la modal muestra «El servidor no confirmó…» y no se descarga nada.
7. **Reintento** sin recargar y con la misma selección de 4 columnas, una de ellas no predeterminada. Se comprueba que:
   - la consulta lleva `columnas` en orden, `busqueda` y `soloActivos=false`, sin `page`;
   - el encabezado coincide con la selección;
   - el XLSX tiene exactamente esos encabezados y el mismo número de filas que el listado de la API;
   - **cada celda** coincide con la API: 64, 72 y 52 celdas por listado;
   - no hay fórmulas.
8. Todas las columnas: encabezado con las 15/14/15 claves, los encabezados del catálogo y la primera columna coincide fila por fila.
9. Cobro: no aparece la modal, la consulta no lleva `columnas`, la respuesta no trae el encabezado y el XLSX tiene las 13 columnas actuales.

Resultado: **50 verificaciones OK** ([resultados.json](resultados.json)). Los filtros llegan a la exportación: con inactivos, Clientes da 16 filas (12 sin inactivos) y Judiciales 13 (10). En Administrativos, con «QACOL», da 18 en ambos casos, así que ahí solo se distingue la búsqueda.

Capturas por tamaño y listado: `*-modal.png`, `*-cero.png`, `*-error-400.png` y `*-catalogo-error.png`. Las de celular muestran el indicador «Compiling…» de `next dev` superpuesto al pie; no forma parte de la interfaz.

```text
QA_LOGIN_FILE=<json fuera del repo> QA_PLAYWRIGHT=<ruta a playwright> QA_EXCELJS=<ruta a exceljs> \
node docs/qa/excel-columnas/qa.mjs
```

Requiere datos con «QACOL» (los crea el script de verificación del backend). Nunca apuntarlo a producción ni a una copia de producción.

## Validación del repositorio

- `tsc --noEmit`, `eslint` sobre los archivos tocados y `npm run build` pasan.
- `node --test tests/*.test.mjs`: 139 de 140. Falla, como antes de esta rama, «alta sin campos nuevos envía null explícito y preserva participantes».

## Decisiones

- Judiciales · «Tipo» queda sin tilde («Apelacion»), por compatibilidad con el archivo predeterminado.
- «En cobro» mantiene el criterio actual (envío activo y no retirado) hasta que se integre el rediseño de Cobro.

## Código probado

[codigo-probado.json](codigo-probado.json) registra los blobs de git de la implementación, los tests y el recorrido, tal como se ejecutaron. Todos se modificaron por última vez antes de la corrida.
