# 54 · Barbería: servicios rápidos, comisiones sin cuentas y acceso de barberos

Sin migraciones; sin cambios de roles, permisos, planes ni precios. Ya existían las reglas de comisión, el pago al personal y el acceso por usuario; esto quita fricción.

**Hallazgo importante:** la lista «¿Quién atendió?» de la Caja de barbería solo mostraba a quienes estaban marcados «Atiende citas» (Agenda). Si nadie estaba marcado, la lista salía vacía y **no se podía calcular ninguna comisión**. Ahora muestra a todo el personal activo.

| Cambio | Dónde |
|---|---|
| «¿Quién atendió?» con botones (un toque); «Yo» si entra el propio barbero; «Nadie» explícito. No deja cobrar un servicio sin elegir | Caja (barbería, uñas, perfumería) |
| Todos los servicios como botones (antes solo 12) | Caja |
| Un porcentaje por persona (y «Todos»), sin tablas de reglas; las reglas especiales quedan aparte | Configurar → Comisiones |
| Periodos «Hoy / Esta semana / Esta quincena / Este mes»; por pagar con nº de servicios y «Ver detalle» (cada servicio, base, %, comisión); botón Pagar junto al nombre | Comisiones |
| `GET /staff-payouts/pending/:staffId/items` (dueño/encargado: de cualquiera; barbero: solo lo suyo, 403 con compañeros) | API |
| «Lo que llevo ganado» en el Inicio del barbero; mensaje claro si no puede abrir caja | Inicio, Caja |

Acceso del barbero: entra con **usuario y contraseña** (sin código de negocio; si hay usuarios repetidos entre negocios se usa el código). Con el puesto «Barbero» actual (permisos `sell` + `view_commissions`) **no puede abrir caja**, así que no cobra por su cuenta: ve sus comisiones, su agenda y su detalle. Si el dueño le autoriza **«Abrir y cerrar caja»** (Personal → Qué puede hacer), el barbero abre su propia caja, cobra con «Yo» ya elegido, su comisión sale sola y cierra su corte; sigue sin poder pagar comisiones ni ver cajas de otros. No se modificó la plantilla «Barbero» (decisión del dueño, por persona).

Pruebas: `test/comisiones-barberia.test.ts` (login sin código, comisión automática 50 %/40 %, detalle, aislamiento entre barberos, lista de la caja). Revisado en navegador (celular) con datos de prueba.

Prueba extra: `barbero con permiso de caja` (abre, cobra servicios suyos y de otro, comisión 40 %, corte cuadra, 403 al pagar comisiones y al ver el turno de otro) y recorrido en navegador (celular): login → abrir caja → «Yo» elegido → cobrar → comisión $60.00.

## Publicación (autorizada por el dueño)

| Dato | Valor |
|---|---|
| Commit | `56c5c8b7070c54bc48532c2eec8f005f64342c32` (rama `comisiones-barberia`) |
| Worker | `nexora` (producción) |
| Version ID | `b57caa77-3208-4a40-8fd0-ada37ca7da1b` |
| Reversión | `2971a08b-b7c7-404f-bef3-a8a9037a94b8` |
| Bindings | Durable Object `NEXORA`, KV `BACKUPS` `c8d9a9b0…`; cron `17 9 * * *` intacto |
| Verificación | workflow «Verificar despliegue»: éxito; 367 pruebas en verde antes de publicar |
