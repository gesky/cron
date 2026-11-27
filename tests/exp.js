const fs = require('fs'); const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc } = require('firebase/firestore');
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-exp', firestore: { rules: fs.readFileSync(path.join(__dirname, 'exp.rules'), 'utf8') } });
  const db = env.unauthenticatedContext().firestore();
  const cases = { strings: ['ab', 'abc'], empty: [], emptyStr: [''], tooLong: ['abcd'], number: ['ab', 12], bigNumber: [1234], bool: [true], nested: [['a']], map: [{ a: 'b' }], newline: ['a\nb'], nul: [null] };
  for (const [k, l] of Object.entries(cases)) {
    try { await setDoc(doc(db, 'exp', k), { l }); console.log('EXP', k, 'ALLOWED'); }
    catch (e) { console.log('EXP', k, 'DENIED', String(e.message).replace(/\s+/g, ' ').slice(0, 220)); }
  }
  await env.cleanup(); process.exit(0);
})();
