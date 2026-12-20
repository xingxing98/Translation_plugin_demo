// Serialize read-modify-write operations from concurrent tabs.
let pending = Promise.resolve()
function enqueue(operation) {
  const next = pending.then(operation)
  pending = next.catch(() => {})
  return next
}

async function saveRecord(data, target, sender) {
  const {remember, records} = await chrome.storage.local.get({remember:true, records:[]})
  if (!remember || !['selection','page','summary'].includes(data.kind)) return
  records.unshift({
    id:crypto.randomUUID(), time:Date.now(), site:new URL(sender.url).hostname,
    target, kind:data.kind, source:data.source, output:data.output
  })
  await chrome.storage.local.set({records:records.slice(0,100)})
}

async function erase(id) {
  const {records} = await chrome.storage.local.get({records:[]})
  await chrome.storage.local.set({records:id ? records.filter(row=>row.id !== id) : []})
}

async function countUsage(usage) {
  const {stats} = await chrome.storage.local.get({stats:{days:{}, all:{}}})
  const now = new Date()
  const key = [now.getFullYear(), now.getMonth()+1, now.getDate()].join('-')
  const day = stats.days[key] ||= {}
  const number = n => Number.isSafeInteger(n) && n >= 0 ? n : null
  const input = number(usage?.prompt_tokens)
  const output = number(usage?.completion_tokens)
  const total = number(usage?.total_tokens) ?? (input != null && output != null ? input + output : null)
  for (const bucket of [day, stats.all]) {
    const values = {input, output, total, calls:1, missing:Number(total == null || input == null || output == null)}
    for (const [name, amount] of Object.entries(values)) {
      bucket[name] = (bucket[name] || 0) + (amount || 0)
    }
  }
  await chrome.storage.local.set({stats})
}
