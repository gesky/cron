// Resume um relatório de cobertura: estrutura e soma das contagens por linha
const fs = require('fs');
const j = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const shape = (o, d) => d > 3 || o === null || typeof o !== 'object' ? typeof o : Array.isArray(o) ? '[' + o.length + ':' + shape(o[0], d + 1) + ']' : '{' + Object.keys(o).slice(0, 12).map(k => k + ':' + shape(o[k], d + 1)).join(',') + '}';
if (process.argv[3] === 'shape') { console.log(shape(j, 0)); const s = JSON.stringify(j); console.log(s.slice(0, 1500)); process.exit(0); }
const lines = j.rules.files[0].content.split('\n');
let total = 0, nodes = 0; const perLine = {}; let sample = null;
const walk = (n) => { nodes++; let c = 0; (n.values || []).forEach(v => { if (!sample) sample = v; c += (v.count || 0); }); total += c;
  const L = n.sourcePosition && n.sourcePosition.line; if (L) perLine[L] = (perLine[L] || 0) + c; (n.children || []).forEach(walk); };
j.report.forEach(walk);
console.log('sample value', JSON.stringify(sample).slice(0, 300));
console.log('TOTAL evaluations', total, 'nodes', nodes);
Object.entries(perLine).sort((a, b) => b[1] - a[1]).slice(0, 30).forEach(([L, c]) => console.log(String(c).padStart(5), 'L' + L, (lines[L - 1] || '').trim().slice(0, 110)));
