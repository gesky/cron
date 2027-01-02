// Cron Web Studio · Projetos (visão geral e kanban de tarefas)
// Cada projeto nasce de um lead Fechado e tem o próprio quadro. Usa window.CRON_ADMIN.

(function () {
  'use strict';

  var A = window.CRON_ADMIN;
  if (!A || !A.api) return;

  var api = A.api, $ = A.$, $$ = A.$$, esc = A.esc, toDate = A.toDate, fmtDate = A.fmtDate,
    toast = A.toast, confirmBox = A.confirmBox, safeUrl = A.safeUrl;

  var STAGES = [
    { id: 'aguardando', label: 'Aguardando início', c: '#d4d4d4' },
    { id: 'brandkit', label: 'Brandkit e materiais', c: '#ffd166' },
    { id: 'wireframe', label: 'Wireframe', c: '#8ec5ff' },
    { id: 'aprovacao_wireframe', label: 'Aprovação do wireframe', c: '#b9b4ff' },
    { id: 'layout', label: 'Layout', c: '#7fe0c4' },
    { id: 'aprovacao_layout', label: 'Aprovação do layout', c: '#e3ff8a' },
    { id: 'sistema', label: 'Sistema', c: '#ffb38a', sistema: 1 },
    { id: 'demo_admin', label: 'Demo do admin', c: '#c6ff02', sistema: 1 },
    { id: 'teste', label: 'Período de teste', c: '#1a1a1a' },
    { id: 'finalizado', label: 'Finalizado', c: '#8a8a8a' }
  ];
  var BY = {};
  STAGES.forEach(function (s) { BY[s.id] = s; });
  var TYPES = { institucional: 'Site institucional', sistema: 'Site + sistema' };
  var EXTRA_ST = { orcamento: 'Orçamento', aprovado: 'Aprovado', feito: 'Feito' };
  var DEFAULT_TASKS = [
    { stage: 'aguardando', title: 'Confirmar contrato assinado' },
    { stage: 'aguardando', title: 'Confirmar pagamento inicial' },
    { stage: 'brandkit', title: 'Pedir o brandkit ao cliente' },
    { stage: 'brandkit', title: 'Receber o brandkit' },
    { stage: 'brandkit', title: 'Receber o briefing' },
    { stage: 'wireframe', title: 'Montar o wireframe a partir do briefing' },
    { stage: 'aprovacao_wireframe', title: 'Enviar o wireframe ao cliente' },
    { stage: 'aprovacao_wireframe', title: 'Registrar a aprovação de estrutura, navegação, páginas e textos' },
    { stage: 'layout', title: 'Aplicar a identidade visual no layout' },
    { stage: 'layout', title: 'Aplicar as imagens enviadas no layout' },
    { stage: 'aprovacao_layout', title: 'Enviar o layout para aprovação' },
    { stage: 'aprovacao_layout', title: 'Inserir as imagens que faltaram' },
    { stage: 'aprovacao_layout', title: 'Fazer os ajustes finais' },
    { stage: 'sistema', title: 'Construir o sistema conforme o escopo', sistema: 1 },
    { stage: 'demo_admin', title: 'Fazer a reunião de demo do admin', sistema: 1 },
    { stage: 'teste', title: 'Configurar o domínio' },
    { stage: 'teste', title: 'Lançar a v1' },
    { stage: 'teste', title: 'Acompanhar o período de teste de 30 dias' },
    { stage: 'finalizado', title: 'Marcar o projeto como finalizado' }
  ];

  var projetos = [], leads = [], tasksBy = {};
  var filter = 'ativos', workId = null, taskId = null;
  var creating = false, createLeadId = '', drawerMode = '';
  var notes = [], hist = [], extras = [], docs = [];
  var unsubP = null, unsubN = null, unsubH = null, unsubE = null, unsubD = null, unsubLeads = null;
  var taskSubs = {};
  var canDrag = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var drawer = $('#pjDrawer');

  function canSee() { return A.isFull() || A.frente === 'gerente' || A.frente === 'financeiro'; }
  function canEdit() { return A.isFull() || A.frente === 'gerente'; }
  function authorName() { return (A.user && (A.user.name || A.user.email)) || 'CronOS'; }
  function clean(s, max) { return String(s || '').replace(/\u00b6/g, ' ').trim().slice(0, max); }
  function findP(id) { return projetos.find(function (p) { return p.id === id; }); }
  function findL(id) { return leads.find(function (l) { return l.id === id; }); }
  function listOfLead(leadId) {
    return projetos.filter(function (p) { return p.leadId === leadId || p.clienteId === leadId; })
      .sort(function (a, b) { return (toDate(b.createdAt) || 0) - (toDate(a.createdAt) || 0); });
  }
  function activeOfLead(leadId) {
    var list = listOfLead(leadId);
    return list.find(function (p) { return p.stage !== 'finalizado'; }) || null;
  }
  function hasOpen(leadId) { return !!activeOfLead(leadId); }
  function byLead(leadId) { return activeOfLead(leadId) || listOfLead(leadId)[0] || null; }
  function titleOf(l) { return (l && (l.company || l.name)) || 'Sem nome'; }
  function typeOf(p) { return p && p.type === 'sistema' ? 'sistema' : 'institucional'; }
  function stagesOf(p) { return STAGES.filter(function (s) { return !s.sistema || typeOf(p) === 'sistema'; }); }
  function liveTasks(pid) { return (tasksBy[pid] || []).filter(function (t) { return !t.archived; }); }
  function progressOf(pid) {
    var list = liveTasks(pid), done = list.filter(function (t) { return t.done; }).length;
    return { done: done, total: list.length, pct: list.length ? Math.round(done / list.length * 100) : 0 };
  }
  function daysSince(d) { return d ? Math.max(0, Math.floor((A.now() - d) / 86400000)) : 0; }
  function ymdInput(d) {
    if (!d) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function fromInput(v) {
    if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    var d = new Date(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10), 12, 0, 0);
    return isNaN(d) ? null : d;
  }
  function trialEnd(p) {
    var d = toDate(p && p.launchedAt);
    if (!d) return null;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 30, 12, 0, 0);
  }
  function trialInfo(p) {
    if (!p || p.stage !== 'teste') return null;
    var end = trialEnd(p);
    if (!end) return { text: 'Período de teste sem data de lançamento', kind: 'soon' };
    var today = A.now();
    var start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    var left = Math.round((end - start) / 86400000);
    if (left < 0) return { text: 'Prazo de teste vencido em ' + fmtDate(end), kind: 'late', end: end, left: left };
    if (left <= 7) return { text: (left === 0 ? 'O teste termina hoje' : 'Faltam ' + left + (left === 1 ? ' dia' : ' dias') + ' de teste') + ' · até ' + fmtDate(end), kind: 'soon', end: end, left: left };
    return { text: 'Teste até ' + fmtDate(end), kind: '', end: end, left: left };
  }
  function dueAlert(p) {
    var info = deadlineInfo(p);
    if (!info || info.kind !== 'late') return null;
    return info;
  }
  function deadlineInfo(p) {
    if (!p) return null;
    var d = toDate(p.dueAt);
    if (!d && p.dueDays && p.startedAt) {
      var s = toDate(p.startedAt);
      if (s) d = new Date(s.getFullYear(), s.getMonth(), s.getDate() + Number(p.dueDays), 12, 0, 0);
    }
    if (!d) return { text: 'Sem prazo definido', short: 'Sem prazo', kind: '', left: null };
    var today = A.now();
    var start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    var dueDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var left = Math.round((dueDay - start) / 86400000);
    if (p.stage === 'finalizado') return { text: 'Entrega prevista ' + fmtDate(d), short: fmtDate(d), kind: '', left: left, end: d };
    if (left < 0) return { text: 'Atraso de ' + Math.abs(left) + (Math.abs(left) === 1 ? ' dia' : ' dias'), short: Math.abs(left) + (Math.abs(left) === 1 ? ' dia de atraso' : ' dias de atraso'), kind: 'late', left: left, end: d };
    if (left === 0) return { text: 'Entrega prevista para hoje', short: 'Entrega hoje', kind: 'soon', left: 0, end: d };
    if (left <= 7) return { text: 'Faltam ' + left + (left === 1 ? ' dia' : ' dias') + ' · até ' + fmtDate(d), short: left + (left === 1 ? ' dia restante' : ' dias restantes'), kind: 'soon', left: left, end: d };
    return { text: 'Faltam ' + left + ' dias · até ' + fmtDate(d), short: left + ' dias restantes', kind: '', left: left, end: d };
  }
  function daysInStage(p) { return daysSince(toDate(p && (p.stageAt || p.updatedAt || p.createdAt))); }
  function dueFromDays(start, days) {
    if (!start || !days) return null;
    return new Date(start.getFullYear(), start.getMonth(), start.getDate() + Number(days), 12, 0, 0);
  }
  function nextStage(p, dir) {
    var list = stagesOf(p), i = list.findIndex(function (s) { return s.id === p.stage; });
    if (i < 0) return '';
    var n = list[i + dir];
    return n ? n.id : '';
  }
  function columnDone(p) {
    var list = liveTasks(p.id).filter(function (t) { return t.stage === p.stage; });
    return list.length > 0 && list.every(function (t) { return t.done; });
  }
  function saveErr(err) {
    console.error(err);
    toast(err && err.code === 'permission-denied' ? 'O banco recusou. Confira se as regras novas foram publicadas.' : 'Não foi possível gravar.', true);
  }
  function leadInter(text, from, to) {
    return { type: 'projeto', text: text, channel: '', from: from || '', to: to || '' };
  }
  function defaultTasks(type) {
    return DEFAULT_TASKS.filter(function (t) { return !t.sistema || type === 'sistema'; })
      .map(function (t) { return { title: t.title, stage: t.stage, description: '' }; });
  }

  function syncNav() {
    var btn = $('#navClientes');
    if (btn) btn.hidden = !canSee();
    var nt = $('#pjNewTask');
    if (nt) nt.hidden = !canEdit();
  }

  function watchTasks(pid) {
    if (!pid || taskSubs[pid] || !api.watchProjTarefas) return;
    taskSubs[pid] = api.watchProjTarefas(pid, function (list) {
      tasksBy[pid] = list;
      if (workId === pid) renderWork();
      renderDash();
      if (A.clientes && A.clientes.refresh) A.clientes.refresh();
      document.dispatchEvent(new CustomEvent('cronos:projetos'));
    }, function (err) { console.error(err); });
  }
  function syncTaskWatches() {
    projetos.forEach(function (p) { watchTasks(p.id); });
  }

  // ---------- Visão geral ----------
  function renderHome() {
    if (A.clientes && A.clientes.refresh) A.clientes.refresh();
  }

  function showHome() {
    workId = null;
    hideWork();
    if (A.clientes && A.clientes.showList) A.clientes.showList();
  }
  function hideWork() {
    workId = null;
    var work = $('#pjWork');
    if (work) work.hidden = true;
  }
  function showWork(id) {
    var p = findP(id);
    if (!p) return;
    workId = id;
    watchTasks(id);
    var work = $('#pjWork');
    if (work) work.hidden = false;
    renderWork();
  }

  function renderDash() {
    var box = $('#czProjetos');
    if (!box) return;
    if (!canSee()) { box.hidden = true; box.innerHTML = ''; return; }
    var open = projetos.filter(function (p) { return p.stage !== 'finalizado'; });
    function urgency(p) {
      var due = deadlineInfo(p), trial = trialInfo(p), score = 0;
      if (due && due.kind === 'late') score += 1000 + Math.abs(due.left || 0);
      if (trial && trial.kind === 'late') score += 800;
      if (trial && trial.kind === 'soon') score += 400;
      if (due && due.kind === 'soon') score += 200 - (due.left || 0);
      if (due && due.left != null) score += Math.max(0, 30 - due.left);
      return score;
    }
    open.sort(function (a, b) { return urgency(b) - urgency(a); });
    box.hidden = false;
    var rows = open.map(function (p) {
      var st = BY[p.stage] || { label: p.stage };
      var days = daysInStage(p);
      var due = deadlineInfo(p), trial = trialInfo(p);
      var cid = p.clienteId || p.leadId;
      return '<button type="button" class="cz-pj-row" data-cl-from-dash="' + esc(cid) + '">' +
        '<div><strong>' + esc(p.clientName || p.name) + '</strong><span>' + esc(st.label) + ' · ' +
          (days === 0 ? 'hoje na etapa' : days + (days === 1 ? ' dia na etapa' : ' dias na etapa')) + '</span></div>' +
        '<div><span class="' + (due && due.kind ? 'is-' + due.kind : '') + '">' + esc(due ? due.short : 'Sem prazo') + '</span>' +
          (trial ? '<span class="' + (trial.kind ? 'is-' + trial.kind : '') + '">' + esc(trial.text) + '</span>' : '') + '</div>' +
        '<b>' + progressOf(p.id).pct + '%</b>' +
      '</button>';
    }).join('');
    box.innerHTML = '<h2>Projetos em andamento</h2><p class="cz-hint">' +
      (open.length ? 'Ordenados pela urgência do prazo e do período de teste.' : 'Nenhum projeto em andamento.') +
      '</p>' + (rows ? '<div class="cz-pj-list">' + rows + '</div>' : '');
  }

  function mountLead(l) {
    var box = $('#ldProjeto'), body = $('#ldProjetoBody');
    if (!box || !body) return;
    if (!l || !canSee() || (l.status !== 'fechado' && !byLead(l.id))) {
      box.hidden = true;
      body.innerHTML = '';
      return;
    }
    box.hidden = false;
    var p = byLead(l.id);
    var cliente = A.clientes && A.clientes.byLead ? A.clientes.byLead(l.id) : null;
    if (cliente || l.status === 'fechado') {
      var st = p ? (BY[p.stage] || { label: p.stage }) : null;
      body.innerHTML = (st ? '<p>Etapa atual: <b>' + esc(st.label) + '</b></p>' : '<p>Cliente cadastrado. O quadro abre no dashboard do cliente.</p>') +
        '<div class="ld-proj__acts"><button class="btn btn--dark" type="button" data-cl-from-lead="' + esc(l.id) + '">Abrir cliente</button></div>';
      return;
    }
    body.innerHTML = '<p class="muted">Nenhum cliente ligado a este lead.</p>';
  }

  // ---------- Quadro de tarefas ----------
  function taskSelect(p, t) {
    return '<select class="stage-sel" data-task-stage="' + esc(t.id) + '" aria-label="Mover ' + esc(t.title) + '"' + (canEdit() ? '' : ' disabled') + '>' +
      stagesOf(p).map(function (s) { return '<option value="' + s.id + '"' + (s.id === t.stage ? ' selected' : '') + '>' + s.label + '</option>'; }).join('') +
      '</select>';
  }
  function taskCard(p, t) {
    var due = toDate(t.dueAt);
    var late = due && !t.done && due < A.now();
    return '<article class="card pj-card' + (t.done ? ' is-done' : '') + '" data-id="' + esc(t.id) + '"' + (canDrag && canEdit() ? ' draggable="true"' : '') + '>' +
      '<button class="card__open" data-task-open="' + esc(t.id) + '" aria-label="Abrir ' + esc(t.title) + '"></button>' +
      '<div class="card__top"><strong>' + esc(t.title) + '</strong>' +
        (canEdit() ? '<label class="check pj-done"><input type="checkbox" data-task-done="' + esc(t.id) + '"' + (t.done ? ' checked' : '') + '><span class="sr-only">Feita</span></label>' : (t.done ? '<span class="chip chip--lime">Feita</span>' : '')) +
      '</div>' +
      (t.description ? '<p class="card__sub">' + esc(t.description) + '</p>' : '') +
      (due ? '<p class="card__alert' + (late ? ' is-late' : '') + '">Prazo ' + esc(fmtDate(due)) + '</p>' : '') +
      '<div class="card__foot">' + taskSelect(p, t) + '</div>' +
    '</article>';
  }
  function renderWork() {
    var p = findP(workId);
    if (!p) { showHome(); return; }
    $('#pjWorkType').textContent = TYPES[typeOf(p)];
    $('#pjWorkTitle').textContent = p.name;
    $('#pjWorkSub').textContent = p.clientName || '';
    $('#pjWorkStage').innerHTML = stagesOf(p).map(function (s) {
      return '<option value="' + s.id + '"' + (s.id === p.stage ? ' selected' : '') + '>' + s.label + '</option>';
    }).join('');
    $('#pjWorkStage').disabled = !canEdit();
    var trial = trialInfo(p);
    var trialEl = $('#pjWorkTrial');
    trialEl.hidden = !trial;
    trialEl.className = 'pj-trial' + (trial && trial.kind ? ' is-' + trial.kind : '');
    trialEl.textContent = trial ? trial.text : '';
    var due = deadlineInfo(p);
    var dueEl = $('#pjWorkDue');
    if (dueEl) {
      dueEl.hidden = !due || due.left == null;
      dueEl.className = 'pj-deadline' + (due && due.kind ? ' is-' + due.kind : '');
      dueEl.textContent = due && due.left != null ? ('Prazo total: ' + due.text) : '';
    }
    $('#pjTrialRule').hidden = p.stage !== 'teste';
    var sug = $('#pjSuggest');
    var nxt = nextStage(p, 1);
    if (canEdit() && nxt && columnDone(p)) {
      sug.hidden = false;
      sug.innerHTML = 'Todas as tarefas desta etapa estão feitas. Sugestão: passar para <b>' + esc(BY[nxt].label) + '</b>. A etapa só muda se você confirmar no seletor.';
    } else {
      sug.hidden = true;
      sug.textContent = '';
    }
    var board = $('#pjBoard');
    board.innerHTML = stagesOf(p).map(function (s) {
      var items = liveTasks(p.id).filter(function (t) { return t.stage === s.id; });
      return '<section class="col" data-col="' + s.id + '" aria-label="' + s.label + '">' +
        '<header class="col__head" style="--c:' + s.c + '"><span>' + s.label + '</span><b>' + items.length + '</b></header>' +
        '<div class="col__list">' + (items.length ? items.map(function (t) { return taskCard(p, t); }).join('') : '<p class="col__empty">Nada aqui.</p>') + '</div>' +
      '</section>';
    }).join('');
  }

  // ---------- Gaveta ----------
  function stopWatchCard() {
    [unsubN, unsubH, unsubE, unsubD].forEach(function (u) { if (u) u(); });
    unsubN = unsubH = unsubE = unsubD = null;
    notes = []; hist = []; extras = []; docs = [];
  }
  function openCreate(leadId) {
    if (!canEdit()) return;
    creating = true;
    drawerMode = 'create';
    taskId = null;
    createLeadId = leadId || '';
    stopWatchCard();
    renderDrawer();
    A.openDrawer(drawer);
  }
  function openData(id) {
    var p = findP(id);
    if (!p) return;
    creating = false;
    drawerMode = 'data';
    taskId = null;
    stopWatchCard();
    renderDrawer();
    A.openDrawer(drawer);
    unsubN = api.watchProjNotas(id, function (list) { notes = list; renderNotes(); });
    unsubH = api.watchProjHist(id, function (list) { hist = list; renderHist(); });
    unsubE = api.watchProjExtras(id, function (list) { extras = list; renderExtras(); });
    if (p.leadId) unsubD = api.watchDocuments(p.leadId, function (list) { docs = list; renderDocs(); }, function () { docs = []; renderDocs(); });
  }
  function openTask(id) {
    taskId = id || '';
    drawerMode = 'task';
    creating = false;
    renderDrawer();
    A.openDrawer(drawer);
  }
  function openFromLead(leadId) {
    if (A.clientes && A.clientes.openLead) { A.clientes.openLead(leadId); return; }
    var existing = byLead(leadId);
    A.setTab('clientes');
    if (existing) { setTimeout(function () { showWork(existing.id); }, 40); return; }
    var l = findL(leadId);
    if (!l || l.status !== 'fechado') { toast('O lead precisa estar Fechado.', true); return; }
    setTimeout(function () { openCreate(leadId); }, 40);
  }

  function field(id, label, html) {
    return '<label class="f"><span>' + label + '</span>' + html + '</label>';
  }
  function renderDrawer() {
    var body = $('#pjBody');
    if (drawerMode === 'create') {
      var closed = leads.filter(function (l) { return l.status === 'fechado' && !hasOpen(l.id); });
      var sel = closed.map(function (l) {
        return '<option value="' + esc(l.id) + '"' + (l.id === createLeadId ? ' selected' : '') + '>' + esc(titleOf(l)) + '</option>';
      }).join('');
      var lead = findL(createLeadId) || closed[0] || null;
      if (lead && !createLeadId) createLeadId = lead.id;
      var defType = lead && lead.need === 'sistema' ? 'sistema' : 'institucional';
      var defName = lead ? ('Site ' + titleOf(lead)) : '';
      $('#pjEyebrow').textContent = 'Novo projeto';
      $('#pjTitle').textContent = 'Escolher cliente';
      $('#pjSub').textContent = 'Só aparecem leads na etapa Fechado. O projeto nasce ligado ao lead.';
      if (!closed.length) {
        body.innerHTML = '<p class="muted">Não há lead fechado sem projeto. Feche o lead no CRM e volte aqui.</p>';
        return;
      }
      body.innerHTML =
        field('pjLead', 'Cliente fechado', '<select id="pjLead">' + sel + '</select>') +
        '<div class="pj-grid">' +
          field('pjName', 'Nome do projeto', '<input id="pjName" maxlength="120" value="' + esc(defName) + '">') +
          field('pjType', 'Tipo', '<select id="pjType"><option value="institucional"' + (defType === 'institucional' ? ' selected' : '') + '>Site institucional</option><option value="sistema"' + (defType === 'sistema' ? ' selected' : '') + '>Site + sistema</option></select>') +
        '</div>' +
        '<div class="pj-grid">' +
          field('pjStart', 'Data de início', '<input id="pjStart" type="date" value="' + ymdInput(A.now()) + '">') +
          field('pjDue', 'Previsão de entrega (opcional)', '<input id="pjDue" type="date">') +
        '</div>' +
        field('pjDueDays', 'Ou prazo em dias a partir do início', '<input id="pjDueDays" inputmode="numeric" maxlength="3" placeholder="Ex.: 30">') +
        '<p class="muted">O quadro já vem com as tarefas padrão de cada etapa.</p>' +
        '<p class="form-msg" id="pjMsg" role="alert"></p>' +
        '<div class="row-end"><button class="btn btn--lime" type="button" id="pjCreateBtn">Criar projeto</button></div>';
      return;
    }
    if (drawerMode === 'task') {
      var p = findP(workId);
      var t = taskId ? liveTasks(workId).concat((tasksBy[workId] || []).filter(function (x) { return x.archived; })).find(function (x) { return x.id === taskId; }) : null;
      var ro = !canEdit();
      $('#pjEyebrow').textContent = 'Tarefa';
      $('#pjTitle').textContent = t ? t.title : 'Nova tarefa';
      $('#pjSub').textContent = p ? p.name : '';
      body.className = 'drawer__body' + (ro ? ' pj-ro' : '');
      body.innerHTML =
        field('tkTitle', 'Título', '<input id="tkTitle" maxlength="120" value="' + esc(t ? t.title : '') + '"' + (ro ? ' disabled' : '') + '>') +
        field('tkDesc', 'Descrição (opcional)', '<textarea id="tkDesc" rows="3" maxlength="1000"' + (ro ? ' disabled' : '') + '>' + esc(t ? t.description || '' : '') + '</textarea>') +
        '<div class="pj-grid">' +
          field('tkDue', 'Prazo (opcional)', '<input id="tkDue" type="date" value="' + ymdInput(t ? toDate(t.dueAt) : null) + '"' + (ro ? ' disabled' : '') + '>') +
          field('tkStage', 'Coluna', '<select id="tkStage"' + (ro ? ' disabled' : '') + '>' + stagesOf(p).map(function (s) { return '<option value="' + s.id + '"' + ((t ? t.stage : p.stage) === s.id ? ' selected' : '') + '>' + s.label + '</option>'; }).join('') + '</select>') +
        '</div>' +
        field('tkNotes', 'Notas curtas', '<textarea id="tkNotes" rows="2" maxlength="500"' + (ro ? ' disabled' : '') + '>' + esc(t ? t.notes || '' : '') + '</textarea>') +
        '<label class="check"><input type="checkbox" id="tkDone"' + (t && t.done ? ' checked' : '') + (ro ? ' disabled' : '') + '><span>Tarefa feita</span></label>' +
        '<p class="form-msg" id="pjMsg" role="alert"></p>' +
        (canEdit() ? '<div class="row-end pj-edit"><button class="btn btn--dark" type="button" id="tkSaveBtn">Salvar tarefa</button></div>' : '') +
        (canEdit() && t && !t.archived ? '<button class="btn btn--ghost" type="button" id="tkArchive">Arquivar tarefa</button>' : '') +
        (A.isFull() && t ? '<button class="btn-danger" type="button" id="tkDelete">Excluir tarefa</button>' : '');
      return;
    }
    var proj = findP(workId);
    if (!proj) { body.innerHTML = '<p class="muted">Projeto não encontrado.</p>'; return; }
    var ro2 = !canEdit();
    var lead = findL(proj.leadId);
    $('#pjEyebrow').textContent = TYPES[typeOf(proj)];
    $('#pjTitle').textContent = proj.name;
    $('#pjSub').textContent = proj.clientName || '';
    body.className = 'drawer__body' + (ro2 ? ' pj-ro' : '');
    body.innerHTML =
      '<div class="pj-links">' +
        (lead ? '<button class="btn btn--ghost" type="button" id="pjOpenLead">Abrir lead</button>' : '') +
        (proj.siteUrl ? '<a class="btn btn--ghost" href="' + esc(safeUrl(proj.siteUrl)) + '" target="_blank" rel="noopener noreferrer">Abrir site</a>' : '') +
        (proj.filesUrl ? '<a class="btn btn--ghost" href="' + esc(safeUrl(proj.filesUrl)) + '" target="_blank" rel="noopener noreferrer">Abrir arquivos</a>' : '') +
      '</div>' +
      '<div class="pj-grid">' +
        field('pjName', 'Nome do projeto', '<input id="pjName" maxlength="120" value="' + esc(proj.name) + '"' + (ro2 ? ' disabled' : '') + '>') +
        field('pjType', 'Tipo', '<select id="pjType"' + (ro2 ? ' disabled' : '') + '><option value="institucional"' + (typeOf(proj) === 'institucional' ? ' selected' : '') + '>Site institucional</option><option value="sistema"' + (typeOf(proj) === 'sistema' ? ' selected' : '') + '>Site + sistema</option></select>') +
      '</div>' +
      field('pjClient', 'Cliente', '<input id="pjClient" maxlength="120" value="' + esc(proj.clientName || '') + '"' + (ro2 ? ' disabled' : '') + '>') +
      '<div class="pj-grid">' +
        field('pjStart', 'Data de início', '<input id="pjStart" type="date" value="' + ymdInput(toDate(proj.startedAt)) + '"' + (ro2 ? ' disabled' : '') + '>') +
        field('pjDue', 'Previsão de entrega', '<input id="pjDue" type="date" value="' + ymdInput(toDate(proj.dueAt)) + '"' + (ro2 ? ' disabled' : '') + '>') +
      '</div>' +
      field('pjDueDays', 'Ou prazo em dias a partir do início', '<input id="pjDueDays" inputmode="numeric" maxlength="3" value="' + esc(proj.dueDays || '') + '"' + (ro2 ? ' disabled' : '') + '>') +
      field('pjLaunch', 'Data de lançamento', '<input id="pjLaunch" type="date" value="' + ymdInput(toDate(proj.launchedAt)) + '"' + (ro2 ? ' disabled' : '') + '>') +
      field('pjSite', 'Link do site no ar', '<input id="pjSite" maxlength="300" value="' + esc(proj.siteUrl || '') + '" placeholder="https://"' + (ro2 ? ' disabled' : '') + '>') +
      field('pjFiles', 'Link de arquivos (Drive ou similar)', '<input id="pjFiles" maxlength="300" value="' + esc(proj.filesUrl || '') + '" placeholder="https://"' + (ro2 ? ' disabled' : '') + '>') +
      (canEdit() ? '<div class="row-end pj-edit"><button class="btn btn--dark" type="button" id="pjSaveBtn">Salvar dados</button></div>' : '<p class="muted">Esta conta abre o projeto só para leitura.</p>') +
      '<p class="form-msg" id="pjMsg" role="alert"></p>' +
      '<section class="ld-box"><h3>Documentos do lead</h3><div id="pjDocs" class="pj-list"></div></section>' +
      '<section class="ld-box"><h3>Notas</h3>' +
        (canEdit() ? '<label class="f pj-edit"><span class="sr-only">Nova nota</span><textarea id="pjNoteNew" rows="2" maxlength="2000" placeholder="Registrar o andamento"></textarea></label><div class="row-end pj-edit"><button class="btn btn--dark" type="button" id="pjNoteAdd">Adicionar nota</button></div>' : '') +
        '<div class="pj-list" id="pjNotes"></div></section>' +
      (proj.stage === 'finalizado' || proj.stage === 'teste' || extras.length
        ? '<section class="ld-box"><h3>Alteração extra</h3><p class="muted">' +
          (proj.stage === 'teste'
            ? 'No período de teste, ajustes pequenos estão incluídos. Implementação robusta ganha orçamento novo. Sem valor neste registro.'
            : 'Depois de Finalizado, pedidos novos são cobrados à parte. Sem valor neste registro.') +
          '</p>' +
          (canEdit() && (proj.stage === 'finalizado' || proj.stage === 'teste') ? '<label class="f pj-edit"><span>Descrição</span><textarea id="pjExtraNew" rows="2" maxlength="500" placeholder="O que o cliente pediu"></textarea></label><div class="row-end pj-edit"><button class="btn btn--dark" type="button" id="pjExtraAdd">Registrar alteração extra</button></div>' : '') +
          '<div class="pj-list" id="pjExtras"></div></section>'
        : '') +
      '<section class="ld-box"><h3>Histórico de etapas</h3><div class="pj-list" id="pjHist"></div></section>' +
      (A.isFull() ? '<button class="btn-danger" type="button" id="pjDelete">Excluir projeto</button>' : '');
    renderNotes();
    renderHist();
    renderExtras();
    renderDocs();
  }
  function renderNotes() {
    var box = $('#pjNotes');
    if (!box) return;
    box.innerHTML = notes.length ? notes.map(function (n) {
      var d = toDate(n.createdAt);
      return '<div class="pj-note"><p>' + esc(n.text) + '</p><span>' + esc((n.author || '') + (d ? ' · ' + fmtDate(d, true) : '')) + '</span></div>';
    }).join('') : '<p class="muted">Nenhuma nota ainda.</p>';
  }
  function renderHist() {
    var box = $('#pjHist');
    if (!box) return;
    box.innerHTML = hist.length ? hist.map(function (h) {
      var d = toDate(h.createdAt);
      var from = h.from ? ((BY[h.from] && BY[h.from].label) || h.from) : 'Criação';
      var to = (BY[h.to] && BY[h.to].label) || h.to;
      return '<div class="pj-hist"><p>' + esc(from + ' para ' + to) + '</p><span>' + esc((h.author || '') + (d ? ' · ' + fmtDate(d, true) : '')) + '</span></div>';
    }).join('') : '<p class="muted">Nenhuma mudança de etapa ainda.</p>';
  }
  function renderExtras() {
    var box = $('#pjExtras');
    if (!box) return;
    box.innerHTML = extras.length ? extras.map(function (x) {
      var d = toDate(x.createdAt);
      return '<div class="pj-extra"><div class="pj-extra__row"><p>' + esc(x.text) + '</p>' +
        (canEdit()
          ? '<select data-pj-extra="' + esc(x.id) + '" aria-label="Status da alteração extra">' +
            Object.keys(EXTRA_ST).map(function (k) { return '<option value="' + k + '"' + (x.status === k ? ' selected' : '') + '>' + EXTRA_ST[k] + '</option>'; }).join('') +
            '</select>'
          : '<span>' + esc(EXTRA_ST[x.status] || x.status) + '</span>') +
        '</div><span>' + esc((x.author || '') + (d ? ' · ' + fmtDate(d, true) : '')) + '</span></div>';
    }).join('') : '<p class="muted">Nenhuma alteração extra registrada.</p>';
  }
  function renderDocs() {
    var box = $('#pjDocs');
    if (!box) return;
    var list = docs.filter(function (d) { return d.tipo === 'orcamento' || d.tipo === 'contrato'; });
    if (!list.length) {
      box.innerHTML = '<p class="muted">Nenhum orçamento ou contrato no lead. Eles ficam na seção Documentos do card do lead.</p>';
      return;
    }
    var TIPO = { orcamento: 'Orçamento', contrato: 'Contrato' };
    box.innerHTML = list.map(function (d) {
      return '<div class="pj-note"><p>' + esc((TIPO[d.tipo] || d.tipo) + ': ' + d.name) + '</p>' +
        '<div class="pj-links"><button class="btn btn--ghost" type="button" data-pj-doc="' + esc(d.id) + '">Abrir</button></div></div>';
    }).join('');
  }

  function createProject() {
    var leadId = $('#pjLead') ? $('#pjLead').value : createLeadId;
    var lead = findL(leadId);
    var msg = $('#pjMsg');
    if (!lead || lead.status !== 'fechado') { msg.textContent = 'Escolha um lead fechado.'; return; }
    if (hasOpen(leadId)) { toast('Este cliente já tem um projeto em andamento.'); A.closeDrawer(drawer); if (A.clientes) A.clientes.openLead(leadId); return; }
    var name = clean($('#pjName').value, 120);
    var type = $('#pjType').value === 'sistema' ? 'sistema' : 'institucional';
    if (name.length < 2) { msg.textContent = 'Preencha o nome do projeto.'; return; }
    var now = api.now();
    var start = fromInput($('#pjStart').value) || A.now();
    var days = parseInt($('#pjDueDays') && $('#pjDueDays').value, 10);
    if (!(days >= 1 && days <= 730)) days = null;
    var due = fromInput($('#pjDue').value) || dueFromDays(start, days);
    var data = {
      leadId: leadId,
      clienteId: leadId,
      clientName: titleOf(lead).slice(0, 120),
      name: name,
      type: type,
      stage: 'aguardando',
      startedAt: start,
      dueAt: due,
      dueDays: days,
      launchedAt: null,
      siteUrl: '',
      filesUrl: '',
      stageAt: now
    };
    var btn = $('#pjCreateBtn');
    if (btn) btn.disabled = true;
    api.createProjeto(data, { from: '', to: 'aguardando', author: authorName() }, leadInter('Projeto criado: ' + name + '. Etapa: Aguardando início.', '', 'aguardando'), defaultTasks(type))
      .then(function (id) {
        toast('Projeto criado');
        A.closeDrawer(drawer);
        if (A.clientes) A.clientes.openLead(leadId);
        else showWork(id);
      })
      .catch(function (err) { saveErr(err); if (msg) msg.textContent = 'Não foi possível criar o projeto.'; })
      .then(function () { if (btn) btn.disabled = false; });
  }

  function saveProject() {
    var p = findP(workId);
    if (!p || !canEdit()) return;
    var name = clean($('#pjName').value, 120);
    var client = clean($('#pjClient').value, 120);
    var type = $('#pjType').value === 'sistema' ? 'sistema' : 'institucional';
    var site = clean($('#pjSite').value, 300);
    var files = clean($('#pjFiles').value, 300);
    if (site) site = safeUrl(site);
    if (files) files = safeUrl(files);
    var msg = $('#pjMsg');
    if (name.length < 2 || client.length < 2) { msg.textContent = 'Confira o nome e o cliente.'; return; }
    var start = fromInput($('#pjStart').value);
    var days = parseInt($('#pjDueDays') && $('#pjDueDays').value, 10);
    if (!(days >= 1 && days <= 730)) days = null;
    var due = fromInput($('#pjDue').value) || dueFromDays(start, days);
    var data = {
      name: name, clientName: client, type: type,
      startedAt: start,
      dueAt: due,
      dueDays: days,
      launchedAt: fromInput($('#pjLaunch').value),
      siteUrl: site, filesUrl: files,
      clienteId: p.clienteId || p.leadId
    };
    var btn = $('#pjSaveBtn');
    btn.disabled = true;
    var stage = p.stage;
    if (type === 'institucional' && (stage === 'sistema' || stage === 'demo_admin')) stage = 'aprovacao_layout';
    api.updateProjeto(p.id, data)
      .then(function () { return stage !== p.stage ? moveStage(Object.assign({}, p, data), stage) : null; })
      .then(function () { toast('Projeto salvo'); renderDrawer(); renderWork(); })
      .catch(saveErr)
      .then(function () { if (btn) btn.disabled = false; });
  }

  function saveTask() {
    var p = findP(workId);
    if (!p || !canEdit()) return;
    var title = clean($('#tkTitle').value, 120);
    var msg = $('#pjMsg');
    if (title.length < 2) { msg.textContent = 'Preencha o título.'; return; }
    var data = {
      title: title,
      description: clean($('#tkDesc').value, 1000),
      notes: clean($('#tkNotes').value, 500),
      dueAt: fromInput($('#tkDue').value),
      stage: $('#tkStage').value,
      done: !!$('#tkDone').checked
    };
    var btn = $('#tkSaveBtn');
    btn.disabled = true;
    var job = taskId ? api.updateProjTarefa(p.id, taskId, data) : api.addProjTarefa(p.id, data);
    job.then(function () { toast('Tarefa salva'); A.closeDrawer(drawer); })
      .catch(saveErr)
      .then(function () { if (btn) btn.disabled = false; });
  }

  function moveTask(tid, to) {
    var p = findP(workId);
    if (!p || !canEdit() || !BY[to]) return Promise.resolve(false);
    if (typeOf(p) !== 'sistema' && (to === 'sistema' || to === 'demo_admin')) {
      toast('Site institucional não usa as colunas de sistema.', true);
      renderWork();
      return Promise.resolve(false);
    }
    return api.updateProjTarefa(p.id, tid, { stage: to }).then(function () { return true; }).catch(function (err) { saveErr(err); return false; });
  }

  function moveStage(p, to) {
    if (!p || !canEdit() || !BY[to] || to === p.stage) return Promise.resolve(false);
    if (typeOf(p) !== 'sistema' && (to === 'sistema' || to === 'demo_admin')) {
      toast('Site institucional pula as etapas de sistema.', true);
      renderWork();
      return Promise.resolve(false);
    }
    var from = p.stage;
    var now = api.now();
    var data = { stage: to, stageAt: now };
    if (to === 'teste' && !p.launchedAt) data.launchedAt = A.now();
    var inters = [leadInter('Etapa do projeto: ' + BY[from].label + ' para ' + BY[to].label + '.', from, to)];
    if (to === 'teste') {
      var launched = data.launchedAt || toDate(p.launchedAt) || A.now();
      var end = new Date(launched.getFullYear(), launched.getMonth(), launched.getDate() + 30);
      inters.push(leadInter('Período de teste iniciado. Fim em ' + fmtDate(end) + '.', from, to));
    }
    if (to === 'finalizado') inters.push(leadInter('Projeto finalizado.', from, to));
    return api.updateProjeto(p.id, data, { from: from, to: to, author: authorName() }, inters)
      .then(function () { toast('Etapa: ' + BY[to].label); renderWork(); return true; })
      .catch(function (err) { saveErr(err); return false; });
  }

  // ---------- Eventos ----------
  $('#pjBack') && $('#pjBack').addEventListener('click', showHome);
  $('#pjOpenData') && $('#pjOpenData').addEventListener('click', function () { if (workId) openData(workId); });
  $('#pjNewTask') && $('#pjNewTask').addEventListener('click', function () { if (workId) openTask(''); });
  $('#pjWorkStage') && $('#pjWorkStage').addEventListener('change', function () {
    var p = findP(workId);
    if (p) moveStage(p, this.value).then(function (ok) { if (!ok) renderWork(); });
  });

  var board = $('#pjBoard');
  if (board) {
    board.addEventListener('click', function (e) {
      if (e.target.closest('[data-task-done]')) return;
      var o = e.target.closest('[data-task-open]');
      if (o) openTask(o.dataset.taskOpen);
    });
    board.addEventListener('change', function (e) {
      var done = e.target.closest('[data-task-done]');
      if (done && workId && canEdit()) {
        api.updateProjTarefa(workId, done.dataset.taskDone, { done: !!done.checked }).catch(saveErr);
        return;
      }
      var sel = e.target.closest('[data-task-stage]');
      if (!sel) return;
      moveTask(sel.dataset.taskStage, sel.value);
    });
    if (canDrag) {
      var dragId = null;
      board.addEventListener('dragstart', function (e) {
        var card = e.target.closest('.card');
        if (!card || !canEdit()) return;
        dragId = card.dataset.id;
        card.classList.add('is-drag');
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', dragId); } catch (err) {}
      });
      board.addEventListener('dragend', function () {
        $$('.col.is-over', board).forEach(function (c) { c.classList.remove('is-over'); });
        $$('.card.is-drag', board).forEach(function (c) { c.classList.remove('is-drag'); });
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
        var id = dragId;
        dragId = null;
        moveTask(id, col.dataset.col);
      });
    }
  }

  $('#newProjeto') && $('#newProjeto').addEventListener('click', function () { openCreate(''); });

  drawer.addEventListener('click', function (e) {
    if (e.target.closest('#pjCreateBtn')) { createProject(); return; }
    if (e.target.closest('#pjSaveBtn')) { saveProject(); return; }
    if (e.target.closest('#tkSaveBtn')) { saveTask(); return; }
    if (e.target.closest('#pjOpenLead')) {
      var p = findP(workId);
      if (p && A.crm) { A.closeDrawer(drawer); A.crm.open(p.leadId); }
      return;
    }
    if (e.target.closest('#pjNoteAdd')) {
      var t = clean($('#pjNoteNew').value, 2000);
      if (t.length < 2) { toast('Escreva a nota antes.', true); return; }
      api.addProjNota(workId, { text: t, author: authorName() }).then(function () { toast('Nota adicionada'); }).catch(saveErr);
      return;
    }
    if (e.target.closest('#pjExtraAdd')) {
      var x = clean($('#pjExtraNew').value, 500);
      if (x.length < 2) { toast('Descreva a alteração extra.', true); return; }
      api.addProjExtra(workId, { text: x, status: 'orcamento', author: authorName() }).then(function () { toast('Alteração extra registrada'); }).catch(saveErr);
      return;
    }
    if (e.target.closest('#tkArchive') && workId && taskId) {
      api.updateProjTarefa(workId, taskId, { archived: true }).then(function () { toast('Tarefa arquivada'); A.closeDrawer(drawer); }).catch(saveErr);
      return;
    }
    if (e.target.closest('#tkDelete') && workId && taskId && A.isFull()) {
      confirmBox('Excluir esta tarefa?', 'A tarefa será apagada de vez. No dia a dia, prefira arquivar.')
        .then(function (ok) {
          if (!ok) return;
          api.deleteProjTarefa(workId, taskId).then(function () { toast('Tarefa excluída'); A.closeDrawer(drawer); }).catch(saveErr);
        });
      return;
    }
    var docBtn = e.target.closest('[data-pj-doc]');
    if (docBtn) {
      var pr = findP(workId);
      if (!pr) return;
      api.getDocumentFile(pr.leadId, docBtn.dataset.pjDoc).then(function (f) {
        var bin = atob(f.b64), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        var url = URL.createObjectURL(new Blob([arr], { type: f.mime || 'application/pdf' }));
        window.open(url, '_blank', 'noopener');
      }).catch(function () { toast('Não foi possível abrir o documento.', true); });
      return;
    }
    if (e.target.closest('#pjDelete')) {
      var proj = findP(workId);
      if (!proj || !A.isFull()) return;
      confirmBox('Excluir este projeto?', 'O projeto, as tarefas, as notas, o histórico e as alterações extras serão apagados. O lead do CRM permanece.')
        .then(function (ok) {
          if (!ok) return;
          api.deleteProjeto(proj.id).then(function () {
            A.closeDrawer(drawer);
            showHome();
            toast('Projeto excluído');
          }).catch(saveErr);
        });
    }
  });
  drawer.addEventListener('change', function (e) {
    if (e.target.id === 'pjLead') {
      createLeadId = e.target.value;
      var lead = findL(createLeadId);
      if (lead && $('#pjName') && (!$('#pjName').value || /^Site /.test($('#pjName').value))) $('#pjName').value = 'Site ' + titleOf(lead);
      if (lead && $('#pjType')) $('#pjType').value = lead.need === 'sistema' ? 'sistema' : 'institucional';
      return;
    }
    var ex = e.target.closest('[data-pj-extra]');
    if (ex && workId && canEdit()) api.updateProjExtra(workId, ex.dataset.pjExtra, { status: ex.value }).catch(saveErr);
  });
  drawer.addEventListener('drawer:closed', function () {
    creating = false;
    drawerMode = '';
    taskId = null;
    stopWatchCard();
  });

  document.addEventListener('click', function (e) {
    var open = e.target.closest('[data-pj-from-lead], [data-cl-from-lead], [data-cl-from-dash]');
    if (open) {
      if ($('#leadDrawer')) A.closeDrawer($('#leadDrawer'));
      var leadId = open.dataset.clFromLead || open.dataset.clFromDash || '';
      if (!leadId && open.dataset.pjFromLead) {
        var pr = findP(open.dataset.pjFromLead);
        leadId = pr ? pr.leadId : '';
      }
      if (leadId && A.clientes) A.clientes.openLead(leadId);
      return;
    }
    var cr = e.target.closest('[data-pj-create-lead]');
    if (cr) {
      if ($('#leadDrawer')) A.closeDrawer($('#leadDrawer'));
      openFromLead(cr.dataset.pjCreateLead);
    }
  });
  document.addEventListener('cronos:papel', function () {
    syncNav();
    renderHome();
    if (workId) renderWork();
    renderDash();
  });

  function linkClientes(list) {
    if (!canEdit()) return Promise.resolve();
    var chain = Promise.resolve();
    projetos.forEach(function (p) {
      if (p.clienteId) return;
      var c = (list || []).find(function (x) { return x.leadId === p.leadId || x.id === p.leadId; });
      if (!c) return;
      chain = chain.then(function () { return api.updateProjeto(p.id, { clienteId: c.id }); });
    });
    return chain;
  }

  A.projetos = {
    byLead: byLead,
    listOfLead: listOfLead,
    activeOfLead: activeOfLead,
    hasOpen: hasOpen,
    mountLead: mountLead,
    open: function (id) {
      var p = findP(id);
      if (p && A.clientes) A.clientes.openLead(p.leadId);
      else { A.setTab('clientes'); setTimeout(function () { showWork(id); }, 40); }
    },
    openFromLead: openFromLead,
    openCreate: openCreate,
    showWork: showWork,
    hideWork: hideWork,
    renderDash: renderDash,
    progressOf: progressOf,
    trialInfo: trialInfo,
    deadlineInfo: deadlineInfo,
    daysInStage: daysInStage,
    linkClientes: linkClientes,
    stageLabel: function (id) { return (BY[id] && BY[id].label) || id; }
  };

  A.register({
    start: function () {
      syncNav();
      unsubLeads = A.onLeads(function (list) {
        leads = list;
        if (creating && !$('#pjDrawer').hidden) renderDrawer();
      });
      if (canSee() && api.watchProjetos) {
        unsubP = api.watchProjetos(function (list) {
          projetos = list;
          syncTaskWatches();
          renderHome();
          renderDash();
          if (workId) renderWork();
          document.dispatchEvent(new CustomEvent('cronos:projetos'));
          var leadOpen = $('#leadDrawer') && !$('#leadDrawer').hidden;
          if (leadOpen) {
            var body = $('#ldProjetoBody');
            if (body && body.dataset.lead) mountLead(findL(body.dataset.lead));
          }
        }, function (err) {
          console.error(err);
          toast('Não foi possível carregar os projetos.', true);
        });
      }
      if (location.hash.indexOf('#projetos') === 0) {
        A.setTab('clientes');
      }
    },
    stop: function () {
      if (unsubP) unsubP();
      if (unsubLeads) unsubLeads();
      unsubP = unsubLeads = null;
      Object.keys(taskSubs).forEach(function (k) { if (taskSubs[k]) taskSubs[k](); });
      taskSubs = {};
      stopWatchCard();
    },
    onTab: function (tab) {
      if (tab === 'clientes') { if (workId) renderWork(); }
      if (tab === 'metas') renderDash();
    }
  });
})();
