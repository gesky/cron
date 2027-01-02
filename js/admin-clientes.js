// Cron Web Studio · Clientes (cards e dashboard)
// Lead na etapa Fechado vira cliente. O kanban do projeto vive dentro do cliente.
// Usa window.CRON_ADMIN e window.CRON_ADMIN.projetos.

(function () {
  'use strict';

  var A = window.CRON_ADMIN;
  if (!A || !A.api) return;

  var api = A.api, $ = A.$, $$ = A.$$, esc = A.esc, toDate = A.toDate, fmtDate = A.fmtDate,
    toast = A.toast, confirmBox = A.confirmBox, safeUrl = A.safeUrl, fmtPhone = A.fmtPhone,
    initials = A.initials;

  var ICONS = [
    ['github', 'GitHub'], ['firebase', 'Firebase'], ['hostinger', 'Hostinger'],
    ['cloudflare', 'Cloudflare'], ['figma', 'Figma'], ['drive', 'Google Drive'],
    ['analytics', 'Google Analytics'], ['searchconsole', 'Search Console'],
    ['brevo', 'Brevo'], ['whatsapp', 'WhatsApp'], ['instagram', 'Instagram'],
    ['cursor', 'Cursor'], ['link', 'Link']
  ];
  var PALETTE = ['#1a1a1a', '#2563eb', '#0f766e', '#b45309', '#be123c', '#7c3aed', '#0ea5e9', '#3f6212'];

  var clientes = [], leads = [], badges = [];
  var filter = 'ativos', query = '', openId = null, badgeId = '';
  var unsubC = null, unsubB = null, unsubLeads = null;
  var syncing = false, synced = false;
  var drawer = $('#badgeDrawer');
  var dataDrawer = $('#cliDrawer');

  function canSee() { return A.isFull() || A.frente === 'gerente' || A.frente === 'financeiro'; }
  function canEdit() { return A.isFull() || A.frente === 'gerente'; }
  function clean(s, max) { return String(s || '').replace(/\u00b6/g, ' ').trim().slice(0, max); }
  function findC(id) { return clientes.find(function (c) { return c.id === id; }); }
  function findL(id) { return leads.find(function (l) { return l.id === id; }); }
  function byLead(leadId) { return clientes.find(function (c) { return c.leadId === leadId || c.id === leadId; }) || null; }
  function titleOf(l) { return (l && (l.company || l.name)) || 'Sem nome'; }
  function httpsOnly(url) {
    url = String(url || '').trim();
    if (!url) return '';
    if (!/^https:\/\//i.test(url)) {
      if (/^http:\/\//i.test(url)) return '';
      url = 'https://' + url.replace(/^\/+/, '');
    }
    return /^https:\/\/.+/i.test(url) ? url.slice(0, 300) : '';
  }
  function domainOf(site) {
    site = String(site || '').trim();
    if (!site) return '';
    try {
      if (!/^https?:\/\//i.test(site)) site = 'https://' + site;
      return new URL(site).hostname.replace(/^www\./i, '');
    } catch (e) { return ''; }
  }
  function faviconOf(site) {
    var d = domainOf(site);
    return d ? 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(d) + '&sz=256' : '';
  }
  function isFavicon(url) { return /google\.com\/s2\/favicons/i.test(String(url || '')); }
  function logoPending(c) {
    if (!c) return true;
    if (c.logoPending === false && c.logoUrl && !isFavicon(c.logoUrl)) return false;
    return true;
  }
  function clientInitials(name) {
    return initials(String(name || '').replace(/\([^)]*\)/g, ' ').trim() || '?');
  }
  function logoInner(c) {
    var ini = esc(clientInitials((c && c.name) || '?'));
    if (c && c.logoUrl && (/^https:\/\//i.test(c.logoUrl) || c.logoUrl.indexOf('img/') === 0)) {
      return '<img src="' + esc(c.logoUrl) + '" alt=""><span hidden>' + ini + '</span>';
    }
    return '<span>' + ini + '</span>';
  }
  function bindLogoFallback(root) {
    $$('.cl-logo img', root || document).forEach(function (img) {
      img.addEventListener('error', function () {
        var box = img.parentNode;
        img.remove();
        var sp = box && box.querySelector('span');
        if (sp) sp.hidden = false;
      });
    });
  }
  function paintLogo(el, c, large) {
    if (!el) return;
    el.className = 'cl-logo' + (large ? ' cl-logo--lg' : '') + (logoPending(c) ? ' is-pending' : '');
    el.innerHTML = logoInner(c);
    bindLogoFallback(el);
  }
  function saveErr(err) {
    console.error(err);
    toast(err && err.code === 'permission-denied' ? 'O banco recusou. Confira se as regras novas foram publicadas.' : 'Não foi possível gravar.', true);
  }
  function leadInter(text) {
    return { type: 'cliente', text: text, channel: '', from: '', to: '' };
  }
  function siteFromLead(l) {
    var raw = (l && (l.currentSite || '')) || '';
    var https = httpsOnly(raw);
    if (https) return https;
    var d = domainOf(raw);
    return d ? 'https://' + d : '';
  }
  function fromLead(l) {
    var site = siteFromLead(l);
    var fav = faviconOf(site);
    return {
      leadId: l.id,
      name: titleOf(l).slice(0, 120),
      logoUrl: fav,
      logoPending: true,
      contactName: String(l.name || '').slice(0, 120),
      whatsapp: String(l.whatsapp || l.phone || '').replace(/\D/g, '').slice(0, 13),
      email: String(l.email || l.companyEmail || '').slice(0, 160),
      siteUrl: site,
      taxId: String(l.cnpj || '').replace(/\D/g, '').slice(0, 14),
      notes: '',
      leadLeftClosed: l.status !== 'fechado'
    };
  }
  function activeProj(c) {
    if (!c || !A.projetos || !A.projetos.activeOfLead) return null;
    return A.projetos.activeOfLead(c.leadId);
  }
  function isFinal(c) {
    var list = A.projetos && A.projetos.listOfLead ? A.projetos.listOfLead(c.leadId) : [];
    return list.length > 0 && list.every(function (p) { return p.stage === 'finalizado'; });
  }

  function syncNav() {
    var btn = $('#navClientes');
    if (btn) btn.hidden = !canSee();
    var neu = $('#clNewProjeto');
    if (neu) neu.hidden = !canEdit();
    var nb = $('#clBadgeNew');
    if (nb) nb.hidden = !canEdit();
    var ed = $('#clEditData');
    if (ed) ed.hidden = !canSee();
  }

  function ensureFromLead(l, silent) {
    if (!l || !canEdit() || !api.createCliente) return Promise.resolve(null);
    var existing = byLead(l.id);
    if (existing) {
      var left = l.status !== 'fechado';
      if (!!existing.leadLeftClosed !== left) {
        return api.updateCliente(existing.id, { leadLeftClosed: left }).then(function () { return existing; });
      }
      return Promise.resolve(existing);
    }
    if (l.status !== 'fechado') return Promise.resolve(null);
    var data = fromLead(l);
    if (data.name.length < 2) data.name = 'Cliente';
    if (data.taxId && data.taxId.length !== 11 && data.taxId.length !== 14) data.taxId = '';
    return api.createCliente(data, leadInter('Cliente cadastrado a partir do lead fechado.')).then(function (id) {
      if (!silent) toast('Cliente cadastrado');
      return { id: id, leadId: l.id };
    });
  }

  function syncClosed() {
    if (!canEdit() || syncing || !api.createCliente) return Promise.resolve();
    syncing = true;
    var jobs = [];
    leads.forEach(function (l) {
      if (l.status === 'fechado' && !byLead(l.id)) jobs.push(l);
    });
    var chain = Promise.resolve();
    jobs.forEach(function (l) {
      chain = chain.then(function () { return ensureFromLead(l, true); });
    });
    clientes.forEach(function (c) {
      var l = findL(c.leadId);
      if (!l) return;
      var left = l.status !== 'fechado';
      if (!!c.leadLeftClosed !== left) {
        chain = chain.then(function () { return api.updateCliente(c.id, { leadLeftClosed: left }); });
      }
    });
    if (A.projetos && A.projetos.linkClientes) {
      chain = chain.then(function () { return A.projetos.linkClientes(clientes); });
    }
    return chain.catch(function (err) { console.error(err); }).then(function () {
      syncing = false;
      synced = true;
    });
  }

  function renderList() {
    var box = $('#clList');
    if (!box) return;
    var q = query.toLowerCase();
    var rows = clientes.filter(function (c) {
      var fin = isFinal(c);
      if (filter === 'finalizados' ? !fin : fin) return false;
      if (!q) return true;
      var blob = [c.name, c.contactName, c.email, c.whatsapp, c.siteUrl, c.taxId].join(' ').toLowerCase();
      return blob.indexOf(q) !== -1;
    });
    box.innerHTML = rows.map(function (c) {
      var p = activeProj(c);
      var st = p && A.projetos ? A.projetos.stageLabel(p.stage) : (isFinal(c) ? 'Finalizado' : 'Sem projeto');
      var pr = p && A.projetos ? A.projetos.progressOf(p.id) : { done: 0, total: 0, pct: 0 };
      var due = p && A.projetos && A.projetos.deadlineInfo ? A.projetos.deadlineInfo(p) : null;
      var pending = logoPending(c);
      return '<button type="button" class="cl-card" data-cl-open="' + esc(c.id) + '">' +
        '<div class="cl-logo' + (pending ? ' is-pending' : '') + '">' + logoInner(c) + '</div>' +
        (pending ? '<span class="cl-pending">Logo pendente</span>' : '') +
        '<strong>' + esc(c.name) + '</strong>' +
        (c.leadLeftClosed ? '<span class="ob">Lead reaberto</span>' : '') +
        '<p class="cl-card__stage">' + esc(st) + '</p>' +
        '<div class="pj-home__bar" aria-hidden="true"><i style="width:' + pr.pct + '%"></i></div>' +
        '<p class="pj-home__meta">' + (p ? pr.pct + '% · ' + pr.done + ' de ' + pr.total + ' tarefas' : 'Nenhum projeto ativo') + '</p>' +
        '<p class="cl-card__due' + (due && due.kind ? ' is-' + due.kind : '') + '">' + esc(due ? due.short : 'Sem prazo') + '</p>' +
      '</button>';
    }).join('');
    $('#clEmpty').hidden = rows.length > 0;
    bindLogoFallback(box);
    $$('#tab-clientes [data-cl-filter]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.dataset.clFilter === filter ? 'true' : 'false');
    });
  }

  function showList() {
    openId = null;
    stopBadges();
    $('#clHome').hidden = false;
    $('#clWork').hidden = true;
    if (A.projetos && A.projetos.hideWork) A.projetos.hideWork();
    renderList();
    if (!synced) syncClosed();
  }

  function stopBadges() {
    if (unsubB) unsubB();
    unsubB = null;
    badges = [];
  }

  function showClient(id, projetoId) {
    var c = findC(id) || byLead(id);
    if (!c) return;
    openId = c.id;
    $('#clHome').hidden = true;
    $('#clWork').hidden = false;
    stopBadges();
    if (api.watchClienteBadges) {
      unsubB = api.watchClienteBadges(c.id, function (list) {
        badges = list.slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
        renderBadges();
      }, function (err) { console.error(err); });
    }
    renderClient(projetoId);
  }

  function renderClient(projetoId) {
    var c = findC(openId);
    if (!c) { showList(); return; }
    paintLogo($('#clLogo'), c, true);
    $('#clLogoPending').hidden = !logoPending(c);
    $('#clEyebrow').textContent = 'Cliente';
    $('#clTitle').textContent = c.name;
    var bits = [];
    if (c.contactName) bits.push(c.contactName);
    if (c.whatsapp) bits.push(fmtPhone(c.whatsapp));
    if (c.email) bits.push(c.email);
    if (c.siteUrl) bits.push(c.siteUrl);
    $('#clSub').textContent = bits.join(' · ');
    $('#clLeftClosed').hidden = !c.leadLeftClosed;
    var list = A.projetos && A.projetos.listOfLead ? A.projetos.listOfLead(c.leadId) : [];
    var active = projetoId ? list.find(function (p) { return p.id === projetoId; }) : (A.projetos && A.projetos.activeOfLead ? A.projetos.activeOfLead(c.leadId) : null);
    if (!active && list.length) active = list[0];
    renderKpis(c, active);
    renderBadges();
    var prev = list.filter(function (p) { return !active || p.id !== active.id; });
    $('#clPrev').hidden = !prev.length;
    $('#clPrevList').innerHTML = prev.map(function (p) {
      return '<button type="button" data-cl-proj="' + esc(p.id) + '">' + esc(p.name) + ' · ' + esc(A.projetos.stageLabel(p.stage)) + '</button>';
    }).join('');
    var no = $('#clNoProj');
    if (active && A.projetos) {
      no.hidden = true;
      A.projetos.showWork(active.id);
    } else {
      no.hidden = false;
      if (A.projetos && A.projetos.hideWork) A.projetos.hideWork();
    }
    var createBtn = $('#clNewProjeto');
    if (createBtn) createBtn.hidden = !canEdit() || !!(A.projetos && A.projetos.hasOpen && A.projetos.hasOpen(c.leadId));
    var editBtn = $('#clEditData');
    if (editBtn) editBtn.hidden = !canSee();
  }

  function renderKpis(c, p) {
    var box = $('#clKpis');
    if (!box) return;
    if (!p) {
      box.innerHTML = '<div class="cl-kpi cl-kpi--stage"><span>Etapa atual</span><strong>Sem projeto</strong><em>Crie o projeto para abrir o quadro.</em></div>';
      return;
    }
    var st = A.projetos.stageLabel(p.stage);
    var pr = A.projetos.progressOf(p.id);
    var due = A.projetos.deadlineInfo(p);
    var trial = A.projetos.trialInfo(p);
    var days = A.projetos.daysInStage(p);
    box.innerHTML =
      '<div class="cl-kpi cl-kpi--stage"><span>Etapa atual</span><strong>' + esc(st) + '</strong><em>' +
        (days === 0 ? 'desde hoje' : days + (days === 1 ? ' dia' : ' dias') + ' nesta etapa') + '</em></div>' +
      '<div class="cl-kpi"><span>Progresso</span><strong>' + pr.pct + '%</strong><em>' + pr.done + ' de ' + pr.total + ' tarefas</em>' +
        '<div class="cl-bar-track" aria-hidden="true"><i style="width:' + pr.pct + '%"></i></div></div>' +
      '<div class="cl-kpi' + (due && due.kind ? ' is-' + due.kind : '') + '"><span>Prazo total</span><strong>' +
        esc(due ? due.short : 'Sem prazo') + '</strong><em>' + esc(due ? due.text : 'Defina início e entrega nos dados do projeto.') + '</em></div>' +
      '<div class="cl-kpi' + (trial && trial.kind ? ' is-' + trial.kind : '') + '"><span>Período de teste</span><strong>' +
        esc(trial ? (trial.left == null ? 'Em teste' : (trial.left < 0 ? 'Vencido' : trial.left + ' dias')) : 'Ainda não começou') +
        '</strong><em>' + esc(trial ? trial.text : 'A contagem de 30 dias começa no lançamento.') + '</em></div>';
  }

  function iconSrc(b) {
    if (b.imageUrl && /^https:\/\//i.test(b.imageUrl)) return b.imageUrl;
    var icon = b.icon || 'link';
    return 'img/badges/' + icon + '.svg';
  }
  function renderBadges() {
    var box = $('#clBadgeList'), empty = $('#clBadgeEmpty');
    if (!box) return;
    box.innerHTML = badges.map(function (b, i) {
      var href = httpsOnly(b.url) || '';
      return '<span class="cl-badge-wrap">' +
        (href ? '<a class="cl-badge" style="--c:' + esc(b.color || '#1a1a1a') + '" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' : '<span class="cl-badge" style="--c:' + esc(b.color || '#1a1a1a') + '">') +
          '<img src="' + esc(iconSrc(b)) + '" alt="">' +
          '<span>' + esc(b.name) + '</span>' +
        (href ? '</a>' : '</span>') +
        (canEdit() ? '<button class="icon-btn" type="button" data-badge-edit="' + esc(b.id) + '" aria-label="Editar ' + esc(b.name) + '"><svg viewBox="0 0 24 24"><path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m14 6 4 4"/></svg></button>' : '') +
        (canEdit() && i > 0 ? '<button class="icon-btn" type="button" data-badge-up="' + esc(b.id) + '" aria-label="Subir ' + esc(b.name) + '"><svg viewBox="0 0 24 24"><path d="m6 14 6-6 6 6"/></svg></button>' : '') +
        (canEdit() && i < badges.length - 1 ? '<button class="icon-btn" type="button" data-badge-down="' + esc(b.id) + '" aria-label="Descer ' + esc(b.name) + '"><svg viewBox="0 0 24 24"><path d="m6 10 6 6 6-6"/></svg></button>' : '') +
      '</span>';
    }).join('');
    empty.hidden = badges.length > 0;
  }

  function fillDataForm(c) {
    var ro = !canEdit();
    $('#cliName').value = c.name || '';
    $('#cliContact').value = c.contactName || '';
    $('#cliWhats').value = c.whatsapp || '';
    $('#cliEmail').value = c.email || '';
    $('#cliSite').value = c.siteUrl || '';
    $('#cliTax').value = c.taxId || '';
    $('#cliNotes').value = c.notes || '';
    $('#cliLogoUrl').value = c.logoUrl || '';
    $('#cliMsg').textContent = '';
    ['cliName', 'cliContact', 'cliWhats', 'cliEmail', 'cliSite', 'cliTax', 'cliNotes', 'cliLogoUrl'].forEach(function (id) {
      $('#' + id).disabled = ro;
    });
    $('#cliSave').hidden = ro;
    previewLogo();
  }
  function previewLogo() {
    var c = findC(openId) || {};
    var url = httpsOnly($('#cliLogoUrl').value) || faviconOf($('#cliSite').value);
    var fake = { name: $('#cliName').value || c.name, logoUrl: url, logoPending: !httpsOnly($('#cliLogoUrl').value) || isFavicon($('#cliLogoUrl').value) };
    paintLogo($('#cliLogoPrev'), fake, true);
    $('#cliLogoPending').hidden = !fake.logoPending;
  }
  function openData() {
    var c = findC(openId);
    if (!c || !dataDrawer) return;
    fillDataForm(c);
    A.openDrawer(dataDrawer);
  }
  function saveData(e) {
    if (e) e.preventDefault();
    var c = findC(openId);
    if (!c || !canEdit()) return;
    var name = clean($('#cliName').value, 120);
    var site = httpsOnly($('#cliSite').value) || (domainOf($('#cliSite').value) ? 'https://' + domainOf($('#cliSite').value) : '');
    var logo = httpsOnly($('#cliLogoUrl').value);
    var tax = String($('#cliTax').value || '').replace(/\D/g, '');
    var email = clean($('#cliEmail').value, 160).toLowerCase();
    var zap = String($('#cliWhats').value || '').replace(/\D/g, '').slice(0, 13);
    var msg = $('#cliMsg');
    if (name.length < 2) { msg.textContent = 'Preencha a empresa.'; return; }
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg.textContent = 'Confira o e-mail.'; return; }
    if (zap && (zap.length < 10 || zap.length > 13)) { msg.textContent = 'Confira o WhatsApp.'; return; }
    if (tax && tax.length !== 11 && tax.length !== 14) { msg.textContent = 'CNPJ tem 14 números. CPF tem 11.'; return; }
    if ($('#cliLogoUrl').value.trim() && !logo) { msg.textContent = 'A logo precisa ser um endereço https.'; return; }
    if ($('#cliSite').value.trim() && !site) { msg.textContent = 'O site precisa ser um domínio ou endereço https.'; return; }
    var pending = !logo || isFavicon(logo);
    if (!logo && site) logo = faviconOf(site);
    var data = {
      name: name,
      logoUrl: logo,
      logoPending: pending,
      contactName: clean($('#cliContact').value, 120),
      whatsapp: zap,
      email: email,
      siteUrl: site,
      taxId: tax,
      notes: clean($('#cliNotes').value, 500)
    };
    var btn = $('#cliSave');
    btn.disabled = true;
    api.updateCliente(c.id, data).then(function () {
      if (c.leadId) api.addInteraction(c.leadId, leadInter('Dados do cliente atualizados.'));
      toast('Cliente salvo');
      A.closeDrawer(dataDrawer);
    }).catch(function (err) { saveErr(err); msg.textContent = 'Não foi possível salvar.'; })
      .then(function () { btn.disabled = false; });
  }

  function fillBadgeForm(b) {
    $('#bdTitle').textContent = b ? 'Editar badge' : 'Novo badge';
    $('#bdName').value = b ? b.name : '';
    $('#bdUrl').value = b ? b.url : '';
    var color = (b && b.color) || '#1a1a1a';
    $('#bdColor').value = color;
    $('#bdColorPick').value = color;
    $('#bdImage').value = b ? (b.imageUrl || '') : '';
    $('#bdMsg').textContent = '';
    $('#bdDelete').hidden = !b || !canEdit();
    var icon = (b && b.icon) || 'link';
    $('#bdPalette').innerHTML = PALETTE.map(function (c) {
      return '<button type="button" class="cl-swatch" data-color="' + c + '" style="background:' + c + '" aria-pressed="' + (c.toLowerCase() === color.toLowerCase()) + '" aria-label="Cor ' + c + '"></button>';
    }).join('');
    $('#bdIcons').innerHTML = ICONS.map(function (it) {
      return '<button type="button" class="cl-icon" data-icon="' + it[0] + '" aria-pressed="' + (it[0] === icon) + '" aria-label="' + it[1] + '" title="' + it[1] + '"><img src="img/badges/' + it[0] + '.svg" alt=""></button>';
    }).join('');
    drawer.dataset.icon = icon;
  }
  function openBadge(id) {
    if (!canEdit() || !openId) return;
    badgeId = id || '';
    var b = badgeId ? badges.find(function (x) { return x.id === badgeId; }) : null;
    fillBadgeForm(b);
    A.openDrawer(drawer);
  }
  function selectedIcon() { return drawer.dataset.icon || 'link'; }

  function saveBadge(e) {
    if (e) e.preventDefault();
    if (!canEdit() || !openId) return;
    var name = clean($('#bdName').value, 40);
    var url = httpsOnly($('#bdUrl').value);
    var color = clean($('#bdColor').value, 7);
    var imageUrl = httpsOnly($('#bdImage').value);
    var msg = $('#bdMsg');
    if (name.length < 1) { msg.textContent = 'Preencha o nome.'; return; }
    if (!url) { msg.textContent = 'Use um link https.'; return; }
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) { msg.textContent = 'Use uma cor no formato #rrggbb.'; return; }
    if ($('#bdImage').value.trim() && !imageUrl) { msg.textContent = 'A imagem precisa ser um endereço https.'; return; }
    var data = { name: name, color: color, url: url, icon: selectedIcon(), imageUrl: imageUrl, order: badgeId ? ((badges.find(function (x) { return x.id === badgeId; }) || {}).order || 0) : badges.length };
    var btn = $('#bdSave');
    btn.disabled = true;
    var job = badgeId ? api.updateClienteBadge(openId, badgeId, data) : api.addClienteBadge(openId, data);
    job.then(function () {
      var c = findC(openId);
      if (c && c.leadId) api.addInteraction(c.leadId, leadInter((badgeId ? 'Badge atualizado: ' : 'Badge criado: ') + name + '.'));
      toast('Badge salvo');
      A.closeDrawer(drawer);
    }).catch(function (err) { saveErr(err); msg.textContent = 'Não foi possível salvar o badge.'; })
      .then(function () { btn.disabled = false; });
  }

  function moveBadge(id, dir) {
    if (!canEdit() || !openId) return;
    var i = badges.findIndex(function (b) { return b.id === id; });
    var j = i + dir;
    if (i < 0 || j < 0 || j >= badges.length) return;
    var a = badges[i], b = badges[j];
    Promise.all([
      api.updateClienteBadge(openId, a.id, { order: b.order || j }),
      api.updateClienteBadge(openId, b.id, { order: a.order || i })
    ]).catch(saveErr);
  }

  $('#clList') && $('#clList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-cl-open]');
    if (b) showClient(b.dataset.clOpen);
  });
  $$('#tab-clientes [data-cl-filter]').forEach(function (b) {
    b.addEventListener('click', function () { filter = b.dataset.clFilter; renderList(); });
  });
  $('#clSearch') && $('#clSearch').addEventListener('input', function () { query = this.value.trim(); renderList(); });
  $('#clBack') && $('#clBack').addEventListener('click', showList);
  $('#clOpenLead') && $('#clOpenLead').addEventListener('click', function () {
    var c = findC(openId);
    if (c && A.crm) A.crm.open(c.leadId);
  });
  $('#clEditData') && $('#clEditData').addEventListener('click', openData);
  $('#clNewProjeto') && $('#clNewProjeto').addEventListener('click', function () {
    var c = findC(openId);
    if (c && A.projetos) A.projetos.openCreate(c.leadId);
  });
  $('#clBadgeNew') && $('#clBadgeNew').addEventListener('click', function () { openBadge(''); });
  $('#clBadgeList') && $('#clBadgeList').addEventListener('click', function (e) {
    var ed = e.target.closest('[data-badge-edit]');
    if (ed) { openBadge(ed.dataset.badgeEdit); return; }
    var up = e.target.closest('[data-badge-up]');
    if (up) { moveBadge(up.dataset.badgeUp, -1); return; }
    var dn = e.target.closest('[data-badge-down]');
    if (dn) moveBadge(dn.dataset.badgeDown, 1);
  });
  $('#clPrevList') && $('#clPrevList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-cl-proj]');
    if (b && openId) renderClient(b.dataset.clProj);
  });

  dataDrawer && dataDrawer.addEventListener('input', function (e) {
    if (e.target.id === 'cliLogoUrl' || e.target.id === 'cliSite' || e.target.id === 'cliName') previewLogo();
  });
  $('#cliForm') && $('#cliForm').addEventListener('submit', saveData);

  drawer && drawer.addEventListener('click', function (e) {
    var sw = e.target.closest('[data-color]');
    if (sw) {
      $('#bdColor').value = sw.dataset.color;
      $('#bdColorPick').value = sw.dataset.color;
      $$('#bdPalette [data-color]').forEach(function (x) { x.setAttribute('aria-pressed', x === sw ? 'true' : 'false'); });
      return;
    }
    var ic = e.target.closest('[data-icon]');
    if (ic) {
      drawer.dataset.icon = ic.dataset.icon;
      $$('#bdIcons [data-icon]').forEach(function (x) { x.setAttribute('aria-pressed', x === ic ? 'true' : 'false'); });
      return;
    }
    if (e.target.closest('#bdDelete') && badgeId && openId) {
      confirmBox('Excluir este badge?', 'O link some do dashboard do cliente. Dá para criar de novo depois.')
        .then(function (ok) {
          if (!ok) return;
          api.deleteClienteBadge(openId, badgeId).then(function () {
            toast('Badge excluído');
            A.closeDrawer(drawer);
          }).catch(saveErr);
        });
    }
  });
  $('#bdColorPick') && $('#bdColorPick').addEventListener('input', function () { $('#bdColor').value = this.value; });
  $('#bdColor') && $('#bdColor').addEventListener('input', function () {
    if (/^#[0-9a-fA-F]{6}$/.test(this.value)) $('#bdColorPick').value = this.value;
  });
  $('#badgeForm') && $('#badgeForm').addEventListener('submit', saveBadge);

  document.addEventListener('cronos:papel', function () {
    syncNav();
    if (openId) renderClient(); else renderList();
  });
  document.addEventListener('cronos:projetos', function () {
    if (openId) renderClient(); else renderList();
  });

  A.clientes = {
    byLead: byLead,
    ensureFromLead: ensureFromLead,
    showList: showList,
    open: function (id) {
      A.setTab('clientes');
      setTimeout(function () { showClient(id); }, 40);
    },
    openLead: function (leadId) {
      var c = byLead(leadId);
      A.setTab('clientes');
      setTimeout(function () {
        if (c) showClient(c.id);
        else {
          var l = findL(leadId);
          ensureFromLead(l, true).then(function (created) {
            if (created) showClient(created.id || leadId);
            else showList();
          });
        }
      }, 40);
    },
    refresh: function () { if (openId) renderClient(); else renderList(); }
  };

  A.register({
    start: function () {
      syncNav();
      unsubLeads = A.onLeads(function (list) {
        leads = list;
        if (canSee() && openId) renderClient();
      });
      if (canSee() && api.watchClientes) {
        unsubC = api.watchClientes(function (list) {
          clientes = list;
          if (openId) renderClient(); else renderList();
          if ($('#tab-clientes') && !$('#tab-clientes').hidden && !synced) syncClosed();
        }, function (err) {
          console.error(err);
          toast('Não foi possível carregar os clientes.', true);
        });
      }
      if (location.hash.indexOf('#clientes') === 0 || location.hash.indexOf('#projetos') === 0) {
        A.setTab('clientes');
        var m = /[?&]id=([A-Za-z0-9]+)/.exec(location.hash);
        if (m) setTimeout(function () { showClient(m[1]); }, 220);
      }
    },
    stop: function () {
      if (unsubC) unsubC();
      if (unsubLeads) unsubLeads();
      unsubC = unsubLeads = null;
      stopBadges();
    },
    onTab: function (tab) {
      if (tab === 'clientes') {
        if (openId) renderClient(); else { renderList(); syncClosed(); }
      }
    }
  });
})();
