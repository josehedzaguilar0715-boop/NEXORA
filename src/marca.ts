/** Nombre del producto de este despliegue (PRODUCTO=fenix | rossi). Sin valor: "Barbería Fénix". */
export const nombreProducto = (): string => (process.env.PRODUCTO === 'rossi' ? 'Abarrotes Rossi' : 'Barbería Fénix')
