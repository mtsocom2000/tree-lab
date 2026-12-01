/**
 * 统一选项面板（场景页 / 资产页共用）。
 *
 * 目标：页面上的可调项只有一个出处 —— 面板；面板读写的也是 URL 查询参数。
 * 所以「手动调完 → 复制链接 → 别人打开」得到的是同一张图。
 *
 * 用法（经典脚本，挂在 window 上）：
 *   DioramaPanel.mount({
 *     title: '场景选项',
 *     mode: 'reload' | 'live',
 *     groups: [{ name, items: [{ key, label, type: 'number'|'select'|'checkbox', def, min, max, step, options }] }],
 *     onApply(values) {},       // mode=live 时调用
 *   });
 */
(function () {
  if (window.DioramaPanel) return;

  const CSS = `
  #dp {
    position: fixed; right: 16px; top: 64px; width: 248px; z-index: 50;
    background: rgba(10, 16, 20, 0.72); backdrop-filter: blur(6px);
    border: 1px solid rgba(255,255,255,0.10); border-radius: 4px;
    color: #cfdae1; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
    max-height: calc(100vh - 90px); display: flex; flex-direction: column;
  }
  #dp[data-collapsed="1"] .dp-body, #dp[data-collapsed="1"] .dp-foot { display: none; }
  #dp .dp-head {
    display: flex; align-items: center; justify-content: space-between;
    padding: 7px 10px; cursor: pointer; user-select: none;
    border-bottom: 1px solid rgba(255,255,255,0.08); color: #9fd3ea; letter-spacing: .02em;
  }
  #dp .dp-body { overflow: auto; padding: 4px 10px 8px; }
  #dp .dp-g { margin-top: 8px; }
  #dp .dp-g > .dp-gn { color: #7f929d; font-size: 11px; letter-spacing: .06em; margin: 2px 0 4px; }
  #dp .dp-r { display: flex; align-items: center; gap: 8px; margin: 3px 0; }
  #dp .dp-r > label { flex: 0 0 78px; color: #b6c6cf; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #dp select, #dp input[type="number"], #dp input[type="text"] {
    flex: 1 1 auto; min-width: 0; background: rgba(255,255,255,0.07); color: #e6f0f5;
    border: 1px solid rgba(255,255,255,0.14); border-radius: 3px; padding: 2px 5px;
    font: inherit; font-size: 12px;
  }
  #dp input[type="checkbox"] { margin: 0; accent-color: #3f8fb5; }
  #dp .dp-foot { display: flex; gap: 6px; padding: 8px 10px; border-top: 1px solid rgba(255,255,255,0.08); }
  #dp button {
    flex: 1; cursor: pointer; background: rgba(255,255,255,0.09); color: #dfeaf0;
    border: 1px solid rgba(255,255,255,0.16); border-radius: 3px; padding: 4px 6px; font: inherit; font-size: 12px;
  }
  #dp button:hover { background: rgba(255,255,255,0.17); }
  #dp button.pri { background: rgba(63,143,181,0.35); border-color: rgba(120,190,220,0.45); }
  #dp .dp-hint { padding: 0 10px 6px; color: #7f929d; font-size: 11px; }
  `;

  function injectCss() {
    if (document.getElementById('dp-css')) return;
    const st = document.createElement('style');
    st.id = 'dp-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function mount(cfg) {
    injectCss();
    const params = new URLSearchParams(location.search);
    const state = {};

    const root = document.createElement('div');
    root.id = 'dp';
    // `?panel=0` 收起面板：判据截图必须能把它关掉，否则面板常年盖住右侧内容，
    // 而且会污染整图统计（湿边/地面判据的取样框可能落在面板下面）。
    // 面板读写 URL 参数，所以这个开关和其他开关同源：`?panel=1` 显式展开（默认）。
    if (params.get('panel') === '0') root.setAttribute('data-collapsed', '1');
    root.innerHTML = `<div class="dp-head"><span>${cfg.title || '选项'}</span><span class="dp-tog">▾</span></div>
      <div class="dp-body"></div><div class="dp-foot">
      <button class="pri" data-act="apply">应用</button>
      <button data-act="copy">复制链接</button>
      </div><div class="dp-hint"></div>`;

    const body = root.querySelector('.dp-body');
    for (const g of cfg.groups || []) {
      const box = document.createElement('div');
      box.className = 'dp-g';
      box.innerHTML = `<div class="dp-gn">${g.name}</div>`;
      for (const it of g.items) {
        const cur = params.has(it.key) ? params.get(it.key) : String(it.def ?? '');
        state[it.key] = cur;
        const row = document.createElement('div');
        row.className = 'dp-r';
        const lab = document.createElement('label');
        lab.textContent = it.label;
        lab.title = it.key + (it.hint ? ' — ' + it.hint : '');
        row.appendChild(lab);

        let el;
        if (it.type === 'select') {
          el = document.createElement('select');
          for (const o of it.options) {
            const op = document.createElement('option');
            op.value = String(o.value);
            op.textContent = o.label;
            el.appendChild(op);
          }
          el.value = cur === '' ? String(it.options[0].value) : cur;
        } else if (it.type === 'checkbox') {
          el = document.createElement('input');
          el.type = 'checkbox';
          el.checked = cur === '1' || cur === 'true';
        } else if (it.type === 'text') {
          el = document.createElement('input');
          el.type = 'text';
          el.value = cur;
          el.placeholder = it.hint || '';
        } else {
          el = document.createElement('input');
          el.type = 'number';
          if (it.min !== undefined) el.min = it.min;
          if (it.max !== undefined) el.max = it.max;
          el.step = it.step ?? 1;
          el.value = cur;
        }
        el.dataset.key = it.key;
        el.addEventListener('input', () => {
          state[it.key] = el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value;
        });
        el.addEventListener('change', () => {
          state[it.key] = el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value;
        });
        row.appendChild(el);
        box.appendChild(row);
      }
      body.appendChild(box);
    }

    const hint = root.querySelector('.dp-hint');
    hint.textContent = cfg.mode === 'reload' ? '改完点「应用」→ 重新生成' : '改动即时生效';

    root.querySelector('.dp-head').addEventListener('click', () => {
      const c = root.getAttribute('data-collapsed') === '1';
      root.setAttribute('data-collapsed', c ? '0' : '1');
      root.querySelector('.dp-tog').textContent = c ? '▾' : '▸';
    });

    function buildUrl() {
      const q = new URLSearchParams(location.search);
      for (const [k, v] of Object.entries(state)) {
        if (v === '' || v === null || v === undefined) q.delete(k);
        else q.set(k, v);
      }
      return location.pathname + (q.toString() ? '?' + q.toString() : '');
    }

    root.querySelector('[data-act="apply"]').addEventListener('click', () => {
      const url = buildUrl();
      if (cfg.mode === 'reload') {
        location.href = url;
      } else {
        history.replaceState(null, '', url);
        cfg.onApply && cfg.onApply(state);
      }
    });

    root.querySelector('[data-act="copy"]').addEventListener('click', async () => {
      const url = location.origin + buildUrl();
      try {
        await navigator.clipboard.writeText(url);
        hint.textContent = '已复制：' + url;
      } catch {
        hint.textContent = url;
      }
    });

    document.body.appendChild(root);
    return { state, buildUrl, root };
  }

  window.DioramaPanel = { mount };
})();
