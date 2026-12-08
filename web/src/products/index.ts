/**
 * Productos: Barbería Fénix y Abarrotes Rossi (despliegues independientes, ver ../producto.ts).
 *
 * Un producto define:
 *  - marca (nombre, lema) que ve el negocio,
 *  - identidad visual (se aplica con `data-product` en <html>; los tokens viven en products.css),
 *  - qué herramientas van primero (accesos rápidos) y cuáles no se muestran porque ese negocio no las usa,
 *  - el bloque principal de su Inicio.
 *
 * Los giros que todavía no tienen producto propio usan «nexora» (la identidad base de siempre).
 * Para agregar un producto: un objeto aquí + su bloque en products.css. Nada más cambia.
 */

import { aplicarTema } from '../tema'
import { MARCA } from '../producto'
export type ProductId = 'fenix' | 'rossi'

export interface Product {
  id: ProductId
  /** Nombre comercial (provisional hasta que el propietario lo apruebe). */
  name: string
  /** Segunda palabra de la marca junto a NEXORA en el menú. */
  short: string
  tagline: string
  giros: string[]
  /** Pantallas que van primero en los accesos rápidos de Inicio. */
  quick: string[]
  /** Pantallas que este producto no muestra aunque el permiso las permita. */
  hide: string[]
  /** Bloque principal del Inicio: la agenda de hoy (servicios) o la caja y el surtido (tienda). */
  home: 'agenda' | 'tienda' | 'base'
  /** Línea que aclara a qué negocio sirve el producto (cuando el nombre solo no basta). */
  subtitle?: string
  /** Pantallas de uso ocasional de este producto: van en «Otras herramientas» del menú, no a la vista. */
  secondary?: string[]
  /** Color de la barra del navegador en celular. */
  themeColor: string
}

export const PRODUCTS: Record<ProductId, Product> = {
  fenix: {
    id: 'fenix', name: 'Barbería Fénix', short: '', tagline: 'La agenda y la caja de tu barbería', giros: ['barberia'],
    quick: ['agenda', 'caja', 'clientes', 'comisiones', 'reportes'],
    // Una barbería no fía ni hace cierres de mercancía perecedera.
    hide: ['cierre', 'apartados'],
    home: 'agenda', themeColor: '#000000',
  },
  rossi: {
    id: 'rossi', name: 'Abarrotes Rossi', short: '', tagline: 'Vende, surte y cobra el fiado sin complicarte', giros: ['abarrotes'],
    quick: ['caja', 'productos', 'compras', 'clientes', 'apartados'],
    hide: [],
    home: 'tienda', themeColor: '#0f4d2a',
  },
}

/** Producto de un negocio: por su giro principal; si no, el de este despliegue. */
export function productOf(giro: string | undefined | null): Product {
  return Object.values(PRODUCTS).find((p) => giro && p.giros.includes(giro)) ?? PRODUCTS[MARCA.id]
}

const KEY = 'nx_product'
/** Aplica la identidad visual (colores por producto en marca.css). */
export function applyProduct(p: Product, remember = true) {
  document.documentElement.dataset.product = p.id
  document.documentElement.style.background = ''
  aplicarTema(p.id, p.themeColor)
  if (remember) try { localStorage.setItem(KEY, p.id) } catch { /* sin almacenamiento */ }
}
export const applyPublicProduct = (giro: string | undefined | null) => { if (giro) applyProduct(productOf(giro), false) }
export function lastProduct(): Product { return PRODUCTS[MARCA.id] }
