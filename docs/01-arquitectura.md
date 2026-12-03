# FENIX OS — 01. Análisis y arquitectura

> Estado: **propuesta para aprobación**. Ningún código de producto se ha escrito todavía.
> Repositorio inspeccionado el 2026-12-03: solo contenía `README.md`. No hay funciones previas que preservar.
> Cuenta de Supabase conectada: sin proyectos creados.

## 1. Lectura de requisitos (lo que el sistema debe garantizar)

Agrupé los 15 puntos + el módulo de reservas en **invariantes** (reglas que la base de datos debe hacer cumplir, no solo la interfaz):

| # | Invariante | Dónde se garantiza |
|---|---|---|
| I1 | Un barbero no puede tener dos atenciones que se traslapen (cita, walk-in o extraordinaria). | Restricción `EXCLUDE` de PostgreSQL sobre `(barbero, rango de tiempo)` |
| I2 | Ninguna venta se cobra sin cliente registrado y seleccionado. | `sales.client_id NOT NULL` + validación en la función de cobro |
| I3 | Una venta no se registra dos veces (doble clic, red lenta, reintento). | `idempotency_key UNIQUE` por venta |
| I4 | Los puntos solo nacen de una venta pagada, una sola vez, y se revierten en devoluciones. | Libro mayor de puntos con `UNIQUE(sale_id, tipo)` y movimientos de reversa |
| I5 | Un empleado solo ve datos de sus sucursales y de su rol. | Row Level Security (RLS) en todas las tablas |
| I6 | No se confirma una reserva (web, kiosco o IA) antes de guardarla. | La confirmación se emite solo tras `COMMIT` de la función `book_appointment` |
| I7 | Cada movimiento financiero o de puntos es trazable. | Tablas tipo libro mayor (solo inserción) + `audit_log` por triggers |
| I8 | Teléfono de cliente único. | Teléfono normalizado a E.164 + `UNIQUE` |
| I9 | La caja funciona fuera de horario; la agenda no acepta citas normales fuera de horario. | Caja independiente del horario; la disponibilidad sí lo usa |
| I10 | Todo registro pertenece a una sucursal. | `branch_id NOT NULL` en citas, turnos, ventas, inventario, gastos |

Que las reglas vivan en la base de datos es lo que hace que la web pública, el kiosco, el POS y la IA de WhatsApp no puedan contradecirse: todos pasan por las mismas funciones.

## 2. Arquitectura propuesta

```mermaid
flowchart LR
  subgraph Clientes["Interfaces (una sola app Next.js, PWA)"]
    A[Panel interno<br/>propietario / admin / recepción / barbero]
    B[FENIX Booking<br/>enlace público]
    C[Kiosco recepción<br/>tablet]
    D[Pantalla TV<br/>turnos]
    E[Tarjeta Rewards<br/>enlace personal]
  end
  subgraph Servidor["Servidor (Next.js Route Handlers / Server Actions)"]
    S1[API pública con límite de peticiones]
    S2[API interna autenticada]
    S3[Webhook WhatsApp]
  end
  subgraph Supabase
    DB[(PostgreSQL<br/>RLS + funciones transaccionales)]
    AU[Auth empleados]
    RT[Realtime<br/>fila y TV]
    ST[Storage<br/>imágenes]
    CR[pg_cron<br/>recordatorios, caducidad]
  end
  WA[WhatsApp Business<br/>Cloud API de Meta]
  LLM[Modelo de IA<br/>con herramientas]
  A --> S2 --> DB
  B --> S1 --> DB
  C --> S1
  D --> RT
  E --> S1
  WA <--> S3 --> LLM
  S3 --> DB
  CR --> S3
  A --> AU
```

### Tecnologías elegidas y por qué

| Capa | Elección | Motivo | Alternativa evaluada |
|---|---|---|---|
| Frontend | **Next.js (App Router) + TypeScript + Tailwind** | Una sola base de código para panel, enlace público, kiosco y TV; renderizado en servidor para el enlace público (rápido en celular). | React + Vite (requiere backend separado). |
| PWA | Manifest + service worker (Serwist) | Instalable en teléfono/tablet sin tiendas. Caché del "cascarón" de la app; **los datos no se cachean para operar sin conexión** (ver riesgos). | App nativa: más costosa, innecesaria al inicio. |
| Base de datos | **Supabase (PostgreSQL)** | Restricciones `EXCLUDE`, transacciones, RLS, Realtime y cron en un mismo servicio. | Firebase: sin SQL ni restricciones de traslape. |
| Autenticación | **Supabase Auth** (correo + contraseña por empleado) | Se integra directamente con RLS (`auth.uid()`). | Clerk (está conectado a esta sesión, pero obligaría a sincronizar usuarios y JWT con RLS; más piezas, mismo resultado). |
| Clientes finales | **Sin cuenta**: teléfono + enlaces con token firmado | Requisito explícito: reservar sin registrarse. | Login por OTP (se puede añadir después). |
| Tiempo real | Supabase Realtime | Fila, kiosco y TV se actualizan sin recargar. | Polling. |
| Tareas programadas | `pg_cron` + función servidor | Recordatorios, caducidad de puntos, vencimiento de membresías. | Cron externo. |
| Hosting | **Vercel Pro** | Despliegue nativo de Next.js, previsualizaciones por rama. | Cloudflare Workers (OpenNext): más barato a escala, más configuración. Viable si se prefiere. |
| WhatsApp | **WhatsApp Business Platform – Cloud API oficial de Meta** | Requisito explícito; sin intermediario (sin cuota de BSP). | Twilio/360dialog (cobran encima). |
| IA | Modelo de lenguaje con *tool calling* | La IA no "sabe" la agenda: llama a las mismas funciones (`get_availability`, `book_appointment`…) y solo informa lo que devuelven. | — |
| Pruebas | Vitest (lógica), pgTAP/SQL (RLS y restricciones contra Supabase local en Docker), Playwright (flujos) | Cada etapa se entrega con pruebas ejecutadas. | — |

### Principios de diseño del código

1. **Lógica crítica en funciones SQL transaccionales** (`book_appointment`, `checkout_sale`, `refund_sale`, `issue_queue_ticket`, `award_points`). La interfaz nunca escribe directamente en tablas de dinero, puntos o agenda.
2. **Dinero en centavos (`bigint`)**, nunca en flotantes. Moneda configurable por sucursal.
3. **Fechas en `timestamptz`**; cada sucursal tiene su zona horaria. Toda regla de "horario" se evalúa en la hora local de la sucursal.
4. **Libros mayores inmutables** para pagos, puntos, inventario y caja: no se edita ni se borra; se corrige con un movimiento inverso.
5. **Borrado lógico** (`archived_at`) para catálogos y empleados. Nada se elimina físicamente.
6. **Claves privadas solo en el servidor** (variables de entorno de Vercel / secretos de Supabase). La clave `service_role` jamás llega al navegador.

## 3. Seguridad y permisos

### Roles
`owner`, `admin`, `receptionist`, `barber` — asignados **por sucursal** en `staff_memberships`. El propietario tiene alcance global.

El **cliente** no es un usuario con contraseña: accede a su tarjeta y reservas mediante **enlaces con token** (32 bytes aleatorios; en la base solo se guarda su hash SHA-256; revocables).

### Permisos finos (además del rol)
Tabla `permissions` con banderas por rol y excepciones por empleado, por ejemplo:
`sales.discount.apply`, `sales.refund`, `cash.close`, `reports.financial.view`, `reports.consolidated.view`, `inventory.adjust`, `clients.export`, `rewards.adjust_points`, `services.edit_prices`.

Así se cumple que *los empleados no vean ganancias globales sin autorización*: el permiso `reports.financial.view` se verifica en RLS de las vistas financieras, no solo ocultando botones.

### RLS (ejemplo del patrón)
```sql
-- un empleado ve citas solo de sucursales donde tiene membresía activa;
-- un barbero solo las suyas salvo permiso explícito
create policy appt_select on appointments for select using (
  is_owner()
  or (has_branch_role(branch_id, array['admin','receptionist']))
  or (barber_id = current_staff_id())
);
```

### Superficie pública (enlace de reservas, kiosco, TV, tarjeta)
- Pasa por rutas del servidor, nunca acceso anónimo directo a tablas.
- Límite de peticiones por IP y por teléfono.
- **Protección de privacidad al reconocer clientes por teléfono**: si alguien escribe un teléfono ajeno, solo verá "¡Hola de nuevo, J***!" — nunca historial, puntos ni citas. Esos datos solo se muestran a través del enlace personal con token (que llega por WhatsApp a ese teléfono).
- La TV muestra nombre corto (p. ej. "Carlos R."), número de turno y barbero. Sin teléfonos ni montos.

### Respaldos
Supabase Pro incluye respaldos diarios (7 días). Recomiendo además PITR (restauración a un punto en el tiempo) cuando haya operación real con dinero, y un volcado semanal cifrado a almacenamiento externo.

## 4. Riesgos identificados

| Riesgo | Impacto | Mitigación |
|---|---|---|
| **Internet cae en la sucursal** | Kiosco y caja dejan de funcionar | Fase 1: aviso claro + respaldo de datos móviles (router 4G). Caja sin conexión con sincronización posterior es compleja (conflictos de stock, duplicados) — la propongo solo si se vuelve un problema real. |
| Aprobación de Meta para WhatsApp | Puede tardar días o semanas; plantillas pueden ser rechazadas | Iniciar la verificación del negocio en Meta **desde ya**, en paralelo a la Etapa 0. El sistema funciona sin WhatsApp (botón "abrir WhatsApp" con texto prellenado como respaldo honesto). |
| IA inventando disponibilidad o precios | Daño reputacional | La IA solo responde con datos devueltos por herramientas; si la herramienta falla, transfiere a humano. Pruebas con conversaciones adversas antes de activarla. |
| Suplantación por teléfono en enlace público | Alguien reserva/cancela a nombre de otro | Cancelar/reprogramar solo con el enlace con token. Opcional: verificación OTP por WhatsApp al reservar. |
| Estimación de espera imprecisa | Clientes molestos | Se calcula con duraciones reales; se aprende la duración promedio por barbero/servicio a partir de atenciones cerradas (Etapa posterior). Se muestra como rango ("15–25 min"). |
| Facturación fiscal (CFDI si es México) | No contemplada en el requerimiento | Fuera de alcance inicial; la estructura de ventas permite conectarla después con un PAC. **Necesito confirmar país.** |
| Costos variables (mensajes WhatsApp, IA) | Facturas inesperadas | Tablero de consumo y límites mensuales configurables. |
| Video de referencia de reservas | Mencionado en la solicitud pero **no recibí ningún video** en esta sesión | Diseñé el flujo a partir de la descripción escrita (12 pasos). Si comparte el video, ajusto el detalle visual. |
