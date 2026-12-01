const fs = require('fs'); const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, updateDoc, addDoc, collection, serverTimestamp, deleteField } = require('firebase/firestore');
const IMG = 'data:image/webp;base64,UklGRhIAAABXRUJQVlA4TAYAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
const ADMIN = 'adminUid0000000000000001', BOT = 'botUid000000000000000001';
const preview = (n, by) => ({ template: '_base', format: 'catalogo', companyName: 'Bellini', tagline: 'x', mainService: 'x', services: ['a', 'b'],
  primaryColor: '#c6ff02', secondaryColor: '#1a1a1a', logo: IMG,
  products: Array.from({ length: n }, (_, i) => ({ name: 'P' + i, description: 'd', category: 'c', image: IMG })), categories: ['c'],
  texts: { headline: 'Olá' }, active: true, createdBy: by, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const prevN = (n, extra) => Object.assign(preview(n, 'admin'), extra || {});
const F = ['name','company','whatsapp','email','role','instagram','niche','city','state','currentSite','siteStatus','siteScore','siteReason','googleRating','googleReviews','cnpj','companyYears','phone','linkedin','companyLinkedin','companyEmail','cnpjEmail','cnpjPhone','legalName','googleMapsUrl','facebook','address','otherLinks','channel','fitReason'];
const fullLead = () => ({ name: 'Sergio', company: 'Tavares', whatsapp: '43999887766', email: 'a@b.com', role: 'Socio', instagram: 'tav', niche: 'industria-moveis', city: 'X', state: 'PR',
  currentSite: 'https://t.com', siteStatus: 'site_fraco', siteScore: 3, siteReason: 'x', googleRating: 4.7, googleReviews: 120, cnpj: '12345678000199', companyYears: 18, phone: '4332221100',
  linkedin: 'https://l.com', companyLinkedin: 'https://l.com', companyEmail: 'a@b.com', cnpjEmail: 'a@b.com', cnpjPhone: '4332221101', legalName: 'T', googleMapsUrl: 'https://m.com',
  facebook: 'https://f.com', address: 'R', otherLinks: Array(10).fill('https://e.com'), sources: Object.fromEntries(F.map(k => [k, 'google_maps'])), channel: 'whatsapp', fitReason: 'x', batchId: 'r1',
  drafts: { whatsapp: 'Oi', instagram: 'Oi', email: 'Oi', linkedin: 'Oi' }, draft: { channel: 'whatsapp', text: 'Oi', previewId: 'abc' }, nextStep: { text: 'R', dueAt: new Date() }, qualification: 'qualificado',
  format: 'catalogo', formatReason: 'M', brand: { primaryColor: '#112233', secondaryColor: '#ffffff', tagline: 'S', mainService: 'M', services: Array(8).fill('s') } });
const P = (l) => ({ names: l.map(p => p.name), descriptions: l.map(p => p.description), categories: l.map(p => p.category), images: l.map(p => p.image) });
const fullPv = (by) => Object.assign(preview(0, by), { services: Array(8).fill('s'), categories: Array(12).fill('c'),
  texts: { headline: 'h', subheadline: 's', about: 'a', ctaPrimary: 'c', ctaSecondary: 'c', contactTitle: 't', contactText: 't', catalogTitle: 't', catalogText: 't', diferenciais: Array(6).fill('d'), benefits: Array(6).fill('b') },
  products: P(Array.from({ length: 24 }, (_, i) => ({ name: 'P' + i, description: 'd', category: 'c', image: IMG }))) });

const dd = (n) => new Date(Date.now() - n * 86400000);
const realLead = (origin, funnelAt, extra) => Object.assign(fullLead(), {
  fitReason: 'Fabricante com catalogo em PDF e site sem as linhas atuais', nextStep: { text: 'Retornar', dueAt: dd(-2) },
  draft: { channel: 'whatsapp', text: 'Oi', approved: true, approvedAt: dd(5), sentAt: dd(5), previewId: 'prevPrevPrevPrevPrev1' },
  qualification: 'qualificado', format: 'catalogo', formatReason: 'Muitos produtos', batchId: 'r1', previewId: 'prevPrevPrevPrevPrev1',
  owner: 'atendimento', origin: origin, createdBy: origin === 'cronus' ? 'cronus' : 'admin', status: 'proposta', createdAt: dd(20), stageAt: dd(3), notes: '', funnelAt: funnelAt
}, extra || {});
const six = () => ({ pronto: dd(15), assumido: dd(14), abordado: dd(12), respondeu: dd(10), reuniao: dd(8), proposta: dd(3) });
const fech = (v) => Object.assign({ status: 'fechado', stageAt: serverTimestamp(), 'funnelAt.fechado': serverTimestamp(), updatedAt: serverTimestamp() }, v === undefined ? {} : { valor: v });
const ops = {
  rFecharValorC: (a) => updateDoc(doc(a, 'leads', 'rc'), fech(4500)),
  rFecharValorP: (a) => updateDoc(doc(a, 'leads', 'rp'), fech(4500)),
  rFecharSemValor: (a) => updateDoc(doc(a, 'leads', 'rc'), fech()),
  rSoValor: (a) => updateDoc(doc(a, 'leads', 'rc'), { valor: 4500, updatedAt: serverTimestamp() }),
  rRefechar8: (a) => updateDoc(doc(a, 'leads', 'r8'), fech(5200.5)),
  rPerder8: (a) => updateDoc(doc(a, 'leads', 'r7'), { status: 'perdido', stageAt: serverTimestamp(), lostReason: 'Caro', 'funnelAt.perdido': serverTimestamp(), updatedAt: serverTimestamp() }),
  rDevolver: (a) => updateDoc(doc(a, 'leads', 'rd'), { owner: 'prospeccao', 'funnelAt.pronto': deleteField(), 'funnelAt.assumido': deleteField(), updatedAt: serverTimestamp() }),
  adminUpdPronto2: (a) => updateDoc(doc(a, 'leads', 'l2'), Object.assign(fullLead(), { valor: 4500.5, city: 'Bauru', channel: 'whatsapp', fitReason: 'Fabricante com catalogo desatualizado e sem site', 'funnelAt.pronto': new Date() })),
  adminAssumir: (a) => updateDoc(doc(a, 'leads', 'l2'), { owner: 'atendimento', 'funnelAt.assumido': new Date() }),
  adminUpdPronto: (a) => updateDoc(doc(a, 'leads', 'l1'), Object.assign(fullLead(), { valor: 4500.5, city: 'Bauru', channel: 'whatsapp', fitReason: 'Fabricante com catalogo desatualizado e sem site',
    funnelAt: { abordado: new Date(), respondeu: new Date(), reuniao: new Date(), proposta: new Date(), fechado: new Date(), perdido: new Date(), pronto: new Date(), assumido: new Date() } })),
  adminCreateProsp: (a) => addDoc(collection(a, 'leads'), { name: 'Sergio', company: 'Tavares', whatsapp: '43999887766', email: 'a@b.com', role: 'Socio', instagram: 'tav', niche: 'industria-moveis', city: 'X', state: 'PR',
    currentSite: 'https://t.com', siteStatus: 'site_fraco', siteScore: 3, siteReason: 'x', googleRating: 4.7, googleReviews: 120, cnpj: '12345678000199', companyYears: 18, phone: '4332221100',
    linkedin: 'https://l.com', companyLinkedin: 'https://l.com', companyEmail: 'a@b.com', cnpjEmail: 'a@b.com', cnpjPhone: '4332221101', legalName: 'T', googleMapsUrl: 'https://m.com',
    facebook: 'https://f.com', address: 'R', otherLinks: Array(10).fill('https://e.com'), channel: 'linkedin', fitReason: 'x', need: 'sistema', lostReason: 'x', owner: 'prospeccao', notes: '',
    origin: 'prospeccao', createdBy: 'admin', createdAt: serverTimestamp(), status: 'fechado', valor: 3200, funnelAt: { abordado: serverTimestamp(), respondeu: serverTimestamp(), reuniao: serverTimestamp(), proposta: serverTimestamp(), fechado: serverTimestamp() } }),
  adminCreateForm: (a) => addDoc(collection(a, 'leads'), { name: 'Sergio', company: 'Tavares', whatsapp: '43999887766', email: 'a@b.com', role: 'Socio', instagram: 'tav', niche: 'industria-moveis', city: 'X', state: 'PR',
    currentSite: 'https://t.com', siteStatus: 'site_fraco', siteScore: 3, siteReason: 'x', googleRating: 4.7, googleReviews: 120, cnpj: '12345678000199', companyYears: 18, phone: '4332221100',
    linkedin: 'https://l.com', companyLinkedin: 'https://l.com', companyEmail: 'a@b.com', cnpjEmail: 'a@b.com', cnpjPhone: '4332221101', legalName: 'T', googleMapsUrl: 'https://m.com',
    facebook: 'https://f.com', address: 'R', otherLinks: Array(10).fill('https://e.com'), channel: 'linkedin', fitReason: 'x', need: 'sistema', lostReason: 'x', owner: 'pedro', notes: '',
    origin: 'indicacao', createdBy: 'admin', createdAt: serverTimestamp(), status: 'fechado', valor: 3200, funnelAt: { abordado: serverTimestamp(), respondeu: serverTimestamp(), reuniao: serverTimestamp(), proposta: serverTimestamp(), fechado: serverTimestamp() } }),
  adminCreateFunnel: (a) => addDoc(collection(a, 'leads'), Object.assign(fullLead(), { origin: 'indicacao', createdBy: 'admin', createdAt: serverTimestamp(), stageAt: serverTimestamp(), status: 'fechado', valor: 3200, funnelAt: { abordado: serverTimestamp(), respondeu: serverTimestamp(), reuniao: serverTimestamp(), proposta: serverTimestamp(), fechado: serverTimestamp() } })),
  botUpdFunnel: (a, b) => updateDoc(doc(b, 'leads', 'l1'), Object.assign(fullLead(), { updatedAt: serverTimestamp(), funnelAt: { abordado: new Date(), respondeu: new Date(), reuniao: new Date() } })),
  botUpdDot: (a, b) => updateDoc(doc(b, 'leads', 'l1'), { status: 'respondeu', 'funnelAt.respondeu': serverTimestamp() }),
  adminCreateSmall: (a) => addDoc(collection(a, 'leads'), { origin: 'manual', createdBy: 'admin', createdAt: serverTimestamp(), stageAt: serverTimestamp(), status: 'novo', company: 'Sem Funil Ltda' }),
  botLeadFunnel: (a, b) => addDoc(collection(b, 'leads'), Object.assign(fullLead(), { origin: 'cronus', createdBy: 'cronus', createdAt: serverTimestamp(), status: 'novo', prospectState: 'pendente', funnelAt: { abordado: new Date(), respondeu: new Date(), reuniao: new Date() } })),
  adminUpdFunnel: (a) => updateDoc(doc(a, 'leads', 'l1'), Object.assign(fullLead(), { valor: 4500.5, funnelAt: { abordado: new Date(), respondeu: new Date(), reuniao: new Date(), proposta: new Date(), fechado: new Date(), perdido: new Date() } })),
  botUpdFull: (a, b) => updateDoc(doc(b, 'leads', 'l1'), Object.assign(fullLead(), { updatedAt: serverTimestamp() })),

  botUpdSmall: (a, b) => updateDoc(doc(b, 'leads', 'l1'), { previewId: 'abc', updatedAt: serverTimestamp() }),
  adminUpdSmall: (a) => updateDoc(doc(a, 'leads', 'l1'), { previewId: 'abc', updatedAt: serverTimestamp() }),

  botPvFull: (a, b) => addDoc(collection(b, 'previews'), fullPv('cronus')),
  botKitFull: (a, b) => setDoc(doc(b, 'leads', 'l1', 'kit', 'marca'), { logo: IMG, categories: Array(12).fill('c'), updatedAt: serverTimestamp(), updatedBy: 'cronus',
    products: P(Array.from({ length: 24 }, (_, i) => ({ name: 'P' + i, description: 'd', category: 'c', image: IMG }))) }),

  botLeadFull: (a, b) => addDoc(collection(b, 'leads'), Object.assign(fullLead(), { origin: 'cronus', createdBy: 'cronus', createdAt: serverTimestamp(), status: 'novo', prospectState: 'pendente' })),
  adminDenyOrigin: (a) => addDoc(collection(a, 'leads'), { origin: 'cronus', createdBy: 'admin', createdAt: serverTimestamp(), status: 'novo', company: 'X' }),
  adminUpdFull: (a) => updateDoc(doc(a, 'leads', 'l1'), fullLead()),

  pv0: (a) => addDoc(collection(a, 'previews'), prevN(0, { categories: [], services: [], texts: {} })),
  pv0full: (a) => addDoc(collection(a, 'previews'), prevN(0, { categories: Array(12).fill('c'), services: Array(8).fill('s'), texts: { headline: 'h', subheadline: 's', about: 'a', ctaPrimary: 'c', ctaSecondary: 'c', contactTitle: 't', contactText: 't', catalogTitle: 't', catalogText: 't', diferenciais: Array(6).fill('d'), benefits: Array(6).fill('b') } })),
  pv4: (a) => addDoc(collection(a, 'previews'), prevN(4, { categories: [], services: [], texts: {} })),
  pv8: (a) => addDoc(collection(a, 'previews'), prevN(8, { categories: [], services: [], texts: {} })),
  pv12: (a) => addDoc(collection(a, 'previews'), prevN(12, { categories: [], services: [], texts: {} })),
  pv16: (a) => addDoc(collection(a, 'previews'), prevN(16, { categories: [], services: [], texts: {} })),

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
  const env = await initializeTestEnvironment({ projectId: 'demo-cron', firestore: { rules: fs.readFileSync(process.env.RULES || path.join(__dirname, '..', 'firestore.rules'), 'utf8') } });
  await env.withSecurityRulesDisabled(async (c) => { const db = c.firestore();
    await setDoc(doc(db, 'admins', ADMIN), { name: 'P' }); await setDoc(doc(db, 'bots', BOT), { name: 'C' });
    await setDoc(doc(db, 'leads', 'rc'), realLead('cronus', six()));
    await setDoc(doc(db, 'leads', 'rp'), realLead('prospeccao', six()));
    await setDoc(doc(db, 'leads', 'r8'), realLead('cronus', Object.assign(six(), { fechado: dd(2), perdido: dd(30) }), { status: 'em_conversa', valor: 3000 }));
    await setDoc(doc(db, 'leads', 'r7'), realLead('prospeccao', Object.assign(six(), { fechado: dd(2) }), { status: 'em_conversa' }));
    await setDoc(doc(db, 'leads', 'rd'), realLead('prospeccao', { pronto: dd(2), assumido: dd(1) }, { status: 'novo' }));
    await setDoc(doc(db, 'leads', 'l2'), { origin: 'prospeccao', createdBy: 'admin', status: 'novo', company: 'Y', createdAt: new Date(), funnelAt: { abordado: new Date(), respondeu: new Date(), reuniao: new Date(), proposta: new Date(), fechado: new Date(), perdido: new Date() } });
    await setDoc(doc(db, 'leads', 'l1'), { origin: 'cronus', createdBy: 'cronus', status: 'novo', company: 'X', createdAt: new Date() }); });
  if (op === 'concat') {
    const t = await initializeTestEnvironment({ projectId: 'demo-concat', firestore: { rules: "rules_version = '2'; service cloud.firestore { match /databases/{database}/documents { match /c/{id} { allow create: if (request.resource.data.a + '|' + request.resource.data.b).matches('^[a-z0-9]*[|][a-z0-9]*$'); } } }" } });
    for (const [k, v] of Object.entries({ str: { a: 'x', b: 'y' }, int: { a: 'x', b: 1 }, bool: { a: true, b: 'y' }, nul: { a: null, b: 'y' } })) {
      try { await setDoc(doc(t.unauthenticatedContext().firestore(), 'c', k), v); console.log('CONCAT', k, 'ALLOWED'); } catch (e) { console.log('CONCAT', k, 'DENIED', String(e.message).replace(/\s+/g, ' ').slice(0, 160)); }
    }
    await t.cleanup(); process.exit(0);
  }
  try { await ops[op](env.authenticatedContext(ADMIN).firestore(), env.authenticatedContext(BOT).firestore(), env.unauthenticatedContext().firestore()); console.log(op, 'ALLOWED'); }
  catch (e) { console.log(op, 'DENIED', String(e.message).replace(/\s+/g, ' ').replace(/Unable to evaluate the expression as the maximum of 1000 expressions to evaluate has been reached\./g, 'MAX')); }
  await env.cleanup(); process.exit(0);
})();
