/**
 * Cada despliegue es un producto independiente, elegido al compilar (PRODUCTO=fenix | rossi).
 * Aquí viven el nombre, el lema, el giro y los colores de cada uno.
 */
export type ProductoId = 'fenix' | 'rossi'

export interface Marca {
  id: ProductoId
  nombre: string
  /** Segunda línea bajo el logo. */
  tagline: string
  giro: 'barberia' | 'abarrotes'
  /** Archivo del logo (en la raíz del sitio). */
  logo: string
  /** Color de la barra del navegador y de la pantalla de instalación. */
  colorFondo: string
  /** Modo de tema con el que arranca si la persona no eligió uno. */
  modoInicial: 'claro' | 'oscuro'
}

export const MARCAS: Record<ProductoId, Marca> = {
  fenix: { id: 'fenix', nombre: 'Barbería Fénix', tagline: 'Tu barbería, al nivel de un fénix.', giro: 'barberia', logo: '/logo.png', colorFondo: '#000000', modoInicial: 'oscuro' },
  rossi: { id: 'rossi', nombre: 'Abarrotes Rossi', tagline: 'Tu tienda, siempre surtida y en orden.', giro: 'abarrotes', logo: '/logo.png', colorFondo: '#0f4d2a', modoInicial: 'claro' },
}

const pedido = (import.meta as unknown as { env?: { VITE_PRODUCTO?: string } }).env?.VITE_PRODUCTO ?? 'fenix'
export const MARCA: Marca = MARCAS[(pedido === 'rossi' ? 'rossi' : 'fenix') as ProductoId]
