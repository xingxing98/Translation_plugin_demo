(() => {
  if (globalThis.yiyeInstalled) return
  globalThis.yiyeInstalled = true
  const originals = new Map()
  let active = false, generation = 0, selectionId = 0
  const skip = 'script,style,noscript,textarea,select,input,pre,code,svg,canvas,[hidden],[translate=no],.notranslate,[aria-hidden=true]'
  const host = document.createElement('div')
  host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483647!important'
  const root = host.attachShadow({mode:'closed'})
  root.innerHTML = `<style>
    aside,button{pointer-events:auto;font:14px/1.65 "Segoe UI","Microsoft YaHei",sans-serif;color:#162f37}
    aside,#trigger{position:absolute;box-sizing:border-box;border-radius:14px;box-shadow:0 6px 32px #102e3930;border:1px solid #d8e8e5;background:white}
    aside{top:18px;right:18px;width:min(355px,92vw);padding:16px;max-height:80vh;overflow:auto;overflow-wrap:anywhere}
    header{display:flex;align-items:center;gap:8px;color:#00796e;font-weight:bold;margin-bottom:8px}
    b{margin-right:auto}
    button{cursor:pointer;border:0;border-radius:7px;background:#e6f7f2;color:#00796e;padding:3px 9px}
    button:hover{filter:brightness(.93)}
    #trigger{background:#00796e;color:white;width:36px;height:36px;border-radius:10px}
    article{white-space:pre-wrap}
  </style><button hidden id="trigger">译</button><aside hidden role="status">
  <header><b></b><button id="action"></button><button id="close" aria-label="关闭">×</button></header>
  <article></article></aside>`
  const get = s => root.querySelector(s)
  const panel = get('aside'), trigger = get('#trigger'), action = get('#action')
  function mount() {
    if (!host.isConnected) document.documentElement.append(host)
  }
  get('#close').onclick = () => { panel.hidden = true }
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') panel.hidden = trigger.hidden = true
  })
  function show(title, message, restoreButton = false, copy = false) {
    mount()
    panel.hidden = false
    trigger.hidden = true
    get('b').textContent = title
    get('article').textContent = message
    action.hidden = !(restoreButton || copy)
    action.textContent = restoreButton ? '恢复原文' : '复制'
    action.onclick = restoreButton ? restore : async () => {
      try {
        await navigator.clipboard.writeText(message)
        action.textContent = '已复制'
      } catch { action.textContent = '请手动复制' }
    }
  }

  async function request(type, data, target) {
    const result = await chrome.runtime.sendMessage({type, data, target})
    if (result.error) throw Error(result.error)
    return result.value
  }

  function record(kind, target, source, output) {
    const excerpt = text => text.length > 6000 ? text.slice(0,6000) + '…' : text
    return request('record', {kind, source:excerpt(source), output:excerpt(output)}, target)
      .catch(console.warn)
  }

  function restore() {
    ++generation
    for (const [node, {before, after}] of originals) {
      if (node.data === after) node.data = before
    }
    originals.clear()
    active = false
    panel.hidden = true
  }

  function collect(scope) {
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
    const entries = []
    while (walker.nextNode()) {
      const node = walker.currentNode, parent = node.parentElement
      const before = node.data, text = before.trim()
      if (!/[a-zA-Z\p{Script=Han}]/u.test(text) || parent.isContentEditable ||
          parent.closest(skip) || (getComputedStyle(parent).display !== 'contents' &&
          !parent.checkVisibility({visibilityProperty:true,opacityProperty:true}))) continue
      entries.push({node, before, text})
    }
    return entries
  }

  function batches(items, limit) {
    const groups = []
    let group = [], size = 0
    for (const item of items) {
      if (size + item.length > limit || group.length >= 40) {
        if (group.length) groups.push(group)
        group = []
        size = 0
      }
      group.push(item)
      size += item.length
    }
    if (group.length) groups.push(group)
    return groups
  }

  async function translate(target, id) {
    const entries = collect(document.body).filter(({text}) =>
      target === 'zh' ? /[a-zA-Z]/.test(text) : /\p{Script=Han}/u.test(text))
    if (!entries.length) return show('整页翻译', '没有找到需要翻译的文字，请检查翻译方向。')
    active = true
    const translated = new Map()
    for (const entry of entries) {
      entry.parts = entry.text.match(/[\s\S]{1,2200}/gu)
      for (const part of entry.parts) translated.set(part, null)
    }
    const groups = batches(translated.keys(), 2800)
    // Update each node once, when its last required translation is available.
    const ready = new Map()
    const groupIndex = new Map()
    groups.forEach((group, i) => group.forEach(part => groupIndex.set(part, i)))
    for (const entry of entries) {
      const i = Math.max(...entry.parts.map(part => groupIndex.get(part)))
      if (!ready.has(i)) ready.set(i, [])
      ready.get(i).push(entry)
    }
    for (const [i, group] of groups.entries()) {
      show('整页翻译', '正在翻译第 ' + (i+1) + ' / ' + groups.length + ' 批…', true)
      const results = await request('page', group, target)
      if (id !== generation) return
      group.forEach((part, i) => translated.set(part, results[i]))
      for (const {node, before, text, parts} of ready.get(i) || []) {
        if (!node.isConnected || node.data !== before) continue
        const after = before.replace(text, () => parts.map(part => translated.get(part)).join(''))
        originals.set(node, {before, after})
        node.data = after
      }
    }
    if (originals.size) {
      const rows = Array.from(originals.values())
      await record('page', target, rows.map(r=>r.before.trim()).join('\n'), rows.map(r=>r.after.trim()).join('\n'))
    }
    if (generation === id) show('整页翻译', '已翻译 ' + originals.size + ' 处文字', true)
  }

  async function summarize(target, id) {
    const scope = document.querySelector('main, [role=main]') || document.body
    const texts = collect(scope).map(({node,before,text}) => {
      const original = originals.get(node)
      return original?.after === before ? original.before.trim() : text
    })
    if (!texts.length) return show('网页总结', '没有找到可总结的正文')
    let groups = batches(texts.join('\n').match(/[\s\S]{1,12000}/gu), 12000)
    for (;;) {
      const summaries = []
      for (const [i, group] of groups.entries()) {
        show('网页总结', '正在阅读正文… ' + (i+1) + ' / ' + groups.length)
        summaries.push(await request('summary', group.join('\n'), target))
        if (generation !== id) return
      }
      if (summaries.length === 1) {
        await record('summary', target, texts.join('\n'), summaries[0])
        if (generation === id) show('网页总结', summaries[0], false, true)
        return
      }
      groups = batches(summaries.map(s => s.slice(0, 3000)), 12000)
    }
  }

  function run(type, target, text) {
    const id = ++generation
    async function start() {
      if (type === 'page') return translate(target, id)
      if (type === 'summary') return summarize(target, id)
      show('划词翻译', '正在翻译…')
      const output = await request('selection', text, target)
      if (generation === id) await record(type, target, text, output)
      if (generation === id) show('划词翻译', output, false, true)
    }
    start().catch(e => {
      if (generation !== id) return
      active = originals.size > 0
      show('请求失败', e.message, active)
    })
  }

  chrome.runtime.onMessage.addListener(({type, target}, sender, reply) => {
    if (type === 'restore') restore()
    if (type === 'page' || type === 'summary') run(type, target)
    reply(active)
  })

  document.addEventListener('pointerdown', e => {
    if (e.target !== host) {
      ++selectionId
      trigger.hidden = true
    }
  }, true)
  document.addEventListener('pointerup', async e => {
    if (!e.isTrusted || e.target === host || e.target.isContentEditable || e.target.closest(skip)) return
    const selection = getSelection(), text = selection.toString().trim()
    if (!text || !selection.rangeCount || selection.anchorNode?.parentElement?.closest(skip)) return
    const id = ++selectionId
    const rect = selection.getRangeAt(0).getBoundingClientRect()
    const prefs = await request('prefs').catch(() => null)
    if (id !== selectionId || !prefs?.enabled) return
    mount()
    trigger.hidden = false
    trigger.style.left = Math.max(4, Math.min(innerWidth - 44, rect.right)) + 'px'
    trigger.style.top = Math.max(4, Math.min(innerHeight - 44, rect.bottom + 5)) + 'px'
    trigger.onclick = () => {
      if (text.length > 6000) return show('划词翻译', '请一次选择不超过 6000 个字符')
      const target = prefs.autoSelection ? (/\p{Script=Han}/u.test(text) ? 'en' : 'zh') : prefs.target
      run('selection', target, text)
    }
  })
})()
