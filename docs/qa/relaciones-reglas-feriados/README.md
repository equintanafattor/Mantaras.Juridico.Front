# QA de relaciones, descarte, horas de reglas y feriados

Última corrida: 3 de diciembre de 2026, después de agregar el cliente al selector de judiciales. Se repitió la matriz completa, así que la evidencia de los demás cambios corresponde a esa misma corrida. Corrida del 3 de diciembre de 2026 en `feat/relaciones-reglas-feriados` del front, creada desde `origin/main` en `1a50e54`. El backend se usó desde el árbol sin commit de su rama `feat/relaciones-reglas-feriados`, creada desde `fa97b85`. El contrato está en `docs/brief-front-relaciones-reglas-feriados.md` del backend. Las pruebas usaron el build de producción del front y la API ASP.NET real. La base fue PostgreSQL 18 temporal, nueva y vacía, que solo aceptaba conexiones de loopback. Las credenciales eran descartables. ArgentinaDatos y argentina.gob.ar se consultaron en vivo, siempre desde la API y nunca desde el navegador. Chrome se usó en escritorio (1440 × 900) y en un celular táctil emulado (390 × 844).

**Resultado: 32 de 32 verificaciones, 16 por tamaño de pantalla.** Ver [resultados](evidencia/resultados.json), [salida](evidencia/salida.txt) y [capturas](evidencia/capturas/).

## Escenario

1. Con la API de `origin/main` (proveedor argentina.gob.ar) se importó 2026 (17 feriados) con [`preparar-anterior.mjs`](scripts/preparar-anterior.mjs). Después se cambió a mano la descripción del 25/05 y se desactivó el 09/07. Con [`preparar-regla-anterior.mjs`](scripts/preparar-regla-anterior.mjs) se creó una regla heredada con hora `09:15:30` y se generó un vencimiento con ella ([datos](evidencia/anterior.json), [regla](evidencia/regla-anterior.json)).
2. Se levantó la API nueva sobre la misma base. Al arrancar aplicó `RegistrarHistorialSincronizacionFeriados`.
3. Se corrió [`e2e.mjs`](scripts/e2e.mjs), primero en escritorio y después en celular, sobre la misma base.

## Qué se verificó

**Vincular judicial existente.** Sin perder relaciones y con las dos fichas al día.
- El detalle del administrativo muestra «Nuevo expediente judicial» y «Vincular judicial existente».
- La búsqueda muestra carátula, tipo, número, juzgado, cliente y administrativos. El judicial ya vinculado figura como «Ya vinculado» y no se puede elegir.
- **Cliente.** `GET /api/expedientes` devuelve `clientes[]` y `clientePrincipalId`, con el mismo criterio que el listado de cobro y en una sola consulta por página. El selector muestra el cliente como dato secundario, en letra más chica y liviana que la carátula, y la prueba lo mide. Hay tres casos:
  - Un judicial en dos administrativos, con X como principal y Y como cónyuge en uno de ellos, muestra «Cliente: X (DNI …) · también Y».
  - Un judicial en dos administrativos, cada uno con su propio principal (P y Q), recibe `clientePrincipalId: null` y muestra «2 clientes, sin principal único: P · Q», sin elegir uno.
  - Un judicial sin clientes muestra «Sin cliente asociado». Este caso solo está cubierto por las pruebas unitarias.
- Vincular un principal a un administrativo que ya tiene uno devuelve `400 PrincipalDuplicado`. El diálogo muestra el mensaje y se puede elegir otro judicial.
- Al vincular un incidente que ya estaba en B y C, se responde `201`. El judicial queda con A, B y C, y conserva su padre. La ficha del administrativo se refresca sola y la del judicial lista los tres.
- Al reabrir el selector, el judicial recién vinculado aparece como ya vinculado.

**Descartar cambios.**
- La advertencia es un `alertdialog` con encabezado ámbar, icono, etiqueta «Cambios sin guardar» y título.
- El foco inicial queda en «Seguir editando». Esa acción conserva lo escrito. «Descartar cambios» cierra el diálogo sin guardar.
- El formulario de Agenda usa la misma advertencia.
- La baja de un administrativo no la usa.
- **Revisión visual** en escritorio y celular, en el diálogo de regla y en el formulario de Agenda ([escritorio](evidencia/escritorio-descartar-visual.json), [celular](evidencia/movil-descartar-visual.json), capturas `*-descartar-*`). La prueba espera a que termine la animación de entrada y mide el diálogo:
  - Es opaco: opacidad 1 y fondo sin transparencia.
  - El borde ámbar es de 2 px y el encabezado ámbar claro.
  - Contraste: título 14,47:1, etiqueta 8,73:1, descripción 14,95:1, «Seguir editando» 12,39:1 y «Descartar cambios» 4,57:1. Todos superan el mínimo de 4,5:1 recomendado para texto legible. Los colores `oklch()` se convierten a sRGB y los fondos semitransparentes se componen sobre el fondo del diálogo.
  - En las capturas de una corrida anterior se veía el formulario de atrás a través del diálogo, porque se tomaron a mitad del fundido de 100 ms. Las capturas actuales se toman con la animación terminada.

**Hora de reglas.**
- Se escribe `08:30` en escritorio y `14:45` en celular, tecleando como un usuario. Se guarda `HH:mm:00`, el listado muestra `Hora: 08:30` y al reabrir el campo trae `08:30`.
- Al aplicar la regla, la entrada se genera a esa hora. Si después se cambia la hora de la regla, la entrada ya generada no cambia.
- La regla heredada con `09:15:30` se muestra como `09:15`. Si se edita solo la descripción, la hora sigue siendo `09:15:30` y su vencimiento no cambia.

**Feriados.**
- La vista previa usa `argentinadatos.com` y muestra el nombre y el enlace reales. Avisa que el año se importó antes con argentina.gob.ar. No aparecen «fuente oficial» ni «Publicado» (`fechaPublicacionFuente: null`). Se ven el resumen y los conflictos. [Vista previa](evidencia/escritorio-vista-previa.json).
- La confirmación da 0 creados, 16 existentes y 1 conflicto: el 09/07 desactivado, que no se reactiva. Queda una fila por fecha. El 25/05 conserva el texto manual y la procedencia `argentina.gob.ar`. [Resultado](evidencia/escritorio-resultado-importacion.json).
- Si se repite, la vista previa da 0 nuevos y 0 actualizables y los días quedan idénticos. Como ni la fuente ni la base cambiaron, la huella coincide con la última confirmación. Por eso la API responde `yaAplicada: true` («ya estaba aplicada») y no agrega otra fila al historial, como hace a propósito según el brief del backend. Solo el primer paso de argentina.gob.ar a ArgentinaDatos registra una sincronización nueva, porque la huella incluye la fuente.
- Cada día del listado muestra su fuente original. La cobertura incluye el historial de importaciones, con las dos fuentes.
- En celular se repitió todo sobre el año ya sincronizado con ArgentinaDatos. Ahí no aparece el aviso del proveedor anterior.

## Reproducción del problema de horas

[`repro-hora-navegadores.mjs`](scripts/repro-hora-navegadores.mjs) crea una regla en Chromium, Firefox y WebKit tecleando `0830` y `1445`. Hubo dos causas, una en el front y otra en el backend:

- **Front, antes del cambio** ([resultado](evidencia/hora-antes/resultado.json)). Chromium guardaba la hora. Firefox dejaba el campo vacío y no guardaba la regla ([captura](evidencia/hora-antes/firefox-0830.png)): con `step={1}` el control exige segundos. WebKit, sin control nativo de hora, mostraba «0830» y la validación lo rechazaba.
- **Front, después del cambio** ([resultado](evidencia/hora-despues/resultado.json)). Los tres motores guardan `08:30:00` y `14:45:00`. El campo usa `step={60}`, trabaja en `hh:mm` y normaliza `0830`, `8:30` y `8.30`.
- **Backend**, informado por esa sesión. .NET 8 rechazaba `"08:30"` sin segundos. Ahora lo acepta. El front ya enviaba `HH:mm:ss`, así que no lo afectaba.

## Verificaciones de código

| Comando | Resultado |
|---|---|
| `npm run build` | Pasa |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false` | Pasa |
| `npm run lint` | Pasa |
| `git diff --check` | Pasa |
| `node --test tests/*.test.mjs` | 109 de 110. Son nuevas las pruebas de hora, fuente de feriados y vinculación, incluido el cliente. |

### Fallo preexistente (no relacionado)

Falla «alta sin campos nuevos envía null explícito y preserva participantes». También falla en una copia limpia de `origin/main`, y ya estaba registrado en [cobro-centrado-cliente](../cobro-centrado-cliente/fallo-preexistente-casos-administrativos.md).

## Pendiente o a decidir

- **El enlace de cada día va al sitio de la fuente.** `fuenteUrl` apunta al sitio (por ejemplo `https://argentinadatos.com`), no al recurso del año, porque los registros no lo guardan. El enlace exacto de cada importación está en el historial de la cobertura.
- **2025 tiene una diferencia de datos** (ver el brief del backend). ArgentinaDatos publica el 10/10 como `puente` y el feriado el domingo 12/10. Con 2025 ya importado, se conserva el 10/10 existente.

## Cómo repetir

> Usar solo bases descartables, nuevas y vacías. Los scripts importan feriados, editan y desactivan días, y crean reglas y expedientes.

1. Crear una base vacía. Iniciar la API de `origin/main` en `http://localhost:5099` con `ASPNETCORE_ENVIRONMENT=Production`, `ConnectionStrings__DefaultConnection`, `Jwt__Key`, `BootstrapAdmin__Email` y `BootstrapAdmin__Password`.
2. Desde una carpeta de trabajo, ejecutar `QA_LOGIN_FILE=<json con email y password> node preparar-anterior.mjs anterior.json` y después `node preparar-regla-anterior.mjs`. Los dos archivos que generan se leen desde esa carpeta.
3. Detener esa API e iniciar la del backend nuevo con la misma base y las mismas variables.
4. Compilar el front con `NEXT_PUBLIC_API_URL=http://localhost:5099` e iniciarlo con `npm run start` en el puerto 3000 libre.
5. Con Playwright instalado y Google Chrome, ejecutar:

```bash
QA_PLAYWRIGHT=<ruta a playwright> QA_LOGIN_FILE=... CHROMIUM_PATH=<chrome.exe> node e2e.mjs <carpeta-de-salida>
```

Para `repro-hora-navegadores.mjs` se necesitan además los navegadores Firefox y WebKit de Playwright (`playwright install firefox webkit`).
