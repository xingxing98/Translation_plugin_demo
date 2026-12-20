const $ = selector => document.querySelector(selector)
let target, translated = false

function notice(message = '', error = false) {
  $('output').textContent = message
  $('output').className = error ? 'error' : ''
}

function showSettings(open) {
  $('form').hidden = !open
  $('main').hidden = open
  $('#settings').innerHTML = open ? '返回' : settingsIcon
  $('#settings').ariaLabel = open ? '返回' : '接口设置'
  notice()
}
const settingsIcon = $('#settings').innerHTML
$('#settings').onclick = () => showSettings($('form').hidden)

function updateLanguage() {
  $('#from').textContent = target === 'zh' ? 'English' : '简体中文'
  $('#to').textContent = target === 'zh' ? '简体中文' : 'English'
}

async function send(type) {
  const [tab] = await chrome.tabs.query({active:true, currentWindow:true})
  if (!/^https?:/.test(tab?.url)) throw Error()
  const message = {type, target}
  try {
    return await chrome.tabs.sendMessage(tab.id, message)
  } catch {
    await chrome.scripting.executeScript({target:{tabId:tab.id}, files:['page.js']})
    return chrome.tabs.sendMessage(tab.id, message)
  }
}

function updatePage(active) {
  translated = active
  $('#page span').textContent = active ? '恢复原文' : '翻译整页'
}

async function run(type) {
  try {
    if (!(await chrome.storage.local.get('key')).key) {
      showSettings(true)
      return notice('请填写并保存接口配置', true)
    }
    await send(type)
    window.close()
  } catch { notice('请切换到普通网页后重试', true) }
}

$('#page').onclick = () => run(translated ? 'restore' : 'page')
$('#summary').onclick = () => run('summary')
$('#enabled').onchange = e => chrome.storage.local.set({enabled:e.target.checked})
$('#swap').onclick = async () => {
  target = target === 'zh' ? 'en' : 'zh'
  updateLanguage()
  await chrome.storage.local.set({target})
  notice('译文和总结将使用' + $('#to').textContent)
}

function config() {
  const url = new URL($('#base').value.trim())
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))) {
    throw Error('请填写 HTTPS 地址或本机 HTTP 地址，不含查询参数')
  }
  const key = $('#key').value.trim(), model = $('#model').value.trim()
  if (!key || !model) throw Error('请填写密钥和模型')
  return {base:url.href.replace(/\/+$/, ''), key, model}
}

$('form').onsubmit = async e => {
  e.preventDefault()
  try {
    await chrome.storage.local.set(config())
    showSettings(false)
    notice('设置已保存')
  } catch (e) { notice(e.message, true) }
}
$('#test').onclick = async () => {
  if (!$('form').reportValidity()) return
  try {
    $('#test').disabled = true
    notice('正在测试连接…')
    const result = await chrome.runtime.sendMessage({type:'test', data:config()})
    notice(result.error || '连接成功', !!result.error)
  } catch (e) { notice(e.message, true) }
  finally { $('#test').disabled = false }
}

chrome.storage.local.get(null).then(c => {
  $('#base').value = c.base || 'https://api.deepseek.com'
  $('#model').value = c.model || 'deepseek-v4.1-flash'
  $('#key').value = c.key || ''
  $('#enabled').checked = c.enabled !== false
  target = c.target || 'zh'
  updateLanguage()
  showSettings(!c.key)
  send('status').then(updatePage).catch(() => {})
})
