# 56 · Barbería Fénix y Abarrotes Rossi: productos independientes

**Pedido del dueño:** quitar todos los giros que no son barbería ni abarrotes; que el sistema deje de llamarse NEXORA; que Barbería Fénix y Abarrotes Rossi queden independientes, cada uno con su logo.

## Qué cambió (rama `fenix-solo`)
- **Giros:** solo `barberia` y `abarrotes`. Se eliminaron los módulos de servidor de restaurante/comedor/taquería (mesas, comandas, menús, plano), baños, lugar turístico, perfumería, y las pantallas de Mesas, Cocina, Menú del día, Carne, Taquilla/Acceso, Entradas, Cotizaciones, Encargos y Devoluciones de esos giros, con sus pruebas y demos. Las **tablas históricas siguen en el esquema** (las migraciones son solo de adición): no se borró ningún dato.
- **Producto por despliegue:** variable `PRODUCTO` (`fenix` | `rossi`). Fija el giro (no se puede registrar otro: error `giro_no_disponible`), el nombre en correos/SMS/PDF y, al compilar, la marca de la interfaz.
- **Marca:** `web/src/producto.ts`, `web/brand/<producto>/` (logo, íconos, favicon, maskable) y `web/src/marca.css` (paleta: Fénix negro y dorado, arrancando en modo oscuro; Rossi verde y rojo). El manifiesto, el título y el ícono de instalación salen del producto. Logo de Fénix: el entregado por el dueño. Logo de Rossi: diseñado aquí (toldo rojo y blanco con una «R» sobre verde).
- **Despliegues** (`wrangler.toml`): `[env.fenix]` → Worker `barberia-fenix`; `[env.rossi]` → Worker `abarrotes-rossi`; cada uno con su propia base (Durable Object) y su cron de respaldo. Scripts: `build:fenix`, `build:rossi`, `deploy:fenix`, `deploy:rossi`. El Worker actual `nexora` **no se toca**.

## Verificación
287 pruebas, tipado (servidor y web), build de ambos productos, prueba de punta a punta (`npm run e2e`) y revisión visual en celular de los dos productos.

## Pendiente (requiere decisión y autorización del dueño)
| Tema | Estado |
|---|---|
| Publicar `barberia-fenix` y `abarrotes-rossi` | No publicado |
| Pasar los datos reales de Fénix y Rossi del Worker `nexora` a sus bases nuevas | No hecho; sin `BACKUP_KEY` instalada en producción |
| Apagar/retirar `nexora` y borrar datos de otros negocios | No hecho; irreversible |
| Respaldos en KV por producto y secretos `ADMIN_*` de cada Worker | Pendiente al crearlos |
