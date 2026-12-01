// Testes das regras do Firestore (fase 5: CronOS, metas do mês, configuração da aba Metas,
// funil por lead, valor do projeto e canal LinkedIn).
// Rodam só no emulador local, com o projeto fictício "demo-cron". Nunca tocam no banco real.

const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { assertSucceeds, assertFails } = require('./helpers');
const { doc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, addDoc, collection, serverTimestamp } = require('firebase/firestore');

let env;
const OWNER = 'adminUid0000000000000001';
const OTHER = 'adminUid0000000000000002';
const BOT = 'botUid000000000000000001';
const STRANGER = 'strangerUid000000000001';

const meta = (uid, extra) => Object.assign({ vendas: 3, updatedAt: serverTimestamp(), updatedBy: uid }, extra || {});
const config = (uid, extra) => Object.assign({
  taxasIniciais: { resposta: 0.15, reuniao: 0.35, proposta: 0.6, venda: 0.3 },
  minHistorico: { abordagens: 100, propostas: 5 },
  feriados: ['2026-12-25', '2027-01-01'],
  updatedAt: serverTimestamp(), updatedBy: uid
}, extra || {});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-cron',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', '..', 'firestore.rules'), 'utf8') }
  });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins', OWNER), { name: 'Pedro', email: 'pedro@x.com', role: 'admin' });
    await setDoc(doc(db, 'admins', OTHER), { name: 'Fred', email: 'fred@x.com', role: 'admin' });
    await setDoc(doc(db, 'bots', BOT), { name: 'CronUS', email: 'cronus@x.com', role: 'bot' });
    await setDoc(doc(db, 'config', 'owner'), { uid: OWNER, createdAt: new Date() });
    await setDoc(doc(db, 'metas', '2026-11'), { vendas: 2, updatedAt: new Date(), updatedBy: OWNER });
    await setDoc(doc(db, 'leads', 'pc'), { origin: 'cronus', createdBy: 'cronus', status: 'abordado', prospectState: 'aprovado', company: 'Prospecção Ltda', createdAt: new Date(),
      funnelAt: { abordado: new Date() } });
    await setDoc(doc(db, 'leads', 'man1'), { origin: 'manual', createdBy: 'admin', company: 'Manual Ltda', status: 'novo', createdAt: new Date() });
  });
});

const owner = () => env.authenticatedContext(OWNER).firestore();
const other = () => env.authenticatedContext(OTHER).firestore();
const bot = () => env.authenticatedContext(BOT).firestore();
const stranger = () => env.authenticatedContext(STRANGER).firestore();
const pub = () => env.unauthenticatedContext().firestore();

describe('metas do mês', () => {
  it('o dono cria e atualiza a meta', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'metas', '2026-12'), meta(OWNER, { valor: 15000, nota: 'Dezembro curto' })));
    await assertSucceeds(updateDoc(doc(owner(), 'metas', '2026-12'), { vendas: 4, updatedAt: serverTimestamp(), updatedBy: OWNER }));
  });
  it('outro admin, bot, conta qualquer e visitante não gravam; admin e bot leem; visitante não lê', async () => {
    await assertFails(setDoc(doc(other(), 'metas', '2026-12'), meta(OTHER)));
    await assertFails(setDoc(doc(bot(), 'metas', '2026-12'), meta(BOT)));
    await assertFails(setDoc(doc(stranger(), 'metas', '2026-12'), meta(STRANGER)));
    await assertFails(setDoc(doc(pub(), 'metas', '2026-12'), { vendas: 3 }));
    await assertSucceeds(getDoc(doc(other(), 'metas', '2026-11')));
    await assertSucceeds(getDocs(collection(bot(), 'metas')));
    await assertFails(getDoc(doc(pub(), 'metas', '2026-11')));
    await assertFails(getDoc(doc(stranger(), 'metas', '2026-11')));
  });
  it('ninguém apaga, nem o dono', async () => {
    await assertFails(deleteDoc(doc(owner(), 'metas', '2026-11')));
    await assertFails(deleteDoc(doc(other(), 'metas', '2026-11')));
  });
  it('recusa id, número, campo, autor e data inválidos', async () => {
    await assertFails(setDoc(doc(owner(), 'metas', '2026-13'), meta(OWNER)));
    await assertFails(setDoc(doc(owner(), 'metas', 'dez'), meta(OWNER)));
    await assertFails(setDoc(doc(owner(), 'metas', '2026-12'), meta(OWNER, { vendas: 0 })));
    await assertFails(setDoc(doc(owner(), 'metas', '2026-12'), meta(OWNER, { vendas: 51 })));
    await assertFails(setDoc(doc(owner(), 'metas', '2026-12'), meta(OWNER, { vendas: 2.5 })));
    await assertFails(setDoc(doc(owner(), 'metas', '2026-12'), meta(OWNER, { extra: 1 })));
    await assertFails(setDoc(doc(owner(), 'metas', '2026-12'), meta(OTHER)));
    await assertFails(setDoc(doc(owner(), 'metas', '2026-12'), meta(OWNER, { updatedAt: new Date(2020, 0, 1) })));
    await assertFails(setDoc(doc(owner(), 'metas', '2026-12'), meta(OWNER, { valor: -1 })));
    await assertFails(setDoc(doc(owner(), 'metas', '2026-12'), meta(OWNER, { valor: 10000001 })));
    await assertFails(setDoc(doc(owner(), 'metas', '2026-12'), meta(OWNER, { nota: 'x'.repeat(301) })));
  });
  it('sem config/owner, ninguém grava meta', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await deleteDoc(doc(ctx.firestore(), 'config', 'owner')); });
    await assertFails(setDoc(doc(owner(), 'metas', '2026-12'), meta(OWNER)));
    await assertFails(setDoc(doc(other(), 'metas', '2026-12'), meta(OTHER)));
  });
});

describe('configuração da aba Metas (cronos/config)', () => {
  it('só o dono grava; admin e bot leem; ninguém apaga', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'cronos', 'config'), config(OWNER)));
    await assertSucceeds(updateDoc(doc(owner(), 'cronos', 'config'), { feriados: [], updatedAt: serverTimestamp(), updatedBy: OWNER }));
    await assertFails(setDoc(doc(other(), 'cronos', 'config'), config(OTHER)));
    await assertFails(setDoc(doc(bot(), 'cronos', 'config'), config(BOT)));
    await assertSucceeds(getDoc(doc(other(), 'cronos', 'config')));
    await assertSucceeds(getDoc(doc(bot(), 'cronos', 'config')));
    await assertFails(getDoc(doc(pub(), 'cronos', 'config')));
    await assertFails(deleteDoc(doc(owner(), 'cronos', 'config')));
  });
  it('só o documento config, e com valores dentro dos limites', async () => {
    await assertFails(setDoc(doc(owner(), 'cronos', 'outro'), config(OWNER)));
    await assertFails(setDoc(doc(owner(), 'cronos', 'config'), config(OWNER, { taxasIniciais: { resposta: 0, reuniao: 0.35, proposta: 0.6, venda: 0.3 } })));
    await assertFails(setDoc(doc(owner(), 'cronos', 'config'), config(OWNER, { taxasIniciais: { resposta: 1.2, reuniao: 0.35, proposta: 0.6, venda: 0.3 } })));
    await assertFails(setDoc(doc(owner(), 'cronos', 'config'), config(OWNER, { taxasIniciais: { resposta: 0.15, reuniao: 0.35, proposta: 0.6 } })));
    await assertFails(setDoc(doc(owner(), 'cronos', 'config'), config(OWNER, { minHistorico: { abordagens: -1, propostas: 5 } })));
    await assertFails(setDoc(doc(owner(), 'cronos', 'config'), config(OWNER, { feriados: ['25/12/2026'] })));
    await assertFails(setDoc(doc(owner(), 'cronos', 'config'), config(OWNER, { feriados: ['2026-12-25', '2026-13-01'] })));
    await assertFails(setDoc(doc(owner(), 'cronos', 'config'), config(OWNER, { feriados: Array.from({ length: 31 }, () => '2026-12-25') })));
    await assertFails(setDoc(doc(owner(), 'cronos', 'config'), config(OWNER, { extra: true })));
    await assertFails(setDoc(doc(owner(), 'cronos', 'config'), config(OTHER)));
  });
  it('sem config/owner, ninguém grava', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await deleteDoc(doc(ctx.firestore(), 'config', 'owner')); });
    await assertFails(setDoc(doc(owner(), 'cronos', 'config'), config(OWNER)));
  });
});

describe('funil e valor no lead (admin)', () => {
  it('admin grava funnelAt completo e valor', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'leads', 'man1'), {
      'funnelAt.abordado': serverTimestamp(), 'funnelAt.respondeu': serverTimestamp(), 'funnelAt.reuniao': serverTimestamp(),
      'funnelAt.proposta': serverTimestamp(), 'funnelAt.fechado': serverTimestamp(), 'funnelAt.perdido': serverTimestamp(),
      status: 'fechado', valor: 4500 }));
    await assertSucceeds(updateDoc(doc(other(), 'leads', 'man1'), { valor: 0 }));
    await assertSucceeds(updateDoc(doc(other(), 'leads', 'man1'), { valor: 1234.56 }));
  });
  it('valor negativo, acima do limite ou texto, recusado', async () => {
    await assertFails(updateDoc(doc(owner(), 'leads', 'man1'), { valor: -10 }));
    await assertFails(updateDoc(doc(owner(), 'leads', 'man1'), { valor: 10000001 }));
    await assertFails(updateDoc(doc(owner(), 'leads', 'man1'), { valor: '4500' }));
  });
  it('funnelAt com chave desconhecida ou valor que não é data, recusado', async () => {
    await assertFails(updateDoc(doc(owner(), 'leads', 'man1'), { 'funnelAt.ganho': serverTimestamp() }));
    await assertFails(updateDoc(doc(owner(), 'leads', 'man1'), { 'funnelAt.respondeu': 'ontem' }));
    await assertFails(updateDoc(doc(owner(), 'leads', 'man1'), { 'funnelAt.respondeu': 123 }));
    await assertFails(updateDoc(doc(owner(), 'leads', 'man1'), { funnelAt: 'sim' }));
  });
  it('cadastro manual já com funil e valor', async () => {
    await assertSucceeds(addDoc(collection(owner(), 'leads'), {
      origin: 'indicacao', createdBy: 'admin', createdAt: serverTimestamp(), stageAt: serverTimestamp(), status: 'fechado',
      company: 'Indicada Ltda', funnelAt: { abordado: serverTimestamp(), respondeu: serverTimestamp(), reuniao: serverTimestamp(), proposta: serverTimestamp(), fechado: serverTimestamp() }, valor: 3200 }));
  });
  it('no cadastro, o funil só aceita a hora da gravação e só as seis chaves', async () => {
    const base = { origin: 'manual', createdBy: 'admin', createdAt: serverTimestamp(), status: 'respondeu', company: 'Datada Ltda' };
    await assertFails(addDoc(collection(owner(), 'leads'), Object.assign({}, base, { funnelAt: { respondeu: new Date(2026, 0, 1) } })));
    await assertFails(addDoc(collection(owner(), 'leads'), Object.assign({}, base, { funnelAt: { respondeu: 'hoje' } })));
    await assertFails(addDoc(collection(owner(), 'leads'), Object.assign({}, base, { funnelAt: { ganho: serverTimestamp() } })));
    await assertFails(addDoc(collection(owner(), 'leads'), Object.assign({}, base, { valor: -1 })));
  });
  it('cadastro manual com todos os campos do formulário, já fechado, com funil e valor (orçamento)', async () => {
    await assertSucceeds(addDoc(collection(owner(), 'leads'), {
      name: 'Sergio', company: 'Tavares', whatsapp: '43999887766', email: 'a@b.com', role: 'Socio', instagram: 'tav', niche: 'industria-moveis', city: 'X', state: 'PR',
      currentSite: 'https://t.com', siteStatus: 'site_fraco', siteScore: 3, siteReason: 'x', googleRating: 4.7, googleReviews: 120, cnpj: '12345678000199', companyYears: 18, phone: '4332221100',
      linkedin: 'https://l.com', companyLinkedin: 'https://l.com', companyEmail: 'a@b.com', cnpjEmail: 'a@b.com', cnpjPhone: '4332221101', legalName: 'T', googleMapsUrl: 'https://m.com',
      facebook: 'https://f.com', address: 'R', otherLinks: Array(10).fill('https://e.com'), channel: 'linkedin', fitReason: 'x', need: 'sistema', lostReason: 'x', owner: 'pedro', notes: '',
      origin: 'indicacao', createdBy: 'admin', createdAt: serverTimestamp(), stageAt: serverTimestamp(), status: 'fechado', valor: 3200,
      funnelAt: { abordado: serverTimestamp(), respondeu: serverTimestamp(), reuniao: serverTimestamp(), proposta: serverTimestamp(), fechado: serverTimestamp() } }));
  });
});

describe('funil no lead (CronUS)', () => {
  it('bot acrescenta abordado, respondeu e reuniao no lead dele', async () => {
    await assertSucceeds(updateDoc(doc(bot(), 'leads', 'pc'), { status: 'respondeu', 'funnelAt.respondeu': serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(bot(), 'leads', 'pc'), { status: 'reuniao', 'funnelAt.reuniao': serverTimestamp() }));
    await assertSucceeds(addDoc(collection(bot(), 'leads'), {
      origin: 'cronus', createdBy: 'cronus', createdAt: serverTimestamp(), status: 'abordado', prospectState: 'pendente',
      company: 'Nova Ltda', funnelAt: { abordado: new Date() } }));
  });
  it('bot não grava proposta, fechado, perdido nem valor', async () => {
    await assertFails(updateDoc(doc(bot(), 'leads', 'pc'), { 'funnelAt.proposta': serverTimestamp() }));
    await assertFails(updateDoc(doc(bot(), 'leads', 'pc'), { 'funnelAt.fechado': serverTimestamp() }));
    await assertFails(updateDoc(doc(bot(), 'leads', 'pc'), { 'funnelAt.perdido': serverTimestamp() }));
    await assertFails(updateDoc(doc(bot(), 'leads', 'pc'), { valor: 1000 }));
    await assertFails(updateDoc(doc(bot(), 'leads', 'pc'), { funnelAt: { abordado: new Date(), proposta: new Date() } }));
  });
  it('bot não cria lead com funnelAt.proposta nem com valor', async () => {
    await assertFails(addDoc(collection(bot(), 'leads'), {
      origin: 'cronus', createdBy: 'cronus', createdAt: serverTimestamp(), status: 'novo', prospectState: 'pendente',
      company: 'Nova Ltda', funnelAt: { proposta: new Date() } }));
    await assertFails(addDoc(collection(bot(), 'leads'), {
      origin: 'cronus', createdBy: 'cronus', createdAt: serverTimestamp(), status: 'novo', prospectState: 'pendente',
      company: 'Nova Ltda', valor: 100 }));
    await assertFails(addDoc(collection(bot(), 'leads'), {
      origin: 'cronus', createdBy: 'cronus', createdAt: serverTimestamp(), status: 'abordado', prospectState: 'pendente',
      company: 'Nova Ltda', funnelAt: { abordado: 'ontem' } }));
    await assertFails(updateDoc(doc(bot(), 'leads', 'pc'), { 'funnelAt.respondeu': 'ontem' }));
  });
  it('bot não mexe no funil de lead que não é dele', async () => {
    await assertFails(updateDoc(doc(bot(), 'leads', 'man1'), { 'funnelAt.abordado': serverTimestamp() }));
  });
});

describe('canal LinkedIn', () => {
  it('aceito em channel, draft.channel, drafts e interação', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'leads', 'man1'), { channel: 'linkedin' }));
    await assertSucceeds(updateDoc(doc(owner(), 'leads', 'man1'), { draft: { channel: 'linkedin', text: 'Oi' } }));
    await assertSucceeds(updateDoc(doc(bot(), 'leads', 'pc'), { channel: 'linkedin', 'drafts.linkedin': 'Oi', draft: { channel: 'linkedin', text: 'Oi' } }));
    await assertSucceeds(addDoc(collection(owner(), 'leads', 'man1', 'interacoes'), {
      type: 'mensagem_enviada', text: 'Oi', channel: 'linkedin', from: '', to: '', createdAt: serverTimestamp(), createdBy: 'admin' }));
  });
  it('canal desconhecido continua recusado', async () => {
    await assertFails(updateDoc(doc(owner(), 'leads', 'man1'), { channel: 'tiktok' }));
    await assertFails(updateDoc(doc(owner(), 'leads', 'man1'), { draft: { channel: 'tiktok', text: 'Oi' } }));
  });
});

describe('compatibilidade com o JS atual (main)', () => {
  it('lead sem funnelAt e sem valor continua passando', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'leads', 'man1'), { status: 'abordado', stageAt: serverTimestamp() }));
    await assertSucceeds(addDoc(collection(owner(), 'leads'), {
      origin: 'manual', createdBy: 'admin', createdAt: serverTimestamp(), stageAt: serverTimestamp(), status: 'novo', company: 'Sem Funil Ltda' }));
    await assertSucceeds(addDoc(collection(pub(), 'leads'), {
      name: 'Maria', whatsapp: '14999990000', email: '', company: '', need: '', message: '',
      source: 'hero-primary', sourceLabel: 'Quero', project: '', consent: true, consentText: 'Concordo',
      consentAt: serverTimestamp(), createdAt: serverTimestamp(), status: 'novo', notes: '', page: '', referrer: '', utm: {}
    }));
  });
});
