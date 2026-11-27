// assertFails que só aceita recusa pela regra. Recusa por estouro do orçamento de
// 1000 expressões não conta: o teste falha e mostra o motivo.
const rut = require('@firebase/rules-unit-testing');

async function assertFails(p) {
  const err = await rut.assertFails(p);
  const msg = String((err && err.message) || '');
  if (msg.indexOf('maximum of 1000 expressions') !== -1) {
    throw new Error('Recusado pelo orçamento de expressões, não pela regra: ' + msg.slice(0, 300));
  }
  return err;
}

module.exports = { assertFails, assertSucceeds: rut.assertSucceeds };
