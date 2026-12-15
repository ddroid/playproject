const STATE = require('STATE')
const statedb = STATE(__filename)
const { get } = statedb(defaults)
const net = require('net')

const topnav = require('topnav')
const header = require('header')
const footer = require('footer')
// site sections, in page order
const sections = { topnav, header, footer }

module.exports = app

async function app (opts, invite) {
  const { id, sdb } = await get(opts.sid)
  const { drive } = sdb
  const on = {
    style: inject
  }
  const el = document.createElement('div')
  const shadow = el.attachShadow({ mode: 'closed' })
  shadow.innerHTML = `
  <div id="top" class="wrap site"></div>`
  const sheet = new CSSStyleSheet()
  shadow.adoptedStyleSheets = [sheet]
  const site = shadow.querySelector('.site')

  const { io } = net(id)
  io.on = {
    up: io_up()
  }
  for (const name of Object.keys(sections)) io.on[name] = io_section(name)

  const subs = await sdb.watch(onbatch)

  // invites before io.accept: net holds what is sent to a child until the child accepts
  const section_invites = {}
  for (const name of Object.keys(sections)) section_invites[name] = io.invite(name, { app: id })
  if (invite) io.accept(invite)

  for (const [name, make] of Object.entries(sections)) {
    const sub = find_sub(name)
    if (!sub) { console.error(`app: no sub found for "${name}"`); continue }
    site.append(await make({ ...sub }, section_invites[name]))
  }

  return el

  // subs are found by type, not by position, so a different order from STATE can't mix them up
  function find_sub (name) { return subs.find(sub => sub.type && sub.type.endsWith(`>${name}`)) }

  async function onbatch (batch) {
    for (const { type, paths } of batch) {
      const data = await Promise.all(paths.map(path => drive.get(path).then(file => file.raw)))
      const func = on[type] || fail
      func(data, type)
    }
  }
  function fail (data, type) { console.warn('app: invalid batch', { cause: { data, type } }) }
  function inject (data) { sheet.replaceSync(data.join('\n')) }

  function io_section (name) {
    return function onmessage_from_section (msg) {
      const handlers = { jump }
      const handler = handlers[msg.type] || fail_message
      handler(msg)
    }
  }
  function jump (msg) {
    const { to } = msg.data
    const target = shadow.querySelector('#' + to)
    if (!target) return console.error(`app: section "${to}" is not on the page yet`)
    target.scrollIntoView({ behavior: 'smooth' })
  }

  function io_up () {
    const handlers = {}
    return function onmessage_from_page (msg) {
      const handler = handlers[msg.type] || fail_message
      handler(msg)
    }
  }
  function fail_message (msg) { console.warn('app: unhandled message', msg) }
}

function defaults () {
  function section () {
    return {
      $: '',
      0: '',
      mapping: { style: 'style', content: 'content' }
    }
  }
  const drive = {
    'style/': {
      'app.css': { $ref: 'app.css' }
    },
    'content/': {}
  }
  return {
    api,
    _: {
      net: { $: '' },
      topnav: { $: '' },
      header: { $: '' },
      footer: { $: '' }
    },
    drive: {}
  }
  function api () {
    return {
      _: {
        net: { 0: '' },
        topnav: section(),
        header: section(),
        footer: section()
      },
      drive
    }
  }
}
