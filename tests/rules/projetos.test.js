// Testes das regras do Firestore (kanban de projetos de desenvolvimento).
// Rodam só no emulador local, com o projeto fictício "demo-cron". Nunca tocam no banco real.

const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { assertSucceeds, assertFails } = require('./helpers');
const { doc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, collection, serverTimestamp } = require('firebase/firestore');

let env;
const OWNER = 'adminUid0000000000000001';
const FULL = 'adminUid0000000000000002';
const GER = 'gerUid000000000000000001';     // Operador, frente gerente
const FIN = 'finUid000000000000000001';     // Operador, frente financeiro
const OPER = 'operUid00000000000000001';    // Operador, frente prospeccao
const ATEND = 'atenUid00000000000000001';   // Operador, frente atendimento
const BOT = 'botUid000000000000000001';
const STRANGER = 'strangerUid000000000001';

const projeto = (uid, extra) => Object.assign({
  leadId: 'leadFechado000000001',
  clientName: 'Rocha Arquitetura',
  name: 'Site Rocha Arquitetura',
  type: 'institucional',
  stage: 'aguardando',
  startedAt: new Date(),
  dueAt: null,
  launchedAt: null,
  siteUrl: '',
  filesUrl: '',
  stageAt: new Date(),
  createdAt: serverTimestamp(),
  createdBy: uid,
  updatedAt: serverTimestamp(),
  updatedBy: uid
}, extra || {});

const nota = (uid) => ({
  text: 'Cliente pediu o brandkit.', author: 'Pedro',
  createdAt: serverTimestamp(), createdBy: uid
});
const hist = (uid) => ({
  from: 'aguardando', to: 'brandkit', author: 'Pedro',
  createdAt: serverTimestamp(), createdBy: uid
});
const extraItem = (uid, extra) => Object.assign({
  text: 'Nova página de contato', status: 'orcamento', author: 'Pedro',
  createdAt: serverTimestamp(), createdBy: uid, updatedAt: serverTimestamp()
}, extra || {});
const tarefa = (uid, extra) => Object.assign({
  title: 'Confirmar contrato assinado', description: '', notes: '',
  dueAt: null, done: false, stage: 'aguardando', archived: false,
  createdAt: serverTimestamp(), createdBy: uid, updatedAt: serverTimestamp(), updatedBy: uid
}, extra || {});
const histLead = (uid, type) => ({
  type: type, text: 'Projeto criado.', channel: '', from: '', to: 'aguardando',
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
    await setDoc(doc(db, 'leads', 'leadFechado000000001'), {
      origin: 'site', status: 'fechado', name: 'Camila Rocha', company: 'Rocha Arquitetura',
      whatsapp: '14991112233', email: '', need: 'institucional', message: '', source: 'hero-primary',
      sourceLabel: 'Quero meu site', project: '', notes: '', consent: true,
      consentText: 'Concordo com o uso dos dados conforme a política.',
      consentAt: new Date(), createdAt: new Date(), page: '', referrer: '', utm: {}
    });
    await setDoc(doc(db, 'projetos', 'projExistente0000001'), {
      leadId: 'leadFechado000000001', clientName: 'Rocha Arquitetura', name: 'Site Rocha',
      type: 'institucional', stage: 'brandkit', startedAt: new Date(), dueAt: null, launchedAt: null,
      siteUrl: '', filesUrl: '', stageAt: new Date(),
      createdAt: new Date(), createdBy: OWNER, updatedAt: new Date(), updatedBy: OWNER
    });
    await setDoc(doc(db, 'projetos', 'projExistente0000001', 'tarefas', 't1'), {
      title: 'Pedir o brandkit ao cliente', description: '', notes: '',
      dueAt: null, done: false, stage: 'brandkit', archived: false,
      createdAt: new Date(), createdBy: OWNER, updatedAt: new Date(), updatedBy: OWNER
    });
    await setDoc(doc(db, 'projetos', 'projExistente0000001', 'notas', 'n1'), {
      text: 'Nota inicial', author: 'Pedro', createdAt: new Date(), createdBy: OWNER
    });
    await setDoc(doc(db, 'projetos', 'projExistente0000001', 'historico', 'h1'), {
      from: '', to: 'aguardando', author: 'Pedro', createdAt: new Date(), createdBy: OWNER
    });
    await setDoc(doc(db, 'projetos', 'projExistente0000001', 'extras', 'e1'), {
      text: 'Página extra', status: 'orcamento', author: 'Pedro',
      createdAt: new Date(), createdBy: OWNER, updatedAt: new Date()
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

describe('leitura de projetos', () => {
  it('Controle total, Gerente e Financeiro leem; Prospecção, Atendimento, bot e visitante não', async () => {
    await assertSucceeds(getDoc(doc(owner(), 'projetos', 'projExistente0000001')));
    await assertSucceeds(getDocs(collection(full(), 'projetos')));
    await assertSucceeds(getDoc(doc(ger(), 'projetos', 'projExistente0000001')));
    await assertSucceeds(getDocs(collection(fin(), 'projetos')));
    await assertSucceeds(getDoc(doc(fin(), 'projetos', 'projExistente0000001', 'notas', 'n1')));
    await assertFails(getDoc(doc(oper(), 'projetos', 'projExistente0000001')));
    await assertFails(getDocs(collection(atend(), 'projetos')));
    await assertFails(getDoc(doc(bot(), 'projetos', 'projExistente0000001')));
    await assertFails(getDoc(doc(stranger(), 'projetos', 'projExistente0000001')));
    await assertFails(getDoc(doc(pub(), 'projetos', 'projExistente0000001')));
  });
});

describe('gravação de projetos', () => {
  it('Controle total e Gerente criam e editam; Financeiro e outras frentes não', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'projetos', 'projNovo000000000001'), projeto(OWNER)));
    await assertSucceeds(setDoc(doc(ger(), 'projetos', 'projNovo000000000002'), projeto(GER, { type: 'sistema', stage: 'sistema' })));
    await assertSucceeds(updateDoc(doc(full(), 'projetos', 'projExistente0000001'), {
      stage: 'wireframe', stageAt: new Date(), updatedAt: serverTimestamp(), updatedBy: FULL
    }));
    await assertFails(setDoc(doc(fin(), 'projetos', 'projNovo000000000003'), projeto(FIN)));
    await assertFails(updateDoc(doc(fin(), 'projetos', 'projExistente0000001'), {
      stage: 'layout', stageAt: new Date(), updatedAt: serverTimestamp(), updatedBy: FIN
    }));
    await assertFails(setDoc(doc(oper(), 'projetos', 'projNovo000000000004'), projeto(OPER)));
    await assertFails(setDoc(doc(bot(), 'projetos', 'projNovo000000000005'), projeto(BOT)));
  });

  it('só Controle total apaga o projeto e as subcoleções', async () => {
    await assertFails(deleteDoc(doc(ger(), 'projetos', 'projExistente0000001')));
    await assertFails(deleteDoc(doc(fin(), 'projetos', 'projExistente0000001')));
    await assertFails(deleteDoc(doc(oper(), 'projetos', 'projExistente0000001', 'notas', 'n1')));
    await assertSucceeds(deleteDoc(doc(owner(), 'projetos', 'projExistente0000001', 'notas', 'n1')));
    await assertSucceeds(deleteDoc(doc(full(), 'projetos', 'projExistente0000001', 'historico', 'h1')));
    await assertSucceeds(deleteDoc(doc(owner(), 'projetos', 'projExistente0000001', 'extras', 'e1')));
    await assertSucceeds(deleteDoc(doc(owner(), 'projetos', 'projExistente0000001')));
  });

  it('recusa campo extra, etapa inventada, URL sem http e troca de leadId', async () => {
    await assertFails(setDoc(doc(owner(), 'projetos', 'projRuim000000000001'), projeto(OWNER, { valor: 1000 })));
    await assertFails(setDoc(doc(owner(), 'projetos', 'projRuim000000000002'), projeto(OWNER, { stage: 'ganho' })));
    await assertFails(setDoc(doc(owner(), 'projetos', 'projRuim000000000003'), projeto(OWNER, { siteUrl: 'javascript:alert(1)' })));
    await assertFails(setDoc(doc(owner(), 'projetos', 'projRuim000000000004'), projeto(OWNER, { type: 'landing' })));
    await assertFails(updateDoc(doc(owner(), 'projetos', 'projExistente0000001'), {
      leadId: 'outroLead00000000001', updatedAt: serverTimestamp(), updatedBy: OWNER
    }));
  });
});

describe('notas, histórico e alterações extras', () => {
  it('quem edita cria nota e histórico; ninguém edita; Financeiro só lê', async () => {
    await assertSucceeds(setDoc(doc(ger(), 'projetos', 'projExistente0000001', 'notas', 'n2'), nota(GER)));
    await assertSucceeds(setDoc(doc(owner(), 'projetos', 'projExistente0000001', 'historico', 'h2'), hist(OWNER)));
    await assertFails(setDoc(doc(fin(), 'projetos', 'projExistente0000001', 'notas', 'n3'), nota(FIN)));
    await assertFails(updateDoc(doc(owner(), 'projetos', 'projExistente0000001', 'notas', 'n1'), { text: 'editada' }));
    await assertFails(updateDoc(doc(owner(), 'projetos', 'projExistente0000001', 'historico', 'h1'), { to: 'layout' }));
    await assertSucceeds(getDocs(collection(fin(), 'projetos', 'projExistente0000001', 'historico')));
  });

  it('alteração extra: cria e muda o status; recusa valor e status inventado', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'projetos', 'projExistente0000001', 'extras', 'e2'), extraItem(OWNER)));
    await assertSucceeds(updateDoc(doc(ger(), 'projetos', 'projExistente0000001', 'extras', 'e1'), {
      status: 'aprovado', updatedAt: serverTimestamp()
    }));
    await assertFails(setDoc(doc(owner(), 'projetos', 'projExistente0000001', 'extras', 'e3'), extraItem(OWNER, { valor: 200 })));
    await assertFails(setDoc(doc(owner(), 'projetos', 'projExistente0000001', 'extras', 'e4'), extraItem(OWNER, { status: 'pago' })));
    await assertFails(setDoc(doc(fin(), 'projetos', 'projExistente0000001', 'extras', 'e5'), extraItem(FIN)));
  });
});

describe('tarefas do projeto', () => {
  it('Gerente cria, move, conclui e arquiva; Financeiro só lê; só Controle total apaga', async () => {
    await assertSucceeds(getDoc(doc(fin(), 'projetos', 'projExistente0000001', 'tarefas', 't1')));
    await assertSucceeds(setDoc(doc(ger(), 'projetos', 'projExistente0000001', 'tarefas', 't2'), tarefa(GER)));
    await assertSucceeds(updateDoc(doc(owner(), 'projetos', 'projExistente0000001', 'tarefas', 't1'), {
      done: true, stage: 'wireframe', archived: false, updatedAt: serverTimestamp(), updatedBy: OWNER
    }));
    await assertSucceeds(updateDoc(doc(ger(), 'projetos', 'projExistente0000001', 'tarefas', 't1'), {
      archived: true, updatedAt: serverTimestamp(), updatedBy: GER
    }));
    await assertFails(setDoc(doc(fin(), 'projetos', 'projExistente0000001', 'tarefas', 't3'), tarefa(FIN)));
    await assertFails(updateDoc(doc(fin(), 'projetos', 'projExistente0000001', 'tarefas', 't1'), {
      done: true, updatedAt: serverTimestamp(), updatedBy: FIN
    }));
    await assertFails(deleteDoc(doc(ger(), 'projetos', 'projExistente0000001', 'tarefas', 't1')));
    await assertSucceeds(deleteDoc(doc(owner(), 'projetos', 'projExistente0000001', 'tarefas', 't1')));
  });

  it('recusa título curto, etapa inventada e campo extra', async () => {
    await assertFails(setDoc(doc(owner(), 'projetos', 'projExistente0000001', 'tarefas', 'tBad1'), tarefa(OWNER, { title: 'x' })));
    await assertFails(setDoc(doc(owner(), 'projetos', 'projExistente0000001', 'tarefas', 'tBad2'), tarefa(OWNER, { stage: 'ganho' })));
    await assertFails(setDoc(doc(owner(), 'projetos', 'projExistente0000001', 'tarefas', 'tBad3'), tarefa(OWNER, { valor: 10 })));
  });
});

describe('histórico do lead com tipo projeto', () => {
  it('Controle total e Gerente gravam tipo projeto; Financeiro continua só com documento', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'leads', 'leadFechado000000001', 'interacoes', 'ip1'), histLead(OWNER, 'projeto')));
    await assertSucceeds(setDoc(doc(ger(), 'leads', 'leadFechado000000001', 'interacoes', 'ip2'), histLead(GER, 'projeto')));
    await assertFails(setDoc(doc(fin(), 'leads', 'leadFechado000000001', 'interacoes', 'ip3'), histLead(FIN, 'projeto')));
    await assertSucceeds(setDoc(doc(fin(), 'leads', 'leadFechado000000001', 'interacoes', 'id1'), histLead(FIN, 'documento')));
    await assertFails(setDoc(doc(bot(), 'leads', 'leadFechado000000001', 'interacoes', 'ip4'), {
      type: 'projeto', text: 'x', channel: '', from: '', to: '', createdAt: serverTimestamp(), createdBy: 'cronus', uid: BOT
    }));
  });
});
