const types = {selection:'划词翻译', page:'整页翻译', summary:'网页总结'}
let records = [], stats = {days:{},all:{}}

function navigate() {
  const settings = location.hash === '#config'
  $('#overview').hidden = settings
  $('#config').hidden = !settings
  for (const a of document.links) a.classList.toggle('active', (a.hash === '#config') === settings)
}
window.onhashchange = navigate
navigate()

function direction(target) {
  $('#target').value = target
  $('#source').value = target === 'zh' ? 'en' : 'zh'
}
function change(target) {
  direction(target)
  return chrome.storage.local.set({target})
}
$('#swap').onclick = $('#source').onchange = () => change($('#target').value === 'zh' ? 'en' : 'zh')
$('#target').onchange = e => change(e.target.value)
for (const name of ['remember','autoSelection']) {
  $('#'+name).onchange = e => chrome.storage.local.set({[name]:e.target.checked})
}
$('form').oninput = () => notice()
$('form').onsubmit = async e => {
  e.preventDefault()
  try {
    await chrome.storage.local.set(config())
    notice('配置已保存')
  } catch (e) { notice(e.message,true) }
}

function element(tag, text) {
  const el = document.createElement(tag)
  if (text != null) el.textContent = text
  return el
}

function report() {
  const days = []
  for (let i=6; i>=0; i--) {
    const d = new Date()
    d.setDate(d.getDate()-i)
    const key = [d.getFullYear(), d.getMonth()+1, d.getDate()].join('-')
    days.push({label:i ? (d.getMonth()+1)+'/'+d.getDate() : '今天', values:stats.days[key] || {}})
  }
  const period = $('#range').value
  const count = name => period === 'all' ? stats.all[name] || 0 :
    days.slice(-Number(period)).reduce((sum,d)=>sum+(d.values[name] || 0),0)
  for (const name of ['total','input','output','calls']) {
    $('#'+name).textContent = count(name).toLocaleString('zh-CN')
  }
  const missing = count('missing')
  $('#note').textContent = '按接口返回的用量统计，包含测试连接。' +
    (missing ? '有 '+missing+' 次请求未返回完整用量，缺失项未计入。' : '')
  const max = Math.max(1,...days.map(d=>d.values.total || 0))
  $('#chart').replaceChildren(...days.map(({label, values})=>{
    const col = element('div')
    const bar = element('i')
    const value = values.total || 0
    bar.style.height = (value ? Math.max(5,76*value/max) : 2)+'px'
    col.title = label+' · '+value+' Token'
    col.append(value.toLocaleString('zh-CN',{notation:'compact'}),bar,label)
    return col
  }))
}
$('#range').onchange = report

async function erase(id) {
  const result = await chrome.runtime.sendMessage({type:'erase',data:id})
  if (result.error) alert(result.error)
}
$('#clear').onclick = () => $('dialog').showModal()
$('#cancel').onclick = () => $('dialog').close()
$('#confirm').onclick = async () => {
  await erase(null)
  $('dialog').close()
}

function render() {
  const term = $('#search').value.trim().toLowerCase()
  const kind = $('#kind').value
  const matches = records.filter(r=>(!kind || r.kind===kind) &&
    [r.site,r.source,r.output].some(s=>s.toLowerCase().includes(term)))
  const open = new Set([...document.querySelectorAll('details[open]')].map(el=>el.id))
  const list = $('#records')
  list.replaceChildren()
  $('#clear').disabled = !records.length
  $('#limit').textContent = ($('#remember').checked ? '本机保留最近 100 条记录' : '已暂停记录')+' · 当前显示 '+matches.length+' 条'
  if (!matches.length) {
    const empty = element('div',records.length ? '没有匹配的记录' : '暂无历史记录')
    empty.className = 'empty'
    list.append(empty)
  }
  for (const row of matches) {
    const details = element('details')
    details.id = row.id
    details.open = open.has(row.id)
    const heading = element('summary')
    const when = new Date(row.time).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
    const lang = row.target==='zh' ? '中文' : '英文'
    const route = row.kind==='summary' ? lang : (row.target==='zh'?'英文':'中文')+' → '+lang
    heading.append(element('b',types[row.kind]),element('span',row.source.slice(0,160)),route,element('time',when))
    const content = element('section')
    const footer = element('footer')
    const remove = element('button','删除记录')
    remove.className = 'text'
    remove.onclick = () => erase(row.id)
    footer.append(remove)
    content.append(element('p','原文 · '+row.site),row.source,element('p',row.kind==='summary'?'总结':'译文'),row.output,footer)
    details.append(heading,content)
    list.append(details)
  }
}
$('#search').oninput = $('#kind').onchange = render

chrome.storage.local.onChanged.addListener(changes=>{
  if (changes.target) direction(changes.target.newValue)
  for (const name of ['remember','autoSelection']) {
    if (changes[name]) $('#'+name).checked = changes[name].newValue
  }
  for (const name of ['base','key','model']) {
    if (changes[name]) $('#'+name).value = changes[name].newValue
  }
  if (changes.stats) {
    stats = changes.stats.newValue
    report()
  }
  if (changes.records) records = changes.records.newValue
  if (changes.records || changes.remember) render()
})
chrome.storage.local.get([...preferenceKeys,'records','stats']).then(c=>{
  fillConfig(c)
  direction(c.target || 'zh')
  $('#remember').checked = c.remember !== false
  $('#autoSelection').checked = c.autoSelection !== false
  records = c.records || []
  stats = c.stats || stats
  report()
  render()
  if (!c.key && !location.hash) location.hash = 'config'
})
setInterval(report,60000)
