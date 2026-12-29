// Testes das regras do Firestore (documentos PDF no lead e frente Financeiro).
// Rodam só no emulador local, com o projeto fictício "demo-cron". Nunca tocam no banco real.

const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { assertSucceeds, assertFails } = require('./helpers');
const { doc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, collection, serverTimestamp, writeBatch } = require('firebase/firestore');

let env;
const OWNER = 'adminUid0000000000000001';
const FULL = 'adminUid0000000000000002';
const OPER = 'operUid00000000000000001';    // Operador, frente prospeccao
const FIN = 'finUid000000000000000001';     // Operador, frente financeiro
const ATEND = 'atenUid00000000000000001';   // Operador, frente atendimento
const BOT = 'botUid000000000000000001';
const STRANGER = 'strangerUid000000000001';

const lead = (extra) => Object.assign({
  origin: 'prospeccao', createdBy: 'admin', status: 'novo', owner: 'pedro',
  company: 'Metalúrgica Bauru', city: 'Bauru', state: 'SP', createdAt: new Date()
}, extra || {});

const meta = (uid, extra) => Object.assign({
  name: 'ORC-2027-001.pdf', tipo: 'orcamento', mime: 'application/pdf',
  size: 1200, chunks: 1, attachedBy: 'Cron Financeiro',
  createdAt: serverTimestamp(), createdBy: 'admin', uid: uid
}, extra || {});

const parte = (extra) => Object.assign({ i: 0, data: 'JVBERi0xLjQK' }, extra || {});

const histDoc = (uid) => ({
  type: 'documento', text: 'Orçamento ORC-2027-001.pdf anexado.',
  channel: '', from: '', to: '', createdAt: serverTimestamp(), createdBy: 'admin', uid: uid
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
    await setDoc(doc(db, 'admins', OPER), { name: 'Cron Prospecção', email: 'p@x.com', role: 'assistente', frente: 'prospeccao' });
    await setDoc(doc(db, 'admins', FIN), { name: 'Cron Financeiro', email: 'f@x.com', role: 'assistente', frente: 'financeiro' });
    await setDoc(doc(db, 'admins', ATEND), { name: 'Cron Atendimento', email: 'a@x.com', role: 'assistente', frente: 'atendimento' });
    await setDoc(doc(db, 'bots', BOT), { name: 'CronUS', email: 'cronus@x.com', role: 'bot' });
    await setDoc(doc(db, 'config', 'owner'), { uid: OWNER, createdAt: new Date() });
    await setDoc(doc(db, 'leads', 'pq'), lead());
    await setDoc(doc(db, 'leads', 'pq', 'documentos', 'docExistente00000001'), {
      name: 'contrato.pdf', tipo: 'contrato', mime: 'application/pdf', size: 800, chunks: 1,
      attachedBy: 'Pedro', createdAt: new Date(), createdBy: 'admin', uid: OWNER
    });
    await setDoc(doc(db, 'leads', 'pq', 'documentos', 'docExistente00000001', 'partes', '0'), { i: 0, data: 'JVBERi0xLjQK' });
    await setDoc(doc(db, 'leads', 'pq', 'interacoes', 'i1'), { type: 'nota', text: 'x', channel: '', from: '', to: '', createdAt: new Date(), createdBy: 'admin' });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();
const owner = () => as(OWNER);
const full = () => as(FULL);
const oper = () => as(OPER);
const fin = () => as(FIN);
const atend = () => as(ATEND);
const bot = () => as(BOT);
const stranger = () => as(STRANGER);
const pub = () => env.unauthenticatedContext().firestore();

describe('frente financeiro no cadastro de usuário', () => {
  it('Controle total libera Operador com frente financeiro; frente inventada continua recusada', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'admins', 'novoUid00000000000000011'), {
      name: 'Cron Financeiro', email: 'fin@x.com', role: 'assistente', frente: 'financeiro',
      createdAt: serverTimestamp(), createdBy: OWNER
    }));
    await assertFails(setDoc(doc(owner(), 'admins', 'novoUid00000000000000012'), {
      name: 'X', email: 'x@x.com', role: 'assistente', frente: 'vendas',
      createdAt: serverTimestamp(), createdBy: OWNER
    }));
  });
});

describe('leitura de leads e documentos', () => {
  it('qualquer admin do painel lê todos os leads e os documentos', async () => {
    await assertSucceeds(getDocs(collection(fin(), 'leads')));
    await assertSucceeds(getDoc(doc(fin(), 'leads', 'pq')));
    await assertSucceeds(getDocs(collection(oper(), 'leads', 'pq', 'documentos')));
    await assertSucceeds(getDoc(doc(atend(), 'leads', 'pq', 'documentos', 'docExistente00000001')));
    await assertSucceeds(getDoc(doc(fin(), 'leads', 'pq', 'documentos', 'docExistente00000001', 'partes', '0')));
    await assertSucceeds(getDoc(doc(full(), 'leads', 'pq', 'documentos', 'docExistente00000001')));
  });
  it('visitante, estranho e bot da API não leem documentos', async () => {
    await assertFails(getDoc(doc(pub(), 'leads', 'pq', 'documentos', 'docExistente00000001')));
    await assertFails(getDoc(doc(stranger(), 'leads', 'pq', 'documentos', 'docExistente00000001')));
    await assertFails(getDocs(collection(bot(), 'leads', 'pq', 'documentos')));
    await assertFails(getDoc(doc(bot(), 'leads', 'pq', 'documentos', 'docExistente00000001', 'partes', '0')));
  });
});

describe('Operador Financeiro: anexa, não edita o lead', () => {
  it('lê o lead e cria documento, parte e histórico documento em qualquer lead', async () => {
    const db = fin();
    const batch = writeBatch(db);
    const dref = doc(db, 'leads', 'pq', 'documentos', 'docNovoFinanceiro0001');
    batch.set(dref, meta(FIN));
    batch.set(doc(db, 'leads', 'pq', 'documentos', 'docNovoFinanceiro0001', 'partes', '0'), parte());
    batch.set(doc(collection(db, 'leads', 'pq', 'interacoes')), histDoc(FIN));
    await assertSucceeds(batch.commit());
  });
  it('não grava outro tipo de histórico além de documento', async () => {
    await assertFails(setDoc(doc(collection(fin(), 'leads', 'pq', 'interacoes')), {
      type: 'nota', text: 'x', channel: '', from: '', to: '', createdAt: serverTimestamp(), createdBy: 'admin', uid: FIN
    }));
    await assertFails(setDoc(doc(collection(fin(), 'leads', 'pq', 'interacoes')), {
      type: 'passagem', text: 'x', channel: '', from: 'pedro', to: 'atendimento', createdAt: serverTimestamp(), createdBy: 'admin', uid: FIN
    }));
  });
  it('não apaga documento, parte, interação nem lead', async () => {
    await assertFails(deleteDoc(doc(fin(), 'leads', 'pq', 'documentos', 'docExistente00000001', 'partes', '0')));
    await assertFails(deleteDoc(doc(fin(), 'leads', 'pq', 'documentos', 'docExistente00000001')));
    await assertFails(deleteDoc(doc(fin(), 'leads', 'pq', 'interacoes', 'i1')));
    await assertFails(deleteDoc(doc(fin(), 'leads', 'pq')));
  });
});

describe('outras frentes e Controle total', () => {
  it('Operador de outra frente continua editando lead e criando nota; também anexa documento', async () => {
    await assertSucceeds(updateDoc(doc(oper(), 'leads', 'pq'), { notes: 'ok', updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(collection(atend(), 'leads', 'pq', 'interacoes')), {
      type: 'nota', text: 'contato', channel: '', from: '', to: '', createdAt: serverTimestamp(), createdBy: 'admin', uid: ATEND
    }));
    await assertSucceeds(setDoc(doc(oper(), 'leads', 'pq', 'documentos', 'docOperador000000001'), meta(OPER, { attachedBy: 'Cron Prospecção' })));
    await assertSucceeds(setDoc(doc(oper(), 'leads', 'pq', 'documentos', 'docOperador000000001', 'partes', '0'), parte()));
  });
  it('Controle total anexa e apaga documento e partes', async () => {
    await assertSucceeds(setDoc(doc(full(), 'leads', 'pq', 'documentos', 'docFullAdmin00000001'), meta(FULL, { attachedBy: 'Fred', tipo: 'contrato', name: 'contrato-novo.pdf' })));
    await assertSucceeds(setDoc(doc(full(), 'leads', 'pq', 'documentos', 'docFullAdmin00000001', 'partes', '0'), parte()));
    await assertSucceeds(deleteDoc(doc(owner(), 'leads', 'pq', 'documentos', 'docExistente00000001', 'partes', '0')));
    await assertSucceeds(deleteDoc(doc(owner(), 'leads', 'pq', 'documentos', 'docExistente00000001')));
  });
  it('Operador de outra frente não apaga documento', async () => {
    await assertFails(deleteDoc(doc(oper(), 'leads', 'pq', 'documentos', 'docExistente00000001')));
    await assertFails(deleteDoc(doc(atend(), 'leads', 'pq', 'documentos', 'docExistente00000001', 'partes', '0')));
  });
});

describe('validação do documento', () => {
  it('recusa tipo, mime, tamanho, uid ou parte inválidos; ninguém edita', async () => {
    await assertFails(setDoc(doc(full(), 'leads', 'pq', 'documentos', 'docBadTipo0000000001'), meta(FULL, { tipo: 'nota' })));
    await assertFails(setDoc(doc(full(), 'leads', 'pq', 'documentos', 'docBadMime0000000001'), meta(FULL, { mime: 'image/png' })));
    await assertFails(setDoc(doc(full(), 'leads', 'pq', 'documentos', 'docBadSize0000000001'), meta(FULL, { size: 5242881 })));
    await assertFails(setDoc(doc(full(), 'leads', 'pq', 'documentos', 'docBadUid00000000001'), meta(OPER)));
    await assertSucceeds(setDoc(doc(full(), 'leads', 'pq', 'documentos', 'docOkParte0000000001'), meta(FULL)));
    await assertFails(setDoc(doc(full(), 'leads', 'pq', 'documentos', 'docOkParte0000000001', 'partes', '1'), parte({ i: 0 })));
    await assertFails(setDoc(doc(full(), 'leads', 'pq', 'documentos', 'docOkParte0000000001', 'partes', '0'), parte({ data: 'não-base64' })));
    await assertFails(updateDoc(doc(full(), 'leads', 'pq', 'documentos', 'docExistente00000001'), { name: 'outro.pdf' }));
    await assertFails(setDoc(doc(stranger(), 'leads', 'pq', 'documentos', 'docStranger000000001'), meta(STRANGER)));
  });
  it('histórico documento passa para Controle total; tipo desconhecido continua recusado', async () => {
    await assertSucceeds(setDoc(doc(collection(owner(), 'leads', 'pq', 'interacoes')), histDoc(OWNER)));
    await assertFails(setDoc(doc(collection(owner(), 'leads', 'pq', 'interacoes')), {
      type: 'spam', text: 'x', channel: '', from: '', to: '', createdAt: serverTimestamp(), createdBy: 'admin'
    }));
  });
});
