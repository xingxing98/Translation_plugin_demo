const $ = selector => document.querySelector(selector)
const title = $('article h3').textContent
const paragraph = $('#body').textContent
const english = 'After sunset, air cools on the slopes and flows into the valley. By dawn, moisture condenses into fog. From the ridge, the peaks look like islands in a sea of clouds.'

function demo(mode) {
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode || (mode === 'original' && button.dataset.mode === 'page')))
  }
  $('#original').hidden = !['page','original'].includes(mode)
  $('#original').textContent = mode === 'page' ? '恢复原文' : '翻译整页'
  $('article h3').textContent = mode === 'page' ? title : 'A Sea of Clouds'
  $('#body').textContent = mode === 'page' ? paragraph : english
  $('aside').hidden = !$('#original').hidden
  if (mode === 'word') {
    $('#body').innerHTML = english.replace('a sea of clouds','<mark>a sea of clouds</mark>')
    $('aside b').textContent = '划词翻译'
    $('aside p').textContent = '云海'
  } else if (mode === 'summary') {
    $('aside b').textContent = '网页总结'
    $('aside p').textContent = '夜间冷空气沉入谷底，清晨水汽凝结成雾，形成云海。'
  }
}
for (const button of document.querySelectorAll('[data-mode]')) {
  button.onclick = () => demo(button.dataset.mode)
}
$('#original').onclick = () => demo($('#original').textContent === '恢复原文' ? 'original' : 'page')
$('#reverse').onclick = () => {
  const flipped = $('.translation').classList.toggle('flipped')
  $('#reverse').setAttribute('aria-pressed', String(flipped))
}

let timer
for (const button of document.querySelectorAll('[data-copy]')) {
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy)
      $('#toast').textContent = '已复制到剪贴板'
    } catch {
      window.prompt('请手动复制', button.dataset.copy)
    }
    clearTimeout(timer)
    timer = setTimeout(() => $('#toast').textContent = '', 2000)
  }
}
