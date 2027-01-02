// Cron Web Studio · CRM (aba "CRM" do CronOS)
// Quadro por etapa, lista, origens, gaveta do lead com histórico, mensagem de abordagem,
// próximo passo, cadastro manual e CSV. Usa o núcleo exposto pelo admin.js (window.CRON_ADMIN).
// Nada é enviado automaticamente: o painel só prepara links e textos. WhatsApp e Instagram
// passam pela aprovação; o e-mail dos leads Só e-mail é enviado fora do painel pelo Atendimento.

(function () {
  'use strict';

  var A = window.CRON_ADMIN;
  if (!A || !A.api) return;

  var api = A.api, $ = A.$, $$ = A.$$, esc = A.esc, toDate = A.toDate, fmtDate = A.fmtDate,
    ago = A.ago, fmtPhone = A.fmtPhone, initials = A.initials, firstName = A.firstName,
    toast = A.toast, confirmBox = A.confirmBox, promptBox = A.promptBox;

  // =================================================================
  // Dicionários
  // =================================================================
  var STAGES = [
    { id: 'novo', label: 'Novo', c: 'var(--st-novo)' },
    { id: 'mensagem_pronta', label: 'Mensagem pronta', c: 'var(--st-pronta)' },
    { id: 'abordado', label: 'Abordado', c: 'var(--st-abordado)' },
    { id: 'respondeu', label: 'Respondeu', c: 'var(--st-respondeu)' },
    { id: 'em_conversa', label: 'Em conversa', c: 'var(--st-contato)' },
    { id: 'reuniao', label: 'Reunião marcada', c: 'var(--st-reuniao)' },
    { id: 'proposta', label: 'Proposta enviada', c: 'var(--st-proposta)' },
    { id: 'fechado', label: 'Fechado', c: 'var(--st-fechado)' },
    { id: 'perdido', label: 'Perdido', c: 'var(--st-perdido)' }
  ];
  var BY = {};
  STAGES.forEach(function (s) { BY[s.id] = s; });
  var LEGACY = { contato: 'em_conversa' };
  var CLOSED = { fechado: 1, perdido: 1 };

  var ORIGINS = { site: 'Site', cronus: 'CronUS (API)', prospeccao: 'Prospecção', indicacao: 'Indicação', manual: 'Manual' };
  // Fase 6: frentes (Responsável) e estados da frente
  var OWNERS = A.FRENTES;                                  // prospeccao, atendimento, pedro
  var FILA_LABEL = { prospeccao: 'Prospecção', pronto: 'Fila', atendimento: 'Atendimento', pedro: 'Pedro', 'sem-responsavel': 'Sem responsável', encerrado: 'Encerrado' };
  var FILA_FULL = A.FRENTE_STATES;
  var QUICK_FRENTE = { 'fila-atendimento': 1, 'meus-prospeccao': 1, 'meus-atendimento': 1 };
  var CHANNELS = { whatsapp: 'WhatsApp', instagram: 'Instagram', email: 'E-mail', linkedin: 'LinkedIn' };
  var SITE_ST = { sem_site: 'Sem site', site_fraco: 'Site fraco', ok: 'Site ok' };
  var NEED = { institucional: 'Site institucional', sistema: 'Sistema ou painel', 'nao-sei': 'Ainda não sei' };
  var INTER = {
    mensagem_enviada: 'Mensagem enviada', resposta: 'Resposta do lead', nota: 'Nota',
    mudanca_etapa: 'Mudança de etapa', reuniao: 'Reunião', proposta: 'Proposta', passagem: 'Passagem',
    documento: 'Documento', projeto: 'Projeto', cliente: 'Cliente'
  };
  var DOC_TIPO = { orcamento: 'Orçamento', contrato: 'Contrato', outro: 'Outro' };
  var DOC_MAX = 5 * 1024 * 1024;
  var DOC_CHUNK = 900000;
  var DATA_SRC = { google_maps: 'Google Maps', site: 'site da empresa', receita: 'Receita Federal', instagram: 'Instagram', linkedin: 'LinkedIn', busca: 'busca', manual: 'manual' };

  var SOURCES = {
    'hero-primary': 'Hero · botão principal', 'hero-secondary': 'Hero · botão secundário',
    'header': 'Header', 'nav-mobile': 'Menu mobile', 'manifesto': 'Manifesto', 'painel': 'Seção painel',
    'plano-institucional': 'Plano institucional', 'plano-sistema': 'Plano sistema', 'processo': 'Processo',
    'final-whatsapp': 'CTA final', 'final-projetos': 'CTA final · projetos', 'float-whatsapp': 'Botão flutuante',
    'footer-whatsapp': 'Rodapé', 'direto': 'Direto'
  };
  function humanize(s) { s = String(s).replace(/[-_]/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); }
  function sourceName(s) {
    if (!s) return 'Direto';
    if (SOURCES[s]) return SOURCES[s];
    if (s.indexOf('case-') === 0) return 'Projeto · ' + humanize(s.slice(5));
    return humanize(s);
  }

  // Campos editáveis da gaveta. type define limpeza e validação (espelham as regras do Firestore).
  var FIELDS = [
    { g: 'Empresa', k: 'company', label: 'Empresa', type: 'text', max: 120, ph: 'Nome fantasia' },
    { g: 'Empresa', k: 'legalName', label: 'Razão social', type: 'text', max: 160 },
    { g: 'Empresa', k: 'niche', label: 'Nicho', type: 'slug', max: 60, ph: 'industria-moveis' },
    { g: 'Empresa', k: 'cnpj', label: 'CNPJ', type: 'digits', len: [14, 14], ph: 'Só números' },
    { g: 'Empresa', k: 'companyYears', label: 'Anos de empresa', type: 'int', min: 0, max: 200 },
    { g: 'Empresa', k: 'city', label: 'Cidade (interno)', type: 'text', max: 80 },
    { g: 'Empresa', k: 'state', label: 'UF (interno)', type: 'uf', ph: 'SP' },
    { g: 'Empresa', k: 'address', label: 'Endereço (interno)', type: 'text', max: 300, full: 1 },

    { g: 'Contato', k: 'name', label: 'Nome do contato', type: 'text', max: 120 },
    { g: 'Contato', k: 'role', label: 'Cargo', type: 'text', max: 80 },
    { g: 'Contato', k: 'whatsapp', label: 'WhatsApp', type: 'digits', len: [10, 13], ph: 'DDD + número', link: 'wa' },
    { g: 'Contato', k: 'phone', label: 'Telefone', type: 'digits', len: [8, 13], ph: 'Fixo ou comercial', link: 'tel' },
    { g: 'Contato', k: 'email', label: 'E-mail do contato', type: 'email', link: 'mail' },
    { g: 'Contato', k: 'companyEmail', label: 'E-mail da empresa', type: 'email', link: 'mail' },
    { g: 'Contato', k: 'instagram', label: 'Instagram', type: 'insta', ph: 'usuario', link: 'insta' },
    { g: 'Contato', k: 'linkedin', label: 'LinkedIn do contato', type: 'url', link: 'url' },
    { g: 'Contato', k: 'companyLinkedin', label: 'LinkedIn da empresa', type: 'url', link: 'url' },
    { g: 'Contato', k: 'facebook', label: 'Facebook', type: 'url', link: 'url' },
    { g: 'Contato', k: 'googleMapsUrl', label: 'Ficha no Google', type: 'url', link: 'url' },
    { g: 'Contato', k: 'cnpjEmail', label: 'E-mail do CNPJ', type: 'email', link: 'mail' },
    { g: 'Contato', k: 'cnpjPhone', label: 'Telefone do CNPJ', type: 'digits', len: [8, 13], link: 'tel' },
    { g: 'Contato', k: 'otherLinks', label: 'Outros links (um por linha)', type: 'lines', full: 1 },

    { g: 'Site atual', k: 'currentSite', label: 'Endereço do site', type: 'url', link: 'url', full: 1 },
    { g: 'Site atual', k: 'siteStatus', label: 'Situação', type: 'select', opts: [['', 'Não avaliado'], ['sem_site', 'Sem site'], ['site_fraco', 'Site fraco'], ['ok', 'Site ok']] },
    { g: 'Site atual', k: 'siteScore', label: 'Nota do site (0 a 10)', type: 'int', min: 0, max: 10 },
    { g: 'Site atual', k: 'siteReason', label: 'Por que o site é fraco', type: 'textarea', max: 300, full: 1 },

    { g: 'Qualificação', k: 'need', label: 'Precisa de', type: 'select', opts: [['', 'Não informado'], ['institucional', 'Site institucional'], ['sistema', 'Sistema ou painel'], ['nao-sei', 'Ainda não sei']] },
    { g: 'Qualificação', k: 'channel', label: 'Canal recomendado', type: 'select', opts: [['', 'Não definido'], ['whatsapp', 'WhatsApp'], ['instagram', 'Instagram'], ['email', 'E-mail'], ['linkedin', 'LinkedIn']] },
    { g: 'Qualificação', k: 'valor', label: 'Valor do projeto (R$)', type: 'money', min: 0, max: 10000000, ph: 'Ex.: 4.500,00' },
    { g: 'Qualificação', k: 'googleRating', label: 'Nota no Google (0 a 5)', type: 'num', min: 0, max: 5 },
    { g: 'Qualificação', k: 'googleReviews', label: 'Avaliações no Google', type: 'int', min: 0, max: 1000000 },
    { g: 'Qualificação', k: 'fitReason', label: 'Por que encaixa no perfil da Cron', type: 'textarea', max: 600, full: 1 },
    { g: 'Qualificação', k: 'lostReason', label: 'Motivo de perda', type: 'text', max: 300, full: 1 },

    { g: 'Prospecção', k: 'origin', label: 'Origem', type: 'select', opts: [['site', 'Site'], ['cronus', 'CronUS'], ['indicacao', 'Indicação'], ['manual', 'Manual']], noCreate: 1 },
    { g: 'Prospecção', k: 'owner', label: 'Responsável', type: 'owner' },
    { g: 'Prospecção', k: 'previewId', label: 'Site modelo atual (id)', type: 'ro' },
    { g: 'Prospecção', k: 'batchId', label: 'Rodada de prospecção', type: 'ro' },
    { g: 'Prospecção', k: 'createdBy', label: 'Criado por', type: 'ro' }
  ];
  var GROUPS = ['Empresa', 'Contato', 'Site atual', 'Qualificação', 'Prospecção'];

  // =================================================================
  // Estado
  // =================================================================
  var leads = [], allLeads = [];   // allLeads inclui candidatos (para os motivos de descarte)
  var view = 'board';
  var F = { etapa: '', niche: '', origin: '', channel: '', site: '', resp: '', fila: '', quick: '', q: '' };
  var openId = null, mode = 'view', interList = [], docList = [], unsubInter = null, unsubDocs = null, unsubLeads = null;
  var dirty = { next: false, draft: false, form: false, notes: false };
  var draftChannel = 'whatsapp';
  var canDrag = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var STORE_VIEW = 'cron_crm_view';

  // =================================================================
  // Utilidades de dados
  // =================================================================
  function stageOf(l) { return LEGACY[l.status] || (BY[l.status] ? l.status : 'novo'); }
  function originOf(l) { return ORIGINS[l.origin] ? l.origin : 'site'; }
  function title(l) { return l.company || l.name || 'Sem nome'; }
  function hidden(l) { return l.prospectState === 'pendente' || l.prospectState === 'descartado'; }
  function prontoAt(l) { return l.funnelAt ? toDate(l.funnelAt.pronto) : null; }
  function daysSince(d) { return d ? Math.max(0, Math.floor((A.now() - d) / 86400000)) : 0; }
  // Etiqueta curta da frente para cartão e linha (e "há N dias" na fila)
  function frenteTag(l) {
    if (A.isSoEmail(l)) return '<span class="fr fr--soemail">Só e-mail</span>';
    var st = A.frenteOf(l);
    if (!st || st === 'encerrado' || st === 'sem-responsavel') return '';
    var n = st === 'pronto' ? daysSince(prontoAt(l)) : -1;
    return '<span class="fr fr--' + st + '">' + FILA_LABEL[st] + (n >= 0 ? ' · ' + (n === 0 ? 'hoje' : 'há ' + n + (n === 1 ? ' dia' : ' dias')) : '') + '</span>';
  }
  // Marcadores para os assistentes (cartão e linha da lista)
  function marks(l) {
    return ' data-owner="' + esc(l.owner || '') + '" data-fila="' + esc(A.frenteOf(l)) + '" data-stage="' + esc(stageOf(l)) + '" data-origin="' + esc(originOf(l)) + '"';
  }
  // Conta Operador com frente: lead de outra frente abre só para leitura (só na interface)
  function lockedFor(l) {
    var fr = A.frente;
    if (!l || A.isFull() || !fr || fr === 'gerente') return '';
    if (fr === 'financeiro') return OWNERS[l.owner] || l.owner || 'leitura';
    var st = A.frenteOf(l);
    if (st === 'sem-responsavel' || !st) return '';
    if (fr === 'prospeccao' && l.owner === 'prospeccao') return '';
    if (fr === 'atendimento' && (l.owner === 'atendimento' || st === 'pronto')) return '';
    // Só e-mail: o Atendimento trabalha estes leads mesmo se ainda estiverem com o Pedro
    if (fr === 'atendimento' && A.isSoEmail(l)) return '';
    return OWNERS[l.owner] || l.owner || 'outra frente';
  }
  function canAttachDocs() {
    var l = find(openId);
    if (!l || mode !== 'view') return false;
    if (!A.isFull() && A.frente === 'financeiro') return true;
    return !lockedFor(l);
  }
  function syncFinUi() {
    var hide = !A.isFull() && A.frente === 'financeiro';
    if ($('#newLead')) $('#newLead').hidden = hide;
  }
  function sameDay(a, b) { return a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  function due(l) { return l.nextStep ? toDate(l.nextStep.dueAt) : null; }
  function isLate(l) { var d = due(l); return !!d && !CLOSED[stageOf(l)] && d < new Date() && !sameDay(d, new Date()); }
  function isToday(l) {
    var now = new Date(), d = due(l), m = toDate(l.meetingAt);
    if (CLOSED[stageOf(l)]) return false;
    return (d && sameDay(d, now)) || (m && sameDay(m, now));
  }
  function needsApproval(l) { return stageOf(l) === 'mensagem_pronta' && !(l.draft && l.draft.approved); }
  function sentToday(l) { return l.draft && sameDay(toDate(l.draft.sentAt), new Date()); }
  function httpUrl(v) { v = String(v || '').trim(); return /^https?:\/\/[^\s]+$/i.test(v) ? v : ''; }
  function digits(v) { return String(v || '').replace(/\D/g, ''); }
  // Número com DDI: 12 ou 13 dígitos começando com 55 ficam como estão; 10 ou 11 ganham o 55.
  function intl(num) {
    var n = digits(num);
    if ((n.length === 12 || n.length === 13) && n.indexOf('55') === 0) return n;
    if (n.length === 10 || n.length === 11) return '55' + n;
    return '';
  }
  function waLink(num, text) {
    var n = intl(num);
    if (!n) return '';
    return 'https://wa.me/' + n + (text ? '?text=' + encodeURIComponent(text) : '');
  }
  // Telefone: com DDD vira +55...; sem DDD (8 ou 9 dígitos) disca como está.
  function telLink(num) {
    var n = intl(num);
    if (n) return 'tel:+' + n;
    n = digits(num);
    return (n.length === 8 || n.length === 9) ? 'tel:' + n : '';
  }
  function instaLink(u) { return /^[A-Za-z0-9._]{1,30}$/.test(u || '') ? 'https://instagram.com/' + u : ''; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toLocalInput(d) { return d ? d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) : ''; }
  function fromLocalInput(v) { if (!v) return null; var d = new Date(v); return isNaN(d) ? null : d; }
  function dueLabel(d) {
    var now = new Date();
    if (sameDay(d, now)) return 'hoje às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    var tm = new Date(now); tm.setDate(tm.getDate() + 1);
    if (sameDay(d, tm)) return 'amanhã';
    return fmtDate(d);
  }
  function slugify(v) {
    return String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  }
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? resolve() : reject(); } catch (e) { reject(e); }
      ta.remove();
    });
  }
  function saveErr(err) {
    console.error(err);
    toast(err && err.code === 'permission-denied'
      ? 'O banco recusou a gravação. Confira se as regras novas foram publicadas.'
      : 'Não foi possível salvar. Tente de novo.', true);
  }

  // =================================================================
  // Filtros na URL (#crm?etapa=...&nicho=...)
  // =================================================================
  var HASH_KEYS = { etapa: 'etapa', niche: 'nicho', origin: 'origem', channel: 'canal', site: 'site', resp: 'resp', fila: 'fila', quick: 'ver', q: 'busca' };
  function readHash() {
    var h = location.hash;
    if (h.indexOf('#crm') !== 0) return;
    var qs = h.split('?')[1] || '';
    qs.split('&').forEach(function (pair) {
      var kv = pair.split('='); if (!kv[0]) return;
      Object.keys(HASH_KEYS).forEach(function (k) {
        if (HASH_KEYS[k] === kv[0]) F[k] = decodeURIComponent((kv[1] || '').replace(/\+/g, ' ')).slice(0, 80);
      });
    });
  }
  function writeHash() {
    var parts = [];
    Object.keys(HASH_KEYS).forEach(function (k) { if (F[k]) parts.push(HASH_KEYS[k] + '=' + encodeURIComponent(F[k])); });
    var h = '#crm' + (parts.length ? '?' + parts.join('&') : '');
    if (location.hash !== h) {
      try { history.replaceState(null, '', location.pathname + location.search + (parts.length ? h : '')); } catch (e) {}
    }
  }

  // =================================================================
  // Início
  // =================================================================
  A.register({
    start: function () {
      try { view = localStorage.getItem(STORE_VIEW) || 'board'; } catch (e) {}
      if (['board', 'list', 'sources'].indexOf(view) === -1) view = 'board';
      readHash();
      $('#leadSearch').value = F.q;
      unsubLeads = A.onLeads(function (list) {
        allLeads = list;
        leads = list.filter(function (l) { return !hidden(l); });
        render();
        syncFinUi();
        if (openId && mode === 'view') {
          var l = find(openId);
          if (l) fill(l); else A.closeDrawer($('#leadDrawer'));
        }
      });
      syncFinUi();
    },
    stop: function () {
      if (unsubLeads) unsubLeads();
      unsubLeads = null;
      if (unsubInter) unsubInter();
      unsubInter = null;
      if (unsubDocs) unsubDocs();
      unsubDocs = null;
    }
  });

  function find(id) { return leads.find(function (x) { return x.id === id; }); }

  // Filtro vindo da aba Metas (#crm?ver=metas-reunioes): os leads que entraram na conta do mês
  var METAS_LABEL = { abordagens: 'Abordagens', respostas: 'Responderam', reunioes: 'Reuniões', propostas: 'Propostas', vendas: 'Vendas' };
  function metasStage() {
    var k = F.quick.indexOf('metas-') === 0 ? F.quick.slice(6) : '';
    return METAS_LABEL[k] ? k : '';
  }

  // Outros módulos (Prospecção) abrem um lead no CRM
  A.crm = {
    assumirItem: assumirItem,
    // Fase 7: usados pela importação em lote
    qualCheck: function (l) { return qualCheck(l); },
    field: function (k) { return FIELDS.filter(function (f) { return f.k === k; })[0] || null; },
    cleanField: function (k, raw) { var f = FIELDS.filter(function (x) { return x.k === k; })[0]; return f ? clean(f, raw) : { ok: false }; },
    passagem: function (from, to, text) { return passagem(from, to, text); },
    showSoEmail: function () {
      F.niche = F.origin = F.channel = F.site = F.resp = F.fila = F.etapa = F.q = '';
      $('#leadSearch').value = '';
      F.quick = 'so-email';
      A.setTab('leads');
      render();
    },
    open: function (id) { A.setTab('leads'); setTimeout(function () { openLead(id); }, 50); },
    // Abre o CRM só com os leads que contam numa etapa da meta do mês
    showMetas: function (etapa) {
      F.niche = F.origin = F.channel = F.site = F.resp = F.fila = F.etapa = F.q = '';
      $('#leadSearch').value = '';
      F.quick = METAS_LABEL[etapa] ? 'metas-' + etapa : '';
      A.setTab('leads');
      render();
    },
    // Abre o CRM filtrado por estado da frente (#crm?fila=...), a partir da aba CronOS
    showFila: function (fila, quick) {
      F.niche = F.origin = F.channel = F.site = F.resp = F.etapa = F.q = '';
      $('#leadSearch').value = '';
      F.fila = FILA_FULL[fila] ? fila : '';
      F.quick = quick && QUICK_FRENTE[quick] ? quick : '';
      A.setTab('leads');
      render();
    }
  };

  // =================================================================
  // Renderização geral
  // =================================================================
  function render() {
    var counts = {};
    STAGES.forEach(function (s) { counts[s.id] = 0; });
    var late = 0, today = 0, sent = 0, approve = 0, novos = 0;
    leads.forEach(function (l) {
      var st = stageOf(l);
      counts[st]++;
      if (isLate(l)) late++;
      if (isToday(l)) today++;
      if (sentToday(l)) sent++;
      if (needsApproval(l)) approve++;
      if (st === 'novo') novos++;
    });

    $('#kLate').textContent = late;
    $('#kToday').textContent = today;
    $('#kSent').textContent = sent;
    $('#kApprove').textContent = approve;
    $$('#crmAlerts [data-quick]').forEach(function (b) {
      var on = F.quick === b.dataset.quick;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var ms = metasStage(), mbar = $('#crmMetasBar'), fq = QUICK_FRENTE[F.quick] ? F.quick : '';
    mbar.hidden = !ms && !fq && !F.fila && !F.resp;
    if (ms) {
      var mn = A.now().toLocaleDateString('pt-BR', { month: 'long' });
      $('#crmMetasText').textContent = 'Mostrando os leads que contam em ' + METAS_LABEL[ms] + ' na meta de ' + mn + '.';
    } else if (fq || F.fila || F.resp) {
      var parts = [];
      if (fq === 'fila-atendimento') parts.push('fila do atendimento, mais antigos primeiro');
      if (fq === 'meus-prospeccao') parts.push('leads da Prospecção');
      if (fq === 'so-email') parts.push('leads Só e-mail (fora da fila do WhatsApp, abordagem por e-mail do Atendimento)');
      if (fq === 'meus-atendimento') parts.push('leads do Atendimento');
      if (F.fila) parts.push('estado: ' + FILA_FULL[F.fila]);
      if (F.resp) parts.push('responsável: ' + (F.resp === 'sem' ? 'sem responsável' : OWNERS[F.resp] || F.resp));
      $('#crmMetasText').textContent = 'Mostrando ' + parts.join(', ') + '.';
    }
    var badge = $('#newBadge');
    badge.hidden = !approve;
    badge.textContent = approve;
    document.title = (novos ? '(' + novos + ') ' : '') + 'CronOS | Cron Web Studio';

    // Etapas (contagem e filtro)
    var sHtml = '<button class="stage-chip' + (!F.etapa ? ' is-active' : '') + '" data-etapa="" aria-pressed="' + (!F.etapa) + '">Todas <b>' + leads.length + '</b></button>';
    STAGES.forEach(function (s) {
      var on = F.etapa === s.id;
      sHtml += '<button class="stage-chip' + (on ? ' is-active' : '') + '" data-etapa="' + s.id + '" style="--c:' + s.c + '" aria-pressed="' + on + '">' + s.label + ' <b>' + counts[s.id] + '</b></button>';
    });
    $('#crmStages').innerHTML = sHtml;

    renderFilterOptions();

    var soView = F.quick === 'so-email';
    $$('#tab-leads .viewsw [data-view]').forEach(function (b) { b.setAttribute('aria-pressed', !soView && b.dataset.view === view ? 'true' : 'false'); });
    $('#soEmailBtn').setAttribute('aria-pressed', soView ? 'true' : 'false');
    $('#soEmailCount').textContent = leads.filter(A.isSoEmail).length;
    $('#crmBoard').hidden = soView || view !== 'board';
    $('#crmList').hidden = soView || view !== 'list';
    $('#crmSources').hidden = soView || view !== 'sources';
    $('#crmStages').hidden = soView || view === 'sources';
    $('#crmSoEmail').hidden = !soView;

    var rows = filtered();
    if (soView) { renderSoEmail(rows); mbar.hidden = true; $('#leadsEmpty').hidden = true; writeHash(); return; }
    if (view === 'board') renderBoard(rows);
    if (view === 'list') renderList(rows);
    if (view === 'sources') renderSources(rows);

    var empty = $('#leadsEmpty');
    empty.hidden = view === 'sources' || rows.length > 0;
    $('p', empty).textContent = leads.length ? 'Nenhum lead com esses filtros.'
      : 'Nenhum lead por aqui ainda. Quando alguém preencher o formulário do site, ou você cadastrar um lead, ele aparece aqui na hora.';
    if (view === 'board' && !rows.length) $('#crmBoard').hidden = true;
    writeHash();
  }

  function filtered() {
    var q = F.q.toLowerCase().replace(/[()\-\s@]/g, '');
    return leads.filter(function (l) {
      if (F.etapa && stageOf(l) !== F.etapa) return false;
      if (F.niche && (l.niche || '') !== F.niche) return false;
      if (F.origin && originOf(l) !== F.origin) return false;
      if (F.channel && (l.channel || '') !== F.channel) return false;
      if (F.site && (l.siteStatus || '') !== F.site) return false;
      if (F.resp && (F.resp === 'sem' ? !!OWNERS[l.owner] : l.owner !== F.resp)) return false;
      if (F.fila && A.frenteOf(l) !== F.fila) return false;
      if (F.quick === 'fila-atendimento' && A.frenteOf(l) !== 'pronto') return false;
      if (F.quick === 'meus-prospeccao' && A.frenteOf(l) !== 'prospeccao') return false;
      if (F.quick === 'meus-atendimento' && A.frenteOf(l) !== 'atendimento') return false;
      if (F.quick === 'so-email' && !A.isSoEmail(l)) return false;
      if (F.quick === 'vencidos' && !isLate(l)) return false;
      if (F.quick === 'hoje' && !isToday(l)) return false;
      if (F.quick === 'aprovar' && !needsApproval(l)) return false;
      if (metasStage() && !(window.CRON_METAS && window.CRON_METAS.leadIn(l, metasStage(), A.now()))) return false;
      if (!q) return true;
      var hay = [l.company, l.name, l.legalName, l.whatsapp, l.phone, l.instagram, l.email, l.companyEmail, l.niche, l.message,
        l.cnpjEmail, l.cnpjPhone, l.linkedin, l.companyLinkedin, l.facebook, l.address, l.currentSite,
        l.disqualifyReason, l.formatReason, l.brand ? l.brand.tagline : '', l.brand ? l.brand.mainService : '']
        .join(' ').toLowerCase().replace(/[()\-\s@]/g, '');
      return hay.indexOf(q) !== -1;
    }).sort(function (a, b) {
      // fila do atendimento: mais antigos primeiro (por funnelAt.pronto)
      if (F.quick === 'fila-atendimento' || F.fila === 'pronto') return (prontoAt(a) || 0) - (prontoAt(b) || 0);
      if (F.quick === 'so-email') return (toDate(a.createdAt) || 0) - (toDate(b.createdAt) || 0);
      var da = due(a), db = due(b);
      if (da && db) return da - db;
      if (da) return -1;
      if (db) return 1;
      return (toDate(b.createdAt) || 0) - (toDate(a.createdAt) || 0);
    });
  }

  function renderFilterOptions() {
    var niches = {};
    leads.forEach(function (l) { if (l.niche) niches[l.niche] = 1; });
    var opt = function (list, cur, all) {
      return '<option value="">' + all + '</option>' + list.map(function (o) {
        return '<option value="' + esc(o[0]) + '"' + (o[0] === cur ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
      }).join('');
    };
    $('#fNiche').innerHTML = opt(Object.keys(niches).sort().map(function (n) { return [n, humanize(n)]; }), F.niche, 'Todos os nichos');
    $('#fOrigin').innerHTML = opt(Object.keys(ORIGINS).map(function (k) { return [k, ORIGINS[k]]; }), F.origin, 'Todas as origens');
    $('#fChannel').innerHTML = opt(Object.keys(CHANNELS).map(function (k) { return [k, CHANNELS[k]]; }), F.channel, 'Todos os canais');
    $('#fSite').innerHTML = opt(Object.keys(SITE_ST).map(function (k) { return [k, SITE_ST[k]]; }), F.site, 'Qualquer situação');
    $('#fResp').innerHTML = opt(Object.keys(OWNERS).map(function (k) { return [k, OWNERS[k]]; }).concat([['sem', 'Sem responsável']]), F.resp, 'Qualquer responsável');
    $('#fFila').innerHTML = opt(Object.keys(FILA_FULL).map(function (k) { return [k, FILA_FULL[k]]; }), F.fila, 'Qualquer estado');
    var n = ['niche', 'origin', 'channel', 'site', 'resp', 'fila'].filter(function (k) { return F[k]; }).length;
    $('#filtersCount').hidden = !n;
    $('#filtersCount').textContent = n;
  }

  // ---------- Quadro ----------
  function stageSelect(l) {
    var st = stageOf(l);
    return '<select class="stage-sel" data-stage-for="' + esc(l.id) + '" aria-label="Mover ' + esc(title(l)) + ' para outra etapa">' +
      STAGES.map(function (s) { return '<option value="' + s.id + '"' + (s.id === st ? ' selected' : '') + '>' + s.label + '</option>'; }).join('') +
      '</select>';
  }

  function cardHtml(l) {
    var o = originOf(l), d = due(l);
    var chips = [];
    if (l.niche) chips.push('<span class="chip">' + esc(humanize(l.niche)) + '</span>');
    if (l.channel && CHANNELS[l.channel]) chips.push('<span class="chip">' + CHANNELS[l.channel] + '</span>');
    if (l.siteStatus && SITE_ST[l.siteStatus]) chips.push('<span class="chip chip--site-' + l.siteStatus + '">' + SITE_ST[l.siteStatus] + '</span>');
    if (needsApproval(l)) chips.push('<span class="chip chip--lime">Aprovar mensagem</span>');
    var next = '';
    if (l.nextStep && (l.nextStep.text || d)) {
      next = '<p class="card__next' + (isLate(l) ? ' is-late' : (d && sameDay(d, new Date()) ? ' is-today' : '')) + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>' +
        '<span>' + esc(l.nextStep.text || 'Próximo passo') + (d ? ' · ' + esc(dueLabel(d)) : '') + '</span></p>';
    }
    var meet = toDate(l.meetingAt);
    if (meet && meet > new Date()) next += '<p class="card__next is-meet"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg><span>Reunião ' + esc(dueLabel(meet)) + '</span></p>';
    var sub = l.company && l.name ? l.name + (l.role ? ' · ' + l.role : '') : (l.role || '');
    var ft = frenteTag(l);
    if (ft) chips.unshift(ft);
    return '<article class="card" data-id="' + esc(l.id) + '"' + marks(l) + (canDrag ? ' draggable="true"' : '') + '>' +
      '<button class="card__open" data-open="' + esc(l.id) + '" aria-label="Abrir ' + esc(title(l)) + '"></button>' +
      '<div class="card__top"><strong>' + esc(title(l)) + '</strong><span class="ob ob--' + o + '">' + ORIGINS[o] + '</span></div>' +
      (sub ? '<p class="card__sub">' + esc(sub) + '</p>' : '') +
      (chips.length ? '<div class="card__chips">' + chips.join('') + '</div>' : '') +
      next +
      '<div class="card__foot"><span class="card__age">' + esc(ago(toDate(l.stageAt || l.updatedAt || l.createdAt))) + ' na etapa</span>' + stageSelect(l) + '</div>' +
    '</article>';
  }

  function renderBoard(rows) {
    var cols = F.etapa ? [BY[F.etapa]] : STAGES;
    $('#crmBoard').innerHTML = cols.map(function (s) {
      var items = rows.filter(function (l) { return stageOf(l) === s.id; });
      return '<section class="col" data-col="' + s.id + '" aria-label="' + s.label + '">' +
        '<header class="col__head" style="--c:' + s.c + '"><span>' + s.label + '</span><b>' + items.length + '</b></header>' +
        '<div class="col__list">' + (items.length ? items.map(cardHtml).join('') : '<p class="col__empty">Nada aqui.</p>') + '</div>' +
      '</section>';
    }).join('');
  }

  // ---------- Lista ----------
  // Último contato conhecido sem abrir o histórico: envio gravado ou mudança de etapa
  function lastContactAt(l) {
    var sent = l.draft && toDate(l.draft.sentAt);
    if (sent) return sent;
    if (stageOf(l) !== 'novo') return toDate(l.stageAt || l.updatedAt);
    return null;
  }
  function canClaimSoEmail(l) {
    if (!l || !A.isSoEmail(l) || CLOSED[stageOf(l)]) return false;
    if (l.owner === 'atendimento') return false;
    return A.isFull() || A.frente === 'gerente' || A.frente === 'atendimento';
  }
  // Visão Só e-mail: mais antigos primeiro; próximo passo e último contato quando houver
  function renderSoEmail(rows) {
    rows = rows.slice().sort(function (a, b) { return (toDate(a.createdAt) || 0) - (toDate(b.createdAt) || 0); });
    $('#soEmailRows').innerHTML = rows.map(function (l) {
      var mail = l.email || l.companyEmail || '';
      var st = stageOf(l), sit = st === 'perdido' ? 'Perdido' + (l.lostReason ? ': ' + A.reasonLabel(l.lostReason) : '') : (OWNERS[l.owner] ? 'Com ' + OWNERS[l.owner] : BY[st].label);
      var d = toDate(l.createdAt), nd = due(l), last = lastContactAt(l);
      var next = l.nextStep && (l.nextStep.text || nd) ? ((l.nextStep.text || 'Próximo passo') + (nd ? ' · ' + dueLabel(nd) : '')) : '';
      var acomp = [next, last ? 'Último contato: ' + fmtDate(last, true) : ''].filter(Boolean).join(' · ');
      return '<tr data-id="' + esc(l.id) + '"' + marks(l) + '>' +
        '<td><strong>' + esc(title(l)) + '</strong>' + ([l.city, l.state].filter(Boolean).length ? '<br><small>' + esc([l.city, l.state].filter(Boolean).join('/')) + '</small>' : '') + '</td>' +
        '<td>' + (mail ? '<a href="mailto:' + esc(mail) + '">' + esc(mail) + '</a>' : '') + '</td>' +
        '<td class="soemail-fit">' + esc(l.fitReason || '') + '</td>' +
        '<td>' + (d ? fmtDate(d) : '') + '</td>' +
        '<td class="' + (isLate(l) ? 'td-late' : 'td-muted') + '">' + esc(acomp) + '</td>' +
        '<td>' + esc(sit) + '</td>' +
        '<td class="soemail-acts"><button class="btn btn--ghost" type="button" data-so-open="' + esc(l.id) + '">Abrir</button>' +
          (canClaimSoEmail(l) ? '<button class="btn btn--lime" type="button" data-so-assumir="' + esc(l.id) + '">Assumir lead</button>' : '') +
          (l.owner !== 'pedro' && st !== 'perdido' && st !== 'fechado' && (A.isFull() || A.frente === 'gerente') ? '<button class="btn btn--ghost" type="button" data-so-pedro="' + esc(l.id) + '" data-action="passar-pedro">Passar para o Pedro</button>' : '') + '</td>' +
      '</tr>';
    }).join('');
    $('#soEmailEmpty').hidden = rows.length > 0;
    $('#crmSoEmail .table-wrap').hidden = rows.length === 0;
  }

  function renderList(rows) {
    $('#leadRows').innerHTML = rows.map(function (l) {
      var st = BY[stageOf(l)], d = due(l);
      var sub = [l.company && l.name ? l.name : '', l.niche ? humanize(l.niche) : '', fmtPhone(l.whatsapp)].filter(Boolean).join(' · ');
      return '<tr data-id="' + esc(l.id) + '"' + marks(l) + ' class="' + (st.id === 'novo' ? 'is-new' : '') + '" tabindex="0">' +
        '<td><div class="lead-cell"><span class="avatar">' + esc(initials(title(l))) + '</span><div><strong>' + esc(title(l)) + '</strong>' + frenteTag(l) + '<small>' + esc(sub) + '</small></div></div></td>' +
        '<td><span class="pill" style="--c:' + st.c + '">' + st.label + '</span></td>' +
        '<td><span class="src">' + ORIGINS[originOf(l)] + (originOf(l) === 'site' && l.source ? ' · ' + esc(sourceName(l.source)) : '') + '</span></td>' +
        '<td class="' + (isLate(l) ? 'td-late' : 'td-muted') + '">' + (l.nextStep && (l.nextStep.text || d) ? esc((l.nextStep.text || '') + (d ? ' · ' + dueLabel(d) : '')) : 'Sem prazo') + '</td>' +
        '<td class="td-muted">' + (SITE_ST[l.siteStatus] || 'Não avaliado') + '</td>' +
        '<td class="td-muted">' + esc(ago(toDate(l.stageAt || l.updatedAt || l.createdAt))) + '</td>' +
      '</tr>';
    }).join('');
  }

  // ---------- Origens ----------
  function rank(map, nameFn) {
    var list = Object.keys(map).map(function (k) { return { k: k, n: map[k] }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 7);
    var top = list.length ? list[0].n : 1;
    return list.length ? list.map(function (s) {
      return '<li><div class="row"><span>' + esc(nameFn(s.k)) + '</span><b>' + s.n + '</b></div><div class="bar"><i style="width:' + Math.round(s.n / top * 100) + '%"></i></div></li>';
    }).join('') : '<li class="none">Sem dados ainda.</li>';
  }
  function renderSources(rows) {
    var bySrc = {}, byOrigin = {}, byLost = {}, counts = {};
    STAGES.forEach(function (s) { counts[s.id] = 0; });
    rows.forEach(function (l) {
      var o = originOf(l);
      byOrigin[o] = (byOrigin[o] || 0) + 1;
      if (o === 'site') { var k = l.source || 'direto'; bySrc[k] = (bySrc[k] || 0) + 1; }
      counts[stageOf(l)]++;
      if (stageOf(l) === 'perdido' && l.lostReason) byLost[l.lostReason] = (byLost[l.lostReason] || 0) + 1;
    });
    $('#sourceList').innerHTML = rank(bySrc, sourceName);
    $('#originList').innerHTML = rank(byOrigin, function (k) { return ORIGINS[k]; });
    // código e texto antigo com o mesmo rótulo contam juntos
    var byLostLabel = {};
    Object.keys(byLost).forEach(function (k) { var lb = A.reasonLabel(k); byLostLabel[lb] = (byLostLabel[lb] || 0) + byLost[k]; });
    $('#lostList').innerHTML = rank(byLostLabel, function (k) { return k; });
    // Motivos de descarte e desqualificação (fase 7): todos os leads, por código; texto antigo
    // fora da lista entra como "Outro / texto livre"
    var byReason = {}, codes = {};
    A.REASONS.forEach(function (r) { codes[r[0]] = 1; });
    allLeads.forEach(function (l) {
      [l.prospectState === 'descartado' ? l.discardReason : '', l.qualification === 'desqualificado' ? l.disqualifyReason : '', stageOf(l) === 'perdido' ? l.lostReason : '']
        .forEach(function (v) { if (v) { var k = codes[v] ? v : '__outro'; byReason[k] = (byReason[k] || 0) + 1; } });
    });
    $('#reasonsList').innerHTML = rank(byReason, function (k) { return k === '__outro' ? 'Outro / texto livre' : A.reasonLabel(k); });
    $('#funnel').innerHTML = STAGES.map(function (s) {
      return '<div><span style="--c:' + s.c + '">' + s.label + '</span><b>' + counts[s.id] + '</b></div>';
    }).join('');
  }

  // =================================================================
  // Eventos da aba
  // =================================================================
  $('#crmStages').addEventListener('click', function (e) {
    var b = e.target.closest('[data-etapa]');
    if (!b) return;
    F.etapa = F.etapa === b.dataset.etapa ? '' : b.dataset.etapa;
    render();
  });
  $('#crmMetasClear').addEventListener('click', function () { F.quick = F.fila = F.resp = ''; render(); });
  $('#soEmailBtn').addEventListener('click', function () { F.quick = F.quick === 'so-email' ? '' : 'so-email'; render(); });
  $('#soEmailClose').addEventListener('click', function () { F.quick = ''; render(); });
  $('#soEmailRows').addEventListener('click', function (e) {
    var o = e.target.closest('[data-so-open]'), p = e.target.closest('[data-so-pedro]'), a = e.target.closest('[data-so-assumir]');
    if (o) { openLead(o.dataset.soOpen); return; }
    if (a) {
      var la = find(a.dataset.soAssumir);
      if (!la || !canClaimSoEmail(la)) return;
      a.disabled = true;
      claimSoEmail(la).then(function () { toast('Lead assumido pelo atendimento'); })
        .catch(function (err) { saveErr(err); a.disabled = false; });
      return;
    }
    if (!p) return;
    var l = find(p.dataset.soPedro);
    if (!l) return;
    p.disabled = true;
    api.updateLead(l.id, { owner: 'pedro' }, [passagem(OWNERS[l.owner] ? l.owner : '', 'pedro', 'Passado para o Pedro (Só e-mail).')])
      .then(function () { toast('Lead com o Pedro'); })
      .catch(function (err) { saveErr(err); p.disabled = false; });
  });
  $('#crmAlerts').addEventListener('click', function (e) {
    var b = e.target.closest('[data-quick]');
    if (!b) return;
    F.quick = F.quick === b.dataset.quick ? '' : b.dataset.quick;
    render();
  });
  $$('#tab-leads .viewsw [data-view]').forEach(function (b) {
    b.addEventListener('click', function () {
      view = b.dataset.view;
      if (F.quick === 'so-email') F.quick = '';
      try { localStorage.setItem(STORE_VIEW, view); } catch (e) {}
      render();
    });
  });
  $('#leadSearch').addEventListener('input', function () { F.q = this.value.trim().slice(0, 80); render(); });
  $('#filtersToggle').addEventListener('click', function () {
    var box = $('#crmFilters'), open = box.hidden;
    box.hidden = !open;
    this.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  [['#fNiche', 'niche'], ['#fOrigin', 'origin'], ['#fChannel', 'channel'], ['#fSite', 'site'], ['#fResp', 'resp'], ['#fFila', 'fila']].forEach(function (p) {
    $(p[0]).addEventListener('change', function () { F[p[1]] = this.value; render(); });
  });
  $('#filtersClear').addEventListener('click', function () {
    F.niche = F.origin = F.channel = F.site = F.resp = F.fila = F.quick = F.etapa = F.q = '';
    $('#leadSearch').value = '';
    render();
  });
  $('#crmSettingsBtn').addEventListener('click', function () {
    var box = $('#crmSettings'), open = box.hidden;
    box.hidden = !open;
    this.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  $('#migrateBtn').addEventListener('click', function () {
    var btn = this;
    confirmBox('Atualizar etapas antigas?', 'Os leads com a etapa "contato" passam a gravar "Em conversa". Nada é apagado e dá para rodar de novo sem problema.', 'Atualizar')
      .then(function (ok) {
        if (!ok) return;
        btn.disabled = true;
        $('#migrateInfo').textContent = 'Atualizando…';
        api.migrateLegacyStatus().then(function (n) {
          $('#migrateInfo').textContent = n ? n + (n === 1 ? ' lead atualizado.' : ' leads atualizados.') : 'Nenhum lead com etapa antiga.';
        }).catch(function (err) { $('#migrateInfo').textContent = ''; saveErr(err); })
          .then(function () { btn.disabled = false; });
      });
  });

  // Quadro: abrir card, trocar etapa pelo seletor, arrastar no computador
  var board = $('#crmBoard');
  board.addEventListener('click', function (e) {
    var b = e.target.closest('[data-open]');
    if (b) openLead(b.dataset.open);
  });
  board.addEventListener('change', function (e) {
    var sel = e.target.closest('[data-stage-for]');
    if (!sel) return;
    var l = find(sel.dataset.stageFor);
    if (l) changeStage(l, sel.value).then(function (ok) { if (!ok) sel.value = stageOf(l); });
  });
  if (canDrag) {
    var dragId = null;
    board.addEventListener('dragstart', function (e) {
      var card = e.target.closest('.card');
      if (!card) return;
      dragId = card.dataset.id;
      card.classList.add('is-drag');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', dragId); } catch (err) {}
    });
    board.addEventListener('dragend', function (e) {
      var card = e.target.closest('.card');
      if (card) card.classList.remove('is-drag');
      $$('.col.is-over', board).forEach(function (c) { c.classList.remove('is-over'); });
    });
    board.addEventListener('dragover', function (e) {
      var col = e.target.closest('.col');
      if (!col || !dragId) return;
      e.preventDefault();
      $$('.col.is-over', board).forEach(function (c) { if (c !== col) c.classList.remove('is-over'); });
      col.classList.add('is-over');
    });
    board.addEventListener('drop', function (e) {
      var col = e.target.closest('.col');
      if (!col || !dragId) return;
      e.preventDefault();
      col.classList.remove('is-over');
      var l = find(dragId);
      dragId = null;
      if (l) changeStage(l, col.dataset.col);
    });
  }

  $('#leadRows').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-id]');
    if (tr) openLead(tr.dataset.id);
  });
  $('#leadRows').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var tr = e.target.closest('tr[data-id]');
    if (tr) openLead(tr.dataset.id);
  });

  // =================================================================
  // Etapas
  // =================================================================
  // Resolve true se mudou. Mover para Perdido pede o motivo.
  function changeStage(l, to) {
    var from = stageOf(l);
    if (!BY[to] || to === from && l.status === to) return Promise.resolve(false);
    var ask = to === 'perdido'
      ? A.reasonBox('Por que foi perdido?', 'O motivo ajuda a entender o que ajustar na abordagem.', { first: ['sem_retorno'], value: l.lostReason || '' })
      : to === 'fechado' ? askValor(l) : Promise.resolve('');
    return ask.then(function (reason) {
      if (reason === null) return false;
      var now = api.now();
      // funil: só as datas que faltam (primeira vez em cada etapa; nunca sobrescreve)
      var data = Object.assign({ status: to, stageAt: now }, A.funnelPatch(l, to, now));
      // Só e-mail abordado entra no funil (deixa de contar como desqualificado)
      if (A.isSoEmail(l) && to !== 'perdido' && to !== from) Object.assign(data, soEmailFunnelPatch(l, now));
      if (to === 'perdido') {
        data.lostReason = reason.slice(0, 300);
        // sem retorno: nova tentativa em 90 dias (o próximo passo pode ser editado na ficha)
        if (reason === 'sem_retorno') data.nextStep = { text: 'Nova tentativa', dueAt: new Date(A.now().getTime() + 90 * 86400000) };
      }
      // O valor vai numa segunda gravação, depois da etapa e do funil: uma gravação com funil e
      // valor juntos pesa mais nas regras. Se o valor falhar, a venda continua registrada.
      var valor = to === 'fechado' && typeof reason === 'number' ? reason : null;
      return api.updateLead(l.id, data, [{ type: 'mudanca_etapa', from: from, to: to }])
        .then(function () {
          var after = Object.assign({}, l, { status: to });
          var clienteJob = Promise.resolve();
          if (A.clientes && A.clientes.ensureFromLead && (to === 'fechado' || from === 'fechado')) {
            clienteJob = A.clientes.ensureFromLead(after, true).catch(function (err) { console.error(err); });
          }
          return clienteJob.then(function () {
            if (valor === null) { toast('Etapa: ' + BY[to].label); return true; }
            return api.updateLead(l.id, { valor: valor }).then(function () {
              toast('Etapa: ' + BY[to].label);
              return true;
            }, function (err) {
              console.error(err);
              toast('Venda registrada; o valor não foi gravado, edite na ficha.', true);
              return true;
            });
          });
        })
        .catch(function (err) { saveErr(err); return false; });
    });
  }

  // Valor do projeto ao fechar (opcional). Resolve com o número, '' (sem valor) ou null (cancelou).
  function parseMoney(raw) {
    var s = String(raw || '').replace(/R\$|\s/g, '');
    if (!s) return null;
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');   // 4.500 ou 4.500,00
    else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');                                     // 4500,00
    else if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;                                          // 4500 ou 4500.5
    var v = Math.round(Number(s) * 100) / 100;
    return isFinite(v) ? v : null;
  }
  function fmtMoney(v) { return v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
  function askValor(l) {
    var ask = function (val) {
      return promptBox('Valor do projeto (opcional)', 'Em reais. Pode deixar em branco e preencher depois na ficha do lead.',
        { yes: 'Fechar', placeholder: 'Ex.: 4.500,00', max: 20, value: val }).then(function (txt) {
        if (txt === null || txt === '') return txt;
        var v = parseMoney(txt);
        if (v === null || v < 0 || v > 10000000) { toast('Valor inválido. Use, por exemplo, 4.500,00.', true); return ask(txt); }
        return v;
      });
    };
    return ask(typeof l.valor === 'number' ? fmtMoney(l.valor) : '');
  }

  // =================================================================
  // Gaveta do lead
  // =================================================================
  var drawer = $('#leadDrawer');
  drawer.addEventListener('drawer:closed', function () {
    openId = null;
    if (unsubInter) unsubInter();
    unsubInter = null;
    interList = [];
  });

  // Depois de salvar, redesenha com o que está no banco (a escuta pode ter chegado antes)
  function refill(key) {
    dirty[key] = false;
    var l = find(openId);
    if (l && mode === 'view') fill(l);
  }

  function resetDirty() { dirty = { next: false, draft: false, form: false, notes: false }; }

  function openLead(id) {
    var l = find(id);
    if (!l) return;
    if (unsubInter) unsubInter();
    if (unsubDocs) unsubDocs();
    openId = id;
    mode = 'view';
    resetDirty();
    interList = [];
    docList = [];
    setMode('view');
    fill(l);
    A.openDrawer(drawer);
    unsubInter = api.watchInteractions(id, function (list) {
      interList = list;
      renderTimeline();
    }, function (err) { console.error(err); });
    unsubDocs = api.watchDocuments(id, function (list) {
      docList = list;
      renderDocs();
      var l2 = find(openId);
      if (l2) setLocked(!!lockedFor(l2));
    }, function (err) { console.error(err); });
  }

  function setMode(m) {
    mode = m;
    $('#ldView').hidden = m !== 'view';
    $('#ldView2').hidden = m !== 'view';
    $('#ldCreate').hidden = m !== 'create';
    $('#ldSave').textContent = m === 'create' ? 'Cadastrar lead' : 'Salvar dados';
    $('#ldSavePronto').hidden = true;
    $('#ldDup').innerHTML = '';
    $('#ldFormMsg').textContent = '';
    $('#ldSaved').textContent = '';
  }

  $('#newLead').addEventListener('click', function () {
    if (unsubInter) unsubInter();
    unsubInter = null;
    if (unsubDocs) unsubDocs();
    unsubDocs = null;
    openId = null;
    resetDirty();
    setMode('create');
    $('#ldDate').textContent = 'Cadastro manual';
    $('#ldName').textContent = 'Novo lead';
    $('#ldSub').textContent = 'Indicação ou contato que chegou fora do site.';
    $('#ldCreateStage').innerHTML = STAGES.filter(function (s) { return !CLOSED[s.id]; }).map(function (s) {
      return '<option value="' + s.id + '">' + s.label + '</option>';
    }).join('');
    $('#ldCreateOrigin').value = A.frente === 'prospeccao' ? 'prospeccao' : 'manual';
    $('#ldFrente').innerHTML = '';
    setLocked(false);
    renderFields({ owner: defaultOwner($('#ldCreateOrigin').value) }, true);
    syncCreateOrigin();
    A.openDrawer(drawer);
    setTimeout(function () { var c = $('#ldForm [name="company"]'); if (c) c.focus(); }, 300);
  });

  function fill(l) {
    var created = toDate(l.createdAt);
    var o = originOf(l);
    $('#ldDate').textContent = (o === 'site' ? 'Recebido ' : 'Cadastrado ') + fmtDate(created, true);
    $('#ldName').textContent = title(l);
    var sub = [l.company && l.name ? l.name : '', l.role, ORIGINS[o] + (o === 'site' && l.source ? ' · ' + sourceName(l.source) : '')].filter(Boolean).join(' · ');
    $('#ldSub').textContent = sub;

    renderActions(l);

    // Etapa
    var st = stageOf(l);
    $('#ldStage').innerHTML = STAGES.map(function (s) {
      return '<option value="' + s.id + '"' + (s.id === st ? ' selected' : '') + '>' + s.label + '</option>';
    }).join('');
    var lost = $('#ldLost');
    lost.hidden = !(st === 'perdido' && l.lostReason);
    lost.textContent = l.lostReason ? 'Motivo: ' + A.reasonLabel(l.lostReason) : '';

    // Próximo passo
    if (!dirty.next) {
      $('#ldNextText').value = l.nextStep && l.nextStep.text || '';
      $('#ldNextDue').value = toLocalInput(due(l));
      $('#ldMeeting').value = toLocalInput(toDate(l.meetingAt));
    }
    $('#ldNextDone').hidden = !l.nextStep;

    // Mensagem
    if (!dirty.draft) {
      var dr = l.draft || {};
      draftChannel = dr.channel || l.channel || (l.whatsapp ? 'whatsapp' : (l.instagram ? 'instagram' : 'email'));
      $('#ldDraftText').value = dr.text || (o === 'site' ? suggest(l) : '');
    }
    renderDraftState(l);

    // Qualificação, marca, kit e site modelo
    if (A.previews) A.previews.mount($('#ldModelo'), l.id);

    // Campos
    if (!dirty.form) renderFields(l, false);
    renderFrente(l);
    renderDocs();
    if (A.projetos) {
      var pb = $('#ldProjetoBody');
      if (pb) pb.dataset.lead = l.id;
      A.projetos.mountLead(l);
    }

    // Dados do site
    $('#ldMsgWrap').hidden = !l.message;
    $('#ldMsg').textContent = l.message || '';
    var utm = l.utm || {};
    var utmTxt = Object.keys(utm).map(function (k) { return k + ': ' + utm[k]; }).join(' · ');
    var facts = [
      o === 'site' ? ['Botão do site', sourceName(l.source) + (l.sourceLabel ? ' (“' + l.sourceLabel + '”)' : ''), true] : null,
      l.project ? ['Projeto de referência', l.project, true] : null,
      utmTxt ? ['Campanha (UTM)', utmTxt, true] : null,
      l.referrer ? ['Veio de', l.referrer, true] : null,
      l.sources ? ['De onde veio cada dado', Object.keys(l.sources).map(function (k) { return k + ': ' + (DATA_SRC[l.sources[k]] || l.sources[k]); }).join(' · '), true] : null,
      l.updatedAt ? ['Última atualização', fmtDate(toDate(l.updatedAt), true)] : null
    ].filter(Boolean);
    $('#ldFacts').hidden = !facts.length;
    $('#ldFacts').innerHTML = facts.map(function (f) {
      return '<div class="' + (f[2] ? 'full' : '') + '"><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>';
    }).join('');

    if (!dirty.notes) {
      $('#ldNotes').value = l.notes || '';
      $('#ldNotesSaved').textContent = '';
    }

    var cAt = toDate(l.consentAt);
    $('#ldConsentBox').hidden = !('consent' in l);
    $('#ldConsent').textContent = (l.consent ? 'Aceito' : 'Não registrado') +
      (cAt ? ' em ' + fmtDate(cAt, true) : '') + (l.consentText ? '. Texto: “' + l.consentText + '”' : '') +
      (l.page ? ' Página: ' + l.page : '');
    renderTimeline();
  }

  function suggest(l) {
    return 'Oi, ' + (firstName(l.name) || 'tudo bem') + '! Aqui é o Pedro, da Cron. Recebi seu contato pelo site' +
      (l.project ? ' sobre um projeto como o da ' + l.project : '') + '. Me conta um pouco de como funciona a ' + (l.company || 'empresa') + ' hoje?';
  }

  var ICONS = {
    wa: '<svg viewBox="0 0 24 24"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8L4 20Z"/></svg>',
    insta: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3.6"/><circle cx="16.8" cy="7.2" r=".6"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
    mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/></svg>',
    tel: '<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/></svg>',
    url: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>',
    preview: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="14" rx="2.5"/><path d="M3 9h18M8 21h8"/></svg>'
  };

  function renderActions(l) {
    var dr = l.draft || {};
    var link = function (t) { return A.previews ? A.previews.resolveLink(t, dr.previewId || l.previewId) : t; };
    var text = dr.approved ? link(dr.text) : '';
    var html = '';
    var wa = waLink(l.whatsapp, text);
    if (wa) html += '<a class="btn btn--lime" href="' + esc(wa) + '" target="_blank" rel="noopener noreferrer">' + ICONS.wa + 'Abrir WhatsApp</a>';
    var ig = instaLink(l.instagram);
    if (ig) html += '<a class="btn btn--ghost" href="' + esc(ig) + '" target="_blank" rel="noopener noreferrer">' + ICONS.insta + 'Abrir Instagram</a>';
    if (dr.text) html += '<button class="btn btn--ghost" type="button" data-copy-draft>' + ICONS.copy + 'Copiar mensagem</button>';
    var em = l.email || l.companyEmail;
    if (em) html += '<a class="btn btn--ghost" href="mailto:' + esc(em) + '?subject=' + encodeURIComponent('Cron Web Studio') + (text && dr.channel === 'email' ? '&body=' + encodeURIComponent(text) : '') + '">' + ICONS.mail + 'E-mail</a>';
    var tel = telLink(l.phone) || telLink(l.whatsapp);
    if (tel) html += '<a class="btn btn--ghost" href="' + esc(tel) + '">' + ICONS.tel + 'Ligar</a>';
    if (l.previewId && /^[A-Za-z0-9]{1,40}$/.test(l.previewId) && A.previews) html += '<a class="btn btn--ghost" href="' + esc(A.previews.previewUrl(l.previewId)) + '" target="_blank" rel="noopener">' + ICONS.preview + 'Abrir prévia</a>';
    $('#ldActions').innerHTML = html || '<p class="muted">Sem contato cadastrado. Preencha WhatsApp, Instagram ou e-mail abaixo.</p>';
  }

  $('#ldActions').addEventListener('click', function (e) {
    if (!e.target.closest('[data-copy-draft]')) return;
    var l = find(openId);
    var t = $('#ldDraftText').value.trim() || (l && l.draft && l.draft.text) || '';
    if (A.previews && l) t = A.previews.resolveLink(t, (l.draft && l.draft.previewId) || l.previewId);
    copy(t).then(function () { toast('Mensagem copiada'); }, function () { toast('Não foi possível copiar.', true); });
  });

  // =================================================================
  // Frentes (fase 6): faixa da frente, ações de passagem, qualificação e duplicados
  // =================================================================
  // Qualificação mínima para "pronto" (as regras conferem uma versão mais leve)
  var CH_CONTACT = {
    whatsapp: [['whatsapp', 'phone'], 'WhatsApp ou telefone (o canal é WhatsApp)'],
    instagram: [['instagram'], 'Instagram (o canal é Instagram)'],
    email: [['email', 'companyEmail'], 'e-mail (o canal é E-mail)'],
    linkedin: [['linkedin', 'companyLinkedin'], 'LinkedIn (o canal é LinkedIn)']
  };
  function qualCheck(l) {
    var miss = [], warn = [];
    var has = function (k) { return !!String(l[k] || '').trim(); };
    if (String(l.company || '').trim().length < 2) miss.push('empresa');
    if (!has('city')) miss.push('cidade');
    if (!has('state')) miss.push('estado');
    if (!has('niche')) miss.push('nicho');
    var ch = CH_CONTACT[l.channel];
    if (!ch) miss.push('canal');
    else if (!ch[0].some(has)) miss.push(ch[1]);
    if (!['currentSite', 'googleMapsUrl', 'instagram', 'companyLinkedin', 'facebook'].some(has)) miss.push('um link de verificação (site, Google Maps, Instagram, LinkedIn da empresa ou Facebook)');
    if (!has('siteStatus')) miss.push('situação do site');
    if (String(l.fitReason || '').trim().length < 20) miss.push('motivo de encaixe com 20 caracteres ou mais');
    if (!has('name')) warn.push('Sem nome do contato; a abertura vai sem nome.');
    return { missing: miss, warn: warn };
  }

  // Gravação de cada passagem (também usada pelo "Assumir lote" da aba CronOS)
  function passagem(from, to, text) { return { type: 'passagem', from: from, to: to, text: text }; }
  function assumirItem(l, now) {
    return { id: l.id, data: { owner: 'atendimento', 'funnelAt.assumido': now }, inters: [passagem('fila', 'atendimento', 'Assumido pelo atendimento.')] };
  }
  // Tira o lead Só e-mail da marca de desqualificado e coloca no funil do Atendimento
  function soEmailFunnelPatch(l, now) {
    var data = { qualification: 'qualificado', disqualifyReason: api.del(), owner: 'atendimento' };
    if (!(l.funnelAt && l.funnelAt.assumido)) data['funnelAt.assumido'] = now;
    return data;
  }
  function claimSoEmail(l) {
    var now = api.now();
    var from = OWNERS[l.owner] ? l.owner : '';
    return api.updateLead(l.id, soEmailFunnelPatch(l, now), [
      passagem(from, 'atendimento', 'Assumido pelo atendimento (Só e-mail).'),
      { type: 'nota', text: 'Saiu de Só e-mail e entrou no funil do Atendimento.' }
    ]);
  }

  function renderFrente(l) {
    var box = $('#ldFrente'), st = A.frenteOf(l), f = l.funnelAt || {};
    var dt = function (v) { var d = toDate(v); return d ? fmtDate(d, true) : ''; };
    var txt;
    if (!st) txt = 'Candidato da aba Prospecção (ainda não entrou no CRM).';
    else if (st === 'pronto') txt = 'desde ' + dt(f.pronto) + '.';
    else if (st === 'atendimento') txt = f.assumido ? 'assumido em ' + dt(f.assumido) + '.' : '';
    else if (st === 'prospeccao') txt = 'em pesquisa.';
    else if (st === 'pedro') txt = '';
    else if (st === 'encerrado') txt = 'Fechado ou Perdido.';
    else txt = l.owner ? 'Responsável fora da lista: ' + l.owner + '.' : 'Sem responsável.';
    var lock = lockedFor(l), btns = '';
    if (!lock && st && A.frente !== 'financeiro') {
      if (canClaimSoEmail(l)) btns += '<button class="btn btn--lime" type="button" data-action="assumir-so-email">Assumir lead</button>';
      if (l.owner === 'prospeccao' && !f.pronto && st !== 'encerrado') btns += '<button class="btn btn--lime" type="button" data-action="marcar-pronto">Marcar pronto para atendimento</button>';
      if (st === 'pronto') btns += '<button class="btn btn--lime" type="button" data-action="assumir">Assumir</button>';
      if ((st === 'pronto' || st === 'atendimento') && stageOf(l) === 'novo' && !A.isSoEmail(l)) btns += '<button class="btn btn--ghost" type="button" data-action="devolver-prospeccao">Devolver para a prospecção</button>';
      if (st !== 'pedro' && st !== 'encerrado') btns += '<button class="btn btn--ghost" type="button" data-action="passar-pedro">Passar para o Pedro</button>';
    }
    box.className = 'ld-frente ld-frente--' + (st || 'candidato');
    box.setAttribute('data-fila', st);
    box.innerHTML = (A.isSoEmail(l) ? '<p><span class="fr fr--soemail">Só e-mail</span> Fora da fila do WhatsApp. O Atendimento aborda por e-mail (contato@cronwebstudio.com) e registra o envio no histórico.</p>' : '') +
      '<p><b>' + esc(st ? FILA_FULL[st] : 'Candidato') + '</b> ' + esc(txt) + '</p>' +
      (lock ? '<p class="ld-frente__lock">' + (A.frente === 'financeiro' ? 'Os dados do lead abrem só para leitura nesta conta. Você pode anexar documentos.' : 'Este lead está com ' + esc(lock) + '. Abre só para leitura nesta conta.') + '</p>' : '') +
      (btns ? '<div class="ld-frente__acts">' + btns + '</div>' : '') +
      '<div class="ld-frente__msg" id="ldFrenteMsg" role="alert"></div>';
    setLocked(!!lock);
  }
  // Só leitura: desabilita os campos e botões de edição da gaveta (os links continuam)
  function setLocked(on) {
    $$('#leadDrawer [data-locked]').forEach(function (el) { el.disabled = false; el.removeAttribute('data-locked'); });
    if (!on) return;
    $$('#leadDrawer .drawer__body input, #leadDrawer .drawer__body select, #leadDrawer .drawer__body textarea, #leadDrawer .drawer__body button').forEach(function (el) {
      if (el.closest('#ldFrente') || el.closest('#ldActions') || el.disabled) return;
      if (el.closest('#ldDocs') && (el.hasAttribute('data-doc-open') || el.hasAttribute('data-doc-dl') || canAttachDocs())) return;
      el.disabled = true;
      el.setAttribute('data-locked', '1');
    });
  }
  document.addEventListener('cronos:lead-lock', function () {
    var l = find(openId);
    if (l && mode === 'view') setLocked(!!lockedFor(l));
  });

  $('#ldFrente').addEventListener('click', function (e) {
    var b = e.target.closest('[data-action]');
    var l = find(openId);
    if (!b || !l || lockedFor(l)) return;
    var act = b.dataset.action, st = A.frenteOf(l), now = api.now(), msg = $('#ldFrenteMsg');
    var go = function (data, inter, done) {
      b.disabled = true;
      return api.updateLead(l.id, data, [inter]).then(function () { toast(done); })
        .catch(function (err) { console.error(err); msg.textContent = err && err.code === 'permission-denied' ? 'O banco recusou. Confira se as regras novas foram publicadas.' : 'Não foi possível gravar.'; })
        .then(function () { b.disabled = false; });
    };
    if (act === 'marcar-pronto') {
      var q = qualCheck(l);
      if (q.missing.length) { msg.innerHTML = '<b>Falta para marcar pronto:</b><ul>' + q.missing.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul>'; return; }
      go({ 'funnelAt.pronto': now }, passagem('prospeccao', 'fila', 'Pronto para atendimento.'), 'Lead na fila do atendimento' + (q.warn.length ? '. ' + q.warn[0] : ''));
    } else if (act === 'assumir') {
      var it = assumirItem(l, now);
      go(it.data, it.inters[0], 'Lead assumido pelo atendimento');
    } else if (act === 'assumir-so-email') {
      if (!canClaimSoEmail(l)) return;
      b.disabled = true;
      claimSoEmail(l).then(function () { toast('Lead assumido pelo atendimento'); })
        .catch(function (err) { console.error(err); msg.textContent = err && err.code === 'permission-denied' ? 'O banco recusou. Confira se as regras novas foram publicadas.' : 'Não foi possível gravar.'; })
        .then(function () { b.disabled = false; });
    } else if (act === 'devolver-prospeccao') {
      promptBox('Por que volta para a prospecção?', 'O motivo fica no histórico do lead.', { required: true, requiredMsg: 'Escreva o motivo.', placeholder: 'Ex.: contato errado, falta o motivo de encaixe', yes: 'Devolver' })
        .then(function (reason) {
          if (reason === null) return;
          go({ owner: 'prospeccao', 'funnelAt.pronto': api.del(), 'funnelAt.assumido': api.del() },
            passagem(st === 'pronto' ? 'fila' : 'atendimento', 'prospeccao', ('Devolvido para a prospecção: ' + reason).slice(0, 2000)), 'Lead devolvido para a prospecção');
        });
    } else if (act === 'passar-pedro') {
      go({ owner: 'pedro' }, passagem(st === 'pronto' ? 'fila' : (OWNERS[l.owner] ? l.owner : ''), 'pedro', 'Passado para o Pedro.'), 'Lead com o Pedro');
    }
  });

  // Duplicados: bloco com "Abrir lead". Operador não segue; Controle total segue depois de confirmar.
  var DUP_FIELDS = ['company', 'whatsapp', 'phone', 'cnpjPhone', 'instagram', 'cnpj', 'googleMapsUrl', 'currentSite'];
  function dupGate(data, ignoreId) {
    var box = $('#ldDup'), list = A.findDuplicates(data, ignoreId);
    if (!list.length) { box.innerHTML = ''; return Promise.resolve(true); }
    box.innerHTML = list.slice(0, 3).map(function (d) {
      var x = d.lead, st = BY[stageOf(x)] || { label: x.status || '' };
      var resp = OWNERS[x.owner] || x.owner || 'sem responsável';
      return '<div class="dup" data-duplicado="1" data-dup-id="' + esc(x.id) + '"><p>Já existe: <b>' + esc(title(x)) + '</b>, ' + esc(st.label) + ', com ' + esc(resp) +
        (x.prospectState === 'descartado' ? ' (candidato descartado)' : (x.prospectState === 'pendente' ? ' (candidato pendente)' : '')) +
        '. <small>' + esc(d.motivos.join(', ')) + '</small></p><button class="btn btn--ghost" type="button" data-open-dup="' + esc(x.id) + '">Abrir lead</button></div>';
    }).join('') + (list.length > 3 ? '<p class="muted">E mais ' + (list.length - 3) + '.</p>' : '');
    if (!A.isFull()) {
      $('#ldFormMsg').textContent = 'Este lead parece já existir. Abra o existente; uma conta Operador não cadastra duplicado.';
      return Promise.resolve(false);
    }
    return confirmBox('Parece duplicado. Seguir mesmo assim?', 'Já existe ' + list.length + (list.length === 1 ? ' lead parecido' : ' leads parecidos') + ' (veja a lista no formulário). Confira antes de seguir.', 'Seguir assim');
  }
  $('#ldDup').addEventListener('click', function (e) {
    var b = e.target.closest('[data-open-dup]');
    if (!b) return;
    var id = b.dataset.openDup;
    if (find(id)) openLead(id);
    else toast('Esse lead é um candidato da aba Prospecção.');
  });

  // Responsável padrão no cadastro: a frente da conta; sem frente, pedro (como antes)
  function defaultOwner(origin) {
    if (A.frente === 'prospeccao' || A.frente === 'atendimento') return A.frente;
    if (origin === 'prospeccao') return 'prospeccao';
    return 'pedro';
  }
  function syncCreateOrigin() {
    var pr = $('#ldCreateOrigin').value === 'prospeccao';
    $('#ldCreateBatchWrap').hidden = !pr;
    $('#ldCreateHint').hidden = !pr;
    $('#ldSavePronto').hidden = !pr || mode !== 'create';
    var own = $('#ldForm [name="owner"]');
    if (own && !dirty.form) own.value = defaultOwner(pr ? 'prospeccao' : 'manual');
    var rs = (A.getRodadas ? A.getRodadas() : []).filter(function (r) { return r.status === 'em_andamento'; });
    $('#ldCreateBatch').innerHTML = '<option value="">Sem rodada</option>' + rs.map(function (r) {
      return '<option value="' + esc(r.id) + '">' + esc(r.nicheLabel || r.niche) + (r.region ? ' · ' + esc(r.region) : '') + '</option>';
    }).join('');
  }
  $('#ldCreateOrigin').addEventListener('change', syncCreateOrigin);
  var createPronto = false;
  $('#ldSavePronto').addEventListener('click', function () {
    createPronto = true;
    if ($('#ldForm').requestSubmit) $('#ldForm').requestSubmit(); else $('#ldSave').click();
  });

  // ---------- Etapa pela gaveta ----------
  $('#ldStage').addEventListener('change', function () {
    var l = find(openId), sel = this;
    if (!l) return;
    changeStage(l, sel.value).then(function (ok) { if (!ok) sel.value = stageOf(l); });
  });

  // ---------- Próximo passo e reunião ----------
  ['#ldNextText', '#ldNextDue', '#ldMeeting'].forEach(function (s) {
    $(s).addEventListener('input', function () { dirty.next = true; });
  });
  $('#ldNextSave').addEventListener('click', function () {
    var l = find(openId);
    if (!l) return;
    var text = $('#ldNextText').value.trim().slice(0, 300);
    var dueAt = fromLocalInput($('#ldNextDue').value);
    var meet = fromLocalInput($('#ldMeeting').value);
    var data = {}, inters = [];
    data.nextStep = (text || dueAt) ? { text: text, dueAt: dueAt } : api.del();
    var oldMeet = toDate(l.meetingAt);
    if (meet) {
      data.meetingAt = meet;
      if (!oldMeet || oldMeet.getTime() !== meet.getTime()) inters.push({ type: 'reuniao', text: 'Reunião marcada para ' + fmtDate(meet, true) + '.' });
    } else if (oldMeet) {
      data.meetingAt = api.del();
    }
    var btn = this;
    btn.disabled = true;
    api.updateLead(l.id, data, inters).then(function () {
      refill('next');
      toast('Próximo passo salvo');
    }).catch(saveErr).then(function () { btn.disabled = false; });
  });
  $('#ldNextDone').addEventListener('click', function () {
    var l = find(openId);
    if (!l || !l.nextStep) return;
    api.updateLead(l.id, { nextStep: api.del() }, [{ type: 'nota', text: 'Concluído: ' + (l.nextStep.text || 'próximo passo') }])
      .then(function () { refill('next'); toast('Próximo passo concluído'); })
      .catch(saveErr);
  });

  // ---------- Mensagem de abordagem ----------
  function renderDraftState(l) {
    var dr = l.draft || {};
    $('#ldDraftChannel').innerHTML = Object.keys(CHANNELS).map(function (k) {
      return '<button type="button" data-ch="' + k + '" class="' + (k === draftChannel ? 'is-active' : '') + '" aria-pressed="' + (k === draftChannel) + '">' + CHANNELS[k] + '</button>';
    }).join('');
    var state = '', cls = '';
    if (dr.sentAt) { state = 'Enviada ' + fmtDate(toDate(dr.sentAt), true); cls = 'is-sent'; }
    else if (dr.approved && !dirty.draft) { state = 'Aprovada'; cls = 'is-ok'; }
    else if (dr.text) { state = 'Aguardando aprovação'; cls = 'is-wait'; }
    else state = 'Sem mensagem salva';
    var el = $('#ldDraftState');
    el.textContent = state;
    el.className = 'draft-state ' + cls;
    $('#ldDraftApprove').disabled = !!(dr.approved && !dirty.draft);
    $('#ldDraftSent').disabled = !(dr.approved && !dirty.draft) || !!dr.sentAt;
    $('#ldDraftSent').textContent = dr.sentAt ? 'Já enviada' : 'Marcar como enviada';
  }
  $('#ldDraftText').addEventListener('input', function () {
    dirty.draft = true;
    var l = find(openId);
    if (l) renderDraftState(l);
  });
  $('#ldDraftChannel').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ch]');
    if (!b) return;
    draftChannel = b.dataset.ch;
    dirty.draft = true;
    var l = find(openId);
    if (l) renderDraftState(l);
  });
  function draftText() {
    var t = $('#ldDraftText').value.trim();
    if (t.length < 2) { toast('Escreva a mensagem antes.', true); $('#ldDraftText').focus(); return null; }
    return t.slice(0, 2000);
  }
  // Editar o texto sempre volta para "aguardando aprovação"
  $('#ldDraftSave').addEventListener('click', function () {
    var l = find(openId), t = draftText();
    if (!l || !t) return;
    api.updateLead(l.id, { 'draft.text': t, 'draft.channel': draftChannel, 'draft.approved': false, 'draft.approvedAt': api.del() })
      .then(function () { refill('draft'); toast('Texto salvo, aguardando aprovação'); })
      .catch(saveErr);
  });
  $('#ldDraftApprove').addEventListener('click', function () {
    var l = find(openId), t = draftText();
    if (!l || !t) return;
    var data = { 'draft.text': t, 'draft.channel': draftChannel, 'draft.approved': true, 'draft.approvedAt': api.now() };
    var pid = l.previewId && /^[A-Za-z0-9]{1,40}$/.test(l.previewId) ? l.previewId : '';
    if (pid) data['draft.previewId'] = pid;
    (pid && A.previews ? A.previews.activate([pid]) : Promise.resolve())
      .then(function () { return api.updateLead(l.id, data); })
      .then(function () { refill('draft'); toast(pid ? 'Mensagem e site modelo aprovados' : 'Mensagem aprovada'); })
      .catch(saveErr);
  });
  $('#ldDraftSent').addEventListener('click', function () {
    var l = find(openId);
    if (!l || !l.draft || !l.draft.approved || l.draft.sentAt) return;
    var from = stageOf(l);
    var now = api.now();
    var data = Object.assign({ 'draft.sentAt': now }, A.funnelPatch(l, 'abordado', now));
    var inters = [{ type: 'mensagem_enviada', text: l.draft.text || '', channel: l.draft.channel || '' }];
    if (from !== 'abordado' && !CLOSED[from]) {
      data.status = 'abordado';
      data.stageAt = api.now();
      inters.push({ type: 'mudanca_etapa', from: from, to: 'abordado' });
    }
    api.updateLead(l.id, data, inters).then(function () { toast('Marcada como enviada'); }).catch(saveErr);
  });

  // ---------- Documentos (PDF no Firestore, em partes) ----------
  function whoAttached() {
    var u = A.user || {};
    return String(u.name || u.email || 'Painel').slice(0, 80);
  }
  function renderDocs() {
    var ul = $('#ldDocsList');
    if (!ul) return;
    if (!docList.length) {
      ul.innerHTML = '';
      if (!$('#ldDocsEmpty')) {
        ul.insertAdjacentHTML('afterend', '<p class="ld-docs-empty" id="ldDocsEmpty">Nenhum documento anexado.</p>');
      }
    } else {
      if ($('#ldDocsEmpty')) $('#ldDocsEmpty').remove();
      ul.innerHTML = docList.map(function (d) {
        var dt = toDate(d.createdAt);
        var tipo = DOC_TIPO[d.tipo] || d.tipo || 'Outro';
        return '<li class="ld-doc" data-doc="' + esc(d.id) + '">' +
          '<div class="ld-doc__info"><strong>' + esc(d.name || 'documento.pdf') + '</strong>' +
          '<span>' + esc(tipo) + (dt ? ' · ' + fmtDate(dt, true) : '') + (d.attachedBy ? ' · ' + esc(d.attachedBy) : '') + '</span></div>' +
          '<div class="ld-doc__acts">' +
            '<button class="btn btn--ghost" type="button" data-doc-open="' + esc(d.id) + '">Abrir</button>' +
            '<button class="btn btn--ghost" type="button" data-doc-dl="' + esc(d.id) + '">Baixar</button>' +
            (A.isFull() ? '<button class="btn-danger" type="button" data-doc-del="' + esc(d.id) + '" data-full-only>Excluir</button>' : '') +
          '</div></li>';
      }).join('');
    }
    var neu = $('#ldDocsNew');
    if (neu) neu.hidden = !canAttachDocs();
  }
  function b64ToBlob(b64, mime) {
    var bin = atob(b64), n = bin.length, bytes = new Uint8Array(n);
    for (var i = 0; i < n; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime || 'application/pdf' });
  }
  function bufToB64(buf) {
    var bytes = new Uint8Array(buf), bin = '', i;
    for (i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
    }
    return btoa(bin);
  }
  function splitB64(b64) {
    var parts = [];
    for (var i = 0; i < b64.length; i += DOC_CHUNK) parts.push(b64.slice(i, i + DOC_CHUNK));
    return parts.length ? parts : [''];
  }
  function openOrSaveDoc(id, download) {
    if (!openId) return;
    api.getDocumentFile(openId, id).then(function (f) {
      var blob = b64ToBlob(f.b64, f.mime);
      var url = URL.createObjectURL(blob);
      if (download) {
        var a = document.createElement('a');
        a.href = url;
        a.download = f.name || 'documento.pdf';
        document.body.appendChild(a);
        a.click();
        a.remove();
      } else {
        window.open(url, '_blank', 'noopener');
      }
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    }).catch(function () { toast('Não foi possível abrir o documento.', true); });
  }
  $('#ldDocsList').addEventListener('click', function (e) {
    var open = e.target.closest('[data-doc-open]');
    if (open) { openOrSaveDoc(open.dataset.docOpen, false); return; }
    var dl = e.target.closest('[data-doc-dl]');
    if (dl) { openOrSaveDoc(dl.dataset.docDl, true); return; }
    var del = e.target.closest('[data-doc-del]');
    if (!del || !A.isFull() || !openId) return;
    var d = docList.find(function (x) { return x.id === del.dataset.docDel; });
    confirmBox('Excluir este documento?', (d && d.name ? d.name : 'O PDF') + ' será apagado do card. O histórico continua.', 'Excluir')
      .then(function (ok) {
        if (!ok) return;
        api.deleteDocument(openId, del.dataset.docDel).then(function () { toast('Documento excluído'); })
          .catch(function () { toast('Não foi possível excluir.', true); });
      });
  });
  $('#ldDocAdd').addEventListener('click', function () {
    var l = find(openId), msg = $('#ldDocMsg'), btn = this;
    msg.textContent = '';
    msg.className = 'form-msg';
    if (!l || !canAttachDocs()) return;
    var file = $('#ldDocFile').files && $('#ldDocFile').files[0];
    var tipo = $('#ldDocTipo').value;
    if (!DOC_TIPO[tipo]) { msg.textContent = 'Escolha o tipo do documento.'; return; }
    if (!file) { msg.textContent = 'Escolha um arquivo PDF.'; return; }
    var name = String(file.name || 'documento.pdf').replace(/^.*[\\/]/, '').slice(0, 180);
    if (!/\.pdf$/i.test(name) && file.type !== 'application/pdf') { msg.textContent = 'Envie só arquivo PDF.'; return; }
    if (file.size < 1 || file.size > DOC_MAX) { msg.textContent = 'O PDF precisa ter até 5 MB.'; return; }
    btn.disabled = true;
    msg.textContent = 'Anexando…';
    file.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf);
      if (bytes.length < 4 || bytes[0] !== 0x25 || bytes[1] !== 0x50 || bytes[2] !== 0x44 || bytes[3] !== 0x46) {
        throw { code: 'not-pdf' };
      }
      var parts = splitB64(bufToB64(buf));
      if (parts.length > 8) throw { code: 'too-big' };
      var label = DOC_TIPO[tipo];
      var inter = { type: 'documento', text: (label + ' ' + name + ' anexado.').slice(0, 2000), channel: '' };
      return api.addDocument(l.id, { name: name, tipo: tipo, size: file.size, attachedBy: whoAttached() }, parts, inter);
    }).then(function () {
      $('#ldDocFile').value = '';
      msg.textContent = '';
      toast('Documento anexado');
    }).catch(function (err) {
      console.error(err);
      msg.className = 'form-msg';
      msg.textContent = err && err.code === 'not-pdf' ? 'O arquivo não é um PDF válido.'
        : err && err.code === 'too-big' ? 'O PDF precisa ter até 5 MB.'
        : err && err.code === 'permission-denied' ? 'O banco recusou. Confira se as regras novas foram publicadas.'
        : 'Não foi possível anexar o documento.';
    }).then(function () { btn.disabled = false; });
  });
  document.addEventListener('cronos:papel', syncFinUi);

  // ---------- Histórico ----------
  function renderTimeline() {
    var ol = $('#ldTimeline');
    if (!interList.length) { ol.innerHTML = '<li class="tl-empty">Nenhum registro ainda.</li>'; return; }
    ol.innerHTML = interList.map(function (it) {
      var d = toDate(it.createdAt);
      var body = '';
      if (it.type === 'mudanca_etapa') {
        var f = BY[LEGACY[it.from] || it.from], t = BY[LEGACY[it.to] || it.to];
        body = '<p>' + esc((f ? f.label : it.from || '?') + ' para ' + (t ? t.label : it.to || '?')) + '</p>';
      } else if (it.text) {
        body = '<p>' + esc(it.text) + '</p>';
      }
      if (it.type === 'passagem' && (it.from || it.to)) {
        var nm = function (x) { return x === 'fila' ? 'Fila do atendimento' : (OWNERS[x] || x || '?'); };
        body = '<p>' + esc(nm(it.from) + ' para ' + nm(it.to)) + '</p>' + body;
      }
      var who = it.createdBy === 'cronus' ? ' · CronUS' : '';
      var ch = it.channel && CHANNELS[it.channel] ? ' · ' + CHANNELS[it.channel] : '';
      return '<li class="tl tl--' + esc(it.type) + '"><div class="tl__head"><strong>' + esc(INTER[it.type] || it.type) + '</strong><span>' + esc((d ? fmtDate(d, true) : 'agora') + ch + who) + '</span></div>' + body + '</li>';
    }).join('');
  }
  function syncNoteChannel() {
    var sent = $('#ldNoteType').value === 'mensagem_enviada';
    $('#ldNoteChannel').hidden = !sent;
  }
  $('#ldNoteType').addEventListener('change', syncNoteChannel);
  syncNoteChannel();
  $('#ldNoteAdd').addEventListener('click', function () {
    var t = $('#ldNoteNew').value.trim();
    if (!openId || t.length < 2) { toast('Escreva o registro antes.', true); return; }
    var l = find(openId);
    if (!l || lockedFor(l)) return;
    var type = $('#ldNoteType').value, ch = type === 'mensagem_enviada' ? $('#ldNoteChannel').value : '';
    var btn = this;
    btn.disabled = true;
    var done = function () {
      $('#ldNoteNew').value = '';
      toast('Registro adicionado');
    };
    // E-mail enviado: grava o canal e, se ainda estiver no começo, move para Abordado.
    // WhatsApp continua no fluxo de aprovação da mensagem; aqui só registra o histórico.
    if (type === 'mensagem_enviada' && ch === 'email') {
      var from = stageOf(l), now = api.now();
      var data = {};
      var inters = [{ type: 'mensagem_enviada', text: t.slice(0, 2000), channel: 'email' }];
      if (A.isSoEmail(l)) Object.assign(data, soEmailFunnelPatch(l, now));
      if (from !== 'abordado' && !CLOSED[from] && (from === 'novo' || from === 'mensagem_pronta')) {
        Object.assign(data, { status: 'abordado', stageAt: now }, A.funnelPatch(l, 'abordado', now));
        inters.push({ type: 'mudanca_etapa', from: from, to: 'abordado' });
      }
      api.updateLead(l.id, data, inters).then(done).catch(saveErr).then(function () { btn.disabled = false; });
      return;
    }
    api.addInteraction(openId, { type: type, text: t.slice(0, 2000), channel: ch }).then(done).catch(saveErr).then(function () { btn.disabled = false; });
  });

  // ---------- Campos ----------
  function fieldValue(l, f) {
    var v = l[f.k];
    if (v == null) return '';
    if (f.type === 'lines') return (Array.isArray(v) ? v : []).join('\n');
    if (f.type === 'money') return typeof v === 'number' ? fmtMoney(v) : '';
    return String(v);
  }
  function linkFor(f, v) {
    if (!v) return '';
    if (f.link === 'url') return httpUrl(v);
    if (f.link === 'mail') return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? 'mailto:' + v : '';
    if (f.link === 'tel') return telLink(v);
    if (f.link === 'wa') return waLink(v, '');
    if (f.link === 'insta') return instaLink(v);
    return '';
  }
  function renderFields(l, creating) {
    var html = GROUPS.map(function (g) {
      var items = FIELDS.filter(function (f) { return f.g === g && !(creating && (f.noCreate || f.type === 'ro')); });
      if (!items.length) return '';
      return '<fieldset class="ld-group"><legend>' + g + '</legend><div class="ld-grid">' + items.map(function (f) {
        var v = fieldValue(l, f), id = 'fld-' + f.k, input;
        var attrs = ' id="' + id + '" name="' + f.k + '"' + (f.ph ? ' placeholder="' + esc(f.ph) + '"' : '');
        if (f.type === 'owner') {
          // seletor de frente; valor antigo fora da lista continua como está ("Outro (valor antigo)")
          var oo = [['', 'Sem responsável']].concat(Object.keys(OWNERS).map(function (k) { return [k, OWNERS[k]]; }));
          if (v && !OWNERS[v]) oo.push([v, 'Outro (valor antigo): ' + v]);
          input = '<select' + attrs + '>' + oo.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
        } else if (f.type === 'select') {
          input = '<select' + attrs + '>' + f.opts.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
        } else if (f.type === 'textarea' || f.type === 'lines') {
          input = '<textarea' + attrs + ' rows="2"' + (f.max ? ' maxlength="' + f.max + '"' : '') + '>' + esc(v) + '</textarea>';
        } else if (f.type === 'ro') {
          input = '<input' + attrs + ' value="' + esc(v) + '" placeholder="Vazio" readonly tabindex="-1">';
        } else {
          var t = f.type === 'email' ? 'email' : (f.type === 'url' ? 'url' : (f.type === 'digits' ? 'tel' : 'text'));
          var im = (f.type === 'int' || f.type === 'digits') ? ' inputmode="numeric"' : (f.type === 'num' || f.type === 'money' ? ' inputmode="decimal"' : '');
          input = '<input type="' + t + '"' + attrs + im + ' value="' + esc(v) + '"' + (f.max && f.type === 'text' ? ' maxlength="' + f.max + '"' : '') + ' autocomplete="off">';
        }
        var tools = '';
        if (!creating && v && f.type !== 'ro' && f.type !== 'select') {
          var href = f.type === 'lines' ? '' : linkFor(f, v);
          tools = '<span class="fld-tools">' +
            '<button type="button" class="mini" data-copy="' + f.k + '" aria-label="Copiar ' + esc(f.label) + '">' + ICONS.copy + '</button>' +
            (href ? '<a class="mini" href="' + esc(href) + '"' + (/^https?:/.test(href) ? ' target="_blank" rel="noopener noreferrer"' : '') + ' aria-label="Abrir ' + esc(f.label) + '">' + ICONS[f.link === 'wa' ? 'wa' : (f.link === 'insta' ? 'insta' : (f.link || 'url'))] + '</a>' : '') +
          '</span>';
        }
        var src = l.sources && l.sources[f.k] ? '<em>' + esc(DATA_SRC[l.sources[f.k]] || l.sources[f.k]) + '</em>' : '';
        return '<label class="f' + (f.full ? ' f--full' : '') + '" for="' + id + '"><span>' + esc(f.label) + src + '</span><span class="fld">' + input + tools + '</span></label>';
      }).join('') + '</div></fieldset>';
    }).join('');
    $('#ldFields').innerHTML = html;
  }

  $('#ldFields').addEventListener('input', function (e) {
    dirty.form = true;
    var f = e.target.closest('.f');
    if (f) f.classList.remove('is-invalid');
    $('#ldFormMsg').textContent = '';
  });
  $('#ldFields').addEventListener('click', function (e) {
    var b = e.target.closest('[data-copy]');
    if (!b) return;
    e.preventDefault();
    var input = $('#fld-' + b.dataset.copy);
    copy(input ? input.value : '').then(function () { toast('Copiado'); }, function () { toast('Não foi possível copiar.', true); });
  });

  // Limpa e valida um campo. Retorna { ok, v } onde v === undefined quer dizer "vazio".
  function clean(f, raw) {
    raw = String(raw == null ? '' : raw).trim();
    var v = raw;
    switch (f.type) {
      case 'text': case 'textarea': v = raw.slice(0, f.max); return { ok: true, v: v };
      case 'email': v = raw.toLowerCase(); return { ok: !v || (v.length <= 160 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)), v: v };
      case 'url':
        if (!v) return { ok: true, v: '' };
        if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
        return { ok: v.length <= 300 && /^https?:\/\/[^\s]+$/i.test(v), v: v };
      case 'digits':
        v = digits(raw);
        return { ok: !v || (v.length >= f.len[0] && v.length <= f.len[1]), v: v };
      case 'insta':
        v = raw.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/\/.*$/, '').replace(/\?.*$/, '');
        return { ok: /^[A-Za-z0-9._]{0,30}$/.test(v), v: v };
      case 'slug': v = slugify(raw); return { ok: true, v: v };
      case 'uf': v = raw.toUpperCase(); return { ok: /^([A-Z]{2})?$/.test(v), v: v };
      case 'id': return { ok: /^[A-Za-z0-9]{0,40}$/.test(v), v: v };
      case 'int':
        if (!raw) return { ok: true, v: undefined };
        v = Number(raw);
        return { ok: Number.isInteger(v) && v >= f.min && v <= f.max, v: v };
      case 'num':
        if (!raw) return { ok: true, v: undefined };
        v = Number(raw.replace(',', '.'));
        return { ok: !isNaN(v) && v >= f.min && v <= f.max, v: Math.round(v * 10) / 10 };
      case 'money':
        if (!raw) return { ok: true, v: undefined };
        v = parseMoney(raw);
        return { ok: v !== null && v >= f.min && v <= f.max, v: v };
      case 'owner':
        if (!raw) return { ok: true, v: undefined };
        return { ok: raw.length <= 40 && !/[¶\n]/.test(raw), v: raw };
      case 'select': return { ok: !f.opts || f.opts.some(function (o) { return o[0] === raw; }), v: raw };
      case 'lines':
        var list = raw.split(/\n+/).map(function (x) { x = x.trim(); if (x && !/^https?:\/\//i.test(x)) x = 'https://' + x; return x; })
          .filter(function (x) { return /^https?:\/\/[^\s]+$/i.test(x) && x.length <= 300; });
        return { ok: list.length <= 10, v: list.slice(0, 10) };
    }
    return { ok: true, v: v };
  }

  $('#ldForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var form = this;
    var l = mode === 'create' ? {} : find(openId);
    if (!l) return;
    var data = {}, bad = [];
    FIELDS.forEach(function (f) {
      if (f.type === 'ro') return;
      var el = form.elements[f.k];
      if (!el) return;
      var r = clean(f, el.value);
      if (!r.ok) { bad.push(f); el.closest('.f').classList.add('is-invalid'); return; }
      var has = Object.prototype.hasOwnProperty.call(l, f.k);
      if (mode === 'create') {
        if (r.v === undefined || r.v === '' || (Array.isArray(r.v) && !r.v.length)) return;
        data[f.k] = r.v;
        return;
      }
      var old = l[f.k];
      if (r.v === undefined) { if (has) data[f.k] = api.del(); return; }
      if (JSON.stringify(old === undefined ? (Array.isArray(r.v) ? [] : '') : old) === JSON.stringify(r.v)) return;
      if (!has && (r.v === '' || (Array.isArray(r.v) && !r.v.length))) return;
      data[f.k] = r.v;
    });
    var msg = $('#ldFormMsg');
    if (bad.length) {
      msg.textContent = 'Confira: ' + bad.map(function (f) { return f.label; }).join(', ') + '.';
      return;
    }
    var btn = $('#ldSave');
    if (mode === 'create') {
      if (!((data.name || '').length >= 2 || (data.company || '').length >= 2)) {
        msg.textContent = 'Preencha a empresa ou o nome do contato.';
        return;
      }
      var oc = $('#ldCreateOrigin').value;
      data.origin = oc === 'indicacao' || oc === 'prospeccao' ? oc : 'manual';
      var bt = $('#ldCreateBatch').value;
      if (data.origin === 'prospeccao' && /^[A-Za-z0-9]{1,40}$/.test(bt)) data.batchId = bt;
      data.status = BY[$('#ldCreateStage').value] ? $('#ldCreateStage').value : 'novo';
      var fp = A.funnelNested(A.funnelPatch(data, data.status, api.now()));
      if (fp) data.funnelAt = fp;
      if (!data.owner) data.owner = defaultOwner(data.origin);
      data.notes = '';
      var pronto = createPronto;
      createPronto = false;
      if (pronto) {
        var q = qualCheck(data);
        if (q.missing.length) { msg.textContent = 'Para marcar pronto, falta: ' + q.missing.join(', ') + '. Use "Cadastrar lead" para salvar sem marcar.'; return; }
      }
      btn.disabled = true;
      dupGate(data, null).then(function (ok) {
        if (!ok) return null;
        return api.createLead(data, []).then(function (id) {
          // as regras não aceitam pronto na criação: segunda gravação
          if (!pronto) return id;
          var now2 = api.now();
          return api.updateLead(id, { 'funnelAt.pronto': now2 }, [passagem('prospeccao', 'fila', 'Pronto para atendimento.')])
            .then(function () { return id; }, function (err) { console.error(err); toast('Lead cadastrado, mas não deu para marcar pronto. Use o botão na ficha.', true); return id; });
        });
      }).then(function (id) {
        if (!id) return;
        toast(pronto ? 'Lead cadastrado e na fila do atendimento' : 'Lead cadastrado');
        dirty.form = false;
        // abre o lead recém-criado assim que ele chegar pela escuta
        var tries = 0;
        (function waitOpen() {
          if (find(id)) { openLead(id); return; }
          if (++tries < 20) setTimeout(waitOpen, 150);
          else A.closeDrawer(drawer);
        })();
      }).catch(saveErr).then(function () { btn.disabled = false; });
      return;
    }
    if (!Object.keys(data).length) { msg.textContent = ''; $('#ldSaved').textContent = 'Nada mudou.'; dirty.form = false; return; }
    var nameAfter = 'name' in data ? data.name : l.name, compAfter = 'company' in data ? data.company : l.company;
    if (!((nameAfter || '').length >= 2 || (compAfter || '').length >= 2)) { msg.textContent = 'O lead precisa de empresa ou nome do contato.'; return; }
    btn.disabled = true;
    var dupCheck = DUP_FIELDS.some(function (k) { return k in data; })
      ? dupGate(Object.assign({}, l, data), l.id) : Promise.resolve(true);
    dupCheck.then(function (ok) {
      if (!ok) return 'stop';
      return api.updateLead(l.id, data);
    }).then(function (r) {
      if (r === 'stop') return;
      $('#ldDup').innerHTML = '';
      refill('form');
      $('#ldSaved').textContent = 'Salvo ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      toast('Dados salvos');
    }).catch(saveErr).then(function () { btn.disabled = false; });
  });

  // ---------- Anotações e exclusão ----------
  $('#ldNotes').addEventListener('input', function () { dirty.notes = true; });
  $('#ldSaveNotes').addEventListener('click', function () {
    if (!openId) return;
    var btn = this;
    btn.disabled = true;
    api.updateLead(openId, { notes: $('#ldNotes').value.slice(0, 5000) }).then(function () {
      refill('notes');
      $('#ldNotesSaved').textContent = 'Salvo ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      toast('Anotações salvas');
    }).catch(saveErr).then(function () { btn.disabled = false; });
  });
  $('#ldDelete').addEventListener('click', function () {
    var l = find(openId);
    if (!l || !A.isFull()) return;   // Operador não exclui (as regras também recusam)
    confirmBox('Excluir este lead?', 'Os dados de ' + title(l) + ' serão apagados de vez: histórico, documentos, kit da marca e sites modelo. Use também quando a pessoa pedir exclusão pela LGPD.')
      .then(function (ok) {
        if (!ok) return;
        var id = openId;
        A.closeDrawer(drawer);
        api.deleteLead(id).then(function () { toast('Lead excluído'); })
          .catch(function () { toast('Não foi possível excluir.', true); });
      });
  });

  // =================================================================
  // CSV (todos os campos, respeitando os filtros)
  // =================================================================
  $('#exportCsv').addEventListener('click', function () {
    var rows = filtered();
    if (!rows.length) { toast('Nada para exportar.', true); return; }
    var dt = function (v) { var d = toDate(v); return d ? fmtDate(d, true) : ''; };
    var cols = [
      ['Data', function (l) { return dt(l.createdAt); }],
      ['Empresa', 'company'], ['Razão social', 'legalName'], ['Contato', 'name'], ['Cargo', 'role'],
      ['WhatsApp', function (l) { return fmtPhone(l.whatsapp); }], ['Telefone', function (l) { return fmtPhone(l.phone); }],
      ['E-mail', 'email'], ['E-mail da empresa', 'companyEmail'], ['Instagram', 'instagram'],
      ['LinkedIn', 'linkedin'], ['LinkedIn da empresa', 'companyLinkedin'], ['Facebook', 'facebook'], ['Google', 'googleMapsUrl'],
      ['CNPJ', 'cnpj'], ['E-mail do CNPJ', 'cnpjEmail'], ['Telefone do CNPJ', function (l) { return fmtPhone(l.cnpjPhone); }],
      ['Anos de empresa', 'companyYears'], ['Cidade', 'city'], ['UF', 'state'], ['Endereço', 'address'],
      ['Nicho', 'niche'], ['Origem', function (l) { return ORIGINS[originOf(l)]; }],
      ['Botão do site', function (l) { return originOf(l) === 'site' ? sourceName(l.source) : ''; }],
      ['Etapa', function (l) { return BY[stageOf(l)].label; }],
      ['Canal', function (l) { return CHANNELS[l.channel] || ''; }],
      ['Site atual', 'currentSite'], ['Situação do site', function (l) { return SITE_ST[l.siteStatus] || ''; }],
      ['Nota do site', 'siteScore'], ['Motivo do site', 'siteReason'],
      ['Nota Google', 'googleRating'], ['Avaliações Google', 'googleReviews'],
      ['Precisa de', function (l) { return NEED[l.need] || ''; }], ['Encaixe', 'fitReason'],
      ['Mensagem do site', 'message'],
      ['Mensagem de abordagem', function (l) { return l.draft ? l.draft.text : ''; }],
      ['Aprovada', function (l) { return l.draft && l.draft.approved ? 'sim' : ''; }],
      ['Enviada em', function (l) { return l.draft ? dt(l.draft.sentAt) : ''; }],
      ['Próximo passo', function (l) { return l.nextStep ? l.nextStep.text : ''; }],
      ['Prazo', function (l) { return l.nextStep ? dt(l.nextStep.dueAt) : ''; }],
      ['Reunião', function (l) { return dt(l.meetingAt); }], ['Motivo de perda', 'lostReason'],
      ['Valor do projeto', function (l) { return typeof l.valor === 'number' ? fmtMoney(l.valor) : ''; }],
      ['Funil: abordado', function (l) { return l.funnelAt ? dt(l.funnelAt.abordado) : ''; }],
      ['Funil: respondeu', function (l) { return l.funnelAt ? dt(l.funnelAt.respondeu) : ''; }],
      ['Funil: reunião', function (l) { return l.funnelAt ? dt(l.funnelAt.reuniao) : ''; }],
      ['Funil: proposta', function (l) { return l.funnelAt ? dt(l.funnelAt.proposta) : ''; }],
      ['Funil: fechado', function (l) { return l.funnelAt ? dt(l.funnelAt.fechado) : ''; }],
      ['Funil: perdido', function (l) { return l.funnelAt ? dt(l.funnelAt.perdido) : ''; }],
      ['Qualificação', function (l) { return { qualificado: 'Qualificado', desqualificado: 'Desqualificado' }[l.qualification] || ''; }],
      ['Motivo da desqualificação', 'disqualifyReason'],
      ['Formato', function (l) { return { landing: 'Landing', institucional: 'Institucional', catalogo: 'Catálogo' }[l.format] || ''; }],
      ['Motivo do formato', 'formatReason'],
      ['Cor principal', function (l) { return l.brand ? l.brand.primaryColor : ''; }],
      ['Cor secundária', function (l) { return l.brand ? l.brand.secondaryColor : ''; }],
      ['Slogan', function (l) { return l.brand ? l.brand.tagline : ''; }],
      ['Serviço principal', function (l) { return l.brand ? l.brand.mainService : ''; }],
      ['Serviços', function (l) { return l.brand && l.brand.services ? l.brand.services.join('; ') : ''; }],
      ['Responsável', 'owner'], ['Rodada', 'batchId'], ['Site modelo', 'previewId'],
      ['Outros links', function (l) { return (l.otherLinks || []).join(' '); }],
      ['Anotações', 'notes'],
      ['UTM', function (l) { var u = l.utm || {}; return Object.keys(u).map(function (k) { return k + '=' + u[k]; }).join(' '); }],
      ['Consentimento', function (l) { return 'consent' in l ? (l.consent ? 'sim' : 'não') : ''; }]
    ];
    var lines = [cols.map(function (c) { return c[0]; })].concat(rows.map(function (l) {
      return cols.map(function (c) { return typeof c[1] === 'function' ? c[1](l) : l[c[1]]; });
    })).map(function (r) {
      return r.map(function (v) {
        var s = String(v == null ? '' : v).replace(/"/g, '""').replace(/\r?\n/g, ' ');
        if (/^[=+\-@]/.test(s)) s = "'" + s; // evita fórmula ao abrir no Excel
        return '"' + s + '"';
      }).join(';');
    });
    var blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'crm-cron-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  });
})();
