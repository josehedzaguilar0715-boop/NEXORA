# 55 · Avance de la rifa y sellos extra por membresía (Barbería Fénix)

**Pedido:** ver quién ya cumplió las primeras metas de la rifa, quién está por llegar y quién falta para los 10 sellos (para publicarlo en estados de WhatsApp), y que según la membresía comprada se sumen más sellos al pagar.

## Qué hace
- **Avance de la rifa** (Membresías y promos → sección nueva, para quien tenga «Dar sellos o puntos a mano»): por cada meta, «ya cumplieron» y «por llegar» (a 1–2 sellos); y la lista de quién falta para la meta final, ordenada de más cerca a más lejos. Los premios ya entregados cuentan como cumplidos.
- **Privacidad:** por defecto solo «Nombre A.» (nombre + inicial). Casilla para mostrar nombre completo.
- **Compartir:** «Copiar texto» (para pegar en el estado) y «Descargar imagen» (1080×1920).
- **Sellos extra por membresía** (solo dueño, bajo la tabla de planes): cantidad por plan. Al cobrar (o por visita) a un cliente con membresía **vigente** se suma ese extra al sello normal, solo si el sello base fue > 0; si tiene varias vigentes se toma la mayor; respeta el tope diario; queda en el historial («Incluye +N por membresía X») y se revierte al cancelar la venta. En 0/sin configurar no cambia nada.

## Rifa por puntaje y avisos (segunda parte)
- **Ajuste «¿Cómo se decide el ganador?»** (arriba de la Rifa): *Los primeros en llegar* (como antes, por defecto) o *Al cierre: más faciales y compras*. En este modo cuentan todos los que lleguen a la meta antes del cierre; gana quien tenga más faciales (luego productos), o al revés según el premio, aunque haya llegado después. Si dos empatan en todo, gana quien llegó primero.
- Mientras la rifa está abierta el lugar es **provisional** («Va ganando»); **no se pueden entregar premios hasta el cierre** (fecha de cierre o «Terminar la rifa»).
- **Aviso al dueño** (campana y push) cuando alguien llega a la meta de un premio: «🏆 Nombre llegó a 10 sellos», con su lugar. Una sola vez por cliente y meta. Funciona al cobrar, por QR y sellos a mano.
- **Anuncio público**: botón «Copiar lugares y ganadores» → texto con 🥇🥈🥉 por premio, quiénes ya llegaron y, tras el cierre, «Ganadores» con agradecimiento. Nombres cortos por defecto.

## Técnico
- `GET /campaigns-progress` (módulo fidelidad, permiso `give_stamps`).
- Ajustes `sellosPorMembresia` (plan → extra) y `rifaModo` en `business_settings`; **sin migraciones**, sin cambios de roles/planes/precios.
- Pruebas: `test/rifa-avance.test.ts` (grupos, nombres cortos, bono, tope, reversa, puntaje, avisos, entrega al cierre). Revisado en navegador (celular) sobre base aislada.

## Publicación
| Estado | Detalle |
|---|---|
| Producción | Publicado con autorización del dueño: versión `04866a4b-7ecf-4bd3-a0fd-a763dae69c85` (commit f491299), verificación posterior en verde. Rollback: `b57caa77-3208-4a40-8fd0-ada37ca7da1b`. |
