// Testes das regras do Firestore (clientes e badges).
// Rodam só no emulador local, com o projeto fictício "demo-cron". Nunca tocam no banco real.

const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { assertSucceeds, assertFails } = require('./helpers');
const { doc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, collection, serverTimestamp } = require('firebase/firestore');

let env;
const OWNER = 'adminUid0000000000000001';
const FULL = 'adminUid0000000000000002';
const GER = 'gerUid000000000000000001';
const FIN = 'finUid000000000000000001';
const OPER = 'operUid00000000000000001';
const ATEND = 'atenUid00000000000000001';
const BOT = 'botUid000000000000000001';
const STRANGER = 'strangerUid000000000001';
const LEAD = 'leadFechado000000001';

const cliente = (uid, extra) => Object.assign({
  leadId: LEAD,
  name: 'Rocha Arquitetura',
  logoUrl: 'https://www.google.com/s2/favicons?domain=rochaarq.com.br&sz=256',
  logoPending: true,
  contactName: 'Camila Rocha',
  whatsapp: '14991112233',
  email: 'camila@rochaarq.com.br',
  siteUrl: 'https://rochaarq.com.br',
  taxId: '12345678000199',
  notes: '',
  leadLeftClosed: false,
  createdAt: serverTimestamp(),
  createdBy: uid,
  updatedAt: serverTimestamp(),
  updatedBy: uid
}, extra || {});

const badge = (uid, extra) => Object.assign({
  name: 'GitHub',
  color: '#1a1a1a',
  url: 'https://github.com/exemplo/rocha',
  icon: 'github',
  imageUrl: '',
  order: 0,
  createdAt: serverTimestamp(),
  createdBy: uid,
  updatedAt: serverTimestamp(),
  updatedBy: uid
}, extra || {});

const histLead = (uid, type) => ({
  type: type, text: 'Cliente cadastrado.', channel: '', from: '', to: '',
  createdAt: serverTimestamp(), createdBy: 'admin', uid: uid
});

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
    await setDoc(doc(db, 'admins', FULL), { name: 'Fred', email: 'fred@x.com', role: 'admin' });
    await setDoc(doc(db, 'admins', GER), { name: 'Cron Gerente', email: 'g@x.com', role: 'assistente', frente: 'gerente' });
    await setDoc(doc(db, 'admins', FIN), { name: 'Cron Financeiro', email: 'f@x.com', role: 'assistente', frente: 'financeiro' });
    await setDoc(doc(db, 'admins', OPER), { name: 'Cron Prospecção', email: 'p@x.com', role: 'assistente', frente: 'prospeccao' });
    await setDoc(doc(db, 'admins', ATEND), { name: 'Cron Atendimento', email: 'a@x.com', role: 'assistente', frente: 'atendimento' });
    await setDoc(doc(db, 'bots', BOT), { name: 'CronUS', email: 'cronus@x.com', role: 'bot' });
    await setDoc(doc(db, 'config', 'owner'), { uid: OWNER, createdAt: new Date() });
    await setDoc(doc(db, 'clientes', LEAD), {
      leadId: LEAD, name: 'Rocha Arquitetura', logoUrl: '', logoPending: true,
      contactName: 'Camila Rocha', whatsapp: '14991112233', email: '', siteUrl: '',
      taxId: '', notes: '', leadLeftClosed: false,
      createdAt: new Date(), createdBy: OWNER, updatedAt: new Date(), updatedBy: OWNER
    });
    await setDoc(doc(db, 'clientes', LEAD, 'badges', 'b1'), {
      name: 'GitHub', color: '#1a1a1a', url: 'https://github.com/exemplo/rocha',
      icon: 'github', imageUrl: '', order: 0,
      createdAt: new Date(), createdBy: OWNER, updatedAt: new Date(), updatedBy: OWNER
    });
    await setDoc(doc(db, 'leads', LEAD), {
      origin: 'site', status: 'fechado', name: 'Camila Rocha', company: 'Rocha Arquitetura',
      whatsapp: '14991112233', email: '', need: 'institucional', message: '', source: 'hero-primary',
      sourceLabel: 'Quero meu site', project: '', notes: '', consent: true,
      consentText: 'Concordo com o uso dos dados conforme a política.',
      consentAt: new Date(), createdAt: new Date(), page: '', referrer: '', utm: {}
    });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();
const owner = () => as(OWNER);
const full = () => as(FULL);
const ger = () => as(GER);
const fin = () => as(FIN);
const oper = () => as(OPER);
const atend = () => as(ATEND);
const bot = () => as(BOT);
const stranger = () => as(STRANGER);
const pub = () => env.unauthenticatedContext().firestore();

describe('leitura de clientes', () => {
  it('Controle total, Gerente e Financeiro leem; Prospecção, Atendimento, bot e visitante não', async () => {
    await assertSucceeds(getDoc(doc(owner(), 'clientes', LEAD)));
    await assertSucceeds(getDocs(collection(full(), 'clientes')));
    await assertSucceeds(getDoc(doc(ger(), 'clientes', LEAD)));
    await assertSucceeds(getDocs(collection(fin(), 'clientes')));
    await assertSucceeds(getDoc(doc(fin(), 'clientes', LEAD, 'badges', 'b1')));
    await assertFails(getDoc(doc(oper(), 'clientes', LEAD)));
    await assertFails(getDocs(collection(atend(), 'clientes')));
    await assertFails(getDoc(doc(bot(), 'clientes', LEAD)));
    await assertFails(getDoc(doc(stranger(), 'clientes', LEAD)));
    await assertFails(getDoc(doc(pub(), 'clientes', LEAD)));
  });
});

describe('gravação de clientes', () => {
  it('Controle total e Gerente criam e editam; Financeiro e outras frentes não', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'clientes', 'leadNovo000000000001'), cliente(OWNER, { leadId: 'leadNovo000000000001' })));
    await assertSucceeds(setDoc(doc(ger(), 'clientes', 'leadNovo000000000002'), cliente(GER, { leadId: 'leadNovo000000000002', taxId: '39053344705' })));
    await assertSucceeds(updateDoc(doc(full(), 'clientes', LEAD), {
      notes: 'Prefere contato à tarde.', logoPending: false,
      logoUrl: 'https://rochaarq.com.br/logo.png',
      updatedAt: serverTimestamp(), updatedBy: FULL
    }));
    await assertFails(setDoc(doc(fin(), 'clientes', 'leadNovo000000000003'), cliente(FIN, { leadId: 'leadNovo000000000003' })));
    await assertFails(updateDoc(doc(fin(), 'clientes', LEAD), {
      notes: 'x', updatedAt: serverTimestamp(), updatedBy: FIN
    }));
    await assertFails(setDoc(doc(oper(), 'clientes', 'leadNovo000000000004'), cliente(OPER, { leadId: 'leadNovo000000000004' })));
    await assertFails(setDoc(doc(bot(), 'clientes', 'leadNovo000000000005'), cliente(BOT, { leadId: 'leadNovo000000000005' })));
  });

  it('só Controle total apaga o cliente; id precisa ser o leadId', async () => {
    await assertFails(deleteDoc(doc(ger(), 'clientes', LEAD)));
    await assertFails(setDoc(doc(owner(), 'clientes', 'outroId0000000000001'), cliente(OWNER)));
    await assertSucceeds(deleteDoc(doc(owner(), 'clientes', LEAD, 'badges', 'b1')));
    await assertSucceeds(deleteDoc(doc(full(), 'clientes', LEAD)));
  });

  it('recusa campo extra, logo http, CNPJ curto e troca de leadId', async () => {
    await assertFails(setDoc(doc(owner(), 'clientes', 'leadRuim000000000001'), cliente(OWNER, { leadId: 'leadRuim000000000001', instagram: 'rocha' })));
    await assertFails(setDoc(doc(owner(), 'clientes', 'leadRuim000000000002'), cliente(OWNER, { leadId: 'leadRuim000000000002', logoUrl: 'http://exemplo.com/logo.png' })));
    await assertFails(setDoc(doc(owner(), 'clientes', 'leadRuim000000000003'), cliente(OWNER, { leadId: 'leadRuim000000000003', taxId: '123' })));
    await assertFails(updateDoc(doc(owner(), 'clientes', LEAD), {
      leadId: 'outroLead00000000001', updatedAt: serverTimestamp(), updatedBy: OWNER
    }));
  });
});

describe('badges do cliente', () => {
  it('quem edita cria, reordena e apaga; Financeiro só lê', async () => {
    await assertSucceeds(setDoc(doc(ger(), 'clientes', LEAD, 'badges', 'b2'), badge(GER, { name: 'Firebase', icon: 'firebase', color: '#b45309' })));
    await assertSucceeds(updateDoc(doc(owner(), 'clientes', LEAD, 'badges', 'b1'), {
      order: 2, updatedAt: serverTimestamp(), updatedBy: OWNER
    }));
    await assertFails(setDoc(doc(fin(), 'clientes', LEAD, 'badges', 'b3'), badge(FIN)));
    await assertFails(deleteDoc(doc(fin(), 'clientes', LEAD, 'badges', 'b1')));
    await assertSucceeds(deleteDoc(doc(ger(), 'clientes', LEAD, 'badges', 'b1')));
  });

  it('recusa URL http, cor inválida e ícone fora da lista', async () => {
    await assertFails(setDoc(doc(owner(), 'clientes', LEAD, 'badges', 'bad1'), badge(OWNER, { url: 'http://github.com' })));
    await assertFails(setDoc(doc(owner(), 'clientes', LEAD, 'badges', 'bad2'), badge(OWNER, { color: 'azul' })));
    await assertFails(setDoc(doc(owner(), 'clientes', LEAD, 'badges', 'bad3'), badge(OWNER, { icon: 'slack' })));
  });
});

describe('histórico do lead com tipo cliente', () => {
  it('Controle total e Gerente gravam tipo cliente; Financeiro continua só com documento', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'leads', LEAD, 'interacoes', 'ic1'), histLead(OWNER, 'cliente')));
    await assertSucceeds(setDoc(doc(ger(), 'leads', LEAD, 'interacoes', 'ic2'), histLead(GER, 'cliente')));
    await assertFails(setDoc(doc(fin(), 'leads', LEAD, 'interacoes', 'ic3'), histLead(FIN, 'cliente')));
    await assertFails(setDoc(doc(bot(), 'leads', LEAD, 'interacoes', 'ic4'), {
      type: 'cliente', text: 'x', channel: '', from: '', to: '', createdAt: serverTimestamp(), createdBy: 'cronus', uid: BOT
    }));
  });
});
