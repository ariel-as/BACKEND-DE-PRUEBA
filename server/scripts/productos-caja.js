import { prisma } from '../config/prisma.js';
import { productosCaja } from '../prisma/productos-caja.js';

// Productos solo de caja (PF0011–PF0022). Sin --aplicar solo muestra lo que haría; con --aplicar escribe.
const aplicar = process.argv.includes('--aplicar');
const acciones = await productosCaja(prisma, aplicar);
if (acciones.length) console.table(acciones); else console.log('Nada que hacer: los productos de caja ya están al día.');
console.log(aplicar ? `Aplicado (${acciones.length} cambios).` : 'Simulación: corre con --aplicar para escribir.');
await prisma.$disconnect();
