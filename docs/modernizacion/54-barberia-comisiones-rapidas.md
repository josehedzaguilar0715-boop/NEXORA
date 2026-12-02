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

Acceso del barbero: entra con **usuario y contraseña** (sin código de negocio; si hay usuarios repetidos entre negocios se usa el código). Con el puesto «Barbero» actual (permisos `sell` + `view_commissions`) **no puede abrir caja**, así que no cobra por su cuenta: ve sus comisiones, su agenda y su detalle. Dar «Abrir y cerrar caja» a un barbero es decisión del dueño (Personal) y cambia el alcance de ese usuario; no se modificó la plantilla.

Pruebas: `test/comisiones-barberia.test.ts` (login sin código, comisión automática 50 %/40 %, detalle, aislamiento entre barberos, lista de la caja). Revisado en navegador (celular) con datos de prueba.
