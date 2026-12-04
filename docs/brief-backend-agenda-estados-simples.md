# Brief front ↔ backend: estados simples y Posponer en Agenda

Rama: `feat/agenda-estados-simples` en front y back. El contrato se acordó con la sesión de backend. Su versión del contrato está en `docs/brief-front-agenda-estados-simples.md` del backend.

Lo que ve el usuario de cada estado:
- **Pendiente**: los estados `Pendiente`, `EnCurso` y `Pospuesta` de la API.
- **Completada**.
- **Cancelada**.

`transicionesPermitidas` no cambió:
- Completar y Cancelar usan `PATCH /estado`.
- Reabrir y Deshacer usan `PATCH /estado` a `Pendiente`, y solo se ofrecen si `Pendiente` está permitido.

## Posponer (v2, aprobado el 04/12/2026)

`POST /api/agenda/{id}/posponer` con `{ "fecha": "YYYY-MM-DD" }` devuelve `200 EntradaAgendaResponse`. Fecha, estado, auditoría y avisos se guardan en una sola transacción.

**Qué fecha se mueve**
- Si la entrada tiene fecha límite real y su clase es `Vencimiento` o `null`, se mueve la fecha límite. Inicio y fin se corren los mismos días.
- En los demás casos se mueve la fecha de inicio. El fin se corre igual y la fecha límite no cambia.
- Si la entrada no tiene fecha, recibe esa fecha y los avisos predeterminados de su categoría.
- Las horas no cambian.

**Estado**: siempre queda `Pendiente`.

**Avisos**
- Los avisos activos que no se vieron se corren la misma cantidad de días. Conservan la hora local de Argentina y el origen.
- Los avisos vistos y los dados de baja no cambian.
- Editar (`PUT`) sigue sin mover avisos.

**Validaciones**: la API las evalúa en este orden y devuelve el primer error:

| Orden | Respuesta | Cuándo |
|---|---|---|
| 1 | `404 Agenda.NoEncontrada` | La entrada no existe |
| 2 | `400 Agenda.SeguimientoRetiradoDeCobro` | Seguimiento retirado de cobro |
| 3 | `400 Agenda.PosponerSeguimientoCobro` | Cualquier seguimiento de cobro |
| 4 | `400 Agenda.PosponerGeneradaPorRegla` | Entrada generada por una regla |
| 5 | `400 Agenda.PosponerEntradaCerrada` | Entrada completada o cancelada |
| 6 | `400 Agenda.PosponerFechaPasada` | La fecha es anterior a hoy (Argentina) |
| 7 | `400 Agenda.PosponerFechaNoPosterior` | La fecha no es posterior a la actual. No aplica si la entrada no tiene fecha |
| 8 | `400 Agenda.PosponerFechaFueraDeRango` | Alguna fecha corrida queda fuera de rango |
| 9 | `400 Agenda.PosponerPosteriorAlVencimiento` | Se mueve el inicio y queda después de la fecha límite |
| 10 | `400 Agenda.RecordatorioDuplicado` | Un aviso corrido coincide con uno ya visto |

Si se repite la misma fecha, la respuesta es `400 PosponerFechaNoPosterior`. Por eso, ante ese error y ante `NoEncontrada`, `Cerrada` o `Retirado`, el front vuelve a cargar la entrada.

**Vista previa**: `GET /api/agenda/{id}/posponer/vista-previa?fecha=` no guarda nada y valida lo mismo que el `POST`, con los mismos errores. Devuelve:
- `campo`.
- Las fechas como quedarían.
- `avisosAMover`, `avisosACrear`, `avisosEnElPasado` y `avisosVistosSinCambios`.

El diálogo usa esa respuesta para mostrar cuántos avisos se mueven o se crean, y para advertir, sin bloquear, si alguno queda con fecha pasada. El botón Posponer se habilita solo cuando la vista previa de esa fecha dio OK.

**Cuándo se ofrece**: el campo `puedePosponer` viene en el detalle y en el listado. Es `true` si la entrada está abierta, no es un seguimiento de cobro y no la generó una regla. Si una API anterior no lo envía, el front no ofrece Posponer. Dentro del diálogo de un seguimiento de cobro, Posponer nunca aparece.

## Filtro de estado

En el filtro, «Pendiente» envía `soloAbiertas=true`, sin `estado`. Así trae `Pendiente`, `EnCurso` y `Pospuesta`. Completada y Cancelada se piden con su estado exacto. Se quitaron las opciones «En curso» y «Pospuesta». El estado exacto se conserva en la API y en la auditoría. El backend no tuvo cambios en este punto: `soloAbiertas` se combina con el resto de los filtros antes de contar y paginar.

## Resultado de la integración

El 04/12/2026 se corrió el E2E del front contra la API del backend:
- Versión probada: `f3d8eb6`, con 15 archivos sin commit. Huella `142c87b1afab`.
- Entorno: base aislada, escritorio y celular.
- Resultado: 40 de 40 en tres corridas seguidas, sin errores en el log de la API.

`RecordatorioDuplicado` no se reprodujo en el navegador. Está cubierto por las pruebas del backend.

Detalle en la [QA del front](qa/agenda-estados-simples/README.md).
