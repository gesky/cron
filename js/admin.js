// Cron Web Studio · CronOS, o sistema interno do estúdio (núcleo do admin.html)
// Login, abas, gavetas, utilitários, camada de dados e Projetos (1 a 4, imagens em WebP).
// CRM, Prospecção, Usuários, sites modelo e Metas ficam em js/admin-*.js e usam o que este
// arquivo expõe em window.CRON_ADMIN.
//
// Modo demonstração: abra admin.html?demo no computador (file:// ou localhost)
// para ver o painel com dados de exemplo, sem tocar no Firebase.

(function () {
  'use strict';

  // Anti-clickjacking: o painel nunca roda dentro de um iframe de outro site
  if (window.top !== window.self) {
    document.documentElement.innerHTML = '';
    try { window.top.location = window.self.location.href; } catch (e) {}
    return;
  }

  var C = window.CRON || {};
  var MIN = C.MIN_PROJECTS || 1;
  var MAX = C.MAX_PROJECTS || 4;
  var IMG_MAX_CHARS = 700000;   // ~510 KB de WebP; documento do Firestore aceita até 1 MiB
  var IMG_MAX_DIM = 1600;

  // ---------- Utilidades ----------
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function esc(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toDate(ts) {
    if (!ts) return null;
    if (ts.toDate) return ts.toDate();
    if (ts instanceof Date) return ts;
    return new Date(ts);
  }
  function fmtDate(d, withTime) {
    if (!d) return 'agora';
    var opts = { day: '2-digit', month: 'short' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    var s = d.toLocaleDateString('pt-BR', opts).replace('.', '');
    if (withTime) s += ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return s;
  }
  function ago(d) {
    if (!d) return 'agora';
    var m = Math.round((Date.now() - d.getTime()) / 60000);
    if (m < 1) return 'agora';
    if (m < 60) return 'há ' + m + ' min';
    var h = Math.round(m / 60);
    if (h < 24) return 'há ' + h + ' h';
    var dd = Math.round(h / 24);
    if (dd < 7) return 'há ' + dd + (dd === 1 ? ' dia' : ' dias');
    return fmtDate(d);
  }
  function fmtPhone(d) {
    d = String(d || '').replace(/\D/g, '');
    if (d.length === 11) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
    if (d.length === 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
    return d;
  }
  function initials(name) {
    var p = String(name || '?').trim().split(/\s+/);
    return ((p[0] || '')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
  }
  function firstName(name) { return String(name || '').trim().split(/\s+/)[0]; }
  function safeUrl(url) {
    url = String(url || '').trim();
    if (!url) return '';
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    return url;
  }

  var toastTimer;
  function toast(msg, isError) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('is-error', !!isError);
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2800);
  }

  function confirmBox(title, text, yesLabel) {
    return new Promise(function (resolve) {
      var box = $('#confirm');
      $('#confirmTitle').textContent = title;
      $('#confirmText').textContent = text;
      $('#confirmYes').textContent = yesLabel || 'Excluir';
      box.hidden = false;
      $('#confirmNo').focus();
      function done(v) {
        box.hidden = true;
        $('#confirmYes').onclick = $('#confirmNo').onclick = null;
        resolve(v);
      }
      $('#confirmYes').onclick = function () { done(true); };
      $('#confirmNo').onclick = function () { done(false); };
    });
  }

  // Pergunta com campo de texto (ex.: motivo de perda). Resolve com o texto ou null.
  function promptBox(title, text, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var box = $('#promptDlg');
      var input = $('#promptInput');
      var msg = $('#promptMsg');
      $('#promptTitle').textContent = title;
      $('#promptText').textContent = text || '';
      $('#promptYes').textContent = opts.yes || 'Salvar';
      input.value = opts.value || '';
      input.placeholder = opts.placeholder || '';
      input.maxLength = opts.max || 300;
      msg.textContent = '';
      box.hidden = false;
      setTimeout(function () { input.focus(); }, 30);
      function done(v) {
        box.hidden = true;
        $('#promptYes').onclick = $('#promptNo').onclick = null;
        box.onkeydown = null;
        resolve(v);
      }
      $('#promptYes').onclick = function () {
        var v = input.value.trim();
        if (opts.required && v.length < 2) { msg.textContent = opts.requiredMsg || 'Preencha o campo.'; input.focus(); return; }
        done(v);
      };
      $('#promptNo').onclick = function () { done(null); };
      box.onkeydown = function (e) {
        if (e.key === 'Escape') { e.stopPropagation(); done(null); }
        if (e.key === 'Enter' && !e.shiftKey && input.tagName !== 'TEXTAREA') { e.preventDefault(); $('#promptYes').click(); }
      };
    });
  }

  // ---------- Motivos padronizados (fase 7) ----------
  // Lista fechada, gravada como código nos campos de texto que já existem (discardReason,
  // disqualifyReason, lostReason). Texto antigo fora da lista aparece como está.
  var REASONS = [
    ['site_bom', 'Site bom e recente'],
    ['cnpj_inativo', 'CNPJ baixado ou inapto'],
    ['fora_do_icp', 'Fora do perfil de cliente'],
    ['duplicado', 'Duplicado'],
    ['dados_insuficientes', 'Dados insuficientes'],
    ['so_email', 'Só e-mail'],
    ['sem_canal_viavel', 'Sem canal viável'],
    ['sem_retorno', 'Sem retorno']
  ];
  var REASON_LABEL = {};
  REASONS.forEach(function (r) { REASON_LABEL[r[0]] = r[1]; });
  function reasonLabel(v) { return v ? (REASON_LABEL[v] || v) : ''; }
  // Escolha de motivo em 1 clique; "Outro" libera o texto livre. Resolve com o código, o texto
  // ou null (cancelou). opts.first: códigos que aparecem primeiro; opts.value: valor atual.
  function reasonBox(title, text, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var box = $('#reasonDlg'), list = $('#reasonList'), other = $('#reasonOther'), wrap = $('#reasonOtherWrap'), msg = $('#reasonMsg');
      var first = opts.first || [];
      var order = first.concat(REASONS.map(function (r) { return r[0]; }).filter(function (k) { return first.indexOf(k) === -1; }));
      var cur = opts.value || '';
      var isOther = !!cur && !REASON_LABEL[cur];
      $('#reasonTitle').textContent = title;
      $('#reasonText').textContent = text || '';
      list.innerHTML = order.map(function (k) {
        return '<button type="button" class="reason-chip" data-reason="' + k + '" aria-pressed="' + (cur === k) + '">' + esc(REASON_LABEL[k]) + '</button>';
      }).join('') + '<button type="button" class="reason-chip" data-reason="__outro" aria-pressed="' + isOther + '">Outro</button>';
      other.value = isOther ? cur : '';
      wrap.hidden = !isOther;
      $('#reasonYes').hidden = !isOther;
      msg.textContent = '';
      box.hidden = false;
      setTimeout(function () { var b = list.querySelector('[aria-pressed="true"]') || list.querySelector('button'); if (b) b.focus(); }, 30);
      function done(v) {
        box.hidden = true;
        list.onclick = $('#reasonYes').onclick = $('#reasonNo').onclick = null;
        box.onkeydown = null;
        resolve(v);
      }
      var pick = function (k) {
        $$('#reasonList [data-reason]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.reason === k ? 'true' : 'false'); });
        wrap.hidden = k !== '__outro';
        $('#reasonYes').hidden = k !== '__outro';
        if (k === '__outro') setTimeout(function () { other.focus(); }, 20);
      };
      list.onclick = function (e) {
        var b = e.target.closest('[data-reason]');
        if (!b) return;
        pick(b.dataset.reason);
        // um clique basta: motivo da lista grava direto
        if (b.dataset.reason !== '__outro') done(b.dataset.reason);
      };
      $('#reasonYes').onclick = function () {
        var on = list.querySelector('[aria-pressed="true"]');
        if (!on) { msg.textContent = 'Escolha um motivo.'; return; }
        if (on.dataset.reason !== '__outro') { done(on.dataset.reason); return; }
        var v = other.value.replace(/¶/g, '').trim();
        if (v.length < 2) { msg.textContent = 'Escreva o motivo.'; other.focus(); return; }
        done(v.slice(0, 300));
      };
      $('#reasonNo').onclick = function () { done(null); };
      box.onkeydown = function (e) {
        if (e.key === 'Escape') { e.stopPropagation(); done(null); }
        if (e.key === 'Enter' && e.target === other) { e.preventDefault(); $('#reasonYes').click(); }
      };
    });
  }
  // Lead "Só e-mail": ainda não abordado (desqualificado com motivo so_email). Fica fora da fila
  // do WhatsApp. Quando o Atendimento assume ou aborda, sai desta marca e entra no funil.
  function isSoEmail(l) { return !!l && l.qualification === 'desqualificado' && l.disqualifyReason === 'so_email'; }

  // ---------- Funil (fase 5) ----------
  // Primeira data em que o lead chegou em cada etapa (leads.funnelAt). Ao mudar de etapa, só
  // entram as chaves que faltam, inclusive as etapas puladas; nada já gravado é sobrescrito.
  var FUNNEL_IMPLIES = {
    abordado: ['abordado'],
    respondeu: ['abordado', 'respondeu'],
    em_conversa: ['abordado', 'respondeu'],
    reuniao: ['abordado', 'respondeu', 'reuniao'],
    proposta: ['abordado', 'respondeu', 'reuniao', 'proposta'],
    fechado: ['abordado', 'respondeu', 'reuniao', 'proposta', 'fechado'],
    perdido: ['perdido']
  };
  // Lead do site: origin 'site' ou sem origin (o formulário não grava o campo)
  function fromSite(lead) { return !lead || !lead.origin || lead.origin === 'site'; }
  // Devolve só as chaves que faltam, em caminhos com ponto ({ 'funnelAt.respondeu': now }).
  // Lead do site nunca ganha 'abordado' (não foi prospecção).
  function funnelPatch(lead, to, now) {
    var have = (lead && lead.funnelAt) || {}, out = {};
    (FUNNEL_IMPLIES[to] || []).forEach(function (k) {
      if (k === 'abordado' && fromSite(lead)) return;
      if (!have[k]) out['funnelAt.' + k] = now;
    });
    // Venda reaberta e fechada de novo conta no mês do último fechamento: ao ENTRAR em Fechado
    // vindo de outra etapa, fechado ganha a data atual. Sem status (migração), só acrescenta.
    if (to === 'fechado' && lead && lead.status && lead.status !== 'fechado') out['funnelAt.fechado'] = now;
    return out;
  }
  // ---------- Frentes (fase 6) ----------
  // Responsável (owner) = frente. A fila do atendimento é funnelAt.pronto sem funnelAt.assumido.
  var FRENTES = { prospeccao: 'Prospecção', atendimento: 'Atendimento', pedro: 'Pedro' };
  var FRENTE_STATES = {
    prospeccao: 'Prospecção', pronto: 'Fila do atendimento', atendimento: 'Atendimento',
    pedro: 'Com o Pedro', 'sem-responsavel': 'Sem responsável', encerrado: 'Encerrado'
  };
  function isCandidate(l) { return !!l && (l.prospectState === 'pendente' || l.prospectState === 'descartado'); }
  // Estado da frente (data-fila). Ordem: encerrado, pronto, depois o responsável.
  // Candidatos pendentes e descartados da aba Prospecção não entram: devolve ''.
  function frenteOf(l) {
    if (!l || isCandidate(l)) return '';
    var st = l.status === 'contato' ? 'em_conversa' : (l.status || 'novo');
    if (st === 'fechado' || st === 'perdido') return 'encerrado';
    var f = l.funnelAt || {};
    var desq = l.qualification === 'desqualificado';
    // desqualificado (ex.: Só e-mail) nunca entra na fila nem conta como "em pesquisa"
    if (f.pronto && !f.assumido && st === 'novo' && !desq) return 'pronto';
    if (desq && l.owner === 'prospeccao') return 'sem-responsavel';
    return FRENTES[l.owner] ? l.owner : 'sem-responsavel';
  }

  // ---------- Duplicados (fase 6) ----------
  // Chaves normalizadas; conferidas contra TODOS os leads carregados (inclusive candidatos,
  // descartados, perdidos e fechados). Não há trava no banco: é só aqui no CronOS.
  function stripAcc(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function normCompany(t) {
    var x = stripAcc(t).toLowerCase().replace(/\bs\s*\/\s*a\b/g, ' ').replace(/[^a-z0-9]+/g, ' ');
    x = (' ' + x + ' ').replace(/ (ltda|me|epp|eireli|sa)(?= )/g, ' ').replace(/\s+/g, ' ').trim();
    return x.length >= 2 ? x : '';
  }
  function normPhone(t) {
    var d = String(t || '').replace(/\D/g, '');
    if ((d.length === 12 || d.length === 13) && d.indexOf('55') === 0) d = d.slice(2);
    return d.length >= 8 ? d : '';
  }
  function normInsta(t) {
    var x = String(t || '').trim().toLowerCase();
    var m = /instagram\.com\/([a-z0-9._]+)/.exec(x);
    if (m) x = m[1];
    x = x.replace(/^@+/, '').replace(/\/+$/, '');
    return /^[a-z0-9._]{1,30}$/.test(x) ? x : '';
  }
  function normCnpj(t) { var d = String(t || '').replace(/\D/g, ''); return d.length === 14 ? d : ''; }
  function normMaps(t) {
    var x = String(t || '').trim();
    if (!/^https?:\/\//i.test(x)) return '';
    try {
      var u = new URL(x);
      var keep = [];
      u.searchParams.forEach(function (v, k) { if (!/^(utm_|fbclid|gclid|g_st|entry|hl|authuser|shorturl|ved|sa)/i.test(k)) keep.push(k + '=' + v); });
      return (u.host.toLowerCase() + u.pathname.replace(/\/+$/, '') + (keep.length ? '?' + keep.sort().join('&') : '')).toLowerCase();
    } catch (e) { return x.toLowerCase(); }
  }
  function normDomain(t) {
    var x = String(t || '').trim().toLowerCase();
    if (!x) return '';
    if (!/^https?:\/\//.test(x)) x = 'http://' + x;
    try { var h = new URL(x).hostname.replace(/^www\./, ''); return /\./.test(h) ? h : ''; } catch (e) { return ''; }
  }
  function dupKeys(l) {
    var k = [];
    var add = function (kind, v) { if (v) k.push(kind + ':' + v); };
    add('empresa', normCompany(l.company));
    add('fone', normPhone(l.whatsapp)); add('fone', normPhone(l.phone)); add('fone', normPhone(l.cnpjPhone));
    add('instagram', normInsta(l.instagram));
    add('cnpj', normCnpj(l.cnpj));
    add('maps', normMaps(l.googleMapsUrl));
    add('site', normDomain(l.currentSite));
    return k;
  }
  var DUP_LABEL = { empresa: 'mesma empresa', fone: 'mesmo telefone ou WhatsApp', instagram: 'mesmo Instagram', cnpj: 'mesmo CNPJ', maps: 'mesmo Google Maps', site: 'mesmo site' };
  // Devolve [{ lead, motivos: ['mesmo Instagram', ...] }]
  // pool (opcional): outra lista para comparar, por exemplo as linhas já aceitas de um arquivo
  function findDuplicates(data, ignoreId, pool) {
    var mine = dupKeys(data || {});
    if (!mine.length) return [];
    var set = {};
    mine.forEach(function (k) { set[k] = 1; });
    var out = [];
    (pool || lastLeads || []).forEach(function (l) {
      if (l.id === ignoreId) return;
      var why = {};
      dupKeys(l).forEach(function (k) { if (set[k]) why[DUP_LABEL[k.split(':')[0]]] = 1; });
      var w = Object.keys(why);
      if (w.length) out.push({ lead: l, motivos: w });
    });
    return out;
  }

  // Grava em lotes; se um lote for recusado pelo banco (um lead antigo fora da validação atual),
  // regrava aquele lote um por um e segue. Nunca apaga nem limpa campo para fazer passar.
  // Resolve com { ok: [ids], refused: [ids] }.
  function updateLeadsSafe(items, onProgress) {
    var res = { ok: [], refused: [] }, chain = Promise.resolve(), done = 0;
    var denied = function (err) { return err && (err.code === 'permission-denied' || /permission/i.test(err.code || err.message || '')); };
    var tick = function (n) { done += n; if (onProgress) onProgress(done, items.length); };
    for (var i = 0; i < items.length; i += 150) {
      (function (part) {
        chain = chain.then(function () {
          return api.updateLeads(part).then(function () {
            part.forEach(function (it) { res.ok.push(it.id); });
            tick(part.length);
          }, function (err) {
            if (!denied(err)) throw err;
            var one = Promise.resolve();
            part.forEach(function (it) {
              one = one.then(function () {
                return api.updateLeads([it]).then(function () { res.ok.push(it.id); }, function (e) {
                  if (!denied(e)) throw e;
                  res.refused.push(it.id);
                }).then(function () { tick(1); });
              });
            });
            return one;
          });
        });
      })(items.slice(i, i + 150));
    }
    return chain.then(function () { return res; });
  }
  // Mesmo resultado em formato de mapa, para criar documento (set não aceita caminho com ponto)
  function funnelNested(patch) {
    var m = null;
    Object.keys(patch).forEach(function (k) { if (k.indexOf('funnelAt.') === 0) { m = m || {}; m[k.slice(9)] = patch[k]; } });
    return m;
  }
  // Relógio do CronOS. No modo demo, ?demo&hoje=AAAA-MM-DD simula outro dia (virada do mês).
  var clockOffset = 0;
  (function () {
    var m = /[?&]hoje=(\d{4})-(\d{2})-(\d{2})/.exec(location.search);
    var local = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    if (m && local && /[?&]demo\b/.test(location.search)) {
      var t = new Date(+m[1], +m[2] - 1, +m[3], 10, 0, 0);
      if (!isNaN(t)) clockOffset = t.getTime() - Date.now();
    }
  })();
  function nowDate() { return new Date(Date.now() + clockOffset); }

  function showView(id) {
    ['view-loading', 'view-setup', 'view-login', 'view-denied', 'view-app'].forEach(function (v) {
      document.getElementById(v).hidden = v !== id;
    });
  }

  // =================================================================
  // Camada de dados: Firestore de verdade ou memória (modo demo)
  // =================================================================
  var isLocal = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  // ?demo só funciona no computador (file:// ou localhost), mesmo com o Firebase configurado:
  // nada do modo demo grava no banco de verdade.
  var demo = isLocal && /[?&]demo\b/.test(location.search);
  var api;

  if (C.configured && C.db && !demo) {
    var db = C.db;
    var FV = firebase.firestore.FieldValue;
    var leadsCol = db.collection('leads');
    // Interações sempre gravadas no mesmo batch da mudança no lead
    var addInter = function (batch, leadRef, list) {
      (list || []).forEach(function (it) {
        batch.set(leadRef.collection('interacoes').doc(), {
          type: it.type, text: it.text || '', channel: it.channel || '',
          from: it.from || '', to: it.to || '',
          createdAt: FV.serverTimestamp(), createdBy: 'admin',
          uid: C.auth.currentUser.uid   // quem gravou (fase 6; as regras conferem)
        });
      });
    };
    // Prévias antigas (fase 3) guardavam leadId, niche e formatReason no documento público.
    // Toda gravação numa prévia remove esses campos, para o link público parar de entregá-los.
    var cleanPublic = function (data) {
      data.leadId = FV.delete();
      data.niche = FV.delete();
      data.formatReason = FV.delete();
      return data;
    };
    // Produtos e listas no formato das regras (modelo/produtos.js): ao gravar, empacota;
    // ao ler, devolve a lista de objetos de sempre.
    var PR = window.CRON_PRODUTOS;
    // devolve uma cópia: quem chamou continua com a lista de objetos
    var packLists = function (src) {
      var data = Object.assign({}, src);
      if ('products' in data) data.products = PR.pack(data.products);
      if ('categories' in data) data.categories = PR.cleanList(data.categories, 12, 40);
      if ('services' in data) data.services = PR.cleanList(data.services, 8, 60);
      if (data.texts && typeof data.texts === 'object') {
        data.texts = Object.assign({}, data.texts);
        ['diferenciais', 'benefits'].forEach(function (k) {
          if (k in data.texts) data.texts[k] = PR.cleanList(data.texts[k], 6, 120);
        });
      }
      return data;
    };
    // ¶ separa os campos nas regras dos leads: some de qualquer texto gravado pelo painel
    var plain = function (o) { return o && typeof o === 'object' && Object.getPrototypeOf(o) === Object.prototype; };
    var noSep = function (v) {
      if (typeof v === 'string') return v.indexOf('\u00b6') === -1 ? v : v.replace(/\u00b6/g, ' ');
      if (Array.isArray(v)) return v.map(noSep);
      if (plain(v)) { var o = {}; Object.keys(v).forEach(function (k) { o[k] = noSep(v[k]); }); return o; }
      return v;
    };
    var unpackDoc = function (d) {
      if (d && 'products' in d) d.products = PR.unpack(d.products);
      return d;
    };
    api = {
      now: function () { return FV.serverTimestamp(); },
      del: function () { return FV.delete(); },
      watchLeads: function (cb, onErr) {
        return leadsCol.orderBy('createdAt', 'desc').onSnapshot(function (snap) {
          var list = [];
          snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
          cb(list);
        }, onErr);
      },
      // data aceita caminhos com ponto ('draft.approved'); inters: lista de interações
      updateLead: function (id, data, inters) {
        data.updatedAt = FV.serverTimestamp();
        var ref = leadsCol.doc(id);
        var batch = db.batch();
        batch.update(ref, noSep(data));
        addInter(batch, ref, inters);
        return batch.commit();
      },
      createLead: function (data, inters) {
        var ref = leadsCol.doc();
        data.createdAt = FV.serverTimestamp();
        data.stageAt = FV.serverTimestamp();
        data.createdBy = 'admin';
        var batch = db.batch();
        batch.set(ref, noSep(data));
        addInter(batch, ref, inters);
        return batch.commit().then(function () { return ref.id; });
      },
      // Cadastro em lote (fase 7): writeBatch em blocos de 100 leads (cada um com suas
      // interações, abaixo do limite de 500 operações). Se um bloco for recusado, grava um por
      // um e devolve quais falharam. Resolve com { ids: [id ou null por item], failed: [índices] }.
      createLeads: function (items) {
        var out = { ids: items.map(function () { return null; }), failed: [] };
        var one = function (it, i) {
          var ref = leadsCol.doc();
          var data = Object.assign({}, it.data, { createdAt: FV.serverTimestamp(), stageAt: FV.serverTimestamp(), createdBy: 'admin' });
          return { ref: ref, data: noSep(data), inters: it.inters || [], i: i };
        };
        var chain = Promise.resolve();
        for (var s0 = 0; s0 < items.length; s0 += 100) {
          (function (start) {
            chain = chain.then(function () {
              var part = items.slice(start, start + 100).map(function (it, j) { return one(it, start + j); });
              var batch = db.batch();
              part.forEach(function (p) { batch.set(p.ref, p.data); addInter(batch, p.ref, p.inters); });
              return batch.commit().then(function () {
                part.forEach(function (p) { out.ids[p.i] = p.ref.id; });
              }, function () {
                var seq = Promise.resolve();
                part.forEach(function (p) {
                  seq = seq.then(function () {
                    var b = db.batch();
                    b.set(p.ref, p.data);
                    addInter(b, p.ref, p.inters);
                    return b.commit().then(function () { out.ids[p.i] = p.ref.id; }, function (err) { console.error(err); out.failed.push(p.i); });
                  });
                });
                return seq;
              });
            });
          })(s0);
        }
        return chain.then(function () { return out; });
      },
      // Exclusão completa (LGPD): histórico, kit da marca, documentos, partes e prévias, em lotes; o lead por último
      deleteLead: function (id) {
        var ref = leadsCol.doc(id);
        return Promise.all([
          ref.collection('interacoes').get(),
          ref.collection('kit').get(),
          ref.collection('previews').get(),
          // prévias criadas antes do índice privado ainda guardam o leadId no documento público
          db.collection('previews').where('leadId', '==', id).get(),
          ref.collection('documentos').get()
        ]).then(function (res) {
          var refs = [], seen = {};
          var push = function (r) { if (!seen[r.path]) { seen[r.path] = 1; refs.push(r); } };
          res.forEach(function (snap) { snap.docs.forEach(function (d) { push(d.ref); }); });
          // cada item do índice aponta para uma prévia pública com o mesmo id
          res[2].docs.forEach(function (d) { push(db.collection('previews').doc(d.id)); });
          return Promise.all(res[4].docs.map(function (d) { return d.ref.collection('partes').get(); })).then(function (partes) {
            partes.forEach(function (snap) { snap.docs.forEach(function (p) { push(p.ref); }); });
            return refs;
          });
        }).then(function (refs) {
          var chain = Promise.resolve();
          for (var i = 0; i < refs.length; i += 400) {
            (function (part) {
              chain = chain.then(function () {
                var b = db.batch();
                part.forEach(function (r) { b.delete(r); });
                return b.commit();
              });
            })(refs.slice(i, i + 400));
          }
          return chain.then(function () { return ref.delete(); });
        });
      },
      watchInteractions: function (id, cb, onErr) {
        return leadsCol.doc(id).collection('interacoes').orderBy('createdAt', 'desc').limit(100)
          .onSnapshot(function (snap) {
            var list = [];
            snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
            cb(list);
          }, onErr);
      },
      addInteraction: function (id, it) {
        var batch = db.batch();
        addInter(batch, leadsCol.doc(id), [it]);
        return batch.commit();
      },
      watchDocuments: function (id, cb, onErr) {
        return leadsCol.doc(id).collection('documentos').orderBy('createdAt', 'desc').limit(50)
          .onSnapshot(function (snap) {
            var list = [];
            snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
            cb(list);
          }, onErr);
      },
      // meta: name, tipo, mime, size, chunks, attachedBy. parts: lista de strings base64.
      addDocument: function (id, meta, parts, inter) {
        var ref = leadsCol.doc(id).collection('documentos').doc();
        var batch = db.batch();
        batch.set(ref, {
          name: meta.name, tipo: meta.tipo, mime: 'application/pdf',
          size: meta.size, chunks: parts.length,
          attachedBy: meta.attachedBy || '',
          createdAt: FV.serverTimestamp(), createdBy: 'admin',
          uid: C.auth.currentUser.uid
        });
        parts.forEach(function (p, i) {
          batch.set(ref.collection('partes').doc(String(i)), { i: i, data: p });
        });
        addInter(batch, leadsCol.doc(id), [inter]);
        return batch.commit().then(function () { return ref.id; });
      },
      getDocumentFile: function (leadId, docId) {
        var ref = leadsCol.doc(leadId).collection('documentos').doc(docId);
        return ref.get().then(function (snap) {
          if (!snap.exists) throw new Error('missing');
          var meta = snap.data(), n = meta.chunks || 0, jobs = [];
          for (var i = 0; i < n; i++) jobs.push(ref.collection('partes').doc(String(i)).get());
          return Promise.all(jobs).then(function (snaps) {
            var b64 = snaps.map(function (s) { return (s.exists && s.data().data) || ''; }).join('');
            return { name: meta.name, mime: meta.mime || 'application/pdf', b64: b64 };
          });
        });
      },
      deleteDocument: function (leadId, docId) {
        var ref = leadsCol.doc(leadId).collection('documentos').doc(docId);
        return ref.collection('partes').get().then(function (snap) {
          var batch = db.batch();
          snap.docs.forEach(function (d) { batch.delete(d.ref); });
          batch.delete(ref);
          return batch.commit();
        });
      },
      // Troca o status antigo 'contato' por 'em_conversa'. Em lotes, pode rodar quantas vezes quiser.
      migrateLegacyStatus: function () {
        return leadsCol.where('status', '==', 'contato').get().then(function (snap) {
          var docs = snap.docs, chain = Promise.resolve();
          for (var i = 0; i < docs.length; i += 400) {
            (function (part) {
              chain = chain.then(function () {
                var b = db.batch();
                part.forEach(function (d) { b.update(d.ref, { status: 'em_conversa', updatedAt: FV.serverTimestamp() }); });
                return b.commit();
              });
            })(docs.slice(i, i + 400));
          }
          return chain.then(function () { return docs.length; });
        });
      },
      // Várias atualizações de leads (aprovar ou descartar em lote). Cada item: { id, data, inters }
      updateLeads: function (items) {
        var chain = Promise.resolve();
        for (var i = 0; i < items.length; i += 150) {
          (function (part) {
            chain = chain.then(function () {
              var b = db.batch();
              part.forEach(function (it) {
                var ref = leadsCol.doc(it.id);
                it.data.updatedAt = FV.serverTimestamp();
                b.update(ref, noSep(it.data));
                addInter(b, ref, it.inters);
              });
              return b.commit();
            });
          })(items.slice(i, i + 150));
        }
        return chain;
      },
      // ---------- Kit da marca e sites modelo ----------
      getKit: function (leadId) {
        return leadsCol.doc(leadId).collection('kit').doc('marca').get().then(function (d) { return d.exists ? unpackDoc(d.data()) : null; });
      },
      saveKit: function (leadId, data) {
        data.updatedAt = FV.serverTimestamp();
        data.updatedBy = 'admin';
        return leadsCol.doc(leadId).collection('kit').doc('marca').set(packLists(data));
      },
      // Lista pelo índice privado (leads/{id}/previews) e junta as prévias antigas que ainda têm leadId
      listPreviews: function (leadId) {
        return Promise.all([
          leadsCol.doc(leadId).collection('previews').get(),
          db.collection('previews').where('leadId', '==', leadId).get().catch(function () { return { docs: [] }; })
        ]).then(function (res) {
          var meta = {};
          res[0].docs.forEach(function (d) { meta[d.id] = d.data(); });
          res[1].docs.forEach(function (d) { if (!meta[d.id]) meta[d.id] = {}; });
          return Promise.all(Object.keys(meta).map(function (pid) {
            return db.collection('previews').doc(pid).get().then(function (d) {
              return d.exists ? Object.assign({ id: d.id }, unpackDoc(d.data()), { formatReason: meta[pid].formatReason || '', niche: meta[pid].niche || '' }) : null;
            }).catch(function () { return null; });
          }));
        }).then(function (list) {
          return list.filter(Boolean).sort(function (a, b) { return (toDate(b.createdAt) || 0) - (toDate(a.createdAt) || 0); });
        });
      },
      getPreview: function (id) {
        return db.collection('previews').doc(id).get().then(function (d) { return d.exists ? Object.assign({ id: d.id }, unpackDoc(d.data())) : null; });
      },
      // Cria a prévia, liga ao lead e registra no histórico no mesmo batch. A anterior é desativada.
      // Cria a prévia pública (sem nada interno), o índice privado no lead, liga ao lead,
      // desativa a anterior e registra no histórico, tudo no mesmo batch.
      // meta: { niche, formatReason } vão só para o índice privado.
      createPreview: function (data, leadId, meta, oldId) {
        var ref = db.collection('previews').doc();
        var lead = leadsCol.doc(leadId);
        data.createdAt = FV.serverTimestamp();
        data.updatedAt = FV.serverTimestamp();
        data.createdBy = 'admin';
        data.active = true;
        var b = db.batch();
        b.set(ref, packLists(data));
        b.set(lead.collection('previews').doc(ref.id), {
          niche: (meta && meta.niche) || '', formatReason: (meta && meta.formatReason) || '', createdAt: FV.serverTimestamp()
        });
        b.update(lead, { previewId: ref.id, updatedAt: FV.serverTimestamp() });
        addInter(b, lead, [{ type: 'nota', text: oldId ? 'Site modelo gerado de novo.' : 'Site modelo gerado.' }]);
        if (oldId) b.update(db.collection('previews').doc(oldId), cleanPublic({ active: false, updatedAt: FV.serverTimestamp() }));
        return b.commit().then(function () { return ref.id; });
      },
      updatePreview: function (id, data) {
        data.updatedAt = FV.serverTimestamp();
        return db.collection('previews').doc(id).update(cleanPublic(packLists(data)));
      },
      setPreviewActive: function (id, active) {
        return db.collection('previews').doc(id).update(cleanPublic({ active: !!active, updatedAt: FV.serverTimestamp() }));
      },
      // ---------- Dono e CronUS ----------
      getOwner: function () {
        return db.collection('config').doc('owner').get().then(function (d) { return d.exists ? (d.data().uid || '') : ''; })
          .catch(function () { return ''; });
      },
      watchBots: function (cb, onErr) {
        return db.collection('bots').onSnapshot(function (snap) {
          var list = [];
          snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
          cb(list);
        }, onErr);
      },
      addBot: function (uid, data) {
        data.createdAt = FV.serverTimestamp();
        data.createdBy = C.auth.currentUser.uid;
        data.role = 'bot';
        return db.collection('bots').doc(uid).set(data);
      },
      removeBot: function (uid) { return db.collection('bots').doc(uid).delete(); },
      // ---------- CronOS: metas do mês e configuração da aba Metas ----------
      // Escuta a meta do mês e as anteriores (até 13). cb(meta do mês ou a mais recente antes dele, ou null)
      watchMeta: function (mes, cb, onErr) {
        var FP = firebase.firestore.FieldPath.documentId();
        return db.collection('metas').where(FP, '<=', mes).orderBy(FP, 'desc').limit(13).onSnapshot(function (snap) {
          var first = snap.docs[0];
          cb(first ? { id: first.id, data: first.data() } : null);
        }, onErr);
      },
      // data: { vendas, valor?, nota? }. Mescla com o que já existe (valor e nota ficam).
      saveMeta: function (mes, data) {
        var d = Object.assign({}, data, { updatedAt: FV.serverTimestamp(), updatedBy: C.auth.currentUser.uid });
        return db.collection('metas').doc(mes).set(d, { merge: true });
      },
      watchCronosConfig: function (cb, onErr) {
        return db.collection('cronos').doc('config').onSnapshot(function (d) { cb(d.exists ? d.data() : null); }, onErr);
      },
      saveCronosConfig: function (data) {
        var d = Object.assign({}, data, { updatedAt: FV.serverTimestamp(), updatedBy: C.auth.currentUser.uid });
        return db.collection('cronos').doc('config').set(d, { merge: true });
      },
      // Histórico de um lead, do mais antigo ao mais novo (para o "Preencher histórico do funil")
      listInteractions: function (id) {
        return leadsCol.doc(id).collection('interacoes').orderBy('createdAt', 'asc').limit(500).get().then(function (snap) {
          var list = [];
          snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
          return list;
        });
      },
      // ---------- Rodadas de prospecção ----------
      watchRodadas: function (cb, onErr) {
        return db.collection('rodadas').orderBy('createdAt', 'desc').onSnapshot(function (snap) {
          var list = [];
          snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
          cb(list);
        }, onErr);
      },
      createRodada: function (data) {
        data.createdAt = FV.serverTimestamp();
        data.updatedAt = FV.serverTimestamp();
        data.createdBy = 'admin';
        return db.collection('rodadas').add(data).then(function (ref) { return ref.id; });
      },
      updateRodada: function (id, data) {
        data.updatedAt = FV.serverTimestamp();
        return db.collection('rodadas').doc(id).update(data);
      },
      // ---------- Usuários do painel ----------
      watchAdmins: function (cb, onErr) {
        return db.collection('admins').onSnapshot(function (snap) {
          var list = [];
          snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
          cb(list);
        }, onErr);
      },
      watchSelf: function (uid, cb) {
        return db.collection('admins').doc(uid).onSnapshot(function (d) { cb(d.exists, d.exists ? d.data() : null); }, function () {});
      },
      // role: 'admin' (Controle total) ou 'assistente' (Operador); frente opcional
      addAdmin: function (uid, data) {
        data.createdAt = FV.serverTimestamp();
        data.createdBy = C.auth.currentUser.uid;
        data.role = data.role === 'assistente' ? 'assistente' : 'admin';
        if (!data.frente) delete data.frente;
        return db.collection('admins').doc(uid).set(data);
      },
      updateAdmin: function (uid, data) {
        data.updatedAt = FV.serverTimestamp();
        if ('frente' in data && !data.frente) data.frente = FV.delete();
        return db.collection('admins').doc(uid).update(data);
      },
      removeAdmin: function (uid) {
        return api.getOwner().then(function (owner) {
          if (owner && owner === uid) throw { code: 'owner-protected' };
          return db.collection('admins').doc(uid).delete();
        });
      },
      // Cria a conta de login num app secundário, para não trocar a sua sessão.
      // Sem senha definida, gera uma aleatória e manda o e-mail para a pessoa criar a dela.
      createAuthUser: function (email, password) {
        var sec = firebase.apps.filter(function (a) { return a.name === 'cron-users'; })[0] ||
          firebase.initializeApp(C.config, 'cron-users');
        var auth2 = sec.auth();
        auth2.languageCode = 'pt-BR';
        var pass = password;
        if (!pass) {
          var arr = new Uint32Array(6);
          crypto.getRandomValues(arr);
          pass = Array.prototype.map.call(arr, function (n) { return n.toString(36); }).join('') + 'Aa1!';
        }
        var uid;
        return auth2.setPersistence(firebase.auth.Auth.Persistence.NONE)
          .then(function () { return auth2.createUserWithEmailAndPassword(email, pass); })
          .then(function (cred) {
            uid = cred.user.uid;
            return password ? null : auth2.sendPasswordResetEmail(email);
          })
          .then(function () { return auth2.signOut(); })
          .then(function () { return uid; });
      },
      // Kanban de desenvolvimento (coleção projetos). Separado dos projetos no ar.
      watchProjetos: function (cb, onErr) {
        return db.collection('projetos').onSnapshot(function (snap) {
          var list = [];
          snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
          cb(list);
        }, onErr);
      },
      createProjeto: function (data, hist, inter, tasks) {
        var ref = db.collection('projetos').doc();
        var uid = C.auth.currentUser.uid;
        data.createdAt = FV.serverTimestamp();
        data.updatedAt = FV.serverTimestamp();
        data.createdBy = uid;
        data.updatedBy = uid;
        var batch = db.batch();
        batch.set(ref, noSep(data));
        batch.set(ref.collection('historico').doc(), {
          from: (hist && hist.from) || '', to: (hist && hist.to) || data.stage,
          author: (hist && hist.author) || '', createdAt: FV.serverTimestamp(), createdBy: uid
        });
        (tasks || []).forEach(function (t) {
          batch.set(ref.collection('tarefas').doc(), {
            title: noSep(t.title), description: noSep(t.description || ''), notes: '',
            dueAt: t.dueAt || null, done: false, stage: t.stage, archived: false,
            createdAt: FV.serverTimestamp(), createdBy: uid,
            updatedAt: FV.serverTimestamp(), updatedBy: uid
          });
        });
        if (inter && data.leadId) addInter(batch, leadsCol.doc(data.leadId), [inter]);
        return batch.commit().then(function () { return ref.id; });
      },
      updateProjeto: function (id, data, hist, inters) {
        var ref = db.collection('projetos').doc(id);
        var uid = C.auth.currentUser.uid;
        data.updatedAt = FV.serverTimestamp();
        data.updatedBy = uid;
        var batch = db.batch();
        batch.update(ref, noSep(data));
        if (hist) {
          batch.set(ref.collection('historico').doc(), {
            from: hist.from || '', to: hist.to || '', author: hist.author || '',
            createdAt: FV.serverTimestamp(), createdBy: uid
          });
        }
        if (inters && inters.length) {
          return ref.get().then(function (snap) {
            var leadId = snap.exists ? snap.data().leadId : '';
            if (leadId) addInter(batch, leadsCol.doc(leadId), inters);
            return batch.commit();
          });
        }
        return batch.commit();
      },
      deleteProjeto: function (id) {
        var ref = db.collection('projetos').doc(id);
        return Promise.all([
          ref.collection('notas').get(),
          ref.collection('historico').get(),
          ref.collection('extras').get(),
          ref.collection('tarefas').get()
        ]).then(function (res) {
          var refs = [];
          res.forEach(function (snap) { snap.docs.forEach(function (d) { refs.push(d.ref); }); });
          var chain = Promise.resolve();
          for (var i = 0; i < refs.length; i += 400) {
            (function (part) {
              chain = chain.then(function () {
                var b = db.batch();
                part.forEach(function (r) { b.delete(r); });
                return b.commit();
              });
            })(refs.slice(i, i + 400));
          }
          return chain.then(function () { return ref.delete(); });
        });
      },
      watchProjNotas: function (id, cb, onErr) {
        return db.collection('projetos').doc(id).collection('notas').orderBy('createdAt', 'desc').limit(100)
          .onSnapshot(function (snap) {
            var list = [];
            snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
            cb(list);
          }, onErr);
      },
      addProjNota: function (id, data) {
        return db.collection('projetos').doc(id).collection('notas').add({
          text: noSep(data.text), author: data.author || '',
          createdAt: FV.serverTimestamp(), createdBy: C.auth.currentUser.uid
        });
      },
      watchProjHist: function (id, cb, onErr) {
        return db.collection('projetos').doc(id).collection('historico').orderBy('createdAt', 'desc').limit(100)
          .onSnapshot(function (snap) {
            var list = [];
            snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
            cb(list);
          }, onErr);
      },
      watchProjExtras: function (id, cb, onErr) {
        return db.collection('projetos').doc(id).collection('extras').orderBy('createdAt', 'desc').limit(50)
          .onSnapshot(function (snap) {
            var list = [];
            snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
            cb(list);
          }, onErr);
      },
      addProjExtra: function (id, data) {
        return db.collection('projetos').doc(id).collection('extras').add({
          text: noSep(data.text), status: data.status || 'orcamento', author: data.author || '',
          createdAt: FV.serverTimestamp(), createdBy: C.auth.currentUser.uid, updatedAt: FV.serverTimestamp()
        });
      },
      updateProjExtra: function (id, eid, data) {
        data.updatedAt = FV.serverTimestamp();
        return db.collection('projetos').doc(id).collection('extras').doc(eid).update(data);
      },
      watchProjTarefas: function (id, cb, onErr) {
        return db.collection('projetos').doc(id).collection('tarefas').onSnapshot(function (snap) {
          var list = [];
          snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
          cb(list);
        }, onErr);
      },
      addProjTarefa: function (id, data) {
        var uid = C.auth.currentUser.uid;
        return db.collection('projetos').doc(id).collection('tarefas').add({
          title: noSep(data.title), description: noSep(data.description || ''), notes: noSep(data.notes || ''),
          dueAt: data.dueAt || null, done: !!data.done, stage: data.stage, archived: false,
          createdAt: FV.serverTimestamp(), createdBy: uid,
          updatedAt: FV.serverTimestamp(), updatedBy: uid
        });
      },
      updateProjTarefa: function (id, tid, data) {
        data.updatedAt = FV.serverTimestamp();
        data.updatedBy = C.auth.currentUser.uid;
        return db.collection('projetos').doc(id).collection('tarefas').doc(tid).update(noSep(data));
      },
      deleteProjTarefa: function (id, tid) {
        return db.collection('projetos').doc(id).collection('tarefas').doc(tid).delete();
      },
      addInteraction: function (leadId, inter) {
        return leadsCol.doc(leadId).collection('interacoes').add({
          type: inter.type, text: inter.text || '', channel: inter.channel || '',
          from: inter.from || '', to: inter.to || '',
          createdAt: FV.serverTimestamp(), createdBy: 'admin',
          uid: C.auth.currentUser.uid
        });
      },
      watchClientes: function (cb, onErr) {
        return db.collection('clientes').onSnapshot(function (snap) {
          var list = [];
          snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
          cb(list);
        }, onErr);
      },
      createCliente: function (data, inter) {
        var id = data.leadId;
        var ref = db.collection('clientes').doc(id);
        var uid = C.auth.currentUser.uid;
        return ref.get().then(function (snap) {
          if (snap.exists) return id;
          data.createdAt = FV.serverTimestamp();
          data.updatedAt = FV.serverTimestamp();
          data.createdBy = uid;
          data.updatedBy = uid;
          var batch = db.batch();
          batch.set(ref, noSep(data));
          if (inter) addInter(batch, leadsCol.doc(id), [inter]);
          return batch.commit().then(function () { return id; });
        });
      },
      updateCliente: function (id, data) {
        data.updatedAt = FV.serverTimestamp();
        data.updatedBy = C.auth.currentUser.uid;
        return db.collection('clientes').doc(id).update(noSep(data));
      },
      deleteCliente: function (id) {
        var ref = db.collection('clientes').doc(id);
        return ref.collection('badges').get().then(function (snap) {
          var batch = db.batch();
          snap.docs.forEach(function (d) { batch.delete(d.ref); });
          batch.delete(ref);
          return batch.commit();
        });
      },
      watchClienteBadges: function (id, cb, onErr) {
        return db.collection('clientes').doc(id).collection('badges').onSnapshot(function (snap) {
          var list = [];
          snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
          cb(list);
        }, onErr);
      },
      addClienteBadge: function (id, data) {
        var uid = C.auth.currentUser.uid;
        data.createdAt = FV.serverTimestamp();
        data.updatedAt = FV.serverTimestamp();
        data.createdBy = uid;
        data.updatedBy = uid;
        return db.collection('clientes').doc(id).collection('badges').add(noSep(data));
      },
      updateClienteBadge: function (id, bid, data) {
        data.updatedAt = FV.serverTimestamp();
        data.updatedBy = C.auth.currentUser.uid;
        return db.collection('clientes').doc(id).collection('badges').doc(bid).update(noSep(data));
      },
      deleteClienteBadge: function (id, bid) {
        return db.collection('clientes').doc(id).collection('badges').doc(bid).delete();
      },
      listProjects: function () {
        return db.collection('projects').get().then(function (snap) {
          var list = [];
          snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
          return list;
        });
      },
      saveProject: function (id, data) {
        data.updatedAt = FV.serverTimestamp();
        if (id) return db.collection('projects').doc(id).set(data, { merge: false }).then(function () { return id; });
        data.createdAt = FV.serverTimestamp();
        return db.collection('projects').add(data).then(function (ref) { return ref.id; });
      },
      deleteProject: function (id) { return db.collection('projects').doc(id).delete(); },
      setOrder: function (list) {
        var batch = db.batch();
        list.forEach(function (p, i) { batch.update(db.collection('projects').doc(p.id), { order: i }); });
        return batch.commit();
      }
    };
  } else if (demo) {
    api = demoApi();
  }

  // =================================================================
  // Ponte para os módulos (CRM e os próximos): utilitários e dados num só lugar
  // =================================================================
  var modules = [];
  var started = false;
  var TABS = ['metas', 'leads', 'prospect', 'clientes', 'projects', 'users'];
  var unsubSelf = null;
  // Uma única escuta de leads para todo o painel (CRM e Prospecção leem daqui)
  var leadSubs = [], lastLeads = null, unsubLeadsAll = null;
  function broadcastLeads(list) {
    lastLeads = list;
    leadSubs.forEach(function (cb) { cb(list); });
  }
  window.CRON_ADMIN = {
    api: api || null,
    demo: demo,
    $: $, $$: $$, esc: esc, toDate: toDate, fmtDate: fmtDate, ago: ago, updateLeadsSafe: updateLeadsSafe,
    fmtPhone: fmtPhone, initials: initials, firstName: firstName, safeUrl: safeUrl,
    toast: toast, confirmBox: confirmBox, promptBox: promptBox,
    openDrawer: openDrawer, closeDrawer: closeDrawer,
    toWebP: function (file, maxDim, maxChars) { return toWebP(file, maxDim, maxChars); },
    setTab: function (t) { setTab(t); },
    user: { uid: '', email: '' },
    funnelPatch: funnelPatch, funnelNested: funnelNested, fromSite: fromSite, now: nowDate,
    // Fase 6: frentes, duplicados e papel da conta logada
    FRENTES: FRENTES, FRENTE_STATES: FRENTE_STATES, frenteOf: frenteOf, isCandidate: isCandidate,
    findDuplicates: findDuplicates,
    // Fase 7: motivos padronizados e Só e-mail
    REASONS: REASONS, reasonLabel: reasonLabel, reasonBox: reasonBox, isSoEmail: isSoEmail,
    role: 'admin', frente: '',
    isFull: function () { return window.CRON_ADMIN.role !== 'assistente'; },
    // Recebe a lista completa de leads sempre que algo muda. Devolve a função para parar.
    onLeads: function (cb) {
      leadSubs.push(cb);
      if (lastLeads) setTimeout(function () { cb(lastLeads); }, 0);
      return function () { leadSubs = leadSubs.filter(function (x) { return x !== cb; }); };
    },
    // Cada módulo chama register({ start, stop, onTab }). Se o painel já abriu, começa na hora.
    register: function (m) {
      modules.push(m);
      if (started && m.start) m.start();
    }
  };

  // =================================================================
  // Inicialização e login
  // =================================================================
  if (!api) { showView('view-setup'); return; }

  // Papel da conta logada: 'admin' (Controle total) ou 'assistente' (Operador, não exclui nada).
  // Vai para o <body> como data-papel e data-frente (marcadores para os assistentes e para o CSS).
  function applyRole(me) {
    var A2 = window.CRON_ADMIN, before = A2.role + '|' + A2.frente;
    A2.role = me && me.role === 'assistente' ? 'assistente' : 'admin';
    A2.frente = me && ['gerente', 'prospeccao', 'atendimento', 'financeiro'].indexOf(me.frente) !== -1 ? me.frente : '';
    document.body.setAttribute('data-papel', A2.role);
    document.body.setAttribute('data-frente', A2.frente);
    if (A2.role === 'assistente' && !($('#tab-users') || {}).hidden && started) setTab('metas');
    if (started && before !== A2.role + '|' + A2.frente) {
      document.dispatchEvent(new CustomEvent('cronos:papel'));
      toast(A2.role === 'assistente' ? 'Sua permissão agora é Operador: o CronOS não exclui nada nesta conta.' : 'Sua permissão agora é Controle total.');
    }
  }
  window.CRON_ADMIN.applyRole = applyRole;

  if (demo) {
    $('#userEmail').textContent = 'modo demonstração';
    window.CRON_ADMIN.user = { uid: 'demoAdminUid000000000001', email: 'pedro@cronwebstudio.com.br', name: 'Pedro Spadotto' };
    // ?demo&papel=assistente&frente=prospeccao simula uma conta Operador (só no demo)
    var qp = /[?&]papel=(assistente)\b/.exec(location.search), qf = /[?&]frente=(gerente|prospeccao|atendimento|financeiro)\b/.exec(location.search);
    applyRole({ role: qp ? 'assistente' : 'admin', frente: qf ? qf[1] : '' });
    startApp();
  } else {
    C.auth.onAuthStateChanged(function (user) {
      if (!user) { stopApp(); showView('view-login'); return; }
      C.db.collection('admins').doc(user.uid).get().then(function (doc) {
        if (!doc.exists) { $('#deniedUid').textContent = user.uid; showView('view-denied'); return; }
        $('#userEmail').textContent = user.email;
        var me = doc.data() || {};
        window.CRON_ADMIN.user = { uid: user.uid, email: user.email || '', name: me.name || '' };
        // Completa nome e e-mail no próprio cadastro de admin (documentos criados à mão no console)
        applyRole(me);
        // Só Controle total grava em admins; para Operador, não tenta (falharia em silêncio)
        if (!me.email && user.email && me.role !== 'assistente') {
          api.updateAdmin(user.uid, { email: user.email.toLowerCase().slice(0, 160) }).catch(function () {});
        }
        startApp();
      }).catch(function () {
        $('#deniedUid').textContent = user.uid;
        showView('view-denied');
      });
    });
  }

  var loginForm = $('#loginForm');
  var loginMsg = $('#loginMsg');
  loginForm.addEventListener('submit', function (e) {
    e.preventDefault();
    loginMsg.className = 'form-msg';
    loginMsg.textContent = '';
    var email = loginForm.email.value.trim();
    var pass = loginForm.password.value;
    if (!email || !pass) { loginMsg.textContent = 'Preencha e-mail e senha.'; return; }
    $('#loginBtn').disabled = true;
    // "Manter conectado": a sessão fica neste navegador até sair (Sair) e sem saída por
    // inatividade. Desmarcado: some ao fechar o navegador e sai sozinho após 45 min sem uso.
    var keep = !!loginForm.keep.checked;
    try { localStorage.setItem('cron_keep', keep ? '1' : '0'); } catch (e) {}
    C.auth.setPersistence(keep ? firebase.auth.Auth.Persistence.LOCAL : firebase.auth.Auth.Persistence.SESSION)
      .then(function () { return C.auth.signInWithEmailAndPassword(email, pass); }).catch(function (err) {
      var code = err && err.code || '';
      loginMsg.textContent = /too-many/.test(code) ? 'Muitas tentativas. Aguarde alguns minutos.'
        : 'E-mail ou senha incorretos.';
    }).then(function () { $('#loginBtn').disabled = false; });
  });

  $('#forgotBtn').addEventListener('click', function () {
    var email = loginForm.email.value.trim();
    loginMsg.className = 'form-msg';
    if (!email) { loginMsg.textContent = 'Digite seu e-mail acima e clique de novo.'; loginForm.email.focus(); return; }
    C.auth.sendPasswordResetEmail(email).then(function () {
      loginMsg.className = 'form-msg is-ok';
      loginMsg.textContent = 'Se o e-mail estiver cadastrado, o link de redefinição chega em instantes.';
    }).catch(function () {
      loginMsg.textContent = 'Não foi possível enviar agora. Confira o e-mail.';
    });
  });

  $$('[data-logout]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (demo) { location.href = 'index.html'; return; }
      C.auth.signOut();
    });
  });

  // =================================================================
  // App
  // =================================================================

  // Sai sozinho depois de 45 min sem uso (só quando "Manter conectado" está desmarcado)
  var idleTimer = null;
  function keepSignedIn() { try { return localStorage.getItem('cron_keep') !== '0'; } catch (e) { return false; } }
  function resetIdle() {
    if (demo || !started || keepSignedIn()) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () { C.auth.signOut(); toast('Sessão encerrada por inatividade.'); }, 45 * 60 * 1000);
  }
  ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, resetIdle, { passive: true });
  });

  function startApp() {
    showView('view-app');
    setTimeout(resetIdle, 0);
    if (started) return;
    started = true;
    // O CronOS sempre abre em Metas. Link direto: #crm?... abre o CRM; #metas, a dashboard.
    setTab(location.hash.indexOf('#crm') === 0 ? 'leads' : ((location.hash.indexOf('#clientes') === 0 || location.hash.indexOf('#projetos') === 0) ? 'clientes' : 'metas'));   // #cronos, #metas ou nada: aba CronOS
    unsubLeadsAll = api.watchLeads(broadcastLeads, function (err) {
      console.error(err);
      toast('Não foi possível carregar os leads.', true);
    });
    modules.forEach(function (m) { if (m.start) m.start(); });
    loadProjects();
    // Se o seu acesso for removido por outro admin, o painel fecha
    if (!demo && api.watchSelf) {
      unsubSelf = api.watchSelf(window.CRON_ADMIN.user.uid, function (exists, data) {
        if (!exists) { toast('Seu acesso ao CronOS foi removido.', true); C.auth.signOut(); return; }
        applyRole(data);   // permissão alterada por outro admin vale na hora
      });
    }
  }
  function stopApp() {
    modules.forEach(function (m) { if (m.stop) m.stop(); });
    if (unsubLeadsAll) unsubLeadsAll();
    if (unsubSelf) unsubSelf();
    unsubLeadsAll = unsubSelf = null;
    lastLeads = null;
    started = false;
  }

  // ---------- Abas ----------
  function setTab(tab) {
    if (TABS.indexOf(tab) === -1) tab = 'metas';
    // Usuários: só Controle total (Operador não cria nem gerencia contas)
    if (tab === 'users' && window.CRON_ADMIN.role === 'assistente') tab = 'metas';
    if (tab === 'projetos') tab = 'clientes';
    if (tab === 'clientes') {
      var A2 = window.CRON_ADMIN;
      var okP = A2.role !== 'assistente' || A2.frente === 'gerente' || A2.frente === 'financeiro';
      if (!okP) tab = 'metas';
    }
    $$('.side__link').forEach(function (b) {
      var on = b.dataset.tab === tab;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    TABS.forEach(function (t) { var el = $('#tab-' + t); if (el) el.hidden = t !== tab; });
    try { localStorage.setItem('cron_admin_tab', tab); } catch (e) {}
    modules.forEach(function (m) { if (m.onTab) m.onTab(tab); });
    window.scrollTo(0, 0);
  }
  $$('.side__link').forEach(function (b) {
    b.addEventListener('click', function () { setTab(b.dataset.tab); });
  });

  // =================================================================
  // GAVETAS (abrir/fechar)
  // =================================================================
  // Gavetas podem se empilhar (ex.: editar a prévia por cima do lead); Esc fecha só a de cima
  var drawerStack = [];
  function openDrawer(dr) {
    drawerStack = drawerStack.filter(function (d) { return d !== dr; });
    drawerStack.push(dr);
    dr.style.zIndex = 50 + drawerStack.length;
    dr.hidden = false;
    requestAnimationFrame(function () { requestAnimationFrame(function () { dr.classList.add('is-open'); }); });
    document.body.style.overflow = 'hidden';
  }
  function closeDrawer(dr) {
    drawerStack = drawerStack.filter(function (d) { return d !== dr; });
    dr.classList.remove('is-open');
    if (!drawerStack.length) document.body.style.overflow = '';
    dr.dispatchEvent(new CustomEvent('drawer:closed'));
    setTimeout(function () { if (!dr.classList.contains('is-open')) dr.hidden = true; }, 380);
  }
  $$('.drawer').forEach(function (dr) {
    dr.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) closeDrawer(dr);
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !$('#confirm').hidden || !$('#promptDlg').hidden) return;
    var top = drawerStack[drawerStack.length - 1];
    if (top) closeDrawer(top);
  });

  // =================================================================
  // PROJETOS
  // =================================================================
  var projects = [];
  var editing = null;      // id do projeto em edição (null = novo)
  var formImage = '';      // dataURL WebP
  var formTags = [];

  function loadProjects() {
    return api.listProjects().then(function (list) {
      projects = list.sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
      renderProjects();
    }).catch(function (err) {
      console.error(err);
      toast('Não foi possível carregar os projetos.', true);
    });
  }

  function renderProjects() {
    var wrap = $('#projectList');
    $('#projectsEmpty').hidden = projects.length > 0;
    var atMax = projects.length >= MAX;
    var btn = $('#newProject');
    btn.disabled = atMax;
    btn.title = atMax ? 'Limite de ' + MAX + ' projetos. Exclua um para adicionar outro.' : '';

    var up = '<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>';
    var down = '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
    var edit = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>';

    wrap.innerHTML = projects.map(function (p, i) {
      var meta = [p.client, p.segment].filter(Boolean).map(esc).join(' · ');
      return '<article class="proj" data-id="' + esc(p.id) + '">' +
        '<div class="proj__order">' +
          '<button class="icon-btn" data-move="-1" aria-label="Subir"' + (i === 0 ? ' disabled' : '') + '>' + up + '</button>' +
          '<button class="icon-btn" data-move="1" aria-label="Descer"' + (i === projects.length - 1 ? ' disabled' : '') + '>' + down + '</button>' +
        '</div>' +
        '<div class="proj__thumb">' + (p.image ? '<img src="' + esc(p.image) + '" alt="">' : 'Sem imagem') + '</div>' +
        '<div style="min-width:0">' +
          '<p class="proj__meta">' + (meta || '&nbsp;') + '</p>' +
          '<p class="proj__title">' + esc(p.title || 'Sem título') + '</p>' +
          '<div class="proj__status"><span class="tag-st' + (p.published ? '' : ' tag-st--off') + '">' + (p.published ? 'No ar' : 'Rascunho') + '</span><span class="proj__num">Posição ' + (i + 1) + ' de ' + projects.length + '</span></div>' +
        '</div>' +
        '<div class="proj__actions"><button class="btn btn--ghost" data-edit>' + edit + 'Editar</button></div>' +
      '</article>';
    }).join('') + (projects.length ? '<p class="limit-note">' + projects.length + ' de ' + MAX + ' projetos' + (atMax ? '. Limite atingido.' : '.') + '</p>' : '');
  }

  $('#projectList').addEventListener('click', function (e) {
    var card = e.target.closest('.proj');
    if (!card) return;
    var id = card.dataset.id;
    if (e.target.closest('[data-edit]')) { openProject(id); return; }
    var mv = e.target.closest('[data-move]');
    if (mv) move(id, +mv.dataset.move);
  });

  function move(id, dir) {
    var i = projects.findIndex(function (p) { return p.id === id; });
    var j = i + dir;
    if (i < 0 || j < 0 || j >= projects.length) return;
    var tmp = projects[i]; projects[i] = projects[j]; projects[j] = tmp;
    projects.forEach(function (p, k) { p.order = k; });
    renderProjects();
    api.setOrder(projects).then(function () { toast('Ordem atualizada'); })
      .catch(function () { toast('Não foi possível salvar a ordem.', true); loadProjects(); });
  }

  // ---------- Editor ----------
  var pDrawer = $('#projectDrawer');
  var pForm = $('#projectForm');
  var pMsg = $('#pdMsg');

  $('#newProject').addEventListener('click', function () {
    if (projects.length >= MAX) { toast('Limite de ' + MAX + ' projetos atingido.', true); return; }
    openProject(null);
  });

  function openProject(id) {
    var p = id ? projects.find(function (x) { return x.id === id; }) : null;
    editing = p ? p.id : null;
    pForm.reset();
    $$('.f.is-invalid', pForm).forEach(function (f) { f.classList.remove('is-invalid'); });
    pMsg.textContent = '';
    $('#pdTitle').textContent = p ? (p.client || 'Editar projeto') : 'Novo projeto';
    $('#pdDelete').hidden = !p;

    pForm.client.value = p ? p.client || '' : '';
    pForm.segment.value = p ? p.segment || '' : '';
    pForm.title.value = p ? p.title || '' : '';
    pForm.description.value = p ? p.description || '' : '';
    pForm.quoteText.value = p && p.quote ? p.quote.text || '' : '';
    pForm.quoteAuthor.value = p && p.quote ? p.quote.author || '' : '';
    pForm.ctaLabel.value = p ? p.ctaLabel || '' : '';
    pForm.siteLabel.value = p ? p.siteLabel || '' : '';
    pForm.siteUrl.value = p ? p.siteUrl || '' : '';
    pForm.imageAlt.value = p ? p.imageAlt || '' : '';
    pForm.published.checked = p ? !!p.published : true;
    formTags = p && p.tags ? p.tags.slice() : [];
    setImage(p ? p.image || '' : '');
    renderTags();
    updateCount();
    renderPreview();
    openDrawer(pDrawer);
    setTimeout(function () { pForm.client.focus(); }, 300);
  }

  // Tags
  var tagEntry = $('#tagEntry');
  function renderTags() {
    $$('.tag-chip', $('#tagsInput')).forEach(function (c) { c.remove(); });
    formTags.forEach(function (t, i) {
      var chip = document.createElement('span');
      chip.className = 'tag-chip';
      chip.innerHTML = esc(t) + '<button type="button" data-rm="' + i + '" aria-label="Remover ' + esc(t) + '"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>';
      $('#tagsInput').insertBefore(chip, tagEntry);
    });
    tagEntry.placeholder = formTags.length >= 6 ? 'Máximo de 6 tags' : (formTags.length ? 'Mais uma…' : 'Painel administrativo');
    tagEntry.disabled = formTags.length >= 6;
  }
  function addTag() {
    var v = tagEntry.value.replace(/,/g, '').trim();
    if (v && formTags.length < 6 && formTags.indexOf(v) === -1) formTags.push(v.slice(0, 30));
    tagEntry.value = '';
    renderTags();
    renderPreview();
  }
  tagEntry.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); }
    else if (e.key === 'Backspace' && !tagEntry.value && formTags.length) { formTags.pop(); renderTags(); renderPreview(); }
  });
  tagEntry.addEventListener('blur', function () { if (tagEntry.value.trim()) addTag(); });
  $('#tagsInput').addEventListener('click', function (e) {
    var b = e.target.closest('[data-rm]');
    if (b) { formTags.splice(+b.dataset.rm, 1); renderTags(); renderPreview(); }
    else tagEntry.focus();
  });

  function updateCount() {
    var c = $('.count[data-for="description"]');
    c.textContent = pForm.description.value.length + '/600';
  }
  pForm.addEventListener('input', function (e) {
    var f = e.target.closest('.f');
    if (f) f.classList.remove('is-invalid');
    pMsg.textContent = '';
    if (e.target.name === 'description') updateCount();
    renderPreview();
  });

  // ---------- Imagem → WebP ----------
  var fileInput = $('#imageFile');
  var drop = $('#drop');

  function setImage(dataUrl) {
    formImage = dataUrl || '';
    $('#dropEmpty').hidden = !!formImage;
    $('#dropImg').hidden = !formImage;
    if (formImage) {
      $('#dropPreview').src = formImage;
      var kb = Math.round(formImage.length * 0.75 / 1024);
      var img = new Image();
      img.onload = function () { $('#imgInfo').textContent = 'WebP · ' + img.naturalWidth + ' × ' + img.naturalHeight + ' · ' + kb + ' KB'; };
      img.src = formImage;
    }
    renderPreview();
  }

  $('#dropEmpty').addEventListener('click', function () { fileInput.click(); });
  $('#imgChange').addEventListener('click', function () { fileInput.click(); });
  $('#imgRemove').addEventListener('click', function () { setImage(''); });
  fileInput.addEventListener('change', function () {
    if (fileInput.files[0]) handleFile(fileInput.files[0]);
    fileInput.value = '';
  });
  ['dragenter', 'dragover'].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-over'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('is-over'); });
  });
  drop.addEventListener('drop', function (e) {
    var f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handleFile(f);
  });

  function handleFile(file) {
    if (!/^image\//.test(file.type)) { toast('Envie um arquivo de imagem.', true); return; }
    $('#dropBusy').hidden = false;
    toWebP(file).then(function (res) {
      setImage(res);
      if (!pForm.imageAlt.value && pForm.client.value) pForm.imageAlt.value = 'Site da ' + pForm.client.value;
      toast('Imagem convertida para WebP');
    }).catch(function (err) {
      var m = err && err.message === 'no-webp'
        ? 'Este navegador não gera WebP (Safari). Use Chrome, Edge ou Firefox para enviar imagens.'
        : err && err.message === 'too-big'
          ? 'Mesmo comprimida, a imagem ficou grande demais. Tente uma imagem mais simples.'
          : 'Não foi possível ler essa imagem.';
      toast(m, true);
    }).then(function () { $('#dropBusy').hidden = true; });
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('read')); };
      img.src = url;
    });
  }

  // Redimensiona e comprime até caber no documento do Firestore
  // Converte para WebP dentro de um limite de tamanho. Padrão: imagens de projeto.
  function toWebP(file, maxDim, maxChars) {
    maxDim = maxDim || IMG_MAX_DIM;
    maxChars = maxChars || IMG_MAX_CHARS;
    return loadImage(file).then(function (img) {
      var w = img.naturalWidth, h = img.naturalHeight;
      var scale = Math.min(1, maxDim / Math.max(w, h));
      var q = 0.82;
      var canvas = document.createElement('canvas');
      var ctx = canvas.getContext('2d');
      for (var tries = 0; tries < 14; tries++) {
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        var data = canvas.toDataURL('image/webp', q);
        if (data.indexOf('data:image/webp') !== 0) throw new Error('no-webp');
        if (data.length <= maxChars) return data;
        if (q > 0.55) q -= 0.08; else scale *= 0.85;
      }
      throw new Error('too-big');
    });
  }

  // ---------- Pré-visualização ----------
  function renderPreview() {
    var v = function (n) { return pForm[n].value.trim(); };
    var meta = [v('client'), v('segment')].filter(Boolean).map(esc).join(' · ');
    var quote = v('quoteText')
      ? '<blockquote class="quote">“' + esc(v('quoteText')) + '”' + (v('quoteAuthor') ? '<cite>' + esc(v('quoteAuthor')) + '</cite>' : '') + '</blockquote>' : '';
    var tags = formTags.length ? '<ul class="tags">' + formTags.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '';
    var site = v('siteUrl') ? '<span class="pv-link">' + esc(v('siteLabel') || 'Ver site no ar') + ' ↗</span>' : '';
    $('#preview').innerHTML =
      '<article class="case">' +
        '<div class="case__media">' + (formImage ? '<img src="' + formImage + '" alt="">' : '<div class="ph">Imagem do projeto</div>') + '</div>' +
        '<div class="case__body">' +
          '<p class="case__meta' + (meta ? '' : ' is-empty') + '">' + (meta || 'Cliente · Segmento') + '</p>' +
          '<h3 class="' + (v('title') ? '' : 'is-empty') + '">' + esc(v('title') || 'Título do projeto') + '</h3>' +
          (v('description') ? '<p>' + esc(v('description')) + '</p>' : '') +
          quote + tags +
          '<div class="case__ctas"><span class="pv-btn">' + esc(v('ctaLabel') || 'Quero um assim') + '</span>' + site + '</div>' +
        '</div>' +
      '</article>';
  }

  // ---------- Salvar ----------
  pForm.addEventListener('submit', function (e) {
    e.preventDefault();
    if (tagEntry.value.trim()) addTag();
    var ok = true;
    ['client', 'title'].forEach(function (n) {
      var bad = pForm[n].value.trim().length < 2;
      pForm[n].closest('.f').classList.toggle('is-invalid', bad);
      if (bad) ok = false;
    });
    if (!ok) { pMsg.textContent = 'Preencha cliente e título.'; return; }

    var published = pForm.published.checked;
    var others = projects.filter(function (p) { return p.id !== editing; });
    if (!published && !others.some(function (p) { return p.published; })) {
      pMsg.textContent = 'O site precisa de pelo menos 1 projeto publicado.';
      return;
    }
    if (!editing && projects.length >= MAX) { pMsg.textContent = 'Limite de ' + MAX + ' projetos atingido.'; return; }

    var current = editing ? projects.find(function (p) { return p.id === editing; }) : null;
    var data = {
      client: pForm.client.value.trim(),
      segment: pForm.segment.value.trim(),
      title: pForm.title.value.trim(),
      description: pForm.description.value.trim(),
      quote: { text: pForm.quoteText.value.trim(), author: pForm.quoteAuthor.value.trim() },
      tags: formTags.slice(0, 6),
      ctaLabel: pForm.ctaLabel.value.trim(),
      siteLabel: pForm.siteLabel.value.trim(),
      siteUrl: pForm.siteUrl.value.trim() ? safeUrl(pForm.siteUrl.value) : '',
      image: formImage,
      imageAlt: pForm.imageAlt.value.trim(),
      published: published,
      order: current ? (current.order || 0) : projects.length
    };
    if (current && current.createdAt) data.createdAt = current.createdAt;

    var btn = $('#pdSave');
    btn.disabled = true;
    btn.textContent = 'Salvando…';
    api.saveProject(editing, data).then(function () {
      toast(editing ? 'Projeto atualizado' : 'Projeto criado');
      closeDrawer(pDrawer);
      return loadProjects();
    }).catch(function (err) {
      console.error(err);
      pMsg.textContent = 'Não foi possível salvar. ' + (err && err.code === 'permission-denied' ? 'Sem permissão.' : 'Tente de novo.');
    }).then(function () {
      btn.disabled = false;
      btn.textContent = 'Salvar projeto';
    });
  });

  // ---------- Excluir ----------
  $('#pdDelete').addEventListener('click', function () {
    var p = projects.find(function (x) { return x.id === editing; });
    if (!p) return;
    if (projects.length <= MIN) { pMsg.textContent = 'O site precisa de pelo menos ' + MIN + ' projeto. Edite este em vez de excluir.'; return; }
    var others = projects.filter(function (x) { return x.id !== p.id; });
    if (!others.some(function (x) { return x.published; })) { pMsg.textContent = 'Este é o único projeto publicado. Publique outro antes de excluir.'; return; }
    confirmBox('Excluir “' + (p.client || p.title) + '”?', 'O projeto sai do site na hora. Não dá para desfazer.').then(function (ok) {
      if (!ok) return;
      api.deleteProject(p.id).then(function () {
        closeDrawer(pDrawer);
        toast('Projeto excluído');
        projects = others;
        projects.forEach(function (x, k) { x.order = k; });
        return api.setOrder(projects);
      }).then(loadProjects).catch(function () { toast('Não foi possível excluir.', true); });
    });
  });

  // =================================================================
  // Modo demonstração (dados de exemplo em memória, nunca vão para o banco)
  // =================================================================
  function demoApi() {
    var now = Date.now();
    var H = 3600000, D = 24 * H;
    var ago = function (ms) { return new Date(now - ms); };
    var ahead = function (ms) { return new Date(now + ms); };
    var today = function (h) { var d = new Date(); d.setHours(h, 0, 0, 0); return d; };
    var CONSENT = 'Concordo que a Cron Web Studio use estes dados para entrar em contato sobre o meu projeto, conforme a Política de Privacidade e a LGPD.';
    var DEL = { __del: true };
    var site = function (o) {
      return Object.assign({ origin: 'site', email: '', company: '', need: '', message: '', source: 'hero-primary', sourceLabel: 'Quero meu site rodando', project: '', notes: '', consent: true, consentText: CONSENT, utm: {}, page: 'https://cronwebstudio.com.br/', referrer: '' }, o, { consentAt: o.createdAt });
    };
    var mem = {
      leads: [
        site({ id: 'l1', name: 'Mariana Duarte', whatsapp: '14998123456', email: 'mariana@studioduarte.com.br', company: 'Studio Duarte', need: 'institucional', message: 'Quero um site novo pro estúdio, hoje dependo de agência pra trocar qualquer foto.', status: 'novo', createdAt: ago(0.4 * H), stageAt: ago(0.4 * H), utm: { source: 'instagram', medium: 'bio' }, referrer: 'https://l.instagram.com/' }),
        site({ id: 'l2', name: 'Ricardo Albuquerque', whatsapp: '11987654321', company: 'Albuquerque Peças', need: 'sistema', message: 'Vi o projeto da Meccal e quero algo parecido.', source: 'case-meccal', sourceLabel: 'Quero um assim', project: 'Meccal', status: 'em_conversa', createdAt: ago(5 * D), stageAt: ago(3 * D), channel: 'whatsapp', nextStep: { text: 'Mandar exemplos de catálogo', dueAt: ago(1 * D) } }),
        { id: 'l3', origin: 'cronus', createdBy: 'cronus', batchId: 'r1', name: 'Sérgio Tavares', role: 'Sócio-diretor', company: 'Tavares Móveis Planejados', niche: 'industria-moveis', whatsapp: '43999887766', instagram: 'tavaresmoveis', currentSite: '', siteStatus: 'sem_site', siteScore: 0, siteReason: 'Só tem Instagram e um link de catálogo em PDF.', googleRating: 4.8, googleReviews: 212, channel: 'whatsapp', fitReason: 'Fábrica com mais de 15 anos, catálogo grande e só PDF no WhatsApp.', status: 'mensagem_pronta', createdAt: ago(1 * D), stageAt: ago(1 * D), draft: { channel: 'whatsapp', text: 'Oi, Sérgio, tudo bem? Aqui é o Pedro, da Cron. Vi o trabalho da Tavares no Instagram e reparei que o catálogo vai por PDF. A gente monta catálogos online que a própria equipe atualiza. Posso te mostrar um exemplo?', approved: false }, sources: { whatsapp: 'google_maps', instagram: 'busca' }, googleMapsUrl: 'https://maps.google.com/?cid=1', notes: '' },
        { id: 'l4', origin: 'cronus', createdBy: 'cronus', batchId: 'r1', name: '', company: 'Vidraçaria Horizonte', niche: 'construcao-vidracaria', whatsapp: '14996660011', instagram: 'horizontevidros', currentSite: 'https://horizontevidros.com.br', siteStatus: 'site_fraco', siteScore: 3, siteReason: 'Lento no celular, sem formulário e fotos de 2016.', googleRating: 4.6, googleReviews: 98, channel: 'instagram', fitReason: 'Bem avaliada, portfólio de obras e site parado.', status: 'mensagem_pronta', createdAt: ago(1 * D), stageAt: ago(1 * D), draft: { channel: 'instagram', text: 'Oi, pessoal da Horizonte! Aqui é o Pedro, da Cron. As obras de vocês no Instagram são ótimas, mas o site não mostra isso. Posso mandar uma ideia de como ficaria?', approved: true, approvedAt: ago(2 * H) }, notes: '' },
        { id: 'l5', origin: 'cronus', createdBy: 'cronus', name: 'Ana Ribeiro', company: 'Clínica Sorriso Pleno', niche: 'saude-odontologia', whatsapp: '16991234567', instagram: 'sorrisopleno', siteStatus: 'site_fraco', siteScore: 4, channel: 'whatsapp', status: 'abordado', createdAt: ago(4 * D), stageAt: ago(2 * D), draft: { channel: 'whatsapp', text: 'Oi, Ana! Aqui é o Pedro, da Cron...', approved: true, approvedAt: ago(2 * D), sentAt: ago(2 * D) }, nextStep: { text: 'Follow-up se não responder', dueAt: today(17) }, notes: '' },
        { id: 'l6', origin: 'indicacao', createdBy: 'admin', name: 'Carlos Menezes', role: 'Gerente comercial', company: 'Menezes Distribuidora', niche: 'distribuidor-hospitalar', whatsapp: '5514997776655', phone: '1432345678', email: 'carlos@menezesdist.com.br', channel: 'whatsapp', status: 'respondeu', createdAt: ago(6 * D), stageAt: ago(1 * D), fitReason: 'Indicação da MedControl.', nextStep: { text: 'Ligar para entender o catálogo', dueAt: ahead(3 * H) }, notes: '' },
        site({ id: 'l7', name: 'Fernanda Lopes', whatsapp: '14996541230', email: 'fernanda@clinicavita.com', company: 'Clínica Vita', need: 'sistema', message: 'Precisamos de um painel pra equipe atualizar convênios e médicos.', source: 'plano-sistema', sourceLabel: 'Quero o plano Sistema', status: 'reuniao', createdAt: ago(9 * D), stageAt: ago(2 * D), meetingAt: ahead(1 * D + 2 * H), utm: { source: 'google', medium: 'organic' }, referrer: 'https://www.google.com/' }),
        site({ id: 'l8', name: 'João Pedro Martins', whatsapp: '1432231122', status: 'proposta', source: 'final-whatsapp', sourceLabel: 'Quero conversar', createdAt: ago(12 * D), stageAt: ago(5 * D), notes: 'Proposta enviada, plano institucional.', nextStep: { text: 'Cobrar retorno da proposta', dueAt: ago(2 * D) } }),
        site({ id: 'l9', name: 'Camila Rocha', whatsapp: '14991112233', email: 'camila@rochaarq.com.br', company: 'Rocha Arquitetura', need: 'institucional', status: 'fechado', createdAt: ago(30 * D), stageAt: ago(20 * D), notes: 'Fechou institucional.' }),
        site({ id: 'l10', name: 'Paulo Nogueira', whatsapp: '11955554444', company: 'PN Transportes', need: 'sistema', message: 'Orçamento pra sistema de rastreio.', source: 'final-whatsapp', status: 'perdido', lostReason: 'Fora do escopo (rastreamento de frota).', createdAt: ago(40 * D), stageAt: ago(35 * D) }),
        site({ id: 'l17', name: 'Helena Dias', whatsapp: '14990001122', email: 'helena@diasclinica.com.br', company: 'Clínica Dias', need: 'sistema', status: 'fechado', createdAt: ago(50 * D), stageAt: ago(40 * D), notes: 'Fechou site com sistema.' }),
        site({ id: 'l18', name: 'Marcos Sol', whatsapp: '14993334455', email: 'contato@exemplo-padariasol.com', company: 'Padaria Sol', need: 'institucional', status: 'fechado', createdAt: ago(100 * D), stageAt: ago(90 * D), notes: 'Lead de exemplo, projeto já finalizado.' }),
        site({ id: 'l11', name: 'Beatriz Couto', whatsapp: '21988887777', company: 'Couto Advocacia', need: 'institucional', status: 'contato', createdAt: ago(15 * D), stageAt: ago(14 * D), notes: 'Lead antigo, ainda com a etapa "contato".' }),
        { id: 'l12', origin: 'manual', createdBy: 'admin', name: 'Rogério Lima', company: 'Lima Usinagem', niche: 'industria-usinagem', phone: '1433334444', whatsapp: '', email: 'compras@limausinagem.com.br', channel: 'email', status: 'novo', createdAt: ago(3 * H), stageAt: ago(3 * H), notes: '' }
      ],
      inter: {
        l2: [{ id: 'i1', type: 'mudanca_etapa', from: 'novo', to: 'em_conversa', text: '', channel: '', createdAt: ago(3 * D), createdBy: 'admin' },
             { id: 'i2', type: 'nota', text: 'Quer catálogo de peças com busca por código.', channel: '', from: '', to: '', createdAt: ago(3 * D - H), createdBy: 'admin' }],
        l5: [{ id: 'i3', type: 'mensagem_enviada', text: 'Oi, Ana! Aqui é o Pedro, da Cron...', channel: 'whatsapp', from: '', to: '', createdAt: ago(2 * D), createdBy: 'admin' }],
        l6: [{ id: 'i4', type: 'resposta', text: 'Respondeu que quer conversar na semana que vem.', channel: 'whatsapp', from: '', to: '', createdAt: ago(1 * D), createdBy: 'admin' }]
      },
      projects: [
        { id: 'p1', client: 'Meccal', segment: 'Indústria', title: 'Catálogo industrial que o próprio time atualiza.', description: 'Produtos, categorias e fichas técnicas gerenciados por um painel simples. A equipe publica sozinha, sem abrir chamado.', quote: { text: '', author: '' }, tags: ['Catálogo', 'Painel administrativo', 'SEO'], ctaLabel: 'Quero um assim', siteUrl: 'https://meccal.com.br', siteLabel: 'Ver site no ar', image: '', imageAlt: '', published: true, order: 0 },
        { id: 'p2', client: 'Plane Aviation', segment: 'Aviação executiva', title: 'Frota e serviços sempre atualizados.', description: 'Site institucional com painel para aeronaves, serviços e galeria.', quote: { text: 'Hoje a gente atualiza tudo sozinho.', author: 'Plane Aviation' }, tags: ['Institucional', 'Painel'], ctaLabel: '', siteUrl: '', siteLabel: '', image: '', imageAlt: '', published: true, order: 1 }
      ]
    };
    mem.rodadas = [
      { id: 'r1', niche: 'industria-moveis', nicheLabel: 'Indústria de móveis', region: 'Interior de SP', criteria: { minRating: 4.3, minReviews: 30, siteStatusAccepted: ['sem_site', 'site_fraco'], requireContact: true }, funnel: { encontradas: 48, notaMinima: 31, avaliacoes: 22, siteSemOuFraco: 14, comContato: 9, qualificadas: 6 }, status: 'em_andamento', notes: 'Primeira rodada de teste.', createdBy: 'cronus', createdAt: ago(1 * D), updatedAt: ago(2 * H) },
      { id: 'r2', niche: 'saude-odontologia', nicheLabel: 'Clínicas odontológicas', region: 'Norte do PR', criteria: { minRating: 4.5, minReviews: 50, siteStatusAccepted: ['site_fraco'], requireContact: true }, funnel: { encontradas: 30, notaMinima: 20, avaliacoes: 12, siteSemOuFraco: 6, comContato: 5, qualificadas: 3 }, status: 'concluida', notes: '', createdBy: 'cronus', createdAt: ago(6 * D), updatedAt: ago(4 * D) }
    ];
    var pend = function (o) {
      return Object.assign({ origin: 'cronus', createdBy: 'cronus', batchId: 'r1', prospectState: 'pendente', status: 'novo', niche: 'industria-moveis', notes: '', createdAt: ago(20 * H), stageAt: ago(20 * H) }, o);
    };
    mem.leads.push(
      pend({ id: 'l13', name: 'Marcos Bellini', role: 'Proprietário', company: 'Bellini Estofados', whatsapp: '43998765432', instagram: 'bellini.estofados', currentSite: 'https://bellini.com.br', siteStatus: 'site_fraco', siteScore: 2, siteReason: 'Site de 2014, não abre bem no celular e sem catálogo.', googleRating: 4.7, googleReviews: 156, channel: 'whatsapp', fitReason: 'Fábrica com 20 anos, linha grande de estofados e site parado.', drafts: { whatsapp: 'Oi, Marcos, tudo bem? Aqui é o Pedro, da Cron. Vi a linha de estofados da Bellini e reparei que o site não mostra os modelos. A gente cria catálogos online que a própria equipe atualiza. Posso te mandar um exemplo?', instagram: 'Oi, pessoal da Bellini! Aqui é o Pedro, da Cron. Os estofados de vocês merecem um catálogo à altura. Posso mandar uma ideia?' }, sources: { whatsapp: 'google_maps', instagram: 'busca', currentSite: 'busca' } }),
      pend({ id: 'l14', company: 'Arte em Madeira Planejados', whatsapp: '14991230987', email: 'contato@arteemmadeira.com.br', siteStatus: 'sem_site', siteScore: 0, siteReason: 'Sem site, só perfil no Google.', googleRating: 4.9, googleReviews: 88, channel: 'whatsapp', fitReason: 'Avaliação alta e sem site próprio.', drafts: { whatsapp: 'Oi! Aqui é o Pedro, da Cron. Vi as avaliações da Arte em Madeira no Google, muito boas. Hoje quem procura vocês não encontra um site. Posso mostrar como ficaria um?', email: 'Olá, equipe da Arte em Madeira. Sou o Pedro, da Cron Web Studio...' } }),
      pend({ id: 'l15', company: 'Moveis Sartori', instagram: 'moveissartori', siteStatus: 'site_fraco', siteScore: 4, siteReason: 'Página única sem formulário.', googleRating: 4.4, googleReviews: 41, channel: 'instagram', fitReason: 'Boa nota, portfólio no Instagram, site fraco.', drafts: { instagram: 'Oi, pessoal da Sartori! Aqui é o Pedro, da Cron. O portfólio de vocês no Instagram é ótimo. Posso mandar uma ideia de site que mostre isso?' } }),
      pend({ id: 'l16', company: 'Lar Design Móveis', whatsapp: '43997651234', siteStatus: 'ok', siteScore: 7, googleRating: 4.3, googleReviews: 33, channel: 'whatsapp', fitReason: '' }),
      pend({ id: 'l17', company: 'Casa Nobre Móveis', siteStatus: 'sem_site', googleRating: 4.5, googleReviews: 60, prospectState: 'descartado', discardReason: 'Sem nenhum contato encontrado.' }),
      // Template industria (prévias de exemplo em modelo/demo-data.js)
      pend({ id: 'l18', company: 'Massa Forte Equipamentos', niche: 'industria-maquinas', whatsapp: '43998001122', siteStatus: 'sem_site', siteScore: 0, siteReason: 'Catálogo só em PDF.', googleRating: 4.7, googleReviews: 64, channel: 'whatsapp', fitReason: 'Linha grande de máquinas e nenhum catálogo online.' }),
      pend({ id: 'l19', company: 'Prensa Ágil Equipamentos', niche: 'industria-maquinas', instagram: 'prensaagil', siteStatus: 'sem_site', siteScore: 0, googleRating: 4.5, googleReviews: 35, channel: 'instagram', fitReason: 'Produto técnico sem página própria.' }),
      pend({ id: 'l20', company: 'Agro Leve Implementos', niche: 'industria-implementos', whatsapp: '14997003344', siteStatus: 'site_fraco', siteScore: 3, siteReason: 'Página antiga sem formulário.', googleRating: 4.6, googleReviews: 52, channel: 'whatsapp', fitReason: 'Uma linha principal e clientes que pedem orçamento.' })
    );
    mem.leads.forEach(function (l) { if (l.id === 'l3' || l.id === 'l4') l.prospectState = 'aprovado'; });

    // ---------- CronOS (fase 5): funil por lead e meta do mês, com dados de exemplo ----------
    // Datas relativas ao "hoje" do CronOS (?demo&hoje=AAAA-MM-DD simula outro dia).
    var T0 = nowDate();
    var monthKey = function (d) { return d.getFullYear() + '-' + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1); };
    var at = function (y, m, d, h) { return new Date(y, m, d, h || 10, 0, 0); };
    // dias úteis (seg a sex) já passados no mês de T0, até hoje
    var bizDays = [];
    for (var dd = 1; dd <= T0.getDate(); dd++) { var wd = at(T0.getFullYear(), T0.getMonth(), dd).getDay(); if (wd > 0 && wd < 6) bizDays.push(dd); }
    if (!bizDays.length) bizDays = [1];
    var dayN = function (i) { return at(T0.getFullYear(), T0.getMonth(), bizDays[Math.min(bizDays.length - 1, i)], 9 + (i % 8)); };
    var fa = function (l, map) { l.funnelAt = map; return l; };
    // os leads antigos do demo ganham o funil coerente com a etapa
    var setFunnel = function (id, map) { var l = mem.leads.find(function (x) { return x.id === id; }); if (l) l.funnelAt = map; };
    setFunnel('l5', { abordado: ago(2 * D) });
    setFunnel('l6', { abordado: ago(5 * D), respondeu: ago(1 * D) });
    setFunnel('l7', { respondeu: ago(4 * D), reuniao: ago(2 * D) });          // do site: sem abordado
    setFunnel('l8', { respondeu: ago(9 * D), reuniao: ago(7 * D), proposta: ago(5 * D) });
    setFunnel('l10', { perdido: ago(35 * D) });
    // venda do site no mês, sem abordado e sem valor (conta em Vendas, não no funil)
    var l9 = mem.leads.find(function (x) { return x.id === 'l9'; });
    if (l9) { l9.stageAt = dayN(Math.floor(bizDays.length / 2)); l9.funnelAt = { respondeu: dayN(0), reuniao: dayN(0), proposta: dayN(0), fechado: l9.stageAt }; }
    // prospecção do mês: abordagens nos dias úteis já passados, respostas, reuniões, propostas e 1 venda
    var chans = ['whatsapp', 'whatsapp', 'instagram', 'linkedin', 'email', 'whatsapp', 'linkedin'];
    // cerca de 5 abordagens por dia útil já passado; ~18% respondem; algumas reuniões e propostas
    var nMonth = Math.max(5, bizDays.length * 5);
    for (var gi = 0; gi < nMonth; gi++) {
      var t = dayN(Math.floor(gi / 5));
      var st = 'abordado', f = { abordado: t };
      var later = function (n) { return new Date(Math.min(T0.getTime(), t.getTime() + n * D)); };
      if (gi % 6 === 1 || gi % 11 === 3) { st = 'respondeu'; f.respondeu = later(1); }
      if (gi % 18 === 1 || gi === 3) { st = 'reuniao'; f.respondeu = later(1); f.reuniao = later(2); }
      if (gi === 1 || gi === 19) { st = 'proposta'; f.proposta = later(3); }
      if (gi === 1) { st = 'fechado'; f.fechado = later(4); }
      var n = (gi < 9 ? '00' : (gi < 99 ? '0' : '')) + (gi + 1);
      mem.leads.push(fa({ id: 'm' + n, origin: 'cronus', createdBy: 'cronus', batchId: 'r1', prospectState: 'aprovado',
        company: 'Empresa de exemplo ' + n, niche: gi % 3 ? 'industria-maquinas' : 'industria-moveis', channel: chans[gi % chans.length],
        status: st, createdAt: new Date(t.getTime() - D), stageAt: f.fechado || f.proposta || f.reuniao || f.respondeu || t,
        draft: { channel: chans[gi % chans.length], text: 'Mensagem de exemplo.', approved: true, approvedAt: t, sentAt: t },
        valor: gi === 1 ? 4500 : undefined, notes: '' }, f));
    }
    mem.leads.forEach(function (l) { if (l.valor === undefined) delete l.valor; });
    // histórico de 90 dias (meses anteriores): abaixo do mínimo padrão, para mostrar as taxas iniciais
    for (var hi = 0; hi < 40; hi++) {
      var th = new Date(T0.getFullYear(), T0.getMonth(), 1 - 3 - hi, 11), fh = { abordado: th }, sh = 'abordado';
      if (hi % 5 === 0) { sh = 'respondeu'; fh.respondeu = new Date(th.getTime() + D); }
      if (hi % 10 === 0) { sh = 'reuniao'; fh.reuniao = new Date(th.getTime() + 2 * D); }
      if (hi === 0) { sh = 'fechado'; fh.proposta = new Date(th.getTime() + 3 * D); fh.fechado = new Date(th.getTime() + 5 * D); }
      var hn = (hi < 9 ? '0' : '') + (hi + 1);
      mem.leads.push(fa({ id: 'h' + hn, origin: 'cronus', createdBy: 'cronus', batchId: 'r2', prospectState: 'aprovado',
        company: 'Exemplo anterior ' + hn, niche: 'saude-odontologia', channel: chans[(hi + 2) % chans.length], status: sh,
        createdAt: new Date(th.getTime() - D), stageAt: th, notes: '' }, fh));
    }
    // ---------- Fase 6: frentes (Prospecção, fila, Atendimento, Pedro) ----------
    var qual = function (o) {
      return Object.assign({ origin: 'prospeccao', createdBy: 'admin', batchId: 'r1', niche: 'industria-maquinas', city: 'Bauru', state: 'SP',
        channel: 'whatsapp', siteStatus: 'site_fraco', currentSite: 'https://exemplo-industria.com.br', notes: '', status: 'novo',
        fitReason: 'Fabricante com 20 anos, catálogo em PDF e site sem as linhas atuais.' }, o);
    };
    var frenteLeads = [
      qual({ id: 'p1', company: 'Metalúrgica Sertãozinho', name: 'Rogério', whatsapp: '16998110001', owner: 'prospeccao', createdAt: ago(1 * D), stageAt: ago(1 * D) }),
      qual({ id: 'p2', company: 'Usinagem Rio Preto', whatsapp: '17998110002', owner: 'prospeccao', city: '', fitReason: 'Bom', createdAt: ago(0.5 * D), stageAt: ago(0.5 * D) })
    ];
    [['Fermaq', 6], ['Tornearia Marília', 5], ['Plásticos Jaú', 4], ['Caldeiraria Lins', 3], ['Moldes Ourinhos', 2], ['Esquadrias Botucatu', 1], ['Eletro Assis', 0.2]].forEach(function (x, i) {
      frenteLeads.push(qual({ id: 'f' + (i + 1), company: x[0] + (i === 0 ? ' Ltda' : ''), name: i % 2 ? '' : 'Contato ' + (i + 1), whatsapp: '1499811' + (1000 + i),
        instagram: i === 0 ? 'fermaq.ind' : '', owner: 'prospeccao', createdAt: ago((x[1] + 1) * D), stageAt: ago((x[1] + 1) * D),
        funnelAt: { pronto: ago(x[1] * D) } }));
    });
    frenteLeads.push(qual({ id: 'a1', company: 'Prensas Bauru', name: 'Celso', whatsapp: '14998112001', owner: 'atendimento', status: 'mensagem_pronta',
      createdAt: ago(9 * D), stageAt: ago(1 * D), funnelAt: { pronto: ago(4 * D), assumido: ago(2 * D) },
      draft: { channel: 'whatsapp', text: 'Oi, Celso! Vi o catálogo da Prensas Bauru e montei uma prévia de site para vocês.' } }));
    frenteLeads.push(qual({ id: 'a2', company: 'Forjas Agudos', whatsapp: '14998112002', owner: 'atendimento', status: 'abordado',
      createdAt: ago(10 * D), stageAt: ago(1 * D), funnelAt: { pronto: ago(5 * D), assumido: ago(3 * D), abordado: ago(1 * D) } }));
    frenteLeads.push(qual({ id: 'a3', company: 'Tratores Lençóis', whatsapp: '14998112003', owner: 'atendimento', status: 'em_conversa',
      createdAt: ago(12 * D), stageAt: ago(2 * D), funnelAt: { pronto: ago(8 * D), assumido: ago(7 * D), abordado: ago(6 * D), respondeu: ago(2 * D) } }));
    // convenção provisória dos bots (notas) e responsável vazio, para o "Organizar frentes"
    frenteLeads.push(qual({ id: 'n1', origin: 'manual', company: 'Estamparia Garça', whatsapp: '14998113001', owner: 'prospeccao',
      createdAt: ago(3 * D), stageAt: ago(3 * D), notes: '[Prospecção] 28/11/2026 14:30 pronto para atendimento' }));
    frenteLeads.push(qual({ id: 'n2', origin: 'manual', company: 'Válvulas Pederneiras', whatsapp: '14998113002', owner: 'prospeccao',
      createdAt: ago(4 * D), stageAt: ago(4 * D), notes: '[Prospecção] 27/11/2026 10:00 pronto para atendimento\n[Atendimento] 29/11/2026 09:10 assumido' }));
    frenteLeads.push(qual({ id: 'n3', company: 'Cutelaria Avaré', whatsapp: '14998113003', createdAt: ago(2 * D), stageAt: ago(2 * D) }));
    // duplicado: lead perdido com WhatsApp (sem 55) e Instagram iguais a um que pode ser cadastrado de novo
    frenteLeads.push({ id: 'd1', origin: 'manual', createdBy: 'admin', company: 'FERMAQ', whatsapp: '5514998111000', instagram: '@fermaq.ind', status: 'perdido', owner: 'pedro',
      lostReason: 'Sem retorno', createdAt: ago(40 * D), stageAt: ago(30 * D), notes: '' });
    // responsável antigo fora da lista
    frenteLeads.push({ id: 'o1', origin: 'indicacao', createdBy: 'admin', company: 'Gráfica Bariri', name: 'Joana', whatsapp: '14998114001', status: 'em_conversa', owner: 'joana',
      createdAt: ago(15 * D), stageAt: ago(5 * D), notes: '' });
    // Só e-mail: um antigo ainda com o Pedro (para Assumir) e um novo já com o Atendimento
    frenteLeads.push({ id: 'se1', origin: 'prospeccao', createdBy: 'admin', company: 'Cerâmica Marília', city: 'Marília', state: 'SP',
      niche: 'industria-ceramica', email: 'contato@ceramicamarilia.example', companyEmail: 'vendas@ceramicamarilia.example',
      channel: 'email', siteStatus: 'site_fraco', currentSite: 'https://ceramicamarilia.example',
      fitReason: 'Fábrica regional com catálogo em PDF e nenhum formulário de orçamento no site.',
      qualification: 'desqualificado', disqualifyReason: 'so_email', owner: 'pedro', status: 'novo',
      createdAt: ago(8 * D), stageAt: ago(8 * D), notes: '',
      nextStep: { text: 'Primeiro e-mail', dueAt: ago(1 * D) } });
    frenteLeads.push({ id: 'se2', origin: 'prospeccao', createdBy: 'admin', company: 'Tintas Bauru', city: 'Bauru', state: 'SP',
      niche: 'industria-tintas', email: 'comercial@tintasbauru.example',
      channel: 'email', siteStatus: 'sem_site',
      fitReason: 'Indústria local sem site próprio; o único contato publicado é o e-mail comercial.',
      qualification: 'desqualificado', disqualifyReason: 'so_email', owner: 'atendimento', status: 'novo',
      createdAt: ago(2 * D), stageAt: ago(2 * D), notes: '' });
    frenteLeads.forEach(function (l) { mem.leads.push(l); });

    // lead antigo que o banco recusa (só para mostrar a lista de recusados na migração)
    mem.leads.push({ id: 'old1', origin: 'manual', createdBy: 'admin', company: 'Lead antigo com campo fora do padrão', status: 'reuniao',
      createdAt: ago(80 * D), stageAt: ago(70 * D), notes: '', demoRecusa: true });
    mem.metas = {};
    mem.metas[monthKey(T0)] = { vendas: 3, updatedAt: ago(5 * D), updatedBy: 'demoAdminUid000000000001' };
    mem.cronos = null;
    // Sites modelo de exemplo (os mesmos de modelo/demo-data.js, para abrir em modelo/?demo=<id>)
    var DM = window.CRON_MODELO_DEMO;
    mem.pindex = {}; // leadId -> [{ id, niche, formatReason, createdAt }] (índice privado)
    mem.previews = DM ? DM.list().map(function (p) {
      var d = p.demo || {};
      delete p.demo;
      (mem.pindex[d.leadId] = mem.pindex[d.leadId] || []).push({ id: p.id, niche: d.niche || '', formatReason: d.formatReason || '', createdAt: ago(3 * H) });
      p._lead = d.leadId;
      p._formatReason = d.formatReason || '';
      return Object.assign({ createdAt: ago(3 * H), updatedAt: ago(3 * H), createdBy: 'admin' }, p);
    }) : [];
    mem.owner = 'demoAdminUid000000000001';
    mem.bots = [{ id: 'demoBotUid00000000000001', name: 'CronUS (exemplo)', email: 'cronus@cronwebstudio.com.br', role: 'bot', createdAt: ago(2 * D) }];
    mem.kits = {};
    mem.docs = {
      l9: [{ id: 'd9a', name: 'Orcamento-Rocha.pdf', tipo: 'orcamento', mime: 'application/pdf', size: 1200, chunks: 1, attachedBy: 'Pedro', createdAt: ago(22 * D), createdBy: 'admin', uid: 'demoAdminUid000000000001', b64: 'JVBERi0xLjQK' },
           { id: 'd9b', name: 'Contrato-Rocha.pdf', tipo: 'contrato', mime: 'application/pdf', size: 1400, chunks: 1, attachedBy: 'Pedro', createdAt: ago(21 * D), createdBy: 'admin', uid: 'demoAdminUid000000000001', b64: 'JVBERi0xLjQK' }]
    };
    mem.projetos = [
      { id: 'pj1', leadId: 'l17', clientName: 'Clínica Dias', name: 'Site Clínica Dias', type: 'sistema', stage: 'teste', startedAt: ago(40 * D), dueAt: ago(5 * D), launchedAt: ago(25 * D), siteUrl: 'https://example.com', filesUrl: '', stageAt: ago(25 * D), createdAt: ago(40 * D), createdBy: 'demoAdminUid000000000001', updatedAt: ago(25 * D), updatedBy: 'demoAdminUid000000000001' }
    ];
    var tDemo = function (id, title, stage, done) {
      return { id: id, title: title, description: '', notes: '', dueAt: null, done: !!done, stage: stage, archived: false, createdAt: ago(40 * D), createdBy: 'demoAdminUid000000000001', updatedAt: ago(25 * D), updatedBy: 'demoAdminUid000000000001' };
    };
    mem.ptarefas = { pj1: [
      tDemo('t1', 'Confirmar contrato assinado', 'aguardando', true),
      tDemo('t2', 'Confirmar pagamento inicial', 'aguardando', true),
      tDemo('t3', 'Pedir o brandkit ao cliente', 'brandkit', true),
      tDemo('t4', 'Receber o brandkit', 'brandkit', true),
      tDemo('t5', 'Receber o briefing', 'brandkit', true),
      tDemo('t6', 'Montar o wireframe a partir do briefing', 'wireframe', true),
      tDemo('t7', 'Enviar o wireframe ao cliente', 'aprovacao_wireframe', true),
      tDemo('t8', 'Registrar a aprovação de estrutura, navegação, páginas e textos', 'aprovacao_wireframe', true),
      tDemo('t9', 'Aplicar a identidade visual no layout', 'layout', true),
      tDemo('t10', 'Aplicar as imagens enviadas no layout', 'layout', true),
      tDemo('t11', 'Enviar o layout para aprovação', 'aprovacao_layout', true),
      tDemo('t12', 'Inserir as imagens que faltaram', 'aprovacao_layout', true),
      tDemo('t13', 'Fazer os ajustes finais', 'aprovacao_layout', true),
      tDemo('t14', 'Construir o sistema conforme o escopo', 'sistema', true),
      tDemo('t15', 'Fazer a reunião de demo do admin', 'demo_admin', true),
      tDemo('t16', 'Configurar o domínio', 'teste', true),
      tDemo('t17', 'Lançar a v1', 'teste', true),
      tDemo('t18', 'Acompanhar o período de teste de 30 dias', 'teste', false),
      tDemo('t19', 'Marcar o projeto como finalizado', 'finalizado', false)
    ] };
    mem.pnotas = { pj1: [{ id: 'pn1', text: 'Site no ar. Cliente começou o mês de teste.', author: 'Pedro', createdAt: ago(25 * D), createdBy: 'demoAdminUid000000000001' }] };
    mem.phist = { pj1: [
      { id: 'ph1', from: '', to: 'aguardando', author: 'Pedro', createdAt: ago(40 * D), createdBy: 'demoAdminUid000000000001' },
      { id: 'ph2', from: 'demo_admin', to: 'teste', author: 'Pedro', createdAt: ago(25 * D), createdBy: 'demoAdminUid000000000001' }
    ] };
    mem.pextras = { pj1: [] };
    mem.projetos.push(
      { id: 'pj2', leadId: 'l9', clienteId: 'l9', clientName: 'Rocha Arquitetura (exemplo)', name: 'Site Rocha Arquitetura (exemplo)', type: 'institucional', stage: 'layout', startedAt: ago(18 * D), dueAt: ahead(12 * D), dueDays: 30, launchedAt: null, siteUrl: '', filesUrl: '', stageAt: ago(3 * D), createdAt: ago(18 * D), createdBy: 'demoAdminUid000000000001', updatedAt: ago(3 * D), updatedBy: 'demoAdminUid000000000001' },
      { id: 'pj3', leadId: 'l18', clienteId: 'l18', clientName: 'Padaria Sol (exemplo)', name: 'Site Padaria Sol (exemplo)', type: 'institucional', stage: 'finalizado', startedAt: ago(90 * D), dueAt: ago(50 * D), dueDays: 40, launchedAt: ago(55 * D), siteUrl: 'https://example.com', filesUrl: '', stageAt: ago(20 * D), createdAt: ago(90 * D), createdBy: 'demoAdminUid000000000001', updatedAt: ago(20 * D), updatedBy: 'demoAdminUid000000000001' }
    );
    mem.projetos[0].clienteId = 'l17';
    mem.projetos[0].dueDays = 45;
    mem.projetos[0].clientName = 'Clínica Dias (exemplo)';
    mem.projetos[0].name = 'Site Clínica Dias (exemplo)';
    mem.ptarefas.pj2 = [
      tDemo('t2a', 'Confirmar contrato assinado', 'aguardando', true),
      tDemo('t2b', 'Pedir o brandkit ao cliente', 'brandkit', true),
      tDemo('t2c', 'Montar o wireframe a partir do briefing', 'wireframe', true),
      tDemo('t2d', 'Aplicar a identidade visual no layout', 'layout', false)
    ];
    mem.ptarefas.pj3 = [
      tDemo('t3a', 'Marcar o projeto como finalizado', 'finalizado', true)
    ];
    mem.clientes = [
      { id: 'l17', leadId: 'l17', name: 'Clínica Dias (exemplo)', logoUrl: '', logoPending: true, contactName: 'Helena Dias', whatsapp: '14990001122', email: 'helena@diasclinica.com.br', siteUrl: 'https://example.com', taxId: '', notes: 'Cliente de exemplo. Logo pendente, placeholder com as iniciais.', leadLeftClosed: false, createdAt: ago(40 * D), createdBy: 'demoAdminUid000000000001', updatedAt: ago(25 * D), updatedBy: 'demoAdminUid000000000001' },
      { id: 'l9', leadId: 'l9', name: 'Rocha Arquitetura (exemplo)', logoUrl: '', logoPending: true, contactName: 'Camila Rocha', whatsapp: '14991112233', email: 'camila@rochaarq.com.br', siteUrl: '', taxId: '12345678000199', notes: 'Cliente de exemplo, sem site. Placeholder com as iniciais.', leadLeftClosed: false, createdAt: ago(20 * D), createdBy: 'demoAdminUid000000000001', updatedAt: ago(3 * D), updatedBy: 'demoAdminUid000000000001' },
      { id: 'l18', leadId: 'l18', name: 'Padaria Sol (exemplo)', logoUrl: '', logoPending: true, contactName: 'Marcos Sol', whatsapp: '14993334455', email: 'contato@exemplo-padariasol.com', siteUrl: 'https://example.com', taxId: '39053344705', notes: 'Cliente de exemplo com projeto finalizado.', leadLeftClosed: false, createdAt: ago(90 * D), createdBy: 'demoAdminUid000000000001', updatedAt: ago(20 * D), updatedBy: 'demoAdminUid000000000001' }
    ];
    mem.badges = {
      l17: [
        { id: 'b1', name: 'GitHub', color: '#1a1a1a', url: 'https://github.com/exemplo/clinica-dias', icon: 'github', imageUrl: '', order: 0, createdAt: ago(30 * D), createdBy: 'demoAdminUid000000000001', updatedAt: ago(30 * D), updatedBy: 'demoAdminUid000000000001' },
        { id: 'b2', name: 'Firebase', color: '#b45309', url: 'https://console.firebase.google.com/', icon: 'firebase', imageUrl: '', order: 1, createdAt: ago(30 * D), createdBy: 'demoAdminUid000000000001', updatedAt: ago(30 * D), updatedBy: 'demoAdminUid000000000001' },
        { id: 'b3', name: 'Hostinger', color: '#7c3aed', url: 'https://hpanel.hostinger.com/', icon: 'hostinger', imageUrl: '', order: 2, createdAt: ago(28 * D), createdBy: 'demoAdminUid000000000001', updatedAt: ago(28 * D), updatedBy: 'demoAdminUid000000000001' },
        { id: 'b4', name: 'Cloudflare', color: '#b45309', url: 'https://dash.cloudflare.com/', icon: 'cloudflare', imageUrl: '', order: 3, createdAt: ago(20 * D), createdBy: 'demoAdminUid000000000001', updatedAt: ago(20 * D), updatedBy: 'demoAdminUid000000000001' }
      ],
      l9: [
        { id: 'b5', name: 'Figma', color: '#7c3aed', url: 'https://www.figma.com/', icon: 'figma', imageUrl: '', order: 0, createdAt: ago(10 * D), createdBy: 'demoAdminUid000000000001', updatedAt: ago(10 * D), updatedBy: 'demoAdminUid000000000001' }
      ]
    };
    mem.inter.l17 = [
      { id: 'i17a', type: 'projeto', text: 'Projeto criado: Site Clínica Dias. Etapa: Aguardando início.', channel: '', from: '', to: 'aguardando', createdAt: ago(40 * D), createdBy: 'admin' },
      { id: 'i17b', type: 'projeto', text: 'Período de teste iniciado.', channel: '', from: 'demo_admin', to: 'teste', createdAt: ago(25 * D), createdBy: 'admin' }
    ];
    var setQ = function (id, o) { var l = mem.leads.find(function (x) { return x.id === id; }); if (l) Object.assign(l, o); };
    var byLead = function (leadId) { return mem.previews.find(function (p) { return (p._lead || p.leadIdDemo) === leadId; }); };
    mem.previews.forEach(function (p) {
      var leadId = p._lead, fr = p._formatReason;
      delete p._lead; delete p._formatReason;
      p.leadIdDemo = leadId;
      setQ(leadId, {
        qualification: 'qualificado', format: p.format, formatReason: fr, previewId: p.id,
        brand: { primaryColor: p.primaryColor || '', secondaryColor: p.secondaryColor || '', tagline: p.tagline || '', mainService: p.mainService || '', services: (p.services || []).slice() }
      });
      mem.kits[leadId] = { logo: p.logo || '', products: (p.products || []).slice(), categories: (p.categories || []).slice() };
    });
    var byLeadIdx = function (leadId) { return (mem.pindex[leadId] || []).map(function (x) { return x.id; }); };
    var publicCopy = function (p) { var o = clone(p); delete o.leadIdDemo; return o; };
    if (byLead('l4')) { var l4 = mem.leads.find(function (x) { return x.id === 'l4'; }); l4.draft.previewId = byLead('l4').id; l4.draft.text += ' {link}'; }
    setQ('l15', { qualification: 'desqualificado', disqualifyReason: 'Já tem site novo, feito este ano.' });
    setQ('l16', { qualification: '', format: '' });
    // Prévias do modo demo também ficam no navegador, para a página modelo/?demo= encontrar
    var saveLocal = function (p) {
      try { localStorage.setItem('cron_demo_preview_' + p.id, JSON.stringify(publicCopy(p))); } catch (e) {}
    };
    mem.previews.forEach(saveLocal);
    mem.admins = [
      { id: 'demoAdminUid000000000001', name: 'Pedro Spadotto', email: 'pedro@cronwebstudio.com.br', role: 'admin', createdAt: ago(60 * D) },
      { id: 'demoAdminUid000000000002', name: '', email: '', createdAt: ago(30 * D) },
      { id: 'demoBotProspeccao0000001', name: 'Cron Prospecção', email: 'prospeccao@cronwebstudio.com.br', role: 'assistente', frente: 'prospeccao', createdAt: ago(5 * D) },
      { id: 'demoBotAtendimento000001', name: 'Cron Atendimento', email: 'atendimento@cronwebstudio.com.br', role: 'assistente', frente: 'atendimento', createdAt: ago(5 * D) },
      { id: 'demoBotFinanceiro0000001', name: 'Cron Financeiro', email: 'financeiro@cronwebstudio.com.br', role: 'assistente', frente: 'financeiro', createdAt: ago(1 * D) }
    ];
    var listener = null, interListeners = {}, docListeners = {}, rodListener = null, admListener = null, botListener = null;
    var projListener = null, pnotaL = {}, phistL = {}, pextraL = {}, ptarefaL = {};
    var cliListener = null, badgeL = {};
    var metaListeners = [], cronosListener = null;
    function emitRod() { if (rodListener) rodListener(mem.rodadas.slice().sort(function (a, b) { return b.createdAt - a.createdAt; })); }
    function emitAdm() { if (admListener) admListener(mem.admins.slice()); }
    function emit() { if (listener) listener(mem.leads.slice().sort(function (a, b) { return b.createdAt - a.createdAt; })); }
    function emitInter(id) {
      var cb = interListeners[id];
      if (cb) cb((mem.inter[id] || []).slice().sort(function (a, b) { return b.createdAt - a.createdAt; }));
    }
    function emitProj() { if (projListener) projListener(mem.projetos.slice()); }
    function emitPnotas(id) { if (pnotaL[id]) pnotaL[id]((mem.pnotas[id] || []).slice().sort(function (a, b) { return b.createdAt - a.createdAt; })); }
    function emitPhist(id) { if (phistL[id]) phistL[id]((mem.phist[id] || []).slice().sort(function (a, b) { return b.createdAt - a.createdAt; })); }
    function emitPextras(id) { if (pextraL[id]) pextraL[id]((mem.pextras[id] || []).slice().sort(function (a, b) { return b.createdAt - a.createdAt; })); }
    function emitPtarefas(id) { if (ptarefaL[id]) ptarefaL[id]((mem.ptarefas[id] || []).slice()); }
    function emitCli() { if (cliListener) cliListener(mem.clientes.slice()); }
    function emitBadges(id) { if (badgeL[id]) badgeL[id]((mem.badges[id] || []).slice()); }
    function emitDocs(id) {
      var cb = docListeners[id];
      if (cb) cb((mem.docs[id] || []).slice().sort(function (a, b) { return b.createdAt - a.createdAt; }).map(function (d) {
        return { id: d.id, name: d.name, tipo: d.tipo, mime: d.mime, size: d.size, chunks: d.chunks, attachedBy: d.attachedBy, createdAt: d.createdAt, createdBy: d.createdBy, uid: d.uid };
      }));
    }
    function clone(o) { return JSON.parse(JSON.stringify(o)); }
    var wait = function (v) { return new Promise(function (r) { setTimeout(function () { r(v); }, 200); }); };
    // aplica caminhos com ponto ('draft.approved') e o marcador de exclusão
    function apply(obj, data) {
      Object.keys(data).forEach(function (k) {
        var parts = k.split('.'), o = obj;
        for (var i = 0; i < parts.length - 1; i++) { o[parts[i]] = o[parts[i]] || {}; o = o[parts[i]]; }
        var last = parts[parts.length - 1];
        if (data[k] === DEL) delete o[last]; else o[last] = data[k];
      });
    }
    function pushInter(id, list) {
      (list || []).forEach(function (it) {
        mem.inter[id] = mem.inter[id] || [];
        mem.inter[id].push({ id: 'i' + Math.random().toString(36).slice(2), type: it.type, text: it.text || '', channel: it.channel || '', from: it.from || '', to: it.to || '', createdAt: nowDate(), createdBy: 'admin', uid: window.CRON_ADMIN.user.uid });
      });
      emitInter(id);
    }
    return {
      now: function () { return nowDate(); },   // respeita ?hoje= no demo
      del: function () { return DEL; },
      watchLeads: function (cb) { listener = cb; setTimeout(emit, 150); return function () { listener = null; }; },
      updateLead: function (id, data, inters) {
        var l = mem.leads.find(function (x) { return x.id === id; });
        apply(l, data); l.updatedAt = new Date();
        pushInter(id, inters);
        return wait().then(emit);
      },
      createLeads: function (items) {
        var out = { ids: [], failed: [] };
        items.forEach(function (it, i) {
          var id = 'i' + Date.now() + '_' + i;
          var l = { id: id, createdAt: nowDate(), stageAt: nowDate(), createdBy: 'admin' };
          apply(l, it.data);
          mem.leads.push(l);
          pushInter(id, it.inters || []);
          out.ids.push(id);
        });
        return wait(out).then(function (v) { emit(); return v; });
      },
      createLead: function (data, inters) {
        var id = 'l' + Date.now();
        var l = { id: id, createdAt: new Date(), stageAt: new Date(), createdBy: 'admin' };
        apply(l, data);
        mem.leads.push(l);
        pushInter(id, inters);
        return wait(id).then(function (v) { emit(); return v; });
      },
      deleteLead: function (id) {
        mem.leads = mem.leads.filter(function (x) { return x.id !== id; });
        delete mem.inter[id];
        delete mem.kits[id];
        delete mem.docs[id];
        var ids = byLeadIdx(id);
        mem.previews = mem.previews.filter(function (p) {
          if (ids.indexOf(p.id) === -1) return true;
          try { localStorage.removeItem('cron_demo_preview_' + p.id); } catch (e) {}
          return false;
        });
        delete mem.pindex[id];
        return wait().then(emit);
      },
      getKit: function (leadId) { return wait(mem.kits[leadId] ? clone(mem.kits[leadId]) : null); },
      saveKit: function (leadId, data) {
        mem.kits[leadId] = clone(data);
        return wait();
      },
      listPreviews: function (leadId) {
        var idx = mem.pindex[leadId] || [];
        return wait(idx.map(function (m) {
          var p = mem.previews.find(function (x) { return x.id === m.id; });
          return p ? Object.assign(publicCopy(p), { formatReason: m.formatReason, niche: m.niche }) : null;
        }).filter(Boolean).sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); }));
      },
      getPreview: function (id) { var p = mem.previews.find(function (x) { return x.id === id; }); return wait(p ? publicCopy(p) : null); },
      getOwner: function () { return wait(mem.owner); },
      watchMeta: function (mes, cb) {
        var fire = function () {
          var keys = Object.keys(mem.metas).filter(function (k) { return k <= mes; }).sort().reverse();
          cb(keys.length ? { id: keys[0], data: clone(mem.metas[keys[0]]) } : null);
        };
        var entry = { mes: mes, fire: fire };
        metaListeners.push(entry);
        setTimeout(fire, 120);
        return function () { metaListeners = metaListeners.filter(function (x) { return x !== entry; }); };
      },
      saveMeta: function (mes, data) {
        mem.metas[mes] = Object.assign({}, mem.metas[mes] || {}, clone(data), { updatedAt: new Date(), updatedBy: mem.owner });
        return wait().then(function () { metaListeners.forEach(function (x) { x.fire(); }); });
      },
      watchCronosConfig: function (cb) {
        cronosListener = cb;
        setTimeout(function () { cb(mem.cronos ? clone(mem.cronos) : null); }, 120);
        return function () { cronosListener = null; };
      },
      saveCronosConfig: function (data) {
        mem.cronos = Object.assign({}, mem.cronos || {}, clone(data), { updatedAt: new Date(), updatedBy: mem.owner });
        return wait().then(function () { if (cronosListener) cronosListener(clone(mem.cronos)); });
      },
      listInteractions: function (id) {
        return wait((mem.inter[id] || []).slice().sort(function (a, b) { return a.createdAt - b.createdAt; }));
      },
      watchBots: function (cb) { botListener = cb; setTimeout(function () { cb(mem.bots.slice()); }, 120); return function () { botListener = null; }; },
      addBot: function (uid, data) {
        if (mem.bots.some(function (b) { return b.id === uid; }) || mem.admins.some(function (a) { return a.id === uid; })) return Promise.reject({ code: 'already-exists' });
        mem.bots.push(Object.assign({ id: uid, role: 'bot', createdAt: new Date(), createdBy: mem.owner }, data));
        return wait().then(function () { if (botListener) botListener(mem.bots.slice()); });
      },
      removeBot: function (uid) {
        mem.bots = mem.bots.filter(function (b) { return b.id !== uid; });
        return wait().then(function () { if (botListener) botListener(mem.bots.slice()); });
      },
      createPreview: function (data, leadId, meta, oldId) {
        var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', id = '';
        for (var i = 0; i < 20; i++) id += chars.charAt(Math.floor(Math.random() * chars.length));
        var p = Object.assign({}, clone(data), { id: id, active: true, createdBy: 'admin', createdAt: new Date(), updatedAt: new Date() });
        mem.previews.push(p);
        saveLocal(p);
        (mem.pindex[leadId] = mem.pindex[leadId] || []).push({ id: id, niche: (meta && meta.niche) || '', formatReason: (meta && meta.formatReason) || '', createdAt: new Date() });
        if (oldId) { var o = mem.previews.find(function (x) { return x.id === oldId; }); if (o) { o.active = false; saveLocal(o); } }
        var l = mem.leads.find(function (x) { return x.id === leadId; });
        if (l) { l.previewId = id; l.updatedAt = new Date(); }
        pushInter(leadId, [{ type: 'nota', text: oldId ? 'Site modelo gerado de novo.' : 'Site modelo gerado.' }]);
        return wait(id).then(function (v) { emit(); return v; });
      },
      updatePreview: function (id, data) {
        var p = mem.previews.find(function (x) { return x.id === id; });
        if (p) { apply(p, clone(data)); Object.keys(data).forEach(function (k) { if (data[k] === DEL) delete p[k]; }); p.updatedAt = new Date(); saveLocal(p); }
        return wait();
      },
      setPreviewActive: function (id, active) {
        var p = mem.previews.find(function (x) { return x.id === id; });
        if (p) { p.active = !!active; p.updatedAt = new Date(); saveLocal(p); }
        return wait();
      },
      watchInteractions: function (id, cb) { interListeners[id] = cb; setTimeout(function () { emitInter(id); }, 100); return function () { delete interListeners[id]; }; },
      addInteraction: function (id, it) { pushInter(id, [it]); return wait(); },
      watchDocuments: function (id, cb) { docListeners[id] = cb; setTimeout(function () { emitDocs(id); }, 100); return function () { delete docListeners[id]; }; },
      addDocument: function (id, meta, parts, inter) {
        var did = 'd' + Date.now();
        mem.docs[id] = mem.docs[id] || [];
        mem.docs[id].push({
          id: did, name: meta.name, tipo: meta.tipo, mime: 'application/pdf', size: meta.size,
          chunks: parts.length, attachedBy: meta.attachedBy || '', createdAt: nowDate(), createdBy: 'admin',
          uid: window.CRON_ADMIN.user.uid, b64: parts.join('')
        });
        pushInter(id, [inter]);
        emitDocs(id);
        return wait(did);
      },
      getDocumentFile: function (leadId, docId) {
        var d = (mem.docs[leadId] || []).find(function (x) { return x.id === docId; });
        if (!d) return Promise.reject(new Error('missing'));
        return wait({ name: d.name, mime: d.mime || 'application/pdf', b64: d.b64 || '' });
      },
      deleteDocument: function (leadId, docId) {
        mem.docs[leadId] = (mem.docs[leadId] || []).filter(function (x) { return x.id !== docId; });
        emitDocs(leadId);
        return wait();
      },
      updateLeads: function (items) {
        // demo: um lead marcado simula a recusa do banco (campo antigo fora da validação)
        var bad = items.some(function (it) { var l = mem.leads.find(function (x) { return x.id === it.id; }); return l && l.demoRecusa; });
        if (bad) return wait().then(function () { var e = new Error('Missing or insufficient permissions.'); e.code = 'permission-denied'; throw e; });
        items.forEach(function (it) {
          var l = mem.leads.find(function (x) { return x.id === it.id; });
          if (!l) return;
          apply(l, it.data); l.updatedAt = new Date();
          pushInter(it.id, it.inters);
        });
        return wait().then(emit);
      },
      watchRodadas: function (cb) { rodListener = cb; setTimeout(emitRod, 120); return function () { rodListener = null; }; },
      createRodada: function (data) {
        var id = 'r' + Date.now();
        mem.rodadas.push(Object.assign({ id: id, createdAt: new Date(), updatedAt: new Date(), createdBy: 'admin' }, data));
        return wait(id).then(function (v) { emitRod(); return v; });
      },
      updateRodada: function (id, data) {
        var r = mem.rodadas.find(function (x) { return x.id === id; });
        apply(r, data); r.updatedAt = new Date();
        return wait().then(emitRod);
      },
      watchAdmins: function (cb) { admListener = cb; setTimeout(emitAdm, 120); return function () { admListener = null; }; },
      addAdmin: function (uid, data) {
        if (mem.admins.some(function (a) { return a.id === uid; })) return Promise.reject({ code: 'already-exists' });
        var d = Object.assign({ id: uid, role: 'admin', createdAt: new Date(), createdBy: 'demoAdminUid000000000001' }, data);
        if (!d.frente) delete d.frente;
        mem.admins.push(d);
        return wait().then(emitAdm);
      },
      updateAdmin: function (uid, data) {
        var a = mem.admins.find(function (x) { return x.id === uid; });
        if (a) { apply(a, data); if ('frente' in data && !data.frente) delete a.frente; }
        if (uid === window.CRON_ADMIN.user.uid && a) applyRole(a);
        return wait().then(emitAdm);
      },
      removeAdmin: function (uid) {
        if (uid === mem.owner) return Promise.reject({ code: 'owner-protected' });
        mem.admins = mem.admins.filter(function (a) { return a.id !== uid; });
        return wait().then(emitAdm);
      },
      createAuthUser: function (email) {
        if (/existe@/.test(email)) return Promise.reject({ code: 'auth/email-already-in-use' });
        return wait('demoUid' + Math.random().toString(36).slice(2, 12) + 'xxxxxxxxxx');
      },
      migrateLegacyStatus: function () {
        var n = 0;
        mem.leads.forEach(function (l) { if (l.status === 'contato') { l.status = 'em_conversa'; n++; } });
        return wait(n).then(function (v) { emit(); return v; });
      },
      watchProjetos: function (cb) { projListener = cb; setTimeout(emitProj, 140); return function () { projListener = null; }; },
      createProjeto: function (data, hist, inter, tasks) {
        var id = 'pj' + Date.now();
        var uid = window.CRON_ADMIN.user.uid;
        mem.projetos.push(Object.assign({ id: id, createdAt: nowDate(), updatedAt: nowDate(), createdBy: uid, updatedBy: uid }, clone(data)));
        mem.phist[id] = [{ id: 'ph' + Date.now(), from: (hist && hist.from) || '', to: (hist && hist.to) || data.stage, author: (hist && hist.author) || '', createdAt: nowDate(), createdBy: uid }];
        mem.ptarefas[id] = (tasks || []).map(function (t, i) {
          return { id: 't' + Date.now() + '_' + i, title: t.title, description: t.description || '', notes: '', dueAt: t.dueAt || null, done: false, stage: t.stage, archived: false, createdAt: nowDate(), createdBy: uid, updatedAt: nowDate(), updatedBy: uid };
        });
        if (inter && data.leadId) pushInter(data.leadId, [inter]);
        emitProj();
        emitPtarefas(id);
        return wait(id);
      },
      updateProjeto: function (id, data, hist, inters) {
        var p = mem.projetos.find(function (x) { return x.id === id; });
        if (p) { apply(p, clone(data)); p.updatedAt = nowDate(); p.updatedBy = window.CRON_ADMIN.user.uid; }
        if (hist) {
          mem.phist[id] = mem.phist[id] || [];
          mem.phist[id].push({ id: 'ph' + Date.now(), from: hist.from || '', to: hist.to || '', author: hist.author || '', createdAt: nowDate(), createdBy: window.CRON_ADMIN.user.uid });
          emitPhist(id);
        }
        if (inters && p && p.leadId) pushInter(p.leadId, inters);
        emitProj();
        return wait();
      },
      deleteProjeto: function (id) {
        mem.projetos = mem.projetos.filter(function (x) { return x.id !== id; });
        delete mem.pnotas[id]; delete mem.phist[id]; delete mem.pextras[id]; delete mem.ptarefas[id];
        emitProj();
        return wait();
      },
      watchProjNotas: function (id, cb) { pnotaL[id] = cb; setTimeout(function () { emitPnotas(id); }, 80); return function () { delete pnotaL[id]; }; },
      addProjNota: function (id, data) {
        mem.pnotas[id] = mem.pnotas[id] || [];
        mem.pnotas[id].push({ id: 'pn' + Date.now(), text: data.text, author: data.author || '', createdAt: nowDate(), createdBy: window.CRON_ADMIN.user.uid });
        emitPnotas(id);
        return wait();
      },
      watchProjHist: function (id, cb) { phistL[id] = cb; setTimeout(function () { emitPhist(id); }, 80); return function () { delete phistL[id]; }; },
      watchProjExtras: function (id, cb) { pextraL[id] = cb; setTimeout(function () { emitPextras(id); }, 80); return function () { delete pextraL[id]; }; },
      addProjExtra: function (id, data) {
        mem.pextras[id] = mem.pextras[id] || [];
        mem.pextras[id].push({ id: 'pe' + Date.now(), text: data.text, status: data.status || 'orcamento', author: data.author || '', createdAt: nowDate(), updatedAt: nowDate(), createdBy: window.CRON_ADMIN.user.uid });
        emitPextras(id);
        return wait();
      },
      updateProjExtra: function (id, eid, data) {
        var x = (mem.pextras[id] || []).find(function (e) { return e.id === eid; });
        if (x) { apply(x, data); x.updatedAt = nowDate(); }
        emitPextras(id);
        return wait();
      },
      watchProjTarefas: function (id, cb) { ptarefaL[id] = cb; setTimeout(function () { emitPtarefas(id); }, 80); return function () { delete ptarefaL[id]; }; },
      addProjTarefa: function (id, data) {
        var uid = window.CRON_ADMIN.user.uid;
        mem.ptarefas[id] = mem.ptarefas[id] || [];
        mem.ptarefas[id].push({ id: 't' + Date.now(), title: data.title, description: data.description || '', notes: data.notes || '', dueAt: data.dueAt || null, done: !!data.done, stage: data.stage, archived: false, createdAt: nowDate(), createdBy: uid, updatedAt: nowDate(), updatedBy: uid });
        emitPtarefas(id);
        return wait();
      },
      updateProjTarefa: function (id, tid, data) {
        var t = (mem.ptarefas[id] || []).find(function (x) { return x.id === tid; });
        if (t) { apply(t, data); t.updatedAt = nowDate(); t.updatedBy = window.CRON_ADMIN.user.uid; }
        emitPtarefas(id);
        return wait();
      },
      deleteProjTarefa: function (id, tid) {
        mem.ptarefas[id] = (mem.ptarefas[id] || []).filter(function (x) { return x.id !== tid; });
        emitPtarefas(id);
        return wait();
      },
      watchClientes: function (cb) { cliListener = cb; setTimeout(emitCli, 140); return function () { cliListener = null; }; },
      createCliente: function (data, inter) {
        var id = data.leadId;
        if (mem.clientes.some(function (c) { return c.id === id; })) return wait(id);
        var uid = window.CRON_ADMIN.user.uid;
        mem.clientes.push(Object.assign({ id: id, createdAt: nowDate(), updatedAt: nowDate(), createdBy: uid, updatedBy: uid }, clone(data)));
        if (inter) pushInter(id, [inter]);
        emitCli();
        return wait(id);
      },
      updateCliente: function (id, data) {
        var c = mem.clientes.find(function (x) { return x.id === id; });
        if (c) { apply(c, clone(data)); c.updatedAt = nowDate(); c.updatedBy = window.CRON_ADMIN.user.uid; }
        emitCli();
        return wait();
      },
      deleteCliente: function (id) {
        mem.clientes = mem.clientes.filter(function (x) { return x.id !== id; });
        delete mem.badges[id];
        emitCli();
        return wait();
      },
      watchClienteBadges: function (id, cb) { badgeL[id] = cb; setTimeout(function () { emitBadges(id); }, 80); return function () { delete badgeL[id]; }; },
      addClienteBadge: function (id, data) {
        var uid = window.CRON_ADMIN.user.uid;
        mem.badges[id] = mem.badges[id] || [];
        mem.badges[id].push(Object.assign({ id: 'b' + Date.now(), createdAt: nowDate(), updatedAt: nowDate(), createdBy: uid, updatedBy: uid }, clone(data)));
        emitBadges(id);
        return wait();
      },
      updateClienteBadge: function (id, bid, data) {
        var b = (mem.badges[id] || []).find(function (x) { return x.id === bid; });
        if (b) { apply(b, clone(data)); b.updatedAt = nowDate(); b.updatedBy = window.CRON_ADMIN.user.uid; }
        emitBadges(id);
        return wait();
      },
      deleteClienteBadge: function (id, bid) {
        mem.badges[id] = (mem.badges[id] || []).filter(function (x) { return x.id !== bid; });
        emitBadges(id);
        return wait();
      },
      listProjects: function () { return wait(clone(mem.projects)); },
      saveProject: function (id, data) {
        if (id) { var i = mem.projects.findIndex(function (x) { return x.id === id; }); mem.projects[i] = Object.assign({ id: id }, data); }
        else { id = 'p' + Date.now(); mem.projects.push(Object.assign({ id: id }, data)); }
        return wait(id);
      },
      deleteProject: function (id) { mem.projects = mem.projects.filter(function (x) { return x.id !== id; }); return wait(); },
      setOrder: function (list) {
        list.forEach(function (p, i) { var m = mem.projects.find(function (x) { return x.id === p.id; }); if (m) m.order = i; });
        return wait();
      }
    };
  }
})();
