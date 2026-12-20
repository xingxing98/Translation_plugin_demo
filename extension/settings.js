const $ = selector => document.querySelector(selector)
function notice(message = '', error = false) {
  $('output').textContent = message
  $('output').className = error ? 'error' : ''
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

const preferenceKeys = ['base','model','key','enabled','target','autoSelection','remember']
function fillConfig(c) {
  $('#base').value = c.base || 'https://api.deepseek.com'
  $('#model').value = c.model || 'deepseek-v4.1-flash'
  $('#key').value = c.key || ''
}
