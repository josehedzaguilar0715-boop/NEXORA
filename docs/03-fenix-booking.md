# FENIX OS — 03. Módulo FENIX Booking (reservas por enlace)

> Parte de FENIX OS: usa las mismas tablas (`branches`, `services`, `staff`, `clients`, `appointments`, `queue_tickets`, `time_blocks`) y las mismas funciones que el panel interno, el kiosco y la IA de WhatsApp. No tiene base de datos ni agenda propia.
> Identidad visual original de FENIX; no se copia marca, logotipo ni código de terceros.

## 1. Rutas públicas

| URL | Pantalla |
|---|---|
| `/b/{sucursal}` | Página inicial de la sucursal (si hay una sola sucursal, `/` redirige aquí) |
| `/b/{sucursal}/reservar` | Flujo de cita con hora |
| `/b/{sucursal}/turno` | **CONSEGUIR TURNO** (fila sin hora fija) |
| `/r/{token}` | Consultar / cancelar / reprogramar una cita |
| `/t/{token}` | Estado de mi turno en la fila (en vivo) |
| `/b/{sucursal}/kiosco` | Mismo flujo de turno, modo tablet (pantalla completa, reinicio automático) |
| `/b/{sucursal}/tv` | Pantalla de turnos |

`/b` sin sucursal muestra el selector de sucursal (paso 1). Un enlace directo `/b/centro` salta ese paso: así se reconoce la sucursal por el enlace.

## 2. Diseño visual

- **Fondo blanco / gris muy claro (#FAFAF9)**, texto casi negro (#111), un acento cálido propio de FENIX (ámbar/cobre, inspirado en el fénix) solo en el botón principal y estados activos.
- Tipografía sans geométrica para títulos en mayúsculas espaciadas (urbano), sans legible para cuerpo.
- Una sola acción principal por pantalla, botón grande fijo abajo en celular (zona del pulgar).
- Barra de progreso de pasos discreta arriba; botón "atrás" siempre visible.
- Tarjetas con foto para barberos; servicios en lista con duración y precio alineados.
- Objetivo: reservar en **menos de 60 segundos** y ≤ 6 toques en el camino feliz.

### Página inicial (boceto de celular)
```
┌─────────────────────────────┐
│  FENIX                      │  ← logo
│  [ foto premium sucursal ]  │
│  FENIX BARBERÍA · Centro    │
│  Abierto hoy 10:00 – 21:00  │
│                             │
│  ┌───────────────────────┐  │
│  │   RESERVAR TURNO      │  │  ← principal (cita con hora)
│  └───────────────────────┘  │
│  ┌───────────────────────┐  │
│  │   CONSEGUIR TURNO     │  │  ← fila sin hora · "espera aprox. 20 min"
│  └───────────────────────┘  │
│   CONSULTAR POR WHATSAPP    │  ← enlace wa.me con texto prellenado
│   ¿Ya tienes cita? Consulta │
└─────────────────────────────┘
```

## 3. Flujo de cita (RESERVAR TURNO)

```mermaid
flowchart TD
  S1[1 Sucursal] --> S2[2 Servicio o paquete]
  S2 --> S3[3 Fecha<br/>calendario: días sin cupo deshabilitados]
  S3 --> S4[4 Horarios disponibles reales]
  S4 --> S5[5 Barbero:<br/>Primer disponible / específico]
  S5 --> S6[6 Nombre y teléfono]
  S6 --> S7{7 ¿Teléfono existe?}
  S7 -- sí --> S7a["¡Hola de nuevo, J***!" <br/>usar ficha existente]
  S7 -- no --> S7b[Crear ficha al confirmar]
  S7a --> S8[8 Resumen]
  S7b --> S8
  S8 --> S9[9 Confirmar → book_appointment]
  S9 -- COMMIT ok --> S10[10 Éxito + código FX-XXXXXX]
  S9 -- horario tomado --> S4r[Aviso + horarios actualizados] --> S4
  S10 --> S11[11 Enviar confirmación por WhatsApp]
  S10 --> S12[12 Enlace seguro /r/token<br/>consultar · cancelar · reprogramar]
```

Notas de orden: los pasos 4 y 5 se pueden presentar como **"Primer disponible"** (por defecto: se muestran todos los horarios de cualquier barbero) o tocando un barbero para filtrar sus horarios. Si el cliente elige barbero primero, la lista de horarios se reduce. Ambos órdenes usan la misma consulta.

### Paso 4 — Cálculo de disponibilidad (`get_availability`)

Entrada: sucursal, lista de servicios, fecha, barbero (opcional).

1. **Duración** = suma de `duration_min` de los servicios (usando `barber_services.custom_duration_min` si el barbero tiene una propia) + `buffer_min`.
2. **Barberos candidatos** = activos en la sucursal, `is_bookable`, que realizan *todos* los servicios elegidos.
3. Para cada barbero, **ventanas libres del día** =
   turnos de trabajo (`barber_shifts`) ∩ horario de sucursal (`branch_hours`)
   − descansos (`barber_breaks`) − ausencias (`barber_time_off`) − cierres (`branch_closures`)
   − ocupación activa (`time_blocks`: citas, walk-ins en curso, bloqueos)
   − **capacidad reservada para la fila de hoy** (ver §5).
4. Un inicio `t` (en múltiplos de `slot_minutes`) es válido si `[t, t+duración)` cabe completo en una ventana, `t ≥ ahora + min_lead_minutes` y la fecha está dentro de `booking_horizon_days`.
5. "Primer disponible" = unión de horarios de todos los candidatos. Al confirmar se asigna al barbero libre con menos carga ese día (empate: el que lleve más tiempo sin atender).
6. **Nunca se devuelven horarios ocupados**; tampoco se muestran horarios fuera del horario normal (lo extraordinario va por otra vía, §6).

El calendario (paso 3) consulta un resumen de 30 días y deshabilita días cerrados o sin ningún hueco.

### Paso 9 — Confirmación (`book_appointment`, transacción única)

```
BEGIN
  validar sucursal activa, servicios publicados, horario dentro de reglas
  localizar o crear cliente por teléfono E.164 (upsert)
  si barbero = "primero disponible": elegir entre los libres en ese instante
  insertar appointment (+ items con precio congelado)
  insertar time_block  ← la restricción EXCLUDE rechaza cualquier traslape
  generar public_code único + token de gestión (se guarda solo el hash)
  insertar audit_log
COMMIT
```
- Si la restricción rechaza (otra persona tomó el hueco segundos antes): se responde `SLOT_TAKEN`, la interfaz muestra "Ese horario se acaba de ocupar" y recarga horarios. **No se muestra éxito.**
- Solo después del `COMMIT` se encola la notificación de WhatsApp y se muestra la pantalla de éxito.
- El botón de confirmar se deshabilita mientras se procesa y la petición lleva una clave de idempotencia (doble toque = misma reserva).

### Paso 10–12 — Éxito y gestión

Pantalla de éxito: ✔, código `FX-7K3Q9M`, fecha/hora, barbero, sucursal con mapa, botones **Agregar a mi calendario (.ics)**, **Recibir confirmación por WhatsApp**, **Ver / gestionar mi cita**.

`/r/{token}`: muestra la cita; **Cancelar** (hasta X horas antes, configurable) y **Reprogramar** (reabre los pasos 3–5 con los mismos servicios; la nueva cita y la cancelación de la anterior ocurren en una sola transacción, así no se pierde el lugar si falla).

### Confirmación y recordatorios por WhatsApp — honestidad sobre lo que existe

| Situación | Comportamiento |
|---|---|
| WhatsApp Cloud API **aún no aprobado** | Botón "Recibir confirmación por WhatsApp" abre `wa.me/<número sucursal>?text=...` con el resumen; el cliente lo envía. No se promete un recordatorio automático. |
| Cloud API **conectada y plantillas aprobadas** | Envío automático con plantilla de utilidad: confirmación inmediata y recordatorio (p. ej. 24 h y 2 h antes). Cada envío queda en `notifications` con su estado real. |

## 4. CONSEGUIR TURNO (fila sin hora fija)

```mermaid
flowchart TD
  T1[Servicio] --> T2[Primer disponible / barbero específico<br/>cada opción muestra su espera estimada]
  T2 --> T3[Nombre y teléfono → reconocer cliente]
  T3 --> T4[Confirmar → issue_queue_ticket]
  T4 --> T5[Número A-014 + posición + espera estimada]
  T5 --> T6[Enlace /t/token: estado en vivo en el teléfono]
```

- Disponible solo mientras la sucursal está abierta y acepta fila (configurable: p. ej. cerrar la fila 30 min antes del cierre).
- `issue_queue_ticket` toma el siguiente número con bloqueo de fila en `queue_counters` (sin números repetidos aunque kiosco y web registren al mismo tiempo).
- Es **exactamente la misma tabla** que usa el kiosco físico; el canal queda registrado (`web` / `kiosk` / `whatsapp_ai`).
- Estados que ve el cliente: *En espera (posición 3, ~25 min)* → *¡Eres el siguiente!* → *Te están llamando: pasa con Luis* → *En servicio* → *Finalizado*.
- Límite anti-abuso: un turno activo por teléfono por sucursal.

## 5. Cálculo de espera estimada (compartido por kiosco, web, IA y TV)

Simulación determinista que se recalcula en cada evento (nuevo turno, llamado, inicio, fin, cancelación, nueva cita):

1. Para cada barbero en turno: `libre_desde = máx(ahora, fin estimado del servicio actual)`.
2. Las **citas confirmadas tienen prioridad**: son bloques fijos en el tiempo del barbero.
3. Se recorren los turnos en espera en orden de llegada. Cada turno se coloca en el primer hueco donde quepa su duración completa **antes** de la siguiente cita del barbero:
   - turno con barbero específico → solo en ese barbero;
   - turno "primer disponible" → en el barbero que pueda empezar antes.
4. `estimated_start_at` se guarda en el turno y se emite por Realtime a TV, kiosco y `/t/{token}`.
5. Se muestra como rango redondeado (p. ej. "15–25 min").

Para que el paso 3 de §3 no "venda" a citas el tiempo ya comprometido con la fila, la disponibilidad de citas de **hoy** descuenta los bloques estimados de los turnos en espera.

## 6. Horario extraordinario en el enlace público

- Fuera de horario, la página muestra "Fuera de horario" y, **solo si algún barbero aceptó tiempo extra hoy** (`overtime_offers`), ofrece "Solicitar atención extraordinaria".
- Se crea un `extraordinary_request`; los barberos que aceptaron lo ven y lo toman. La cita/turno resultante queda marcado `is_extraordinary` con fecha, hora, cliente y empleado.
- Nunca se confirma una atención extraordinaria automáticamente sin un barbero que la haya aceptado.

## 7. Funciones de servidor del módulo

| Función | Usada por |
|---|---|
| `get_public_branch(slug)` | página inicial |
| `get_public_services(branch)` | paso 2 |
| `get_availability_calendar(branch, services, staff?, from, to)` | paso 3 |
| `get_availability(branch, services, date, staff?)` | pasos 4–5, IA |
| `lookup_client_public(phone)` → solo nombre enmascarado | paso 7 |
| `book_appointment(...)` | paso 9, panel, IA |
| `get_booking_by_token / cancel_booking / reschedule_booking` | paso 12, IA |
| `get_queue_estimate(branch, services, staff?)` | Conseguir turno, kiosco, IA |
| `issue_queue_ticket(...)` | Conseguir turno, kiosco, IA |
| `get_ticket_by_token` (+ suscripción Realtime) | estado en vivo |

## 8. Pruebas que se entregarán con el módulo

- **Disponibilidad**: turnos partidos, descansos, ausencias, duración personalizada por barbero, paquete que no cabe antes del descanso, último hueco del día, antelación mínima, zona horaria de la sucursal, cambio de horario de verano (si aplica).
- **Concurrencia**: 20 reservas simultáneas al mismo hueco → exactamente 1 éxito, 19 `SLOT_TAKEN`.
- **Fila**: numeración concurrente kiosco + web sin repetidos; prioridad de citas; estimación con barbero específico vs. primer disponible.
- **Privacidad**: búsqueda por teléfono no expone datos; token inválido/revocado no muestra nada.
- **E2E (Playwright, viewport de celular)**: reserva completa, reprogramar, cancelar, conseguir turno y ver estado en vivo.
