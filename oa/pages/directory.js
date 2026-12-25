'use strict';
(() => {
  const {org:O,deptSync:D,esc,button,dialog,info,table,tabBar,status,toast,$} = OA;
  const badge = OA.directoryBadge = (db,key,mode = '') => {
    if (!key) return '<span class="org-company muted">未绑定</span>';
    const title = [O.cname(db,key),mode].filter(Boolean).join(' · ');
    return '<span class="org-company org-tag" data-brand="' + esc(key) + '" title="' +
      esc(title) + '">' + esc(O.shortName(db,key)) + '</span>';
  };
  const action = (label,id,cls='link') =>
    button(label,cls,'data-directory="' + label + '" data-ref="' + esc(id) + '"');
  const cell = (text) => '<span class="dir-text">' + esc(text || '—') + '</span>';
  const stamp = (at) => at ? at.replace('T',' ') : '—';
  const list = (items) => items.map((i) => [i,i]);
  const labels = (db,scopes) => {
    if (scopes.length === 1) {
      const {co,scope} = scopes[0];
      return badge(db,co) + ' ' + esc(db.nodes[scope]?.name || '');
    }
    const companies = new Set(scopes.map((r) => r.co));
    return companies.size + ' 个主体，' + scopes.length + ' 个绑定组织';
  };
  const indicator = (name) => {
    const tone = {成功:'#57b032',失败:'#ef6060',部分失败:'#d9952b',同步失败:'#ef6060',存在差异:'#d9952b'};
    return tone[name] ? '<span class="status" style="--tone:' + tone[name] + '">' + name + '</span>' : status(name);
  };
  function management(db,rows) {
    return table('钉钉主体 绑定组织 最近同步时间 状态 操作',rows,(r,k) => {
      const n = db.nodes[r.scope];
      if (k === '钉钉主体') return badge(db,r.co);
      if (k === '绑定组织') return '<span class="dir-text" title="' + esc(O.label(db,n)) + '">' + esc(n.name) + '</span>';
      if (k === '最近同步时间') return stamp(r.last);
      if (k === '状态') return indicator(r.state);
      return action('同步',r.scope);
    });
  }
  function records(db,rows,failures) {
    return table('同步时间 钉钉主体 同步方向 触发方式 成功 失败 待处理 状态 操作',rows,(r,k) => {
      if (k === '钉钉主体') return badge(db,r.co);
      if (k === '状态') return indicator(r.stage);
      if (k === '操作') return '<div class="row-actions">' + action('详情',r.id) +
        (r.items.some((x) => x.result === '失败' && failures[x.id]) ? action('重试',r.id) : '') + '</div>';
      return esc(({同步时间:stamp(r.at),同步方向:r.direction,触发方式:r.trigger,成功:r.success,
        失败:r.failed,待处理:r.skipped})[k]);
    });
  }
  function recordDetails(db,entry) {
    dialog('同步详情',info({
      钉钉主体:O.cname(db,entry.co),绑定组织:db.nodes[entry.items[0]?.scope]?.name || '—',同步时间:stamp(entry.at),同步方向:entry.direction,
      触发方式:entry.trigger,状态:entry.stage,处理结果:entry.success + ' 成功，' + entry.failed + ' 失败，' + entry.skipped + ' 待处理',
    }) + table('组织名称 部门ID 差异类型 同步前OA 同步前钉钉 处理方式 结果 说明',entry.items,(x,k) => {
      if (k === '结果') return indicator(x.result);
      return cell(({组织名称:x.name,部门ID:x.deptId,差异类型:x.kind,同步前OA:x.local,
        同步前钉钉:x.remote,处理方式:x.action,说明:x.reason + (x.attempts > 1 ? ' · 共尝试 ' + x.attempts + ' 次' : '')})[k]);
    }),null,{width:1120});
  }
  function decision(x,direction) {
    if (x.flow === 'in') return '同步至 OA';
    if (x.flow === 'out') return '同步至钉钉';
    if (x.flow === 'review') return cell(x.reason);
    const opts = [['skip','暂不处理']];
    if (direction !== D.IN) opts.push(['out',x.flow === 'restore' ? '在钉钉重建' : '以 OA 为准']);
    if (x.flow === 'conflict' && direction !== D.OUT) opts.push(['in','以钉钉为准']);
    return '<select aria-label="' + esc(x.name) + '处理方式" data-choice="' + esc(x.id) + '">' +
      opts.map(([id,text]) => '<option value="' + id + '">' + text + '</option>').join('') + '</select>';
  }
  function preview(scopes,direction,done,retry) {
    const p = D.plan(scopes,direction,retry), db = O.snapshot();
    const title = retry ? '重试失败项' : '差异明细';
    const header = '<div class="hstack dir-summary">' + labels(db,scopes) + '<span>' +
      esc(direction) + '　·　' + p.items.length + ' 项差异</span></div>';
    if (!p.items.length) {
      const msg = retry ? '原失败项已处理，无需重试。' : '当前同步方向没有待处理的差异。';
      return dialog(title,header + '<p class="note">' + msg + '</p>',null,{width:560});
    }
    const rows = table('钉钉主体 组织名称 上级组织 差异类型 OA数据 钉钉数据 处理方式',p.items,(x,k) => {
      if (k === '钉钉主体') return badge(db,x.co);
      if (k === '处理方式') return decision(x,direction);
      if (k === '差异类型') return '<span class="' + (['out','in'].includes(x.flow) ? '' : 'dir-count') + '">' +
        esc(x.kind) + '</span>' + (x.flow==='conflict' && x.reason ? '<div class="dir-text">' + esc(x.reason) + '</div>' : '') + (x.error ? '<div class="dir-text danger">' + esc(x.error) + '</div>' : '');
      return cell(({组织名称:x.name,上级组织:x.parent,OA数据:x.local,钉钉数据:x.remote})[k]);
    });
    dialog(title,header + '<div class="dir-results">' + rows + '</div>' +
      '<p class="note" data-preview-summary></p>',(v,f) => {
        const actions = Object.fromEntries(Array.from(f.querySelectorAll('[data-choice]'),(x) => [x.dataset.choice,x.value]));
        const result = D.apply(p,actions);
        if (!result) return false;
        done(result.applied[0]);
        toast('成功 ' + result.success + ' 项，失败 ' + result.failed + ' 项，待处理 ' + result.skipped + ' 项',!!result.failed);
      },{width:1120,ok:'确认同步',init(f) {
        function counts() {
          const choices = Array.from(f.querySelectorAll('[data-choice]'),(el) => el.value);
          const num = (k) => p.items.filter((x) => x.flow === k).length + choices.filter((x) => x === k).length;
          const out = num('out'), inbound = num('in');
          $('[data-preview-summary]',f).textContent = '将同步至钉钉 ' + out + ' 项，同步至 OA ' + inbound +
            ' 项，暂不处理 ' + (p.items.length - inbound - out) + ' 项。' +
            (choices.length ? '请核对冲突或删除，未选择的项目将保留原数据。' : '');
          $('button[type=submit]',f).disabled = !out && !inbound;
        }
        f.onchange = counts;
        counts();
      }});
  }
  function choose(scopes,done) {
    if (!scopes.length) return O.problem('当前范围没有可同步的主体');
    const modes = [[D.BOTH,'检查两端变更，冲突由你选择处理方式'],
      [D.OUT,'将 OA 变更推送到对应的钉钉部门'],[D.IN,'从钉钉拉取绑定范围内的部门变更']];
    dialog('选择同步方向','<div class="hstack dir-summary">同步范围　' + labels(O.snapshot(),scopes) + '</div>' +
      '<div class="dir-modes">' + modes.map(([value,note],i) =>
        '<label><input type="radio" name="同步方向" value="' + value + '"' + (i ? '' : ' checked') +
        '><span><b>' + value + '</b><small>' + note + '</small></span></label>').join('') + '</div>',
      (v) => { preview(scopes,v.同步方向,done); },{width:480,modal:true,ok:'检查差异'});
  }
  OA.openDirectory = (refresh) => {
    let tab = '同步管理', co = '', state = '', direction = '', data, rows;
    dialog('组织同步','<div data-dir-head></div><div class="dir-results"></div>',null,{width:1120,init(f) {
      const head = $('[data-dir-head]',f), content = $('.dir-results',f);
      function render() {
        data = D.overview();
        const {db,s} = data, manage = tab === '同步管理';
        const available = manage ? new Set(data.rows.map((r) => r.co)) : new Set(Object.keys(db.corp));
        if (!available.has(co)) co = '';
        const choices = Array.from(available,(id) => [id,O.shortName(db,id)]);
        const states = manage ? ['正常','存在差异','待核对','同步失败'] : ['成功','部分失败','失败','待核对'];
        const source = manage ? data.rows : s.logs;
        rows = source.filter((x) => (!co || x.co === co) && (!state || (manage ? x.state : x.stage) === state) &&
          (!direction || direction === x.direction));
        head.innerHTML = tabBar('同步管理 同步记录',tab,'dirtab') + '<div class="tools dir-tools">' +
          O.select('钉钉主体',choices,co,'全部主体',false) +
          (manage ? '' : O.select('同步方向',list([D.BOTH,D.OUT,D.IN]),direction,'全部方向',false)) +
          O.select('状态',list(states),state,'全部状态',false) + action('重置','','') +
          (manage ? '<span class="push"></span>' + action(co || state ? '同步筛选结果' : '全部同步','','primary') : '') +
          '</div>';
        const y = $('.grid',content)?.scrollTop || 0;
        content.innerHTML = manage ? management(db,rows) : records(db,rows,s.failures);
        $('.grid',content).scrollTop = y;
      }
      function done(node) { refresh(node); render(); }
      f.onchange = () => {
        co = f.elements.钉钉主体.value;
        state = f.elements.状态.value;
        direction = f.elements.同步方向?.value || '';
        render();
      };
      f.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const {directory:a,ref,dirtab} = b.dataset;
        if (dirtab) { tab = dirtab; state = direction = ''; render(); return; }
        if (!a) return;
        if (a === '重置') { co = state = direction = ''; render(); return; }
        if (a === '同步') return choose(rows.filter((r) => r.scope === ref),done);
        if (a === '全部同步' || a === '同步筛选结果') return choose(rows,done);
        const entry = data.s.logs.find((r) => r.id === ref);
        if (a === '详情') recordDetails(data.db,entry);
        if (a === '重试') preview([{co:entry.co,scope:entry.items[0]?.scope}],entry.direction,done,entry);
      };
      OA.transfers.watch(content,render);
      render();
    }});
  };
})();
