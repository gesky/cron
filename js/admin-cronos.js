// Cron Web Studio · CronOS: aba Metas (dashboard de metas de prospecção)
// A meta é em vendas por mês (metas/{AAAA-MM}). A partir dela e das taxas de conversão
// (últimos 90 dias ou taxas iniciais), o CronOS calcula quantas abordagens, respostas,
// reuniões e propostas o mês pede e mostra se o ritmo está bom.
//
// As contas ficam em window.CRON_METAS (funções puras, sem DOM), para teste e para o demo.
// Os números principais têm data-metric e data-value para os assistentes lerem pelo navegador.
(function () {
  'use strict';

  // =================================================================
  // CONTAS (funções puras)
  // =================================================================
  var DAY = 86400000;
  var MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  // Etapas da meta e a chave de funnelAt de cada uma
  var STAGES = [
    { k: 'abordagens', f: 'abordado', n: 'Abordagens', low: 'abordagens', s: 'abordagens', sg: 'abordagem' },
    { k: 'respostas', f: 'respondeu', n: 'Responderam', low: 'respostas', s: 'respostas', sg: 'resposta', r: 'resposta', rn: 'das abordagens recebem resposta' },
    { k: 'reunioes', f: 'reuniao', n: 'Reuniões', low: 'reuniões', s: 'reuniões', sg: 'reunião', r: 'reuniao', rn: 'das respostas viram reunião' },
    { k: 'propostas', f: 'proposta', n: 'Propostas', low: 'propostas', s: 'propostas', sg: 'proposta', r: 'proposta', rn: 'das reuniões viram proposta' },
    { k: 'vendas', f: 'fechado', n: 'Vendas', low: 'vendas', s: 'vendas', sg: 'venda', r: 'venda', rn: 'das propostas viram venda' }
  ];
  var DEFAULTS = {
    vendas: 3,
    taxasIniciais: { resposta: 0.15, reuniao: 0.35, proposta: 0.6, venda: 0.3 },
    minHistorico: { abordagens: 100, propostas: 5 },
    // Feriados nacionais 2026 e 2027 (fixos, Carnaval, Sexta-feira Santa e Corpus Christi)
    feriados: [
      '2026-01-01', '2026-02-16', '2026-02-17', '2026-04-03', '2026-04-21', '2026-05-01', '2026-06-04',
      '2026-09-07', '2026-10-12', '2026-11-02', '2026-11-15', '2026-11-20', '2026-12-25',
      '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-26', '2027-04-21', '2027-05-01', '2027-05-27',
      '2027-09-07', '2027-10-12', '2027-11-02', '2027-11-15', '2027-11-20', '2027-12-25'
    ]
  };

  function toDate(v) {
    if (!v) return null;
    if (v instanceof Date) return isNaN(v) ? null : v;
    if (typeof v.toDate === 'function') return v.toDate();
    if (typeof v.seconds === 'number') return new Date(v.seconds * 1000);
    var d = new Date(v);
    return isNaN(d) ? null : d;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  // Mês local de "now": [start, end) em hora local, nunca UTC
  function monthRange(now) {
    var start = new Date(now.getFullYear(), now.getMonth(), 1);
    var end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return { start: start, end: end, key: now.getFullYear() + '-' + pad(now.getMonth() + 1), month: now.getMonth(), year: now.getFullYear() };
  }
  function prevMonthKey(key) {
    var y = +key.slice(0, 4), m = +key.slice(5, 7) - 1;
    if (m === 0) { y--; m = 12; }
    return y + '-' + pad(m);
  }

  // Dias úteis do mês: segunda a sexta, menos feriados. "Decorridos" conta hoje se hoje for útil.
  function businessDays(now, feriados) {
    var r = monthRange(now), hol = {}, total = 0, elapsed = 0;
    (feriados || []).forEach(function (f) { hol[f] = 1; });
    for (var d = new Date(r.start); d < r.end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      var wd = d.getDay();
      if (wd === 0 || wd === 6 || hol[ymd(d)]) continue;
      total++;
      if (d.getDate() <= now.getDate()) elapsed++;
    }
    var t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var todayIs = t.getDay() !== 0 && t.getDay() !== 6 && !hol[ymd(t)];
    return { total: total, elapsed: elapsed, left: total - elapsed, today: todayIs };
  }

  function fa(l, k) { return l && l.funnelAt ? toDate(l.funnelAt[k]) : null; }
  function inR(d, a, b) { return !!d && d >= a && d < b; }
  function channelOf(l) {
    var c = l.channel || (l.draft && l.draft.channel) || '';
    return { whatsapp: 1, instagram: 1, email: 1, linkedin: 1 }[c] ? c : '';
  }

  // O lead conta na etapa "etapa" do mês de "now"? (mesma regra dos cartões; o CRM usa no filtro)
  function leadIn(l, etapa, now) {
    var r = monthRange(now);
    if (etapa === 'vendas') return l.status === 'fechado' && inR(fa(l, 'fechado'), r.start, r.end);
    var st = STAGES.filter(function (s) { return s.k === etapa; })[0];
    if (!st || !fa(l, 'abordado')) return false;
    return inR(fa(l, st.f), r.start, r.end);
  }

  // Realizado no mês, por canal, receita e candidatos da prospecção
  function monthCounts(leads, now) {
    var r = monthRange(now);
    var c = { abordagens: 0, respostas: 0, reunioes: 0, propostas: 0, vendas: 0, receita: 0, vendasSemValor: 0,
      semValor: [], canais: {}, aprovados: 0, descartados: 0 };
    (leads || []).forEach(function (l) {
      if (l.status === 'fechado' && inR(fa(l, 'fechado'), r.start, r.end)) {
        c.vendas++;
        if (typeof l.valor === 'number') c.receita += l.valor; else { c.vendasSemValor++; c.semValor.push(l); }
      }
      var ab = fa(l, 'abordado');
      if (ab) {
        STAGES.slice(0, 4).forEach(function (s) { if (inR(fa(l, s.f), r.start, r.end)) c[s.k]++; });
        // Por canal: leads abordados neste mês e o que já aconteceu com eles
        if (inR(ab, r.start, r.end)) {
          var ch = channelOf(l), row = c.canais[ch] = c.canais[ch] || { abordagens: 0, respostas: 0, reunioes: 0 };
          row.abordagens++;
          if (fa(l, 'respondeu')) row.respostas++;
          if (fa(l, 'reuniao')) row.reunioes++;
        }
      }
      if (inR(toDate(l.createdAt), r.start, r.end)) {
        if (l.prospectState === 'aprovado') c.aprovados++;
        else if (l.prospectState === 'descartado') c.descartados++;
      }
    });
    c.receita = Math.round(c.receita * 100) / 100;
    return c;
  }

  // Eventos dos últimos 90 dias entre leads com abordado (para as taxas)
  function history90(leads, now) {
    var a = new Date(now.getTime() - 90 * DAY), b = new Date(now.getTime() + 1);
    var h = { abordado: 0, respondeu: 0, reuniao: 0, proposta: 0, fechado: 0 };
    (leads || []).forEach(function (l) {
      if (!fa(l, 'abordado')) return;
      Object.keys(h).forEach(function (k) { if (inR(fa(l, k), a, b)) h[k]++; });
    });
    return h;
  }

  // Taxas: nossas (90 dias) quando há histórico e a base pedida é "real"; senão as iniciais.
  // Taxa calculada zero ou sem base usa a inicial daquela etapa (listada em "fallback").
  function rates(hist, cfg, basis) {
    var ini = cfg.taxasIniciais, min = cfg.minHistorico;
    var canReal = hist.abordado >= min.abordagens && hist.proposta >= min.propostas;
    var useReal = basis !== 'inicial' && canReal;
    var r = { resposta: ini.resposta, reuniao: ini.reuniao, proposta: ini.proposta, venda: ini.venda }, fallback = [];
    if (useReal) {
      [['resposta', 'respondeu', 'abordado'], ['reuniao', 'reuniao', 'respondeu'], ['proposta', 'proposta', 'reuniao'], ['venda', 'fechado', 'proposta']]
        .forEach(function (x) {
          var v = hist[x[2]] ? hist[x[1]] / hist[x[2]] : 0;
          if (v > 0) r[x[0]] = Math.min(1, v); else fallback.push(x[0]);
        });
    }
    return { base: useReal ? 'real' : 'inicial', canReal: canReal, r: r, fallback: fallback };
  }

  // Metas por etapa, de baixo para cima (arredondando para cima)
  function targets(vendas, r) {
    var t = { vendas: vendas };
    t.propostas = Math.ceil(t.vendas / r.venda);
    t.reunioes = Math.ceil(t.propostas / r.proposta);
    t.respostas = Math.ceil(t.reunioes / r.reuniao);
    t.abordagens = Math.ceil(t.respostas / r.resposta);
    return t;
  }

  // Ritmo: esperado = meta × decorridos / total; razão = realizado / esperado (esperado 0 conta 1).
  // Semáforo pela pior razão entre as quatro primeiras etapas; vendas fica de fora.
  function pace(counts, t, bd) {
    var frac = bd.total ? bd.elapsed / bd.total : 1, per = {}, worst = null;
    STAGES.forEach(function (s, i) {
      var exp = t[s.k] * frac, ratio = exp > 0 ? counts[s.k] / exp : 1;
      per[s.k] = { expected: exp, ratio: ratio, status: ratio >= 1 ? 'good' : (ratio >= 0.8 ? 'warn' : 'bad') };
      if (i < 4 && (!worst || ratio < per[worst].ratio)) worst = s.k;
    });
    var w = per[worst].ratio;
    var left = Math.max(0, t.abordagens - counts.abordagens);
    return {
      frac: frac, per: per, worst: worst,
      status: w >= 1 ? 'good' : (w >= 0.8 ? 'warn' : 'bad'),
      lastDay: bd.left === 0,
      perDay: bd.left > 0 ? Math.ceil(left / bd.left) : left,
      leftAbordagens: left
    };
  }

  window.CRON_METAS = {
    DEFAULTS: DEFAULTS, STAGES: STAGES, MONTHS: MONTHS,
    toDate: toDate, monthRange: monthRange, prevMonthKey: prevMonthKey, businessDays: businessDays,
    leadIn: leadIn, monthCounts: monthCounts, history90: history90, rates: rates, targets: targets, pace: pace
  };

  // =================================================================
  // TELA
  // =================================================================
  var A = window.CRON_ADMIN;
  if (!A || !A.api) return;
  var api = A.api, $ = A.$, esc = A.esc, toast = A.toast;
  var M = window.CRON_METAS;

  var root = $('#cronosRoot');
  var leads = [], metaDoc = null, metaLoaded = false, cfgDoc = null, ownerUid = '', ownerLoaded = false;
  var unsubLeads = null, unsubMeta = null, unsubCfg = null, tick = null, watchingKey = '';
  var pendingGoal = null, saveTimer = null, savedTimer = null;
  var basisPref = '';
  try { basisPref = localStorage.getItem('cronos_basis') || ''; } catch (e) {}
  var built = false;

  var ICON = {
    good: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
    warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/></svg>',
    bad: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v6M12 16.5v.5"/><path d="M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>',
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>'
  };
  var CH_NAMES = { whatsapp: 'WhatsApp', instagram: 'Instagram', email: 'E-mail', linkedin: 'LinkedIn', '': 'Sem canal' };

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function plural(n, a, b) { return n === 1 ? a : b; }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function money(v) { return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
  function metric(name, value, text) { return '<span data-metric="' + name + '" data-value="' + esc(String(value)) + '">' + esc(String(text)) + '</span>'; }
  function isOwner() { return !!ownerUid && A.user && A.user.uid === ownerUid; }
  function nowD() { return A.now(); }
  function monthName(key) { return MONTHS[+key.slice(5, 7) - 1]; }

  function cfg() {
    var c = cfgDoc || {};
    var t = c.taxasIniciais || {}, m = c.minHistorico || {};
    var D = DEFAULTS;
    return {
      taxasIniciais: {
        resposta: t.resposta || D.taxasIniciais.resposta, reuniao: t.reuniao || D.taxasIniciais.reuniao,
        proposta: t.proposta || D.taxasIniciais.proposta, venda: t.venda || D.taxasIniciais.venda
      },
      minHistorico: {
        abordagens: typeof m.abordagens === 'number' ? m.abordagens : D.minHistorico.abordagens,
        propostas: typeof m.propostas === 'number' ? m.propostas : D.minHistorico.propostas
      },
      feriados: Array.isArray(c.feriados) ? c.feriados : D.feriados
    };
  }
  // Meta vigente: a do mês, a do mês anterior mais recente ou o padrão
  function currentMeta(key) {
    var d = metaDoc && metaDoc.data ? metaDoc.data : null;
    var own = !!(metaDoc && metaDoc.id === key);
    return {
      own: own, from: metaDoc ? metaDoc.id : '',
      vendas: pendingGoal !== null ? pendingGoal : (d && typeof d.vendas === 'number' ? d.vendas : DEFAULTS.vendas),
      valor: d && typeof d.valor === 'number' ? d.valor : 0,
      nota: d && d.nota ? d.nota : ''
    };
  }

  // ---------- Esqueleto (uma vez) ----------
  function build() {
    built = true;
    root.innerHTML =
      (A.demo ? '<div class="cz-demo"><b>Demonstração:</b> dados de exemplo</div>' : '') +
      '<header class="cz-head">' +
        '<div><p class="top__eyebrow">Comercial</p><h1>Metas do mês</h1><p class="cz-sub" id="czSub"></p></div>' +
        '<div class="cz-goalset">' +
          '<span class="cz-goalset__lbl">Meta de vendas do mês<small id="czMoney"></small></span>' +
          '<div class="cz-stepper">' +
            '<button type="button" id="czMinus" aria-label="Diminuir a meta">−</button>' +
            '<output id="czGoal" aria-live="polite"></output>' +
            '<button type="button" id="czPlus" aria-label="Aumentar a meta">+</button>' +
          '</div>' +
          '<button type="button" class="icon-btn" id="czGear" aria-label="Configurar metas">' + ICON.gear + '</button>' +
        '</div>' +
      '</header>' +
      '<p class="cz-note" id="czNote" hidden></p>' +
      '<p class="cz-saved" id="czSaved" role="status" aria-live="polite"></p>' +
      '<section class="cz-card cz-status" id="czStatus" aria-live="polite">' +
        '<div class="cz-light" id="czIcon"></div>' +
        '<div><h2 id="czTitle"></h2><p id="czText"></p></div>' +
        '<div class="cz-today"><b id="czPerDay"></b><span id="czPerDayLbl"></span></div>' +
        '<div class="cz-monthbar"><div class="cz-track"><i id="czTrack"></i></div><div class="cz-lbl"><span id="czBizDone"></span><span id="czBizLeft"></span></div></div>' +
      '</section>' +
      '<section class="cz-goals" id="czGoals" aria-label="Metas por etapa"></section>' +
      '<div class="cz-legend"><span class="cz-l1">Realizado no mês</span><span class="cz-l2">Onde deveria estar hoje</span></div>' +
      '<section class="cz-card cz-revenue" id="czRevenue" hidden></section>' +
      '<section class="cz-row2">' +
        '<div class="cz-card">' +
          '<h2>Como as metas foram calculadas</h2>' +
          '<p class="cz-hint">Começa pela meta de vendas e sobe o funil usando a taxa de cada etapa.</p>' +
          '<div class="cz-basis" role="group" aria-label="Base das taxas">' +
            '<button type="button" data-basis="real" aria-pressed="false">Nossos números (90 dias)</button>' +
            '<button type="button" data-basis="inicial" aria-pressed="false">Taxas iniciais</button>' +
          '</div>' +
          '<div class="cz-ladder" id="czLadder"></div>' +
          '<p class="cz-basisnote" id="czBasisNote"></p>' +
        '</div>' +
        '<div class="cz-card">' +
          '<h2>Por canal neste mês</h2>' +
          '<p class="cz-hint">Leads abordados neste mês e o que já aconteceu com eles (por canal; diferente dos cartões, que contam cada etapa no mês).</p>' +
          '<div class="cz-tbl" id="czChannels"></div>' +
          '<h2 class="cz-sidetitle">Assistentes neste mês</h2>' +
          '<div id="czAssist"></div>' +
        '</div>' +
      '</section>';

    $('#czMinus').addEventListener('click', function () { bump(-1); });
    $('#czPlus').addEventListener('click', function () { bump(1); });
    $('#czGear').addEventListener('click', openConfig);
    root.querySelectorAll('[data-basis]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.disabled) return;
        basisPref = b.dataset.basis;
        try { localStorage.setItem('cronos_basis', basisPref); } catch (e) {}
        render();
      });
    });
    // Cartões abrem o CRM filtrado (o link também funciona em nova aba)
    $('#czGoals').addEventListener('click', function (e) {
      var a = e.target.closest('a[data-etapa]');
      if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1 || !A.crm || !A.crm.showMetas) return;
      e.preventDefault();
      A.crm.showMetas(a.dataset.etapa);
    });
  }

  // ---------- Seletor da meta (só o dono; grava ~600 ms depois do último clique) ----------
  function bump(d) {
    if (!isOwner()) return;
    var key = M.monthRange(nowD()).key;
    var v = Math.max(1, Math.min(50, currentMeta(key).vendas + d));
    pendingGoal = v;
    render();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveGoal(key); }, 600);
  }
  function saveGoal(key) {
    var v = pendingGoal;
    if (v === null) return;
    var cur = currentMeta(key), data = { vendas: v };
    // Primeiro ajuste do mês: herda a meta em reais e a nota da meta anterior
    if (!cur.own && cur.valor > 0) data.valor = cur.valor;
    if (!cur.own && cur.nota) data.nota = cur.nota;
    api.saveMeta(key, data).then(function () {
      if (pendingGoal === v) pendingGoal = null;
      var s = $('#czSaved');
      s.textContent = 'Meta salva';
      clearTimeout(savedTimer);
      savedTimer = setTimeout(function () { s.textContent = ''; }, 2500);
    }).catch(function (err) {
      console.error(err);
      pendingGoal = null;
      toast('Não foi possível salvar a meta. Confira se as regras novas foram publicadas.', true);
      render();
    });
  }

  // ---------- Desenho ----------
  function render() {
    if (!built) build();
    var now = nowD(), mr = M.monthRange(now), C = cfg();
    if (metaLoaded && watchingKey !== mr.key) watchMeta(mr.key);   // virada do mês
    var meta = currentMeta(mr.key);
    var bd = M.businessDays(now, C.feriados);
    var counts = M.monthCounts(leads, now);
    var hist = M.history90(leads, now);
    var R = M.rates(hist, C, basisPref || 'real');
    var T = M.targets(meta.vendas, R.r);
    var P = M.pace(counts, T, bd);
    var owner = isOwner();

    // Cabeçalho
    $('#czSub').textContent = cap(MONTHS[mr.month]) + ' de ' + mr.year + ' · dia ' + now.getDate();
    var g = $('#czGoal');
    g.textContent = meta.vendas + ' ' + plural(meta.vendas, 'venda', 'vendas');
    g.setAttribute('data-metric', 'meta-vendas');
    g.setAttribute('data-value', String(meta.vendas));
    $('#czMinus').disabled = !owner || meta.vendas <= 1;
    $('#czPlus').disabled = !owner || meta.vendas >= 50;
    $('#czMoney').textContent = meta.valor > 0 ? 'e ' + money(meta.valor) + ' em vendas' : '';
    var notes = [];
    if (metaLoaded && !meta.own) {
      notes.push(meta.from
        ? 'Meta de ' + MONTHS[mr.month] + ' ainda não definida, usando a de ' + monthName(meta.from) + '.'
        : 'Meta de ' + MONTHS[mr.month] + ' ainda não definida, usando a padrão de ' + DEFAULTS.vendas + ' vendas.');
    }
    if (ownerLoaded && !owner) notes.push('Só o dono do sistema altera a meta.');
    var note = $('#czNote');
    note.hidden = !notes.length;
    note.textContent = notes.join(' ');

    // Situação do mês
    var st = $('#czStatus');
    st.className = 'cz-card cz-status is-' + P.status;
    st.setAttribute('data-metric', 'situacao');
    st.setAttribute('data-value', P.status);
    $('#czIcon').innerHTML = ICON[P.status];
    var empty = !counts.abordagens && !counts.respostas && !counts.reunioes && !counts.propostas && !counts.vendas;
    var lag = STAGES.filter(function (s) { return s.k === P.worst; })[0];
    if (empty) {
      $('#czTitle').textContent = 'Nenhuma abordagem registrada neste mês ainda.';
      $('#czText').textContent = 'A meta de ' + meta.vendas + ' ' + plural(meta.vendas, 'venda', 'vendas') + ' pede ' + T.abordagens + ' abordagens no mês.';
    } else if (P.status === 'good') {
      $('#czTitle').textContent = 'No ritmo para bater ' + meta.vendas + ' ' + plural(meta.vendas, 'venda', 'vendas');
      $('#czText').textContent = 'Todas as etapas estão onde deveriam estar no dia ' + now.getDate() + '. Mantenha o volume de abordagens.';
    } else {
      $('#czTitle').textContent = P.status === 'warn' ? 'Um pouco atrás da meta' : 'Atrás da meta';
      $('#czText').textContent = 'O que mais pesa agora: ' + lag.low + ' (' + counts[lag.k] + ' de ' + Math.round(P.per[lag.k].expected) + ' esperadas até hoje).';
    }
    $('#czPerDay').innerHTML = metric('abordagens-por-dia', P.perDay, P.perDay);
    $('#czPerDayLbl').innerHTML = P.lastDay
      ? 'abordagens que faltam <br>no último dia útil do mês'
      : 'abordagens por dia útil <br>daqui até o fim do mês';
    $('#czTrack').style.width = (P.frac * 100) + '%';
    $('#czBizDone').textContent = bd.elapsed + ' de ' + bd.total + ' dias úteis';
    $('#czBizLeft').innerHTML = metric('dias-uteis-restantes', bd.left, bd.left) + ' ' + plural(bd.left, 'dia útil restante', 'dias úteis restantes');

    // Cartões por etapa
    $('#czGoals').innerHTML = STAGES.map(function (s, i) {
      var done = counts[s.k], target = T[s.k], p = P.per[s.k];
      var chip = p.status === 'good' ? 'No ritmo' : (p.status === 'warn' ? 'Um pouco atrás' : 'Atrás');
      var left = Math.max(0, target - done);
      var metricDone = s.k === 'vendas' || s.k === 'abordagens';
      return '<a class="cz-card cz-g' + (i === 4 ? ' cz-g--last' : '') + '" href="#crm?ver=metas-' + s.k + '" data-etapa="' + s.k + '" aria-label="' + esc(s.n + ': ' + done + ' de ' + target + '. Ver os leads no CRM') + '">' +
        '<span class="cz-g__t"><span>' + s.n + '</span><span class="cz-chip is-' + p.status + '">' + chip + '</span></span>' +
        '<span class="cz-g__n">' + (metricDone ? metric(s.k + '-realizado', done, done) : done) + ' <small>de ' + (metricDone ? metric(s.k + '-meta', target, target) : target) + '</small></span>' +
        '<span class="cz-bar" aria-hidden="true"><i style="width:' + Math.min(100, target ? done / target * 100 : 0) + '%"></i><u style="left:' + (P.frac * 100) + '%"></u></span>' +
        '<span class="cz-g__foot">' + (left ? (left === 1 ? 'Falta 1 ' + s.sg : 'Faltam ' + left + ' ' + s.s) : 'Meta batida') + '</span>' +
      '</a>';
    }).join('');

    // Receita (só com meta em reais)
    var rev = $('#czRevenue');
    rev.hidden = !(meta.valor > 0);
    if (meta.valor > 0) {
      rev.innerHTML = '<div><h2>Receita do mês</h2><p class="cz-hint">Soma do valor das vendas fechadas no mês.</p></div>' +
        '<div class="cz-rev"><b>' + metric('receita-realizado', counts.receita, money(counts.receita)) + '</b> <small>de ' + money(meta.valor) + '</small></div>' +
        '<span class="cz-bar" aria-hidden="true"><i style="width:' + Math.min(100, counts.receita / meta.valor * 100) + '%"></i></span>' +
        '<p class="cz-g__foot">' + (counts.vendasSemValor
          ? counts.vendasSemValor + ' ' + plural(counts.vendasSemValor, 'venda sem valor preenchido', 'vendas sem valor preenchido') + '.'
          : 'Todas as vendas do mês têm valor.') + '</p>';
    }

    // Base das taxas e escada
    var basisEl = root.querySelectorAll('[data-basis]');
    basisEl.forEach(function (b) {
      var on = b.dataset.basis === R.base;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (b.dataset.basis === 'real') b.disabled = !R.canReal;
    });
    var ladder = $('#czLadder');
    ladder.setAttribute('data-metric', 'base-taxas');
    ladder.setAttribute('data-value', R.base);
    var html = '';
    STAGES.forEach(function (s) {
      if (s.r) html += '<div class="cz-rate"><span></span><span>' + pct(R.r[s.r]) + ' ' + s.rn + '</span></div>';
      html += '<div class="cz-step"><span class="cz-step__k">' + s.n + '</span><span class="cz-step__w"><i style="width:' + Math.max(3, T[s.k] / T.abordagens * 100) + '%"></i></span><span class="cz-step__v">' + T[s.k] + '</span></div>';
    });
    ladder.innerHTML = html;
    var bn;
    if (R.base === 'real') {
      bn = 'Taxas tiradas dos últimos 90 dias (' + hist.abordado + ' abordagens, ' + hist.proposta + ' propostas, ' + hist.fechado + ' vendas). Elas se atualizam sozinhas conforme a prospecção roda.';
      if (R.fallback.length) {
        var names = { resposta: 'resposta', reuniao: 'reunião', proposta: 'proposta', venda: 'venda' };
        bn += ' Sem base para ' + R.fallback.map(function (k) { return names[k]; }).join(', ') + ': usando a taxa inicial.';
      }
    } else if (!R.canReal) {
      bn = 'Ainda há pouco histórico (' + hist.abordado + ' abordagens e ' + hist.proposta + ' propostas em 90 dias). Usando as taxas iniciais.';
    } else {
      bn = 'Taxas iniciais, para usar enquanto não há histórico suficiente (menos de ' + C.minHistorico.abordagens + ' abordagens ou ' + C.minHistorico.propostas + ' propostas em 90 dias). O dono ajusta na engrenagem.';
    }
    $('#czBasisNote').textContent = bn;

    // Por canal
    var rows = ['whatsapp', 'instagram', 'email', 'linkedin', ''].filter(function (k) { return counts.canais[k] && counts.canais[k].abordagens; });
    $('#czChannels').innerHTML = rows.length
      ? '<table><thead><tr><th>Canal</th><th class="num">Abordagens</th><th class="num">Resposta</th><th class="num">Reuniões</th></tr></thead><tbody>' +
        rows.map(function (k) {
          var c = counts.canais[k];
          return '<tr><td><span class="cz-ch cz-ch--' + (k || 'none') + '">' + CH_NAMES[k] + '</span></td><td class="num">' + c.abordagens + '</td><td class="num">' + pct(c.respostas / c.abordagens) + '</td><td class="num">' + c.reunioes + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="cz-empty">Nenhuma abordagem registrada neste mês ainda.</p>';

    // Assistentes: candidatos aprovados
    var cand = counts.aprovados + counts.descartados;
    $('#czAssist').innerHTML = cand
      ? '<div class="cz-duo"><div><b>' + metric('candidatos-aprovados', Math.round(counts.aprovados / cand * 100), pct(counts.aprovados / cand)) + '</b><span>dos candidatos avaliados foram aprovados (' + counts.aprovados + ' de ' + cand + ')</span></div></div>'
      : '<p class="cz-empty">Sem candidatos da prospecção neste mês.</p>';

    if (cfgOpen) fillMigrateList();
  }

  // ---------- Escutas ----------
  function watchMeta(key) {
    if (unsubMeta) unsubMeta();
    watchingKey = key;
    pendingGoal = null;
    unsubMeta = api.watchMeta(key, function (doc) {
      metaDoc = doc;
      metaLoaded = true;
      render();
    }, function (err) { console.error(err); metaLoaded = true; render(); });
  }

  A.register({
    start: function () {
      build();
      ownerLoaded = false;
      api.getOwner().then(function (uid) { ownerUid = uid || ''; ownerLoaded = true; render(); });
      watchMeta(M.monthRange(nowD()).key);
      unsubCfg = api.watchCronosConfig(function (c) { cfgDoc = c; render(); }, function (err) { console.error(err); });
      unsubLeads = A.onLeads(function (list) { leads = list; render(); });
      // Recalcula a cada 10 minutos (virada do dia e do mês sem recarregar)
      tick = setInterval(render, 10 * 60 * 1000);
      render();
    },
    stop: function () {
      [unsubLeads, unsubMeta, unsubCfg].forEach(function (u) { if (u) u(); });
      unsubLeads = unsubMeta = unsubCfg = null;
      clearInterval(tick);
      clearTimeout(saveTimer);
      tick = null;
      leads = []; metaDoc = null; metaLoaded = false; cfgDoc = null; ownerUid = ''; ownerLoaded = false; pendingGoal = null; watchingKey = '';
    },
    onTab: function (t) { if (t === 'metas' && built) render(); }
  });

  // =================================================================
  // GAVETA "Configurar metas" e migração
  // =================================================================
  var drawer = $('#czDrawer'), cfgOpen = false;
  drawer.addEventListener('drawer:closed', function () { cfgOpen = false; });

  function parseNum(raw) {
    var s = String(raw || '').replace(/R\$|\s|%/g, '');
    if (!s) return null;
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
    return Number(s);
  }
  function fmtPct(v) { return String(Math.round(v * 1000) / 10).replace('.', ','); }

  function openConfig() {
    var owner = isOwner(), C = cfg(), key = M.monthRange(nowD()).key, meta = currentMeta(key);
    $('#czdOwnerHint').hidden = owner;
    $('#czdMonthName').textContent = '(' + monthName(key) + ')';
    var fm = $('#czdMonth'), f = $('#czdForm');
    fm.elements.valor.value = meta.own && meta.valor ? meta.valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '';
    fm.elements.nota.value = meta.own ? meta.nota : '';
    ['resposta', 'reuniao', 'proposta', 'venda'].forEach(function (k) { f.elements[k].value = fmtPct(C.taxasIniciais[k]); });
    f.elements.abordagens.value = C.minHistorico.abordagens;
    f.elements.propostas.value = C.minHistorico.propostas;
    f.elements.feriados.value = C.feriados.join('\n');
    [fm, f].forEach(function (form) {
      Array.prototype.forEach.call(form.elements, function (el) { el.disabled = !owner; });
    });
    $('#czdMsg').textContent = $('#czdMonthMsg').textContent = '';
    $('#czdMigrate').hidden = !owner;
    $('#czdMigrateInfo').textContent = '';
    cfgOpen = true;
    fillMigrateList();
    A.openDrawer(drawer);
  }

  $('#czdMonth').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!isOwner()) return;
    var key = M.monthRange(nowD()).key, meta = currentMeta(key), msg = $('#czdMonthMsg');
    var v = parseNum(this.elements.valor.value), nota = this.elements.nota.value.trim().slice(0, 300);
    if (v !== null && (isNaN(v) || v < 0 || v > 10000000)) { msg.textContent = 'Valor inválido. Use, por exemplo, 15.000.'; return; }
    var data = { vendas: meta.vendas, valor: v === null ? 0 : Math.round(v * 100) / 100, nota: nota };
    var btn = $('#czdMonthSave');
    btn.disabled = true;
    api.saveMeta(key, data).then(function () { msg.textContent = ''; toast('Meta do mês salva'); })
      .catch(function (err) { console.error(err); msg.textContent = 'Não foi possível salvar. Confira se as regras novas foram publicadas.'; })
      .then(function () { btn.disabled = false; });
  });

  $('#czdForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!isOwner()) return;
    var f = this, msg = $('#czdMsg'), bad = [];
    var taxas = {};
    [['resposta', 'Resposta'], ['reuniao', 'Reunião'], ['proposta', 'Proposta'], ['venda', 'Venda']].forEach(function (x) {
      var v = parseNum(f.elements[x[0]].value);
      if (v === null || isNaN(v) || v < 1 || v > 100) bad.push(x[1]); else taxas[x[0]] = Math.round(v * 10) / 1000;
    });
    var ab = Number(f.elements.abordagens.value), pr = Number(f.elements.propostas.value);
    if (!Number.isInteger(ab) || ab < 0 || ab > 100000) bad.push('abordagens mínimas');
    if (!Number.isInteger(pr) || pr < 0 || pr > 10000) bad.push('propostas mínimas');
    var fer = f.elements.feriados.value.split(/[\s,;]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    var okDate = function (x) {
      if (!/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(x)) return false;
      var d = new Date(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8, 10));
      return d.getMonth() === +x.slice(5, 7) - 1;
    };
    var badFer = fer.filter(function (x) { return !okDate(x); });
    fer = fer.filter(okDate).filter(function (x, i, a) { return a.indexOf(x) === i; }).sort();
    if (badFer.length) bad.push('feriados (' + badFer.slice(0, 3).join(', ') + ')');
    if (fer.length > 30) bad.push('feriados (no máximo 30)');
    if (bad.length) { msg.textContent = 'Confira: ' + bad.join(', ') + '.'; return; }
    var btn = $('#czdSave');
    btn.disabled = true;
    api.saveCronosConfig({ taxasIniciais: taxas, minHistorico: { abordagens: ab, propostas: pr }, feriados: fer })
      .then(function () { msg.textContent = ''; toast('Configuração salva'); })
      .catch(function (err) { console.error(err); msg.textContent = 'Não foi possível salvar. Confira se as regras novas foram publicadas.'; })
      .then(function () { btn.disabled = false; });
  });

  // Vendas sem valor: para preencher à mão (o CronOS não inventa valor)
  var refusedIds = [];
  function leadItems(list) {
    return list.slice(0, 50).map(function (l) {
      return '<li><button type="button" class="btn-text" data-open="' + esc(l.id) + '">' + esc(l.company || l.name || 'Lead sem nome') + '</button></li>';
    }).join('');
  }
  function fillMigrateList() {
    var list = leads.filter(function (l) { return l.status === 'fechado' && typeof l.valor !== 'number'; });
    var refused = refusedIds.map(function (id) { return leads.find(function (l) { return l.id === id; }) || { id: id }; });
    var box = $('#czdNoValue');
    box.innerHTML = (refused.length
      ? '<h4 class="czd-h4">Recusados pelo banco (' + refused.length + ')</h4><p class="muted">Algum campo antigo destes leads não passa na validação atual. Abra, confira e salve; depois rode de novo.</p><ul class="czd-list">' + leadItems(refused) + '</ul>'
      : '') + (list.length
      ? '<h4 class="czd-h4">Vendas sem valor (' + list.length + ')</h4><ul class="czd-list">' + leadItems(list) + '</ul>'
      : '');
  }
  $('#czdNoValue').addEventListener('click', function (e) {
    var b = e.target.closest('[data-open]');
    if (!b || !A.crm) return;
    A.closeDrawer(drawer);
    A.crm.open(b.dataset.open);
  });

  // Preencher histórico do funil: para cada lead, junta as datas conhecidas (mudanças de etapa,
  // mensagens enviadas, draft.sentAt e a etapa atual com stageAt), aplica a tabela do funil em
  // ordem cronológica e grava só as chaves que faltam. Nunca sobrescreve uma data gravada.
  var LEGACY = { contato: 'em_conversa' };
  function funnelFromEvents(l, events) {
    var acc = { origin: l.origin, funnelAt: {} };
    Object.keys(l.funnelAt || {}).forEach(function (k) { acc.funnelAt[k] = 1; });
    var patch = {};
    events.sort(function (a, b) { return a.at - b.at; }).forEach(function (ev) {
      var p = A.funnelPatch(acc, ev.to, ev.at);
      Object.keys(p).forEach(function (k) { patch[k] = p[k]; acc.funnelAt[k.slice(9)] = 1; });
    });
    return patch;
  }
  function eventsOf(l, inters) {
    var ev = [];
    (inters || []).forEach(function (it) {
      var at = toDate(it.createdAt);
      if (!at) return;
      if (it.type === 'mudanca_etapa' && it.to) ev.push({ to: LEGACY[it.to] || it.to, at: at });
      if (it.type === 'mensagem_enviada') ev.push({ to: 'abordado', at: at });
    });
    var sent = l.draft ? toDate(l.draft.sentAt) : null;
    if (sent) ev.push({ to: 'abordado', at: sent });
    var sa = toDate(l.stageAt);
    if (sa && l.status) ev.push({ to: LEGACY[l.status] || l.status, at: sa });
    return ev;
  }
  $('#czdMigrateBtn').addEventListener('click', function () {
    if (!isOwner()) return;
    var btn = this, info = $('#czdMigrateInfo');
    A.confirmBox('Preencher histórico do funil?',
      'Preencher as datas do funil dos leads atuais? Isso usa o histórico de cada lead, não apaga nada e pode rodar de novo sem problema.', 'Preencher')
      .then(function (ok) {
        if (!ok) return;
        btn.disabled = true;
        var list = leads.slice(), total = list.length, done = 0, items = [], noData = 0, i = 0;
        info.textContent = '0 de ' + total;
        // Lê o histórico de 4 leads por vez
        function worker() {
          if (i >= list.length) return Promise.resolve();
          var l = list[i++];
          return api.listInteractions(l.id).catch(function () { return []; }).then(function (inters) {
            var ev = eventsOf(l, inters);
            if (!ev.length) noData++;
            else {
              var patch = funnelFromEvents(l, ev);
              if (Object.keys(patch).length) items.push({ id: l.id, data: patch, inters: [] });
            }
            done++;
            info.textContent = done + ' de ' + total;
            return worker();
          });
        }
        return Promise.all([worker(), worker(), worker(), worker()]).then(function () {
          info.textContent = 'Gravando ' + items.length + ' ' + plural(items.length, 'lead', 'leads') + '...';
          return A.updateLeadsSafe(items, function (d, t) { info.textContent = 'Gravando ' + d + ' de ' + t + '...'; });
        }).then(function (res) {
          refusedIds = res.refused.slice();
          info.textContent = res.ok.length + ' ' + plural(res.ok.length, 'lead atualizado', 'leads atualizados') + ', ' +
            noData + ' sem dados de etapa, ' + res.refused.length + ' ' + plural(res.refused.length, 'recusado', 'recusados') + ' pelo banco.';
          fillMigrateList();
          toast(res.refused.length ? 'Histórico preenchido, com leads recusados' : 'Histórico do funil preenchido', !!res.refused.length);
        }).catch(function (err) {
          console.error(err);
          info.textContent = 'Parou com erro. Nada foi apagado; pode rodar de novo.';
          toast('Não foi possível gravar o histórico do funil.', true);
        });
      }).then(function () { btn.disabled = false; });
  });
})();
