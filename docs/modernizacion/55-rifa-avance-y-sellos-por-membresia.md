# 55 · Avance de la rifa y sellos extra por membresía (Barbería Fénix)

**Pedido:** ver quién ya cumplió las primeras metas de la rifa, quién está por llegar y quién falta para los 10 sellos (para publicarlo en estados de WhatsApp), y que según la membresía comprada se sumen más sellos al pagar.

## Qué hace
- **Avance de la rifa** (Membresías y promos → sección nueva, para quien tenga «Dar sellos o puntos a mano»): por cada meta, «ya cumplieron» y «por llegar» (a 1–2 sellos); y la lista de quién falta para la meta final, ordenada de más cerca a más lejos. Los premios ya entregados cuentan como cumplidos.
- **Privacidad:** por defecto solo «Nombre A.» (nombre + inicial). Casilla para mostrar nombre completo.
- **Compartir:** «Copiar texto» (para pegar en el estado) y «Descargar imagen» (1080×1920).
- **Sellos extra por membresía** (solo dueño, bajo la tabla de planes): cantidad por plan. Al cobrar (o por visita) a un cliente con membresía **vigente** se suma ese extra al sello normal, solo si el sello base fue > 0; si tiene varias vigentes se toma la mayor; respeta el tope diario; queda en el historial («Incluye +N por membresía X») y se revierte al cancelar la venta. En 0/sin configurar no cambia nada.

## Técnico
- `GET /campaigns-progress` (módulo fidelidad, permiso `give_stamps`).
- Ajuste `sellosPorMembresia` (plan → extra) en `business_settings`; **sin migraciones**, sin cambios de roles/planes/precios.
- Pruebas: `test/rifa-avance.test.ts` (grupos, nombres cortos, bono, tope, reversa). 369 pruebas pasan; revisado en navegador (celular) sobre base aislada.

## Publicación
| Estado | Detalle |
|---|---|
| Producción | **No publicado** — pendiente de autorización del dueño. Rollback: versión `b57caa77-3208-4a40-8fd0-ada37ca7da1b`. |
