const fs = require('fs'); const j = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const lines = j.rules.files[0].content.split('\n'); const want = process.argv[3].split(',').map(Number);
const walk = (n, d) => { const p = n.sourcePosition || {}; const L = p.line;
  if (want.includes(L)) { const txt = lines[L - 1].slice(p.column - 1, p.column - 1 + Math.min(70, (p.endOffset - p.currentOffset) || 70));
    console.log(' '.repeat(Math.min(d, 30)) + 'L' + L + ':' + p.column + ' ' + JSON.stringify((n.values || []).map(v => [JSON.stringify(v.value).slice(0, 30), v.count])) + ' | ' + txt); }
  (n.children || []).forEach(c => walk(c, d + 1)); };
j.report.forEach(r => walk(r, 0));
