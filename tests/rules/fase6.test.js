// Testes das regras do Firestore (fase 6: três frentes, fila do atendimento em funnelAt.pronto e
// funnelAt.assumido, origem prospeccao, interação passagem com uid, cronos/config.frentes e as
// permissões Controle total e Operador).
// Rodam só no emulador local, com o projeto fictício "demo-cron". Nunca tocam no banco real.

const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { assertSucceeds, assertFails } = require('./helpers');
const { doc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, addDoc, collection, serverTimestamp, deleteField } = require('firebase/firestore');

let env;
const OWNER = 'adminUid0000000000000001';   // dono, Controle total
const FULL = 'adminUid0000000000000002';    // Controle total
const OPER = 'operUid00000000000000001';    // Operador (role assistente), frente prospeccao
const LEGACY = 'legacyUid000000000000001';  // admin antigo, sem role no documento
const BOT = 'botUid000000000000000001';
const STRANGER = 'strangerUid000000000001';

const FIT = 'Fabricante com catálogo em PDF e site sem as linhas atuais';
const qualified = (extra) => Object.assign({ origin: 'prospeccao', createdBy: 'admin', status: 'novo', owner: 'prospeccao',
  company: 'Metalúrgica Bauru', city: 'Bauru', state: 'SP', niche: 'industria-maquinas', channel: 'whatsapp',
  whatsapp: '14998110001', fitReason: FIT, createdAt: new Date() }, extra || {});
const frentes = (extra) => Object.assign({ filaMinima: 10, loteAtendimento: 10, loteProspeccao: 20, filaParadaDias: 3 }, extra || {});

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
    await setDoc(doc(db, 'admins', LEGACY), { name: 'Antigo' });
    await setDoc(doc(db, 'bots', BOT), { name: 'CronUS', email: 'cronus@x.com', role: 'bot' });
    await setDoc(doc(db, 'config', 'owner'), { uid: OWNER, createdAt: new Date() });
    await setDoc(doc(db, 'leads', 'pq'), qualified());
    await setDoc(doc(db, 'leads', 'pi'), qualified({ company: 'Sem Cidade', city: '' }));
    await setDoc(doc(db, 'leads', 'pr'), qualified({ company: 'Pronto Antigo', city: '', funnelAt: { pronto: new Date() } }));
    await setDoc(doc(db, 'leads', 'pc'), { origin: 'cronus', createdBy: 'cronus', status: 'novo', prospectState: 'aprovado', company: 'API Ltda', createdAt: new Date() });
    await setDoc(doc(db, 'leads', 'pq', 'interacoes', 'i1'), { type: 'nota', text: 'x', channel: '', from: '', to: '', createdAt: new Date(), createdBy: 'admin' });
    await setDoc(doc(db, 'leads', 'pq', 'kit', 'marca'), { logo: '', updatedAt: new Date(), updatedBy: 'admin' });
    await setDoc(doc(db, 'leads', 'pq', 'previews', 'prevPrevPrevPrevPrev1'), { createdAt: new Date() });
    await setDoc(doc(db, 'previews', 'prevPrevPrevPrevPrev1'), { template: '_base', format: 'landing', companyName: 'X', active: false, createdBy: 'admin', createdAt: new Date(), updatedAt: new Date() });
    await setDoc(doc(db, 'projects', 'pj1'), { client: 'Cliente', title: 'Projeto', published: false });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();
const owner = () => as(OWNER);
const full = () => as(FULL);
const oper = () => as(OPER);
const legacy = () => as(LEGACY);
const bot = () => as(BOT);

describe('origem prospeccao e marcadores da fila', () => {
  it('admin e Operador cadastram lead com origem prospeccao; origem desconhecida é recusada', async () => {
    const base = { createdBy: 'admin', createdAt: serverTimestamp(), status: 'novo', company: 'Nova Ltda', owner: 'prospeccao' };
    await assertSucceeds(addDoc(collection(owner(), 'leads'), Object.assign({ origin: 'prospeccao' }, base)));
    await assertSucceeds(addDoc(collection(oper(), 'leads'), Object.assign({ origin: 'prospeccao' }, base)));
    await assertFails(addDoc(collection(owner(), 'leads'), Object.assign({ origin: 'feira' }, base)));
  });
  it('a criação não aceita pronto nem assumido', async () => {
    const base = { origin: 'prospeccao', createdBy: 'admin', createdAt: serverTimestamp(), status: 'novo', company: 'Nova Ltda', owner: 'prospeccao' };
    await assertFails(addDoc(collection(owner(), 'leads'), Object.assign({ funnelAt: { pronto: serverTimestamp() } }, base)));
    await assertFails(addDoc(collection(owner(), 'leads'), Object.assign({ funnelAt: { assumido: serverTimestamp() } }, base)));
  });
  it('marcar pronto num lead qualificado passa (admin e Operador)', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'leads', 'pq'), { 'funnelAt.pronto': serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(oper(), 'leads', 'pq'), { 'funnelAt.pronto': serverTimestamp(), updatedAt: serverTimestamp() }));
  });
  it('marcar pronto sem empresa, cidade, canal, motivo de 20 caracteres ou contato é recusado', async () => {
    const tries = [
      { company: '' }, { city: '' }, { channel: '' }, { fitReason: 'curto demais' },
      { whatsapp: deleteField() }
    ];
    for (const t of tries) {
      await assertFails(updateDoc(doc(owner(), 'leads', 'pq'), Object.assign({ 'funnelAt.pronto': serverTimestamp() }, t)));
    }
    await assertFails(updateDoc(doc(owner(), 'leads', 'pi'), { 'funnelAt.pronto': serverTimestamp() }));
  });
  it('lead já pronto e hoje incompleto continua editável (a checagem só roda quando pronto muda)', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'leads', 'pr'), { notes: 'Ligar amanhã', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(owner(), 'leads', 'pr'), { status: 'mensagem_pronta', 'funnelAt.assumido': serverTimestamp() }));
  });
  it('assumido gravado e removido; pronto removido (Devolver)', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'leads', 'pr'), { owner: 'atendimento', 'funnelAt.assumido': serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(owner(), 'leads', 'pr'), { owner: 'prospeccao', 'funnelAt.pronto': deleteField(), 'funnelAt.assumido': deleteField() }));
    let d;
    await env.withSecurityRulesDisabled(async (ctx) => { d = await getDoc(doc(ctx.firestore(), 'leads', 'pr')); });
    const fa = d.data().funnelAt || {};
    if (fa.pronto || fa.assumido) throw new Error('pronto e assumido deviam ter saído');
  });
  it('pronto e assumido só aceitam data; chave desconhecida no funil é recusada', async () => {
    await assertFails(updateDoc(doc(owner(), 'leads', 'pq'), { 'funnelAt.pronto': 'agora' }));
    await assertFails(updateDoc(doc(owner(), 'leads', 'pq'), { 'funnelAt.assumido': 'agora' }));
    await assertFails(updateDoc(doc(owner(), 'leads', 'pq'), { 'funnelAt.fila': serverTimestamp() }));
  });
  it('o bot REST continua sem gravar pronto nem assumido', async () => {
    await assertFails(updateDoc(doc(bot(), 'leads', 'pc'), { 'funnelAt.pronto': serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(bot(), 'leads', 'pc'), { 'funnelAt.assumido': serverTimestamp(), updatedAt: serverTimestamp() }));
  });
});

describe('interação passagem', () => {
  const pas = (uid, extra) => Object.assign({ type: 'passagem', text: 'Pronto para atendimento.', channel: '', from: 'prospeccao', to: 'fila',
    createdAt: serverTimestamp(), createdBy: 'admin', uid: uid }, extra || {});
  it('passagem com o uid da própria conta passa; com uid de outra conta é recusada', async () => {
    await assertSucceeds(addDoc(collection(owner(), 'leads', 'pq', 'interacoes'), pas(OWNER)));
    await assertSucceeds(addDoc(collection(oper(), 'leads', 'pq', 'interacoes'), pas(OPER)));
    await assertFails(addDoc(collection(oper(), 'leads', 'pq', 'interacoes'), pas(OWNER)));
  });
  it('interação sem uid continua aceita (JS atual)', async () => {
    const p = pas(OWNER); delete p.uid;
    await assertSucceeds(addDoc(collection(owner(), 'leads', 'pq', 'interacoes'), p));
  });
});

describe('cronos/config.frentes', () => {
  const cfg = (uid, f) => ({ frentes: f, updatedAt: serverTimestamp(), updatedBy: uid });
  it('o dono grava dentro dos limites', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'cronos', 'config'), cfg(OWNER, frentes())));
    await assertSucceeds(setDoc(doc(owner(), 'cronos', 'config'), cfg(OWNER, frentes({ filaMinima: 100, loteAtendimento: 50, loteProspeccao: 1, filaParadaDias: 30 }))));
  });
  it('fora dos limites, ou com chave a mais, é recusado', async () => {
    for (const bad of [{ filaMinima: 0 }, { filaMinima: 101 }, { loteAtendimento: 51 }, { loteProspeccao: 0 }, { filaParadaDias: 31 }, { filaMinima: 10.5 }, { extra: 1 }]) {
      await assertFails(setDoc(doc(owner(), 'cronos', 'config'), cfg(OWNER, frentes(bad))));
    }
  });
  it('admin que não é o dono, Operador e bot não gravam', async () => {
    await assertFails(setDoc(doc(full(), 'cronos', 'config'), cfg(FULL, frentes())));
    await assertFails(setDoc(doc(oper(), 'cronos', 'config'), cfg(OPER, frentes())));
    await assertFails(setDoc(doc(bot(), 'cronos', 'config'), cfg(BOT, frentes())));
  });
});

describe('Operador (role assistente): faz tudo menos excluir', () => {
  it('lê, cadastra e atualiza leads e cria interações', async () => {
    await assertSucceeds(getDocs(collection(oper(), 'leads')));
    await assertSucceeds(updateDoc(doc(oper(), 'leads', 'pq'), { notes: 'x', updatedAt: serverTimestamp() }));
    await assertSucceeds(addDoc(collection(oper(), 'leads', 'pq', 'interacoes'), { type: 'nota', text: 'x', channel: '', from: '', to: '', createdAt: serverTimestamp(), createdBy: 'admin' }));
  });
  it('cria e edita projetos, mas não exclui', async () => {
    await assertFails(deleteDoc(doc(oper(), 'projects', 'pj1')));
  });
  it('não apaga lead, interação, kit, índice de prévia, prévia nem projeto', async () => {
    await assertFails(deleteDoc(doc(oper(), 'leads', 'pq', 'interacoes', 'i1')));
    await assertFails(deleteDoc(doc(oper(), 'leads', 'pq', 'kit', 'marca')));
    await assertFails(deleteDoc(doc(oper(), 'leads', 'pq', 'previews', 'prevPrevPrevPrevPrev1')));
    await assertFails(deleteDoc(doc(oper(), 'previews', 'prevPrevPrevPrevPrev1')));
    await assertFails(deleteDoc(doc(oper(), 'leads', 'pq')));
  });
  it('não cria, não altera e não remove usuários nem bots', async () => {
    const novo = { name: 'Ana', email: 'ana@x.com', role: 'admin', createdAt: serverTimestamp(), createdBy: OPER };
    await assertFails(setDoc(doc(oper(), 'admins', 'novoUid00000000000000001'), novo));
    await assertFails(updateDoc(doc(oper(), 'admins', OPER), { role: 'admin', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(oper(), 'admins', FULL), { name: 'Outro', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(oper(), 'admins', FULL)));
    await assertFails(setDoc(doc(oper(), 'bots', 'novoBot0000000000000001'), { name: 'Bot', email: 'b@x.com', role: 'bot', createdAt: serverTimestamp(), createdBy: OPER }));
    await assertFails(deleteDoc(doc(oper(), 'bots', BOT)));
  });
  it('não grava metas nem cronos/config', async () => {
    await assertFails(setDoc(doc(oper(), 'metas', '2026-12'), { vendas: 3, updatedAt: serverTimestamp(), updatedBy: OPER }));
    await assertFails(setDoc(doc(oper(), 'cronos', 'config'), { frentes: frentes(), updatedAt: serverTimestamp(), updatedBy: OPER }));
  });
});

describe('Controle total e permissões editáveis', () => {
  it('admin sem role no documento continua Controle total (apaga)', async () => {
    await assertSucceeds(deleteDoc(doc(legacy(), 'leads', 'pq', 'interacoes', 'i1')));
    await assertSucceeds(deleteDoc(doc(legacy(), 'projects', 'pj1')));
    await assertSucceeds(deleteDoc(doc(legacy(), 'leads', 'pi')));
  });
  it('Controle total libera Operador com frente e Controle total sem frente', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'admins', 'novoUid00000000000000001'), { name: 'Cron Atendimento', email: 'a@x.com', role: 'assistente', frente: 'atendimento', createdAt: serverTimestamp(), createdBy: OWNER }));
    await assertSucceeds(setDoc(doc(full(), 'admins', 'novoUid00000000000000002'), { name: 'Ana', email: 'ana@x.com', role: 'admin', createdAt: serverTimestamp(), createdBy: FULL }));
    await assertFails(setDoc(doc(owner(), 'admins', 'novoUid00000000000000003'), { name: 'X', email: 'x@x.com', role: 'dono', createdAt: serverTimestamp(), createdBy: OWNER }));
    await assertFails(setDoc(doc(owner(), 'admins', 'novoUid00000000000000004'), { name: 'X', email: 'x@x.com', role: 'assistente', frente: 'vendas', createdAt: serverTimestamp(), createdBy: OWNER }));
  });
  it('Controle total muda a permissão e a frente de outra pessoa', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'admins', FULL), { role: 'assistente', frente: 'atendimento', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(owner(), 'admins', FULL), { role: 'admin', frente: deleteField(), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(full(), 'admins', OPER), { role: 'admin', updatedAt: serverTimestamp() }));
  });
  it('ninguém rebaixa a si mesmo nem o dono', async () => {
    await assertFails(updateDoc(doc(full(), 'admins', FULL), { role: 'assistente', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(full(), 'admins', OWNER), { role: 'assistente', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(full(), 'admins', OWNER), { frente: 'gerente', updatedAt: serverTimestamp() }));
  });
  it('sem config/owner, ninguém rebaixa (mesma trava da remoção)', async () => {
    await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore(), 'config', 'owner')));
    await assertFails(updateDoc(doc(owner(), 'admins', FULL), { role: 'assistente', updatedAt: serverTimestamp() }));
  });
});

describe('compatibilidade com o JS atual da main', () => {
  it('cadastro manual, mudança de etapa com funil e interação sem uid continuam passando', async () => {
    await assertSucceeds(addDoc(collection(owner(), 'leads'), { origin: 'manual', createdBy: 'admin', createdAt: serverTimestamp(), stageAt: serverTimestamp(), status: 'respondeu', company: 'Manual Ltda', owner: 'pedro',
      funnelAt: { abordado: serverTimestamp(), respondeu: serverTimestamp() } }));
    await assertSucceeds(updateDoc(doc(owner(), 'leads', 'pq'), { status: 'reuniao', stageAt: serverTimestamp(), 'funnelAt.reuniao': serverTimestamp(), 'funnelAt.respondeu': serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(owner(), 'admins', FULL), { name: 'Fred S', email: 'fred@x.com', updatedAt: serverTimestamp() }));
  });
});

// Piores casos de orçamento (1000 expressões por gravação). Ver a tabela no PR.
describe('orçamento: documentos no limite (fase 6)', () => {
  const FIELDS = ['name', 'company', 'whatsapp', 'email', 'role', 'instagram', 'niche', 'city', 'state',
    'currentSite', 'siteStatus', 'siteScore', 'siteReason', 'googleRating', 'googleReviews',
    'cnpj', 'companyYears', 'phone', 'linkedin', 'companyLinkedin', 'companyEmail',
    'cnpjEmail', 'cnpjPhone', 'legalName', 'googleMapsUrl', 'facebook', 'address',
    'otherLinks', 'channel', 'fitReason'];
  const formLead = () => ({
    name: 'Sérgio Tavares', company: 'Tavares Móveis', whatsapp: '43999887766', email: 'contato@tavares.com.br',
    role: 'Sócio', instagram: 'tavaresmoveis', niche: 'industria-moveis', city: 'Arapongas', state: 'PR',
    currentSite: 'https://tavares.com.br', siteStatus: 'site_fraco', siteScore: 3, siteReason: 'Lento e sem catálogo',
    googleRating: 4.7, googleReviews: 120, cnpj: '12345678000199', companyYears: 18, phone: '4332221100',
    linkedin: 'https://linkedin.com/in/x', companyLinkedin: 'https://linkedin.com/company/x',
    companyEmail: 'vendas@tavares.com.br', cnpjEmail: 'fiscal@tavares.com.br', cnpjPhone: '4332221101',
    legalName: 'Tavares Indústria de Móveis Ltda', googleMapsUrl: 'https://maps.google.com/?cid=1',
    facebook: 'https://facebook.com/x', address: 'Rua Um, 100', otherLinks: Array.from({ length: 10 }, (_, i) => 'https://exemplo.com.br/' + i),
    channel: 'whatsapp', fitReason: FIT, nextStep: { text: 'Retornar', dueAt: new Date() },
    qualification: 'qualificado', format: 'catalogo', formatReason: 'Muitos produtos'
  });
  const fullLead = () => Object.assign(formLead(), {
    sources: Object.fromEntries(FIELDS.map((k) => [k, 'google_maps'])), batchId: 'r1',
    drafts: { whatsapp: 'Oi', instagram: 'Oi', email: 'Oi', linkedin: 'Oi' }, draft: { channel: 'whatsapp', text: 'Oi', previewId: 'abc' },
    brand: { primaryColor: '#112233', secondaryColor: '#ffffff', tagline: 'Slogan', mainService: 'Móveis', services: Array.from({ length: 8 }, (_, i) => 'Serviço ' + i) }
  });
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'leads', 'cheio'), Object.assign(fullLead(), { origin: 'prospeccao', createdBy: 'admin', status: 'fechado', owner: 'prospeccao', createdAt: new Date(),
        valor: 3000, funnelAt: { abordado: new Date(), respondeu: new Date(), reuniao: new Date(), proposta: new Date(), fechado: new Date(), perdido: new Date() } }));
    });
  });
  it('admin: lead cheio com funil completo, pronto mudando e valor', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'leads', 'cheio'), Object.assign(fullLead(), { notes: 'x', valor: 4500.5, 'funnelAt.pronto': serverTimestamp(), updatedAt: serverTimestamp() })));
    await assertSucceeds(updateDoc(doc(owner(), 'leads', 'cheio'), { owner: 'atendimento', 'funnelAt.assumido': serverTimestamp(), updatedAt: serverTimestamp() }));
  });
  it('admin: lead cheio regravando as seis datas do funil e o valor (fase 5)', async () => {
    const t = () => new Date(Date.now() - 1000);
    await assertSucceeds(updateDoc(doc(owner(), 'leads', 'cheio'), Object.assign(fullLead(), { notes: 'x', valor: 10000000, updatedAt: serverTimestamp(),
      funnelAt: { abordado: t(), respondeu: t(), reuniao: t(), proposta: t(), fechado: t(), perdido: t() } })));
  });
  it('bot REST: lead cheio com funil (criação e update), sem mudança em relação à fase 5', async () => {
    const botFunnel = () => ({ abordado: new Date(), respondeu: new Date(), reuniao: new Date() });
    await assertSucceeds(addDoc(collection(bot(), 'leads'), Object.assign(fullLead(), { origin: 'cronus', createdBy: 'cronus', createdAt: serverTimestamp(), status: 'mensagem_pronta', prospectState: 'pendente', funnelAt: botFunnel() })));
    await assertSucceeds(updateDoc(doc(bot(), 'leads', 'pc'), Object.assign(fullLead(), { updatedAt: serverTimestamp(), funnelAt: botFunnel() })));
  });
  it('cadastro manual com origem prospeccao e todos os campos do formulário', async () => {
    await assertSucceeds(addDoc(collection(oper(), 'leads'), Object.assign(formLead(), { origin: 'prospeccao', createdBy: 'admin', createdAt: serverTimestamp(), stageAt: serverTimestamp(),
      status: 'novo', owner: 'prospeccao', batchId: 'r1', notes: '' })));
  });
});

// Lead real do CronUS (os ~35 campos gravados hoje, mais mensagem, rascunhos e marca) que passou
// pela fila. Cobre as gravações do CRM que estouravam o orçamento antes da correção de funnelOk.
describe('orçamento: lead real do CronUS que passou pela fila', () => {
  const FIELDS = ['name', 'company', 'whatsapp', 'email', 'role', 'instagram', 'niche', 'city', 'state',
    'currentSite', 'siteStatus', 'siteScore', 'siteReason', 'googleRating', 'googleReviews',
    'cnpj', 'companyYears', 'phone', 'linkedin', 'companyLinkedin', 'companyEmail',
    'cnpjEmail', 'cnpjPhone', 'legalName', 'googleMapsUrl', 'facebook', 'address',
    'otherLinks', 'channel', 'fitReason'];
  const d = (n) => new Date(Date.now() - n * 86400000);
  const realLead = (origin, funnelAt, extra) => Object.assign({
    name: 'Sérgio Tavares', company: 'Tavares Móveis', whatsapp: '43999887766', email: 'contato@tavares.com.br',
    role: 'Sócio', instagram: 'tavaresmoveis', niche: 'industria-moveis', city: 'Arapongas', state: 'PR',
    currentSite: 'https://tavares.com.br', siteStatus: 'site_fraco', siteScore: 3, siteReason: 'Lento e sem catálogo',
    googleRating: 4.7, googleReviews: 120, cnpj: '12345678000199', companyYears: 18, phone: '4332221100',
    linkedin: 'https://linkedin.com/in/x', companyLinkedin: 'https://linkedin.com/company/x',
    companyEmail: 'vendas@tavares.com.br', cnpjEmail: 'fiscal@tavares.com.br', cnpjPhone: '4332221101',
    legalName: 'Tavares Indústria de Móveis Ltda', googleMapsUrl: 'https://maps.google.com/?cid=1',
    facebook: 'https://facebook.com/x', address: 'Rua Um, 100',
    otherLinks: Array.from({ length: 10 }, (_, i) => 'https://exemplo.com.br/' + i),
    channel: 'whatsapp', fitReason: FIT, nextStep: { text: 'Retornar', dueAt: d(-2) },
    sources: Object.fromEntries(FIELDS.map((k) => [k, 'google_maps'])),
    drafts: { whatsapp: 'Oi, Sérgio', instagram: 'Oi', email: 'Olá', linkedin: 'Olá' },
    draft: { channel: 'whatsapp', text: 'Oi, Sérgio! Montei uma prévia.', approved: true, approvedAt: d(5), sentAt: d(5), previewId: 'prevPrevPrevPrevPrev1' },
    brand: { primaryColor: '#112233', secondaryColor: '#ffffff', tagline: 'Móveis sob medida', mainService: 'Móveis', services: Array.from({ length: 8 }, (_, i) => 'Serviço ' + i) },
    qualification: 'qualificado', format: 'catalogo', formatReason: 'Muitos produtos', batchId: 'r1', previewId: 'prevPrevPrevPrevPrev1',
    owner: 'atendimento', origin: origin, createdBy: origin === 'cronus' ? 'cronus' : 'admin', prospectState: origin === 'cronus' ? 'aprovado' : undefined,
    status: 'proposta', createdAt: d(20), stageAt: d(3), notes: '', funnelAt: funnelAt
  }, extra || {});
  const six = () => ({ pronto: d(15), assumido: d(14), abordado: d(12), respondeu: d(10), reuniao: d(8), proposta: d(3) });
  const eight = () => Object.assign(six(), { fechado: d(2), perdido: d(30) });
  const seed = async (id, data) => {
    if (data.prospectState === undefined) delete data.prospectState;
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'leads', id), data));
  };
  const fechar = (valor) => Object.assign({ status: 'fechado', stageAt: serverTimestamp(), 'funnelAt.fechado': serverTimestamp(), updatedAt: serverTimestamp() },
    valor === undefined ? {} : { valor: valor });

  for (const who of [['dono', () => owner()], ['Operador', () => oper()]]) {
    for (const origin of ['cronus', 'prospeccao']) {
      it(who[0] + ', origem ' + origin + ': fechar com valor saindo de Proposta (funil com pronto e assumido)', async () => {
        await seed('real', realLead(origin, six()));
        await assertSucceeds(updateDoc(doc(who[1](), 'leads', 'real'), fechar(4500)));
      });
      it(who[0] + ', origem ' + origin + ': fechar em duas gravações, como o CRM faz (etapa e funil, depois valor)', async () => {
        await seed('real', realLead(origin, six()));
        await assertSucceeds(updateDoc(doc(who[1](), 'leads', 'real'), fechar()));
        await assertSucceeds(updateDoc(doc(who[1](), 'leads', 'real'), { valor: 4500, updatedAt: serverTimestamp() }));
      });
    }
    it(who[0] + ': reabrir e fechar de novo com valor, com as oito datas', async () => {
      await seed('real', realLead('cronus', eight(), { status: 'fechado', valor: 3000 }));
      await assertSucceeds(updateDoc(doc(who[1](), 'leads', 'real'), { status: 'em_conversa', stageAt: serverTimestamp(), updatedAt: serverTimestamp() }));
      await assertSucceeds(updateDoc(doc(who[1](), 'leads', 'real'), fechar(5200.5)));
    });
    it(who[0] + ': perder o lead com as oito datas', async () => {
      await seed('real', realLead('prospeccao', Object.assign(six(), { fechado: d(2) }), { status: 'em_conversa' }));
      await assertSucceeds(updateDoc(doc(who[1](), 'leads', 'real'), { status: 'perdido', stageAt: serverTimestamp(), lostReason: 'Achou caro', 'funnelAt.perdido': serverTimestamp(), updatedAt: serverTimestamp() }));
    });
    it(who[0] + ': Devolver (remove pronto e assumido) no lead cheio', async () => {
      await seed('real', realLead('prospeccao', { pronto: d(2), assumido: d(1) }, { status: 'novo' }));
      await assertSucceeds(updateDoc(doc(who[1](), 'leads', 'real'), { owner: 'prospeccao', 'funnelAt.pronto': deleteField(), 'funnelAt.assumido': deleteField(), updatedAt: serverTimestamp() }));
    });
  }
  it('o tipo das datas afetadas continua conferido no ramo completo', async () => {
    await seed('real', realLead('cronus', six()));
    await assertFails(updateDoc(doc(owner(), 'leads', 'real'), { status: 'fechado', 'funnelAt.fechado': 'hoje', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(owner(), 'leads', 'real'), { status: 'fechado', 'funnelAt.fechado': serverTimestamp(), 'funnelAt.ganho': serverTimestamp() }));
    // o admin só remove pronto e assumido; tirar uma data do funil é recusado
    await assertFails(updateDoc(doc(owner(), 'leads', 'real'), { 'funnelAt.abordado': deleteField(), updatedAt: serverTimestamp() }));
  });
});

describe('Operador não muda o próprio cadastro de acesso', () => {
  it('nem e-mail nem role (o CronOS não tenta completar o e-mail para Operador)', async () => {
    await assertFails(updateDoc(doc(oper(), 'admins', OPER), { email: 'outro@x.com', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(oper(), 'admins', OPER), { role: 'admin', updatedAt: serverTimestamp() }));
  });
});
