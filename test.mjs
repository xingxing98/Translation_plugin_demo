import {chromium} from 'playwright-core'
import {createServer} from 'node:http'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {setTimeout as pause} from 'node:timers/promises'
import {mkdirSync} from 'node:fs'
const key = process.env.TEST_KEY
if (!key) throw Error('Set TEST_KEY first')
delete process.env.TEST_KEY
const dir = resolve('extension')
mkdirSync('test-results',{recursive:true})
const browser = await chromium.launchPersistentContext('', {
  executablePath:process.env.CHROME_PATH,channel:'chromium',headless:true,
  args:['--disable-extensions-except='+dir,'--load-extension='+dir]
})
const server = createServer((req,res) => {
  res.setHeader('Content-Type','text/html; charset=utf-8')
  res.end('<main><h1>City library</h1><p>The library opens at nine every morning.</p><a href="#books">Read more</a><h2>城市公园</h2><p>公园每天早上六点开门。</p><input value="User input"><code>let value = true</code></main>')
}).listen(0,'127.0.0.1')
try {
  const worker = browser.serviceWorkers()[0] || await browser.waitForEvent('serviceworker',{timeout:10000})
  const page = browser.pages()[0]
  page.on('pageerror',e=>console.log(e.message))
  await page.goto('http://127.0.0.1:'+server.address().port)
  const cdp = await browser.newCDPSession(page)
  async function ui(selector) {
    const {root} = await cdp.send('DOM.getDocument',{depth:-1,pierce:true})
    const host = root.children.find(n=>n.nodeName==='HTML').children.find(n=>n.shadowRoots)
    if (!host) return null
    const {object} = await cdp.send('DOM.resolveNode',{nodeId:host.shadowRoots[0].nodeId})
    return (await cdp.send('Runtime.callFunctionOn',{objectId:object.objectId,returnByValue:true,
      functionDeclaration:`function(){const el=this.querySelector('${selector}');const r=el.getBoundingClientRect();return el.hidden?null:{text:el.innerText,x:r.x+r.width/2,y:r.y+r.height/2}}`})).result.value
  }
  async function waitForUI(pattern,selector='aside') {
    for(let i=0;i<180;i++) {
      const value=await ui(selector)
      if(value?.text.includes('请求失败')) throw Error(value.text)
      if(value && pattern.test(value.text)) { console.log(value.text);return value }
      await pause(200)
    }
    throw Error('Timeout: '+JSON.stringify(await ui('aside')))
  }
  async function popup() {
    const p = await browser.newPage()
    p.setDefaultTimeout(6000)
    await page.bringToFront()
    await p.goto(new URL('popup.html',worker.url()).href)
    await p.waitForFunction(()=>document.querySelector('#model').value)
    return p
  }
  async function click(id,label) {
    const p = await popup()
    if(label) await p.getByText(label,{exact:true}).waitFor()
    await p.click(id)
    await pause(300)
    if(!p.isClosed()) throw Error(await p.locator('output').innerText())
  }
  const p = await popup()
  await p.locator('form').waitFor()
  await p.locator('#key').fill(key)
  await p.click('#test')
  await p.waitForFunction(()=>!document.querySelector('#test').disabled,null,{timeout:35000})
  const status=await p.locator('output').innerText()
  console.log(status)
  assert.equal(status,'连接成功')
  await p.click('form .primary')
  await p.locator('main').waitFor()
  await p.evaluate(()=>document.activeElement.blur())
  await p.screenshot({path:'test-results/popup.png',clip:{x:0,y:0,width:340,height:await p.evaluate(()=>document.body.offsetHeight)}})
  await p.close()
  for (const [selector,pattern] of [['h1',/图书馆/],['h2',/park/i]]) {
    const original = await page.locator('main').innerText()
    await click('#page','翻译整页')
    await waitForUI(/已翻译/)
    assert.match(await page.locator(selector).innerText(),pattern)
    assert.equal(await page.locator('input').inputValue(),'User input')
    assert.equal(await page.locator('code').innerText(),'let value = true')
    assert.equal(await page.locator('a').getAttribute('href'),'#books')
    await click('#page','恢复原文')
    assert.equal(await page.locator('main').innerText(),original)
    await page.locator(selector).click({clickCount:3})
    const btn=await waitForUI(/译/,'#trigger')
    await page.mouse.click(btn.x,btn.y)
    const card = await waitForUI(pattern)
    await browser.grantPermissions(['clipboard-read','clipboard-write'],{origin:new URL(page.url()).origin})
    const copy = await ui('#action')
    await page.mouse.click(copy.x,copy.y)
    await waitForUI(/已复制/)
    assert.ok(card.text.includes(await page.evaluate(()=>navigator.clipboard.readText())))
    await click('#summary')
    await waitForUI(pattern)
    const settings=await popup()
    await settings.click('#swap')
    await settings.waitForTimeout(150)
    await settings.close()
  }
  const last=await popup()
  await last.click('#enabled')
  await last.waitForTimeout(200)
  await last.close()
  await page.locator('h1').click({clickCount:3})
  await pause(500)
  assert.equal(await ui('#trigger'),null)
  await page.evaluate(()=>{
    for(let i=1;i<=41;i++) {
      const line=document.createElement('p')
      line.textContent='Chapter '+i
      document.body.append(line)
    }
  })
  await click('#page','翻译整页')
  await waitForUI(/已翻译 44/)
  await click('#page','恢复原文')
  assert.equal(await page.locator('body > p').last().innerText(),'Chapter 41')
  console.log('PASS',browser.browser().version())
} finally {
  server.close()
  await browser.close()
}
