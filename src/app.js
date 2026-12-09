const STATE = require('STATE')
const statedb = STATE(__filename)
const { get } = statedb(defaults)
const net = require('net')
const DOCS = require('DOCS')
const docs_admin = DOCS(__filename)().admin

const topnav = require('topnav')
const header = require('header')
const footer = require('footer')
const theme_widget = require('devkit')
// site sections, in page order
const sections = { topnav, header, footer }

module.exports = app

async function app (opts, invite) {
  const { id, sdb } = await get(opts.sid)
  const { drive } = sdb
  const on = {
    style: inject,
    devkit: show_devkit
  }
  const el = document.createElement('div')
  const shadow = el.attachShadow({ mode: 'closed' })
  shadow.innerHTML = `
  <div id="top" class="wrap site"></div>
  <aside class="devkit"></aside>
  <button class="devkit-toggle">devkit</button>`
  const sheet = new CSSStyleSheet()
  shadow.adoptedStyleSheets = [sheet]
  const site = shadow.querySelector('.site')
  const devkit = shadow.querySelector('.devkit')
  const toggle = shadow.querySelector('.devkit-toggle')
  toggle.onclick = ontoggle_click
  const status = { devkit_open: false }

  const { io, _ } = net(id)
  io.on = {
    up: io_up(),
    theme_widget: io_theme_widget()
  }
  for (const name of Object.keys(sections)) io.on[name] = io_section(name)

  const subs = await sdb.watch(onbatch)

  // invites before io.accept: net holds what is sent to a child until the child accepts
  const section_invites = {}
  for (const name of Object.keys(sections)) section_invites[name] = io.invite(name, { app: id })
  const devkit_sub = find_sub('devkit')
  const theme_widget_invite = devkit_sub ? io.invite('theme_widget', { up: id }) : null
  if (invite) io.accept(invite)

  for (const [name, make] of Object.entries(sections)) {
    const sub = find_sub(name)
    if (!sub) { console.error(`app: no sub found for "${name}"`); continue }
    site.append(await make({ ...sub }, section_invites[name]))
  }
  if (devkit_sub) devkit.append(await theme_widget({ ...devkit_sub }, theme_widget_invite))
  else console.error('app: no sub found for "devkit", devkit will not render')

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
  function show_devkit ([state]) {
    const { open } = typeof state === 'string' ? JSON.parse(state) : state
    status.devkit_open = open
    el.classList.toggle('devkit-open', open)
    toggle.textContent = open ? 'close devkit' : 'devkit'
  }
  function ontoggle_click () {
    drive.put('devkit/state.json', { open: !status.devkit_open })
  }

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
    const handlers = {
      state_entries: forward_devkit
    }
    return function onmessage_from_page (msg) {
      const handler = handlers[msg.type] || fail_message
      handler(msg)
    }
  }
  function forward_devkit (msg) {
    if (!_.theme_widget) return
    _.theme_widget(msg.type, msg.head ? { cause: msg.head } : {}, msg.data)
  }
  function forward_up (msg) {
    if (!_.up) return
    _.up(msg.type, msg.head ? { cause: msg.head } : {}, msg.data)
  }

  function io_theme_widget () {
    const handlers = {
      set_docs_mode: msg => docs_admin.set_docs_mode(msg.data.active),
      set_doc_display_handler: msg => docs_admin.set_doc_display_handler(msg.data.callback),
      focused_app_changed: send_actions,
      admin_put: forward_up,
      admin_register_dataset: forward_up,
      admin_switch_dataset: forward_up
    }
    return function onmessage_from_devkit (msg) {
      const handler = handlers[msg.type] || fail_message
      handler(msg)
    }
  }
  function send_actions (msg) {
    const actions = get_actions(msg.data.sid)
    const refs = { cause: msg.head }
    _.theme_widget('update_actions_for_app', refs, actions)
    _.theme_widget('update_quick_actions_for_app', refs, actions)
    _.theme_widget('update_steps_wizard_for_app', refs, actions)
  }
  // DOCS throws for a sid without registered actions (DOCS/index.js:45), the site sections have none yet
  function get_actions (sid) {
    try { return docs_admin.get_actions(sid) } catch (e) { return [] }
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
  const devkit_datasets = [
    'commands', 'icons', 'scroll', 'actions', 'hardcons', 'files', 'highlight',
    'active_tab', 'entries', 'runtime', 'mode', 'flags', 'keybinds', 'undo',
    'focused', 'temp_actions', 'temp_quick_actions', 'prefs', 'variables',
    'data', 'docs_style', 'docs'
  ]
  const mapping = { style: 'style' }
  const drive = {
    'style/': {
      'app.css': { $ref: 'app.css' }
    },
    'content/': {},
    // tabs inside devkit maps a "count" dataset up to the root
    'count/': {},
    'devkit/': {
      'state.json': { raw: { open: true } }
    }
  }
  for (const name of devkit_datasets) {
    mapping[name] = name
    drive[`${name}/`] = {}
  }
  return {
    api,
    _: {
      net: { $: '' },
      DOCS: { $: '' },
      topnav: { $: '' },
      header: { $: '' },
      footer: { $: '' },
      devkit: { $: '' }
    },
    drive: {}
  }
  function api () {
    return {
      _: {
        net: { 0: '' },
        DOCS: { 0: '' },
        topnav: section(),
        header: section(),
        footer: section(),
        devkit: { $: '', 0: '', mapping }
      },
      drive
    }
  }
}
