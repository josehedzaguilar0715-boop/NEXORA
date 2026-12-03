# FENIX OS — 04. Módulos, plan por etapas, servicios externos y costos

## 1. Módulos y dependencias

```mermaid
flowchart TD
  F[Fundaciones<br/>auth · roles · sucursales · RLS · PWA] --> C[Catálogo y horarios]
  F --> CRM[Clientes / CRM]
  C --> AV[Motor de disponibilidad]
  CRM --> AV
  AV --> AG[Agenda interna]
  AV --> BK[FENIX Booking público]
  AV --> Q[Fila walk-in · kiosco · Conseguir turno · TV]
  AG --> POS[POS y caja]
  Q --> POS
  POS --> RW[FENIX Rewards]
  POS --> MB[Membresías]
  POS --> INV[Inventario y finanzas]
  BK --> WA[Notificaciones WhatsApp]
  Q --> WA
  WA --> AI[Recepcionista IA]
  RW --> WL[Apple / Google Wallet]
```

El módulo FENIX Booking depende de sucursales, servicios, barberos, horarios y clientes reales: por eso se construye **después** de esas bases, no antes. Lo que sí se adelanta es su diseño (documento 03), que condiciona el modelo de datos desde el día uno.

## 2. Plan de desarrollo

Cada etapa termina con: migraciones aplicadas, pruebas automatizadas ejecutadas y en verde, prueba manual guiada en celular/tablet, y un **resumen honesto** de lo terminado y lo pendiente. No se avanza sin su aprobación.

| Etapa | Contenido | Criterio de terminado (pruebas) |
|---|---|---|
| **0. Fundaciones** | Proyecto Next.js + TS, Supabase (local con Docker + proyecto en la nube), migraciones versionadas, Supabase Auth para empleados, `branches`, `staff`, `staff_memberships`, permisos, helpers de RLS, `audit_log`, sistema de diseño FENIX (colores, tipografía, componentes), cascarón PWA instalable, CI (lint, tipos, pruebas). | Pruebas RLS: barbero de sucursal A no lee nada de B; recepcionista no ve reportes financieros; propietario ve todo. App instalable en Android/iOS. |
| **1. Catálogo y horarios** | Servicios, categorías, paquetes, precios por sucursal, productos (solo catálogo), barberos ↔ servicios, horarios de sucursal, turnos, descansos, ausencias, cierres. | CRUD con permisos; validaciones (turno fuera de horario de sucursal, traslapes de descanso). |
| **2. Clientes / CRM** | Ficha única por teléfono (E.164), búsqueda, QR de cliente, preferencias, consentimientos, deduplicación. | Teléfonos en formatos distintos → misma ficha; no se duplican. |
| **3. Disponibilidad + agenda interna** | `time_blocks` con exclusión, `get_availability`, `book_appointment`, cancelar/reprogramar, vista de agenda por barbero/día, horarios extraordinarios (`overtime_offers`). | Suite de disponibilidad y concurrencia del doc 03 §8. |
| **4. FENIX Booking público** | Página inicial, flujo de 12 pasos, enlace seguro `/r/token`, .ics, botón WhatsApp (modo `wa.me` hasta tener la API). | E2E en viewport de celular; reserva visible al instante en la agenda interna. |
| **5. Fila, kiosco, Conseguir turno, TV** | `queue_tickets`, numeración, estimación, Realtime, modo kiosco, `/t/token`, pantalla TV, llamado de turnos desde recepción/barbero. | Concurrencia de numeración; estimación con citas prioritarias; TV sin datos privados. |
| **6. POS y caja** | Apertura/cierre de caja, venta mixta servicios+productos, cliente obligatorio, pagos mixtos, descuentos con permiso, idempotencia, devoluciones/anulaciones, comisiones, folios, ticket. | Doble envío → una venta; venta sin cliente rechazada por la BD; devolución revierte comisión y stock. |
| **7. FENIX Rewards** | Libro de puntos, puntos por servicio/producto (10 por defecto), recompensas, canje en POS, reversa, caducidad a 6 meses, avisos, tarjeta digital con QR en enlace personal. | Puntos solo tras venta pagada; nunca duplicados; reversa exacta; caducidad simulada con reloj controlado. |
| **8. Membresías** | Planes, beneficios, venta en POS, aplicación automática, límites de uso, renovación, vencidas/activas. | Beneficio aplicado solo dentro de vigencia y límite; clientes sin membresía compran normal. |
| **9. Inventario y finanzas** | Entradas, salidas, ajustes, transferencias entre sucursales, alertas de stock, gastos, reportes por sucursal y consolidado, utilidad estimada. | Existencias cuadran con movimientos; reportes cuadran con ventas. |
| **10. WhatsApp (notificaciones)** | Conexión Cloud API, webhook verificado, plantillas aprobadas, confirmaciones, recordatorios, avisos de turno y de puntos por caducar, opt-out. | Mensajes reales enviados a números de prueba; estados registrados. *Requiere aprobación de Meta.* |
| **11. Recepcionista IA** | Agente con herramientas sobre las funciones del sistema; identificación de sucursal; transferencia a humano; bandeja de conversaciones para recepción. | Batería de conversaciones (incluidas trampas: "¿me confirmas a las 3?" sin disponibilidad, servicio inexistente) sin una sola invención. |
| **12. Wallet** | Pases de Apple Wallet y Google Wallet para la tarjeta Rewards. | Pase instalado y actualizado al cambiar puntos. |

Etapas 7, 8 y 9 pueden reordenarse según prioridad del negocio. La verificación de Meta (etapa 10) conviene **iniciarla ya**, porque no depende del código.

## 3. Funciones que requieren servicios externos

| Función | Servicio externo | ¿Qué necesito de usted? |
|---|---|---|
| Base de datos, autenticación, tiempo real, archivos | Supabase | Autorizar crear el proyecto (la cuenta conectada no tiene proyectos) y elegir plan |
| Hosting de la app | Vercel (o Cloudflare) | Cuenta / autorización |
| Dominio propio (p. ej. reservas.fenix...) | Registrador de dominios | Dominio elegido |
| Confirmaciones, recordatorios, IA por WhatsApp | Meta WhatsApp Business Platform | Meta Business verificado, número dedicado (no puede estar en uso en la app de WhatsApp normal), aprobación de plantillas |
| Recepcionista IA | API de un modelo de lenguaje | Cuenta y clave (se guarda solo en el servidor) |
| Apple Wallet | Apple Developer Program | Cuenta de desarrollador |
| Google Wallet | Google Wallet API (consola de emisor) | Cuenta de emisor |
| Correo (opcional: recuperar contraseñas, reportes) | Supabase Auth SMTP / Resend | Dominio de correo |
| Terminal de tarjeta | **No se integra al inicio**: el POS registra el método y la referencia | — |
| Facturación electrónica (si aplica) | PAC autorizado | Fuera de alcance inicial |

Todo lo demás (disponibilidad, fila, POS, puntos, membresías, inventario, reportes, kiosco, TV) funciona sin servicios externos adicionales.

## 4. Costos estimados de infraestructura (USD, aproximados)

> Precios de lista conocidos a la fecha de redacción; **deben verificarse** al contratar porque cambian. No se asume nada gratuito para uso comercial.

| Concepto | 1 sucursal | 3–5 sucursales | Notas |
|---|---|---|---|
| Supabase Pro | ~$25/mes | ~$25–60/mes | Incluye respaldos diarios. Cómputo mayor o PITR (restauración puntual) se cobran aparte; PITR es un complemento de costo relevante (del orden de ~$100/mes). |
| Vercel Pro | ~$20/mes por miembro | ~$20–40/mes | El plan gratuito (Hobby) no permite uso comercial. |
| Dominio | ~$1–2/mes | igual | |
| WhatsApp Cloud API | Variable | Variable | Meta cobra por mensaje de plantilla entregado según categoría y país (utilidad: centavos de dólar; marketing: más caro). Responder dentro de la ventana de 24 h que abre el cliente no se cobra. Ej.: 600 citas/mes × 2 mensajes de utilidad ≈ decenas de USD; medir con la tabla vigente de Meta. |
| IA (modelo de lenguaje) | Variable, ~$10–60/mes | Escala con conversaciones | Estimado; depende del modelo y la longitud de las conversaciones. Se medirá en la etapa 11 con límite mensual configurable. |
| Apple Developer | $99/año | igual | Solo en la etapa 12. |
| **Total fijo aproximado** | **~$50–90/mes** | **~$70–150/mes** | + mensajes WhatsApp + IA + PITR si se activa |

### Mantenimiento
- Actualizaciones de dependencias y seguridad: revisión mensual.
- Monitoreo de errores (p. ej. Sentry, tiene plan gratuito limitado / pago desde ~$26/mes) — opcional.
- Revisión trimestral de respaldos (restauración de prueba).
- Plantillas de WhatsApp: mantener calidad para que Meta no limite el número.

## 5. Preguntas que necesito que me responda antes de la Etapa 0

1. **País, moneda y zona horaria** de la primera sucursal (asumo México · MXN · America/Mexico_City si no me indica otra cosa).
2. ¿Autoriza **crear el proyecto de Supabase** (plan gratuito para desarrollo, Pro al salir a producción) y usar **Vercel**?
3. Nombre de la primera sucursal, horario, número de barberos y lista inicial de servicios con duración y precio (puede ser después, en la Etapa 1).
4. Esquema de **comisiones** (¿% por servicio? ¿distinto para productos?).
5. Política de **cancelación** de citas (¿hasta cuántas horas antes?) y si quiere **anticipo** (requeriría pasarela de pago: servicio externo adicional).
6. ¿Ya tiene número de WhatsApp dedicado y Meta Business verificado?
7. El **video de referencia** mencionado no llegó a esta sesión; si lo comparte, ajusto el detalle visual del flujo.
8. ¿Logo FENIX existente (archivo)? Si no, propongo un logotipo tipográfico provisional.
