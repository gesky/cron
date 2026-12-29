// Cron Web Studio · CronOS: importação de lote por arquivo (fase 7)
// A Prospecção gera um .csv ou .json com os leads qualificados e os "Só e-mail" do lote.
// Aqui o arquivo é lido no navegador (nada sai daqui), validado linha a linha, conferido contra
// todos os leads (e contra o próprio arquivo) e mostrado numa prévia. Só grava depois de
// "Confirmar importação": a confirmação é o ok humano daquele lote.
// Nunca exclui, nunca edita lead existente e nunca envia mensagem.
(function () {
  'use strict';
  var A = window.CRON_ADMIN;
  if (!A || !A.api) return;
  var api = A.api, $ = A.$, esc = A.esc, toast = A.toast;

  // Campos aceitos no arquivo (iguais aos do lead). porte é só informativo e não é gravado.
  var KNOWN = ['resultado', 'motivo', 'company', 'city', 'state', 'niche', 'channel', 'whatsapp', 'instagram', 'linkedin',
    'email', 'companyEmail', 'currentSite', 'googleMapsUrl', 'siteStatus', 'fitReason', 'cnpj', 'name', 'role',
    'companyYears', 'legalName', 'phone', 'googleRating', 'googleReviews', 'companyLinkedin', 'facebook', 'porte'];
  var SAVE = KNOWN.filter(function (k) { return ['resultado', 'motivo', 'porte'].indexOf(k) === -1; });
  var LIMITS = { company: [2, 120], city: [1, 80], fitReason: [20, 600] };
  var PT = { company: 'empresa', city: 'cidade', state: 'estado', niche: 'nicho', siteStatus: 'situação do site', fitReason: 'motivo de encaixe (fitReason)' };
  function pt(k) { return PT[k] || k; }

  var drawer = $('#importDrawer'), parsed = null;

  // ---------- Quem vê o botão: Controle total e Operador com frente Gerente ou Prospecção ----------
  function canImport() { return A.isFull() || A.frente === 'gerente' || A.frente === 'prospeccao'; }
  function syncButton() { var b = $('#importLote'); if (b) b.hidden = !canImport(); }
  document.addEventListener('cronos:papel', syncButton);
  syncButton();

  // ---------- Leitura ----------
  function stripBom(t) { return String(t || '').replace(/^﻿/, ''); }
  // CSV com aspas (campo com separador, quebra de linha ou aspas duplicadas dentro)
  function parseCsv(text) {
    text = stripBom(text).replace(/\r\n?/g, '\n');
    var first = text.split('\n')[0] || '';
    var sep = (first.split(';').length >= first.split(',').length) ? ';' : ',';
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    rows = rows.filter(function (r) { return r.some(function (x) { return String(x).trim(); }); });
    if (!rows.length) return { leads: [], unknown: [] };
    var head = rows[0].map(function (h) { return h.trim(); });
    var unknown = head.filter(function (h) { return h && KNOWN.indexOf(h) === -1; });
    var leads = rows.slice(1).map(function (r) {
      var o = {};
      head.forEach(function (h, j) { if (KNOWN.indexOf(h) !== -1) o[h] = r[j] == null ? '' : r[j]; });
      return o;
    });
    return { leads: leads, unknown: unknown, sep: sep };
  }
  function parseJson(text) {
    var j = JSON.parse(stripBom(text));
    var list = Array.isArray(j) ? j : (j && Array.isArray(j.leads) ? j.leads : null);
    if (!list) throw new Error('JSON sem a lista "leads"');
    var unknown = {};
    var leads = list.map(function (x) {
      var o = {};
      Object.keys(x || {}).forEach(function (k) { if (KNOWN.indexOf(k) !== -1) o[k] = x[k]; else unknown[k] = 1; });
      return o;
    });
    return { leads: leads, unknown: Object.keys(unknown), lote: Array.isArray(j) ? '' : String(j.lote || '') };
  }
  function parseAny(text) {
    var t = stripBom(text).trim();
    if (!t) throw new Error('arquivo vazio');
    return (t[0] === '{' || t[0] === '[') ? parseJson(t) : parseCsv(t);
  }

  // ---------- Normalização e validação de uma linha ----------
  function str(v) { return v == null ? '' : String(v).replace(/¶/g, '').trim(); }
  function validate(raw, n) {
    var errs = [], warns = [], d = {};
    var res = str(raw.resultado).toLowerCase();
    if (res !== 'qualificado' && res !== 'so_email') errs.push('resultado deve ser "qualificado" ou "so_email"');
    SAVE.forEach(function (k) {
      var v = str(raw[k]);
      if (!v) return;
      var r = A.crm.cleanField(k, v);
      if (!r.ok) { errs.push(pt(k) + ' inválido'); return; }
      if (r.v !== undefined && r.v !== '') d[k] = r.v;
    });
    Object.keys(LIMITS).forEach(function (k) {
      var L = LIMITS[k], v = d[k] || '';
      if (v.length && (v.length < L[0] || v.length > L[1])) errs.push(pt(k) + ' precisa de ' + L[0] + ' a ' + L[1] + ' caracteres');
    });
    if (d.niche && d.niche.length > 60) errs.push('niche com mais de 60 caracteres');
    // WhatsApp com 55 e 12 ou 13 dígitos: fica como veio (10 a 13 dígitos são aceitos)
    var other = d.whatsapp ? 'whatsapp' : (d.instagram ? 'instagram' : (d.linkedin ? 'linkedin' : ''));
    if (res === 'so_email') {
      var mot = str(raw.motivo);
      if (mot && mot !== 'so_email') errs.push('motivo de "so_email" deve ser so_email');
      ['company', 'city', 'state', 'niche', 'siteStatus', 'fitReason'].forEach(function (k) { if (!d[k]) errs.push('falta ' + pt(k)); });
      if (!d.email && !d.companyEmail) errs.push('falta e-mail (email ou companyEmail)');
      if (other && d.channel !== 'email') warns.push('parece ter outro canal (' + other + ')');
    } else if (res === 'qualificado') {
      if (['whatsapp', 'instagram', 'linkedin'].indexOf(d.channel) === -1) errs.push('canal de qualificado deve ser whatsapp, instagram ou linkedin');
      var q = A.crm.qualCheck(d);
      q.missing.forEach(function (m) {
        if (/^motivo de encaixe/.test(m) && d.fitReason) return;   // já apontado pelo limite de tamanho
        errs.push('falta ' + m);
      });
      q.warn.forEach(function (w) { warns.push(w); });
    }
    return { n: n, res: res, data: d, errs: errs, warns: warns, other: other, porte: str(raw.porte), as: res };
  }

  // ---------- Prévia ----------
  function analyze(p) {
    var accepted = [];
    var rows = p.leads.map(function (raw, i) {
      var r = validate(raw, i + 2);   // linha 1 é o cabeçalho no CSV
      if (r.errs.length) { r.state = 'erro'; return r; }
      var dupDb = A.findDuplicates(r.data, null);
      if (dupDb.length) { r.state = 'dup'; r.dup = dupDb; return r; }
      var dupFile = A.findDuplicates(r.data, null, accepted);
      if (dupFile.length) { r.state = 'dupfile'; r.dup = dupFile; return r; }
      r.state = 'ok';
      accepted.push(Object.assign({ id: 'linha ' + r.n }, r.data));
      return r;
    });
    return { rows: rows, unknown: p.unknown || [], lote: p.lote || '' };
  }
  function counts(a) {
    var c = { fila: 0, so: 0, dup: 0, erro: 0 };
    a.rows.forEach(function (r) {
      if (r.state === 'erro') c.erro++;
      else if (r.state !== 'ok') c.dup++;
      else if (r.as === 'qualificado') c.fila++;
      else c.so++;
    });
    return c;
  }
  function renderPreview() {
    var a = parsed, c = counts(a);
    $('#imCounts').innerHTML =
      '<div class="im-c im-c--fila"><b>' + c.fila + '</b><span>Entram prontos para a fila do Atendimento</span></div>' +
      '<div class="im-c im-c--so"><b>' + c.so + '</b><span>Vão para "Só e-mail" (Atendimento, por e-mail)</span></div>' +
      '<div class="im-c"><b>' + c.dup + '</b><span>Ignorados por duplicidade</span></div>' +
      '<div class="im-c im-c--erro"><b>' + c.erro + '</b><span>Ignorados por erro</span></div>';
    $('#imWarn').innerHTML = a.unknown.length ? 'Colunas ignoradas (não existem no lead): ' + esc(a.unknown.join(', ')) + '.' : '';
    $('#imRows').innerHTML = a.rows.map(function (r, i) {
      var sit, cls = 'im-' + r.state;
      if (r.state === 'erro') sit = '<b>Erro:</b> ' + esc(r.errs.join('; '));
      else if (r.state === 'dup' || r.state === 'dupfile') {
        sit = '<b>' + (r.state === 'dup' ? 'Já existe' : 'Repetido no arquivo') + ':</b> ' + r.dup.slice(0, 2).map(function (d) {
          var x = d.lead;
          return (r.state === 'dup' && !A.isCandidate(x) ? '<button type="button" class="btn-text" data-im-open="' + esc(x.id) + '">' + esc(x.company || x.name || x.id) + '</button>' : esc(x.company || x.name || x.id)) +
            ' (' + esc(d.motivos.join(', ')) + ')';
        }).join('; ');
      } else {
        sit = r.as === 'qualificado' ? 'Fila do Atendimento' : 'Só e-mail';
        if (r.warns.length) sit += '<br><small>' + esc(r.warns.join(' ')) + '</small>';
        if (r.res === 'so_email' && r.other && A.crm.qualCheck(Object.assign({}, r.data, { channel: r.other })).missing.length === 0) {
          sit += '<br><label class="im-as"><input type="checkbox" data-im-as="' + i + '"' + (r.as === 'qualificado' ? ' checked' : '') + '> Importar como qualificado (' + esc(r.other) + ')</label>';
        }
      }
      return '<tr class="' + cls + '"><td>' + r.n + '</td><td>' + esc(r.data.company || '') + (r.porte ? '<br><small>' + esc(r.porte) + '</small>' : '') + '</td><td>' +
        esc(r.res || '') + '</td><td>' + sit + '</td></tr>';
    }).join('');
    $('#imConfirm').disabled = !(c.fila + c.so);
    $('#imConfirm').textContent = 'Confirmar importação (' + (c.fila + c.so) + ')';
    $('#imStep1').hidden = true;
    $('#imStep2').hidden = false;
    $('#imDone').innerHTML = '';
  }

  // ---------- Gravação ----------
  function rodadaOk(id) {
    return /^[A-Za-z0-9]{1,40}$/.test(id) && (A.getRodadas ? A.getRodadas() : []).some(function (r) { return r.id === id; });
  }
  function confirmImport() {
    var a = parsed, ok = a.rows.filter(function (r) { return r.state === 'ok'; });
    if (!ok.length) return;
    var btn = $('#imConfirm');
    btn.disabled = true;
    $('#imDone').textContent = 'Gravando...';
    var batchId = rodadaOk(a.lote) ? a.lote : '';
    var items = ok.map(function (r) {
      var d = Object.assign({}, r.data, { origin: 'prospeccao', status: 'novo' });
      if (batchId) d.batchId = batchId;
      if (r.as === 'qualificado') {
        if (r.res === 'so_email') d.channel = r.other;
        d.owner = 'prospeccao';
        d.qualification = 'qualificado';
        return { data: d, inters: [{ type: 'nota', text: 'Importado do lote' + (a.lote ? ' ' + a.lote : '') + ' como qualificado.' }] };
      }
      d.owner = 'atendimento';
      d.channel = 'email';
      d.qualification = 'desqualificado';
      d.disqualifyReason = 'so_email';
      return { data: d, inters: [{ type: 'nota', text: 'Importado do lote como Só e-mail (so_email). Fica com o Atendimento para abordagem por e-mail.' }] };
    });
    api.createLeads(items).then(function (res) {
      // qualificados: marca pronto (segunda gravação; as regras não aceitam pronto na criação)
      var now = api.now(), pronto = [], noPronto = 0;
      ok.forEach(function (r, i) {
        var id = res.ids[i];
        if (!id || r.as !== 'qualificado') return;
        var d = items[i].data;
        if (A.crm.qualCheck(d).missing.length) { noPronto++; return; }
        pronto.push({ id: id, data: { 'funnelAt.pronto': now }, inters: [A.crm.passagem('prospeccao', 'fila', 'Pronto para atendimento.')] });
      });
      return (pronto.length ? A.updateLeadsSafe(pronto) : Promise.resolve({ ok: [], refused: [] })).then(function (pr) {
        var created = res.ids.filter(Boolean).length;
        var fila = pr.ok.length, so = ok.filter(function (r, i) { return res.ids[i] && r.as !== 'qualificado'; }).length;
        var c = counts(a);
        var html = '<p><b>Importados: ' + fila + ' para a fila, ' + so + ' para Só e-mail. Ignorados: ' + c.dup + ' duplicados, ' + c.erro + ' com erro.</b></p>';
        if (res.failed.length) html += '<p class="form-msg">Não gravados (o banco recusou): linhas ' + res.failed.map(function (i) { return ok[i].n; }).join(', ') + '.</p>';
        if (pr.refused.length || noPronto) html += '<p class="form-msg">' + (pr.refused.length + noPronto) + ' cadastrados sem entrar na fila (não deu para marcar pronto). Abra no CRM e use "Marcar pronto".</p>';
        $('#imDone').innerHTML = html;
        toast(created + (created === 1 ? ' lead importado' : ' leads importados'));
        btn.hidden = true;
      });
    }).catch(function (err) {
      console.error(err);
      $('#imDone').innerHTML = '<p class="form-msg">Não foi possível concluir. Nada foi apagado; confira o CRM antes de importar de novo (o aviso de duplicado evita repetir).</p>';
      btn.disabled = false;
    });
  }

  // ---------- Eventos ----------
  function reset() {
    parsed = null;
    $('#imFile').value = '';
    $('#imText').value = '';
    $('#imMsg').textContent = '';
    $('#imStep1').hidden = false;
    $('#imStep2').hidden = true;
    $('#imConfirm').hidden = false;
  }
  function load(text) {
    try {
      parsed = analyze(parseAny(text));
      if (!parsed.rows.length) { $('#imMsg').textContent = 'Nenhum lead no arquivo.'; return; }
      renderPreview();
    } catch (e) {
      $('#imMsg').textContent = 'Não deu para ler: ' + (e && e.message ? e.message : 'formato inválido') + '.';
    }
  }
  var btn = $('#importLote');
  if (btn) btn.addEventListener('click', function () {
    if (!canImport()) return;
    reset();
    A.openDrawer(drawer);
  });
  $('#imFile').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { $('#imMsg').textContent = 'Arquivo grande demais (máximo 5 MB).'; return; }
    var rd = new FileReader();
    rd.onload = function () { load(String(rd.result || '')); };
    rd.onerror = function () { $('#imMsg').textContent = 'Não deu para abrir o arquivo.'; };
    rd.readAsText(f, 'utf-8');
  });
  $('#imRead').addEventListener('click', function () { load($('#imText').value); });
  $('#imBack').addEventListener('click', reset);
  $('#imConfirm').addEventListener('click', confirmImport);
  $('#imRows').addEventListener('change', function (e) {
    var c = e.target.closest('[data-im-as]');
    if (!c || !parsed) return;
    var r = parsed.rows[+c.dataset.imAs];
    r.as = c.checked ? 'qualificado' : 'so_email';
    renderPreview();
  });
  $('#imRows').addEventListener('click', function (e) {
    var b = e.target.closest('[data-im-open]');
    if (!b || !A.crm) return;
    A.closeDrawer(drawer);
    A.crm.open(b.dataset.imOpen);
  });
  var so = $('#prSoEmail');
  if (so) so.addEventListener('click', function () { if (A.crm && A.crm.showSoEmail) A.crm.showSoEmail(); });

  // Para teste (e para os assistentes conferirem o formato)
  A.importar = { parseCsv: parseCsv, parseJson: parseJson, analyze: function (t) { return analyze(parseAny(t)); } };
})();
