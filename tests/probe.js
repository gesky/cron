const fs = require('fs'); const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, updateDoc, addDoc, collection, serverTimestamp } = require('firebase/firestore');
const IMG = 'data:image/webp;base64,UklGRhIAAABXRUJQVlA4TAYAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
const ADMIN = 'adminUid0000000000000001', BOT = 'botUid000000000000000001';
const preview = (n, by) => ({ template: '_base', format: 'catalogo', companyName: 'Bellini', tagline: 'x', mainService: 'x', services: ['a', 'b'],
  primaryColor: '#c6ff02', secondaryColor: '#1a1a1a', logo: IMG,
  products: Array.from({ length: n }, (_, i) => ({ name: 'P' + i, description: 'd', category: 'c', image: IMG })), categories: ['c'],
  texts: { headline: 'Olá' }, active: true, createdBy: by, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const ops = {
  adminPreview1: (a) => addDoc(collection(a, 'previews'), preview(1, 'admin')),
  adminLeadStatus: (a) => updateDoc(doc(a, 'leads', 'l1'), { status: 'abordado' }),
  adminLeadLinks: (a) => updateDoc(doc(a, 'leads', 'l1'), { otherLinks: ['https://a.com', 'https://b.com'], sources: { whatsapp: 'google_maps', name: 'site' } }),
  botLead: (a, b) => addDoc(collection(b, 'leads'), { origin: 'cronus', createdBy: 'cronus', createdAt: serverTimestamp(), status: 'novo', prospectState: 'pendente',
    company: 'Tavares', whatsapp: '43999887766', niche: 'industria-moveis', batchId: 'r1', drafts: { whatsapp: 'Oi' }, draft: { channel: 'whatsapp', text: 'Oi' }, sources: { whatsapp: 'google_maps' } }),
  publicLead: (a, b, p) => addDoc(collection(p, 'leads'), { name: 'Maria', whatsapp: '14999990000', email: '', company: '', need: '', message: '',
    source: 'hero', sourceLabel: 'Q', project: '', consent: true, consentText: 'C', consentAt: serverTimestamp(), createdAt: serverTimestamp(), status: 'novo', notes: '', page: '', referrer: '', utm: {} }),
};
(async () => {
  const op = process.argv[2];
  const env = await initializeTestEnvironment({ projectId: 'demo-cron', firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') } });
  await env.withSecurityRulesDisabled(async (c) => { const db = c.firestore();
    await setDoc(doc(db, 'admins', ADMIN), { name: 'P' }); await setDoc(doc(db, 'bots', BOT), { name: 'C' });
    await setDoc(doc(db, 'leads', 'l1'), { origin: 'cronus', createdBy: 'cronus', status: 'novo', company: 'X', createdAt: new Date() }); });
  try { await ops[op](env.authenticatedContext(ADMIN).firestore(), env.authenticatedContext(BOT).firestore(), env.unauthenticatedContext().firestore()); console.log(op, 'ALLOWED'); }
  catch (e) { console.log(op, 'DENIED', String(e.message).slice(0, 160)); }
  await env.cleanup(); process.exit(0);
})();
