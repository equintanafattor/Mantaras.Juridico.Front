# QA: crear un cliente desde el alta de un expediente administrativo

Corrida del 9 de diciembre de 2026 en `feat/cliente-desde-administrativo`, creada desde `origin/main` en `00275e1`. Sin commit. Incluye el ajuste de la selección del cliente recién creado (v2).

Entorno:
- **Front**: build de producción con `NEXT_PUBLIC_API_URL=http://localhost:5099`.
- **API**: backend ASP.NET real de `origin/main` (`a8e299c`), exportado con `git archive` a una carpeta temporal y levantado en modo `Production`. No se modificó el repositorio de backend.
- **Base**: PostgreSQL 18 temporal que solo escuchaba en `127.0.0.1`, con credenciales descartables fuera del repositorio. Para la v2 se usó otra base, nueva y vacía.
- **Navegadores**: Chrome en escritorio (1440 × 900) y en un celular táctil emulado (390 × 844).

**Resultado (v2): 32 de 32 verificaciones (16 por tamaño de pantalla) en tres corridas seguidas**, cada una con datos nuevos. La API no registró errores (`fail:`). Ver [resultados](evidencia/resultados.json), [salida](evidencia/salida.txt), [datos](evidencia/datos.json) y [capturas](evidencia/capturas/).

Antes de esas tres corridas hubo una con 31 de 32. Falló la medición de desborde en la pantalla de Clientes en celular, por un defecto preexistente y ajeno a este cambio (ver [más abajo](#defecto-preexistente-encontrado)). El script medía antes de que el listado terminara de filtrarse. Ahora espera el resultado filtrado.

## Contrato utilizado

No hizo falta ningún cambio de backend.

| Endpoint | Uso |
|---|---|
| `POST /api/clientes` | Alta. Responde `201` con `ClienteResponse`, que incluye `clienteId`, `nombreCompleto`, `dni` y `cuil`. El ID se toma de esa respuesta, sin buscar por nombre ni DNI. |
| `POST /api/casos` | Alta del administrativo, igual que antes. Exige al menos un participante y exactamente un principal. No limita la cantidad de titulares. |
| `GET /api/casos/{id}` | Consulta posterior de las asociaciones en la QA. |
| `GET /api/clientes` | Buscador de participantes. Se refresca al crear el cliente. |

Errores que se muestran tal como los devuelve la API: `Clientes.DniDuplicado`, `Clientes.CuilDuplicado` y las validaciones de FluentValidation.

## Comportamiento

**Selección del cliente recién creado (v2)**
- **Sin principal**: el nuevo cliente entra como principal y Titular.
- **Con principal**:
  - Se conserva el principal actual y el nuevo cliente se agrega como participante.
  - El nuevo no recibe un rol automático. El mismo selector de participación muestra «Elegí la participación», con el aviso «Elegí la participación para poder guardar.» y `aria-invalid`.
  - El administrativo no se puede guardar hasta elegir el rol. Se acepta cualquier rol, incluido otro «Titular».
  - Al cerrar el alta de cliente, el foco va a ese selector. La opción vacía desaparece al elegir.
- **Cambio de principal**: el usuario puede marcar al nuevo cliente como principal con el botón habitual «Marcar principal».
- **Participantes anteriores**: conservan sus roles y datos.
- **Desde la ficha de un cliente**: el cliente precargado sigue como principal y la descripción del diálogo sigue siendo cierta. El nuevo cliente entra como participante y hay que elegir su rol.
- **Validación**: además de exigir exactamente un principal, el formulario rechaza participantes duplicados y participaciones sin elegir. Si el cliente ya está en la lista, no se vuelve a agregar.
- **Mensaje (`role="status"`)**: indica si el cliente quedó como principal o como participante y, en ese caso, que falta elegir su participación.

**Se mantiene de la v1**
- **Crear cliente** aparece junto a «Buscar cliente activo» y abre el mismo `NuevoClienteDialog`, con sus campos y validaciones.
- El alta de cliente aclara que, si después se cancela el administrativo, el cliente igual queda registrado.
- Crear el cliente no guarda el administrativo.
- **Cancelar**: con el formulario vacío, vuelve sin cambios. Con datos cargados (Cancelar, Escape o la X), pide confirmar con el diálogo de «Cambios sin guardar».
- **Errores**: si el alta falla, el formulario queda abierto con sus datos y el error a la vista.
- **Envíos repetidos**: se bloquean con el botón deshabilitado y un `ref`. Escape no cierra el diálogo durante el guardado.
- **Diálogos anidados**: el alta de cliente está dentro del diálogo del administrativo, así que Escape cierra solo el de arriba. Está fuera del `<form>` y corta la propagación de su `submit`, para no guardar el administrativo.
- **Alta habitual de clientes**: sin cambios visibles. Se agregó el bloqueo de doble envío y se refresca el panel.

## Qué se verificó (en cada tamaño)

Recorridos pedidos:

1. **Sin principal previo**: el nuevo cliente queda como principal y Titular. Se ve con su DNI aunque la búsqueda previa no lo encuentre. Se conservan título, número ANSES, número de beneficio y la búsqueda. El mensaje indica «quedó como cliente principal» y el foco vuelve a «Crear cliente».
2. **Con principal ya seleccionado** (el cliente del punto 1, más otro agregado desde el buscador con el rol «Heredero»):
   - El principal y los roles se conservan. El nuevo cliente queda sin principal y con participación vacía.
   - El selector muestra «Elegí la participación», `aria-invalid` y el aviso. Las opciones son exactamente las de siempre, más la vacía.
   - Guardar queda deshabilitado y el foco está en el selector del nuevo cliente.
   - Al elegir «Cónyuge» se habilita Guardar y desaparecen la opción vacía y el aviso.
3. **Desde la ficha de un cliente**:
   - El precargado aparece como principal y Titular, y sigue así después de crear un cliente nuevo (con CUIL).
   - El nuevo cliente exige elegir su rol y el foco va a su selector. La descripción del diálogo no cambia.
   - Se elige «Titular» explícitamente (hay dos titulares) y se guarda. En la API, el precargado es Titular y principal, y el nuevo es Titular y no principal.
4. **Cambio explícito del principal**: «Marcar principal» en el nuevo cliente lo deja como único principal. Los roles quedan así: Titular (el anterior principal), Heredero y Cónyuge.
5. **Guardado y consulta posterior**: hay un solo `POST /api/casos`. `GET /api/casos/{id}` devuelve el número ANSES, el número de beneficio y las tres asociaciones con el rol y la condición de principal elegidos. El detalle del administrativo muestra al nuevo principal.

Otros controles (de la v1, repetidos):

6. «Crear cliente» está junto al buscador. En celular mide 40 px o más de alto. No hay desborde horizontal.
7. El alta de cliente se abre con la aclaración y el foco adentro. Sin nombre y apellido no se puede guardar.
8. Cancelar con el formulario vacío conserva los datos del administrativo y devuelve el foco a «Crear cliente».
9. Escape con datos pide confirmar el descarte. «Seguir editando» conserva los datos y «Descartar cambios» cierra solo el alta de cliente.
10. Escape sin datos cierra solo el alta de cliente.
11. Un DNI duplicado se rechaza con «Ya existe un cliente con el DNI informado.». Los datos quedan y no se guarda ningún administrativo.
12. Un email inválido no se envía: lo frena la validación que ya tenía el formulario.
13. Doble clic, o doble toque en celular, con la respuesta demorada 900 ms: hay una sola solicitud `POST /api/clientes`. Escape no cierra durante el guardado y no se envía `POST /api/casos`.
14. Si se crea el cliente y se cancela el administrativo, no se crea el caso. El cliente queda activo, sin casos, y se puede elegir en un nuevo administrativo.
15. Regresión del alta habitual en Clientes: no muestra la aclaración y Cancelar no pide confirmación. Guardar hace un solo `POST`, el cliente aparece en el listado filtrado y no hay desborde.
16. No hubo errores de página.

## Verificaciones de código

| Comando | Resultado |
|---|---|
| `npm run build` | Pasa |
| `npx tsc --noEmit -p .` | Pasa |
| `npx eslint src tests docs/qa/cliente-desde-administrativo` | Pasa, sin errores ni advertencias |
| `git diff --check` | Pasa |
| `node --test tests/*.test.mjs` | 132 de 133. Pasan las 6 pruebas de `cliente-desde-administrativo.test.mjs` |

**Fallo preexistente, no relacionado:** «alta sin campos nuevos envía null explícito y preserva participantes». La prueba no espera `numeroBeneficio` en el pedido. Ya fallaba en `main`: ver [cobro-centrado-cliente](../cobro-centrado-cliente/fallo-preexistente-casos-administrativos.md).

## Defecto preexistente encontrado

En `/clientes`, en celular y sin filtrar, el listado desborda horizontalmente cuando algún cliente tiene un nombre largo. Con «Persona QACAMXGK9WW7, Segunda», el documento mide 413 px sobre 390.

La tarjeta (`ClienteMobileCard`) es un elemento de la grilla sin `min-w-0`. Por eso el nombre no se trunca y su ancho mínimo agranda la columna, que arrastra a todas las tarjetas.

`ClientesScreen.tsx` no tiene cambios en esta rama y el desborde aparece al cargar la página, sin abrir ningún diálogo. No se corrigió para no ampliar el alcance. Una corrección probable es agregar `min-w-0` a la tarjeta o usar `grid-cols-1` en la grilla.

## Archivos

- `src/features/casos/lib/casoForm.ts`:
  - `agregarClienteCreado` y `participacionPendiente`.
  - `tipoParticipacion` admite `""`, que significa «sin elegir».
  - `esCasoFormValido` rechaza participaciones sin elegir y participantes duplicados.
- `src/features/casos/components/CasoFormFields.tsx`:
  - Botón opcional «Crear cliente».
  - En el selector de participación: opción «Elegí la participación» solo cuando falta, aviso y `aria-invalid`.
  - `id` en cada tarjeta de participante.
  - La edición de administrativos no pasa `onCrearCliente`, así que no cambia.
- `src/features/casos/components/NuevoCasoDialog.tsx`:
  - Integra el alta anidada y el mensaje de estado.
  - Al cerrar el alta, el foco va al selector a completar o a «Crear cliente».
  - La descripción del diálogo depende de quién es el principal.
- `src/features/clientes/components/NuevoClienteDialog.tsx`:
  - `onClienteCreado` recibe el cliente creado. Es compatible con los usos actuales.
  - Props opcionales `aviso`, `descripcionDescarte` y `finalFocus`.
  - Bloqueo de doble envío y `stopPropagation` del `submit`.
- `src/features/clientes/hooks/useCrearCliente.ts`: también invalida `["panel"]`.
- `tests/cliente-desde-administrativo.test.mjs`: 6 pruebas.
- `docs/qa/cliente-desde-administrativo/`: este informe, el script y la evidencia.

## Fuera de alcance y pendientes

- No se tocaron la edición de administrativos, el alta de judiciales, «Vincular un familiar» ni una confirmación de descarte para el administrativo.
- Agregar un cliente existente desde el buscador funciona igual que antes: el primero entra como Titular y principal, y los siguientes como «Otro». La v2 cambia solo la selección del cliente recién creado.
- Queda pendiente el desborde preexistente del listado de Clientes en celular.
- Falta el commit y el push. La revisión, la integración en `main` y el despliegue quedan para después.

## Cómo repetir

> Usar solo una base descartable. El script crea datos.

1. Iniciar la API de `origin/main` en `http://localhost:5099` con `ASPNETCORE_ENVIRONMENT=Production`. Configurar:
   - `ConnectionStrings__DefaultConnection`, con una base aislada.
   - `Jwt__Key`.
   - `BootstrapAdmin__Email` y `BootstrapAdmin__Password`.
2. Compilar el front con `NEXT_PUBLIC_API_URL=http://localhost:5099` y servirlo con `npx next start -p 3000`.
3. Ejecutar `QA_PLAYWRIGHT=<ruta a playwright o playwright-core> QA_LOGIN_FILE=<json con email y password, fuera del repo> CHROMIUM_PATH=<chrome.exe> node docs/qa/cliente-desde-administrativo/scripts/e2e.mjs <carpeta-de-salida>`.
