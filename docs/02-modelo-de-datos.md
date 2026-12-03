# FENIX OS — 02. Modelo de datos (PostgreSQL / Supabase)

> Convenciones: `id uuid` (PK), `created_at timestamptz`, `archived_at` para borrado lógico, dinero en centavos (`bigint`), teléfonos en E.164.
> Toda tabla operativa lleva `branch_id`. Todas las tablas tienen RLS activado.

## Mapa general

```mermaid
erDiagram
  branches ||--o{ branch_hours : tiene
  branches ||--o{ staff_memberships : emplea
  staff ||--o{ staff_memberships : pertenece
  staff ||--o{ barber_shifts : trabaja
  staff ||--o{ barber_time_off : descansa
  staff ||--o{ overtime_offers : acepta
  services ||--o{ barber_services : realiza
  services ||--o{ branch_services : "precio por sucursal"
  clients ||--o{ appointments : reserva
  clients ||--o{ queue_tickets : "toma turno"
  appointments ||--o{ appointment_items : incluye
  appointments ||--|| time_blocks : ocupa
  queue_tickets ||--o| time_blocks : "ocupa al iniciar"
  clients ||--o{ sales : compra
  sales ||--o{ sale_items : contiene
  sales ||--o{ payments : "se paga con"
  sales ||--o{ points_ledger : genera
  cash_sessions ||--o{ payments : agrupa
  clients ||--o{ client_memberships : posee
  membership_plans ||--o{ client_memberships : define
  products ||--o{ stock_movements : mueve
```

## A. Organización y personal

| Tabla | Columnas clave | Notas |
|---|---|---|
| `branches` | name, slug (URL pública), address, phone, whatsapp_number, timezone, currency, slot_minutes (15), booking_horizon_days (30), min_lead_minutes (60), cover_image_path, is_active | `slug` forma el enlace: `fenix.../reservar/centro` |
| `branch_hours` | branch_id, weekday, opens_at, closes_at | Varios tramos por día permitidos (p. ej. cierre a mediodía) |
| `branch_closures` | branch_id, date, reason | Feriados / cierres |
| `staff` | user_id → auth.users (nullable), display_name, phone, photo_path, is_bookable, commission_scheme_id | Un barbero puede existir antes de tener usuario |
| `staff_memberships` | staff_id, branch_id, role (`owner`/`admin`/`receptionist`/`barber`), is_active | Un empleado puede estar en varias sucursales |
| `permissions` / `role_permissions` / `staff_permission_overrides` | key, role, staff_id, allowed | Permisos finos |
| `barber_shifts` | staff_id, branch_id, weekday, starts_at, ends_at, valid_from, valid_to | Horario semanal recurrente |
| `barber_breaks` | staff_id, branch_id, weekday, starts_at, ends_at | Comida / descanso recurrente |
| `barber_time_off` | staff_id, starts_at, ends_at (timestamptz), reason | Vacaciones, ausencias, bloqueos puntuales |
| `overtime_offers` | staff_id, branch_id, date, available_until, accepted_at, revoked_at | Horario extraordinario aceptado por el barbero |

## B. Catálogo

| Tabla | Columnas clave | Notas |
|---|---|---|
| `service_categories` | name, sort | Cortes, barba, paquetes… |
| `services` | name, description, duration_min, buffer_min, base_price_cents, points_award (def. 10), is_package, is_public, image_path | |
| `package_items` | package_id → services, service_id, qty | Paquete = combinación de servicios; duración calculada |
| `branch_services` | branch_id, service_id, price_cents, is_available | Precio y disponibilidad por sucursal |
| `barber_services` | staff_id, service_id, custom_duration_min (nullable) | Qué hace cada barbero y si tarda distinto |
| `products` | sku, name, cost_cents, price_cents, points_award, is_active | |

## C. Clientes / CRM

| Tabla | Columnas clave | Notas |
|---|---|---|
| `clients` | full_name, phone_e164 **UNIQUE**, email, birthday, home_branch_id, preferred_barber_id, notes, preferences jsonb, card_code (para QR) **UNIQUE**, registered_via (`kiosk`/`web`/`whatsapp`/`staff`), last_activity_at | Una ficha por persona en toda la cadena |
| `client_access_tokens` | client_id, token_hash, purpose (`card`/`booking`), expires_at, revoked_at | Enlaces personales seguros |
| `client_consents` | client_id, channel, granted_at, revoked_at | Opt-in para WhatsApp (requisito de Meta) |

Historial de servicios, compras, barbero habitual y gasto se obtienen de **vistas** sobre citas y ventas (no se duplican datos).

## D. Agenda y fila (núcleo de disponibilidad)

La clave del diseño: **toda ocupación de un barbero se materializa en una sola tabla `time_blocks`** con restricción de exclusión. Citas, turnos walk-in en curso y atenciones extraordinarias escriben ahí; así es imposible un doble agendamiento sin importar el canal.

```sql
create extension if not exists btree_gist;

create table time_blocks (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches,
  staff_id uuid not null references staff,
  period tstzrange not null,
  source text not null check (source in ('appointment','walk_in','manual_block')),
  appointment_id uuid references appointments,
  queue_ticket_id uuid references queue_tickets,
  is_active boolean not null default true,
  exclude using gist (staff_id with =, period with &&) where (is_active)
);
```

| Tabla | Columnas clave | Notas |
|---|---|---|
| `appointments` | **public_code** (p. ej. `FX-7K3Q9M`, único), branch_id, client_id, staff_id, requested_any_barber bool, starts_at, ends_at, status (`confirmed`/`checked_in`/`in_service`/`completed`/`cancelled`/`no_show`), channel (`web`/`whatsapp_ai`/`staff`/`kiosk`), is_extraordinary, cancelled_reason, rescheduled_from_id | Se crea solo con `book_appointment()` |
| `appointment_items` | appointment_id, service_id, duration_min, price_cents_snapshot | Precio congelado al reservar |
| `queue_tickets` | branch_id, service_day (date), number (`A-014`), client_id, requested_staff_id (null = primero disponible), assigned_staff_id, status (`waiting`/`called`/`in_service`/`completed`/`cancelled`/`no_show`), channel (`kiosk`/`web`/`whatsapp_ai`/`staff`), estimated_start_at, est_updated_at, called_at, started_at, finished_at, is_extraordinary | Comparte datos entre kiosco, "Conseguir turno" y TV |
| `queue_ticket_items` | ticket_id, service_id, duration_min | |
| `queue_counters` | branch_id, service_day, last_number | Numeración diaria sin duplicados (bloqueo de fila) |
| `extraordinary_requests` | branch_id, client_id, service_ids, requested_for, status, handled_by_staff_id | Solicitudes fuera de horario |
| `notifications` | client_id, channel, template, payload, related_type/id, status, scheduled_for, sent_at, provider_message_id, error | Bitácora de todo mensaje enviado (o fallido) |

## E. Punto de venta y caja

| Tabla | Columnas clave | Notas |
|---|---|---|
| `cash_sessions` | branch_id, opened_by, opened_at, opening_float_cents, closed_by, closed_at, counted_cash_cents, expected_cash_cents | Apertura/cierre de caja; independiente del horario comercial |
| `sales` | **idempotency_key UNIQUE**, folio por sucursal, branch_id, client_id **NOT NULL**, cashier_staff_id, cash_session_id, appointment_id, queue_ticket_id, subtotal/discount/total_cents, status (`paid`/`partially_refunded`/`refunded`/`voided`), discount_authorized_by, is_extraordinary, paid_at | Registrada siempre con hora real del servidor |
| `sale_items` | sale_id, kind (`service`/`product`/`membership`), service_id/product_id/plan_id, performed_by_staff_id, qty, unit_price_cents, discount_cents, covered_by_membership_id, points_award_snapshot, commission_cents | |
| `payments` | sale_id, method (`cash`/`card`/`transfer`), amount_cents, reference, cash_session_id | Pagos mixtos |
| `refunds` / `refund_items` | sale_id, authorized_by, reason, amount_cents | Revierte puntos, stock y comisión |
| `commission_schemes` / `commission_rules` | por servicio/producto: % o monto fijo | |
| `commission_entries` | staff_id, sale_item_id, amount_cents, kind (`earn`/`reversal`), period | Libro mayor de comisiones |
| `discounts` | name, type, value, requires_permission | Descuentos autorizados |

## F. FENIX Rewards

| Tabla | Columnas clave | Notas |
|---|---|---|
| `points_ledger` | client_id, branch_id, delta (+/-), kind (`earn`/`redeem`/`reversal`/`expire`/`adjust`), sale_id, reward_redemption_id, reason, created_by, created_at | `UNIQUE(sale_id, kind) where kind in ('earn','reversal')` evita duplicados. El saldo es la suma. |
| `rewards` | name, description, points_cost, reward_type (servicio/producto/descuento), is_active | Configurable por el propietario |
| `reward_redemptions` | client_id, reward_id, sale_id, points_spent | |
| `wallet_passes` | client_id, platform, serial, last_pushed_at | Preparado para Apple/Google Wallet (sin conectar aún) |

Caducidad: tarea diaria busca clientes con `last_activity_at < now() - 6 meses` y saldo > 0 → inserta movimiento `expire`. Aviso por WhatsApp 15 días antes.

## G. Membresías

| Tabla | Columnas clave |
|---|---|
| `membership_plans` | name, price_cents, duration_days, auto_renew_allowed, branch_scope (todas / lista) |
| `membership_plan_benefits` | plan_id, service_id, uses_per_period, period (`month`/`term`), discount_pct |
| `client_memberships` | client_id, plan_id, starts_at, ends_at, status, sale_id (pago) |
| `membership_usages` | client_membership_id, sale_item_id, used_at |

## H. Inventario y finanzas

| Tabla | Columnas clave |
|---|---|
| `stock_movements` | branch_id, product_id, qty (+/-), kind (`purchase`/`sale`/`refund`/`adjust`/`transfer_out`/`transfer_in`), unit_cost_cents, sale_item_id, transfer_id, created_by |
| `stock_levels` (vista materializada o tabla mantenida por trigger) | branch_id, product_id, on_hand, min_level |
| `stock_transfers` | from_branch_id, to_branch_id, status, items |
| `expenses` | branch_id, category, amount_cents, paid_at, description, receipt_path |

Reportes (ventas diarias, utilidad estimada, comisiones, comparativo de sucursales, consolidado) se construyen como **vistas SQL** protegidas por permiso.

## I. Auditoría e IA

| Tabla | Columnas clave |
|---|---|
| `audit_log` | at, actor_staff_id / actor_kind (`staff`/`client_link`/`ai`/`system`), branch_id, action, entity, entity_id, before jsonb, after jsonb, ip |
| `wa_conversations` | branch_id, client_id, wa_phone, state (`ai`/`human`), assigned_staff_id |
| `wa_messages` | conversation_id, direction, body, tool_calls jsonb, created_at |
