import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const source = path.resolve(root, '../../GO_Direction_Dashboard_v08_Fechas_Mapa_Ranking.html');
const html = fs.readFileSync(source, 'utf8');

function readConstant(name) {
  const match = html.match(new RegExp(`const ${name}=(\\[[\\s\\S]*?\\]);\\s*(?:const|function)`));
  if (!match) throw new Error(`No se encontró ${name} en la vista v0.8`);
  return JSON.parse(match[1]);
}

const output = {
  provenance: 'Extraído mecánicamente de GO_Direction_Dashboard_v08_Fechas_Mapa_Ranking.html',
  quality: 'historical-provisional',
  orders: readConstant('FLEET_ORDERS'),
  riders: readConstant('FLEET_RIDERS'),
};

fs.writeFileSync(path.join(root, 'frontend/src/fleet-demo.json'), `${JSON.stringify(output)}\n`);
console.log(`Extraídos ${output.orders.length} pedidos y ${output.riders.length} filas de riders.`);
