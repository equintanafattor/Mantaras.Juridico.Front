# QA de Quitar de cobro

Corrida del 1 de diciembre de 2026 en `feat/quitar-de-cobro`, sobre `origin/main` en `af4334c`. Se usó el build de producción del frontend, la API ASP.NET real de la rama del backend y un PostgreSQL temporal en loopback con una base separada. Chrome se ejecutó en escritorio (1440 × 900) y en emulación de celular táctil (390 × 844).

- 20 de 20 verificaciones agrupadas pasaron, 10 por tamaño de pantalla. El retiro desde Cobro canceló un seguimiento abierto; el retiro desde la ficha mantuvo uno completado. Se verificaron cancelación del diálogo, error y reintento, repetición, filtros, paginación, auditoría, reapertura simultánea y actualización de Agenda, avisos y panel.
- [Resultados](evidencia/resultados.json), [salida](evidencia/salida.txt) y [capturas](evidencia/).
- `npm run build`, `node node_modules/typescript/bin/tsc --noEmit --incremental false`, `npm run lint` y `git diff --check` pasaron.
- La suite existente de Node pasó 94 de 95 pruebas. Falló «alta sin campos nuevos envía null explícito y preserva participantes», ya [registrada en main](../cobro-centrado-cliente/fallo-preexistente-casos-administrativos.md).

## Contrato validado

- `PATCH /api/expedientes/{id}/quitar-de-cobro` sin body devuelve `200` y el envío actualizado. Cobro y la ficha usan `envioCobro.retirado`, `fechaRetiro` y `usuarioRetiro`. La fecha se muestra en hora de Argentina. `incluirRetirados=true` suma retirados antes de paginar.
- Backend devuelve `transicionesPermitidas: []` para seguimientos retirados. Agenda usa esas transiciones en sus acciones. Ante `Agenda.SeguimientoRetiradoDeCobro` o `Agenda.TransicionEstadoInvalida`, invalida Agenda, avisos, panel y expedientes. El diálogo muestra el mensaje enviado por la API.
- En el caso de error del diálogo de retiro, el navegador reenvió la petición a un expediente real sin envío para obtener el `400`. En el caso de concurrencia, el retiro real se ejecutó inmediatamente antes de enviar el PATCH de reapertura desde Agenda. En los dos casos se usaron respuestas reales de la API.

## Repetir

Servir el frontend en `http://localhost:3000` con `NEXT_PUBLIC_API_URL=http://localhost:5099` y la API en `http://localhost:5099` sobre una base aislada. Instalar Playwright, indicar `CHROMIUM_PATH` si se usa Chrome local y pasar una cuenta de QA mediante `QA_EMAIL` y `QA_PASSWORD`, o mediante `QA_LOGIN_FILE` apuntando a un archivo JSON con `email` y `password` fuera del repositorio. El script crea sus propios datos con una marca por corrida.

```text
node docs/qa/quitar-de-cobro/qa.mjs docs/qa/quitar-de-cobro/evidencia
```
