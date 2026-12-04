# QA de estados simples en Agenda

Corrida del 4 de diciembre de 2026 en `feat/agenda-estados-simples`, creada desde `origin/main` en `cb7afb9`. Sin commit. Incluye los cuatro ajustes aprobados ese día. La primera entrega (v1) quedó como histórico en [evidencia/v1](evidencia/v1/).

Entorno:
- **Front**: build de producción con `NEXT_PUBLIC_API_URL=http://localhost:5099`.
- **API**: backend ASP.NET real de la rama `feat/agenda-estados-simples`, en `f3d8eb6` más los cambios sin commit de la sesión de backend. Son 15 archivos modificados o nuevos, con huella `142c87b1afab`. Se copió el árbol a una carpeta temporal y se levantó con `--no-launch-profile` en modo `Production`.
- **Base**: PostgreSQL 18 temporal, nueva y vacía, que solo escuchaba en `127.0.0.1`. Credenciales descartables, fuera del repositorio.
- **Navegadores**: Chrome en escritorio (1440 × 900) y en un celular táctil emulado (390 × 844).

**Resultado: 40 de 40 verificaciones (20 por tamaño de pantalla) en tres corridas seguidas**, cada una con datos nuevos. Hubo una corrida previa con un fallo del propio script: un selector de texto encontraba dos elementos. Se corrigió el script y no hizo falta cambiar la aplicación. La API no registró errores (`fail:`). Ver [resultados](evidencia/resultados.json), [salida](evidencia/salida.txt), [datos](evidencia/datos.json) y [capturas](evidencia/capturas/).

El contrato está en [brief-backend-agenda-estados-simples.md](../../brief-backend-agenda-estados-simples.md). Del lado del backend, en `docs/brief-front-agenda-estados-simples.md`.

## Ajustes aprobados (v2)

**1. Posponer mueve los avisos sin ver.**
- Se corren la misma cantidad de días que la fecha y conservan la hora y el origen. Los avisos ya vistos no cambian.
- Fecha, estado y avisos se guardan en una sola operación: `POST /posponer`.
- Antes de confirmar, el diálogo pide al servidor una vista previa (`GET /posponer/vista-previa`) y muestra:
  - cuántos avisos se mueven y cuántos días;
  - cuántos se crean, en el caso de una entrada sin fecha;
  - cuántos avisos vistos quedan igual;
  - una advertencia, que no bloquea, si alguno queda con fecha pasada.
- El botón Posponer se habilita solo cuando la vista previa de esa fecha dio bien.
- Editar no cambió.

**2. Sin Posponer en seguimientos de cobro ni en entradas generadas por reglas.**
- La interfaz no lo ofrece: la API envía `puedePosponer=false` y el diálogo de cobro nunca muestra la opción.
- La API lo rechaza con `PosponerSeguimientoCobro` y `PosponerGeneradaPorRegla`.

**3. Fecha válida.**
- La nueva fecha tiene que ser posterior a la fecha que se cambia y no anterior a hoy, según la fecha de Argentina.
- El selector usa esa fecha como mínimo.
- Las fechas rápidas que no cumplen la regla no se ofrecen. Por ejemplo, «Mañana» no aparece si la fecha límite actual es pasado mañana.
- Una fecha inválida muestra el motivo y deja Posponer deshabilitado. La API valida lo mismo: `PosponerFechaNoPosterior` y `PosponerFechaPasada`.

**4. Filtro «Pendiente».**
- Pide `soloAbiertas=true`, sin `estado`, así que incluye las entradas `EnCurso` y `Pospuesta`.
- El filtro queda con Todos, Pendiente, Completada y Cancelada: se quitó «Estados anteriores».
- El estado exacto se sigue guardando en la API y en la auditoría.

## Resto del cambio (v1, sin cambios en esta entrega)

**Vista «Próximas».** Reemplaza a «Pendientes», con el mismo alcance: abiertas con fecha pasada, sin fecha o hasta 30 días hacia adelante. Se actualizaron sus referencias en avisos, formularios y panel.

**Estados visibles.**
- Solo se muestran Pendiente, Completada y Cancelada en Agenda, detalle, calendario, panel, fichas, avisos y cobro.
- Los estados de los avisos no cambiaron.

**Acciones.**
- Completar es la acción principal y se hace en un solo paso.
- Posponer, Editar y Cancelar están en «Más acciones».
- Se quitaron Iniciar y los estados En curso y Pospuesta como acciones.
- Reabrir y Deshacer se ofrecen solo si la API los permite. Nunca en seguimientos retirados.

**Advertencias.**
- Ya no aparece «Atrasada».
- Una entrada abierta con la fecha límite vencida muestra una sola advertencia: «Venció el DD/MM». La línea de fecha dice «Fecha límite: …».
- Una entrada con fecha pasada y sin fecha límite muestra solo la fecha.
- Completadas y canceladas no llevan advertencias.
- En cobro, un seguimiento vencido muestra solo «Venció el DD/MM/AAAA».

**Títulos que cambian sin cambiar el criterio.**
- Grupo de Próximas: «Vencidas y atrasadas» pasa a «Vencidas o con fecha pasada».
- Contador del panel: «Atrasadas» pasa a «Con fecha pasada», sin alarma.

## Qué se verificó (en cada tamaño)

1. La vista se llama «Próximas» y no queda ninguna vista «Pendientes».
2. Próximas muestra las abiertas vencidas, con fecha pasada, futuras y sin fecha. No muestra las cerradas. Aparecen los cuatro grupos.
3. Cada vencida, incluida una `EnCurso`, muestra un solo «Venció el DD/MM». No aparece «Pendiente», «Atrasada», «Vencida» ni «En curso».
4. Las entradas `EnCurso` y `Pospuesta` se ven como pendientes. La fecha pasada sin fecha límite no tiene advertencia.
5. Próximas no se desborda horizontalmente.
6. El detalle muestra Completar como acción directa. «Más acciones» contiene exactamente Posponer…, Editar y Cancelar. En celular, los botones miden 40 px o más.
7. Completar directo desde `EnCurso` y Deshacer funcionan (la API pasa a `Completada` y vuelve a `Pendiente`).
8. Posponer un vencimiento:
   - Rechaza la misma fecha y una fecha anterior a hoy, con el motivo a la vista y el botón deshabilitado.
   - Con una fecha válida, muestra «Se mueve 1 aviso sin ver 7 días, a la misma hora» y «El aviso ya visto no cambia».
   - Hace una sola mutación: `POST /posponer`.
   - La entrada queda `Pendiente`, con la nueva fecha límite y el inicio corrido los mismos días.
   - El aviso sin ver se corre exactamente 7 × 24 h y conserva su origen. El aviso visto no cambia.
   - Próximas se actualiza sola.
9. Posponer con «Mañana» una tarea pasada `Pospuesta` muestra «1 aviso queda con fecha pasada…». Después la entrada queda `Pendiente`, con la nueva fecha y sin fecha límite.
10. Cancelar desde el menú funciona y después ofrece Reabrir.
11. Editar desde el menú guarda los cambios.
12. En Todas, las cerradas no muestran advertencias ni controles del mes, y la página no se desborda.
13. Filtro «Pendiente»:
    - Las opciones son exactamente Todos, Pendiente, Completada y Cancelada.
    - El pedido lleva `soloAbiertas=true` y no lleva `estado`.
    - Incluye las entradas `EnCurso` y `Pospuesta`, y excluye las cerradas.
14. El seguimiento retirado de cobro no ofrece Reabrir ni Posponer.
15. Un seguimiento de cobro vencido muestra una sola advertencia. Su menú no tiene Posponer. La API devuelve `puedePosponer=false` y rechaza el `POST` con `400 PosponerSeguimientoCobro`.
16. Una entrada generada por una regla no ofrece Posponer. La API devuelve `puedePosponer=false`, y tanto el `POST` como la vista previa responden `400 PosponerGeneradaPorRegla`.
17. En la ficha del cliente se ve una sola advertencia. Completar desde la ficha actualiza la lista.
18. El panel muestra «Con fecha pasada» y «Ver próximas».
19. En el calendario, «Hoy» queda fijo al cambiar de mes.
20. No hubo errores de página.

## Verificaciones de código

| Comando | Resultado |
|---|---|
| `npm run build` | Pasa |
| `npx tsc --noEmit -p .` | Pasa |
| `npx eslint src tests docs/qa/agenda-estados-simples` | Pasa, sin errores ni advertencias |
| `git diff --check` | Pasa |
| `node --test tests/*.test.mjs` | 126 de 127. Las 15 pruebas de `agenda-estados-simples.test.mjs` pasan |

**Fallo preexistente, no relacionado:** «alta sin campos nuevos envía null explícito y preserva participantes», de expedientes administrativos. También falla en una copia limpia de `origin/main`. Ver [cobro-centrado-cliente](../cobro-centrado-cliente/fallo-preexistente-casos-administrativos.md).

## No cubierto en el navegador

`RecordatorioDuplicado`: para provocarlo, un aviso movido tiene que coincidir exactamente con uno ya visto. El backend lo prueba en sus pruebas automáticas. El front tiene el mensaje mapeado y con prueba unitaria.

## Pendientes

- En cada fila de las listas solo está Completar. Posponer, Editar y Cancelar se usan desde el detalle. Agregar ese menú en la fila es un cambio menor.
- Falta el commit y el push del front y del backend. La integración en `main` y el despliegue quedan para después de la revisión.

## Cómo repetir

> Usar solo una base descartable. El script crea datos.

1. Iniciar la API de esta rama en `http://localhost:5099` con `--no-launch-profile` y `ASPNETCORE_ENVIRONMENT=Production`. Configurar:
   - `ConnectionStrings__DefaultConnection`, con una base cuyo nombre contenga `test`.
   - `Jwt__Key`.
   - `BootstrapAdmin__Email` y `BootstrapAdmin__Password`.
   - `Agenda__PermitirSinFecha=true`, solo en esta API de QA y solo para crear entradas sin fecha.
2. Compilar el front con `NEXT_PUBLIC_API_URL=http://localhost:5099` y servirlo con `npx next start -p 3000`.
3. Ejecutar `QA_PLAYWRIGHT=<ruta a playwright> QA_LOGIN_FILE=<json con email y password, fuera del repo> CHROMIUM_PATH=<chrome.exe> node scripts/e2e.mjs <carpeta-de-salida>`.
