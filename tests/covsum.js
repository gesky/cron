// Resume um relatório de cobertura: estrutura e soma das contagens por linha
const fs = require('fs');
const j = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const shape = (o, d) => d > 3 || o === null || typeof o !== 'object' ? typeof o : Array.isArray(o) ? '[' + o.length + ':' + shape(o[0], d + 1) + ']' : '{' + Object.keys(o).slice(0, 12).map(k => k + ':' + shape(o[k], d + 1)).join(',') + '}';
if (process.argv[3] === 'shape') { console.log(shape(j, 0)); const s = JSON.stringify(j); console.log(s.slice(0, 1500)); process.exit(0); }
