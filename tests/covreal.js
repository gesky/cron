// Conta só nós realmente avaliados (ignora {} = não avaliado e "undefined")
const fs = require('fs'); const j = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const lines = j.rules.files[0].content.split('\n'); let total = 0; const per = {};
const walk = (n) => { let c = 0; (n.values || []).forEach(v => { const s = JSON.stringify(v.value); if (s !== '{}' && s !== '{"undefined":{}}') c += v.count; });
  total += c; const L = n.sourcePosition && n.sourcePosition.line; if (L) per[L] = (per[L] || 0) + c; (n.children || []).forEach(walk); };
j.report.forEach(walk);
console.log('REAL', process.argv[2].split('/').pop(), total / 2);
Object.entries(per).sort((a, b) => b[1] - a[1]).slice(0, +(process.argv[3] || 12)).forEach(([L, c]) => console.log(String(c / 2).padStart(5), 'L' + L, (lines[L - 1] || '').trim().slice(0, 100)));
