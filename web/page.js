const STATE = require('STATE')
const statedb = STATE(__filename)
const admin = statedb.admin()
const { id, sdb } = statedb(defaults)
const { drive } = sdb
const net = require('net')
const DOCS = require('DOCS')
const docs_admin = DOCS(__filename)().admin
const app = require('..')
const theme_widget = require('devkit')
const sheet = new CSSStyleSheet()
config().then(boot)

async function config () {
  const html = document.documentElement
  const meta = document.createElement('meta')
  const icons = './src/node_modules/assets/images/favicon/'
  const font = 'https://fonts.googleapis.com/css?family=Nunito:300,400,700,900|Slackey&display=swap'
  html.setAttribute('lang', 'en')
  meta.setAttribute('name', 'viewport')
  meta.setAttribute('content', 'width=device-width,initial-scale=1.0')
  document.head.append(meta)
  document.head.insertAdjacentHTML('beforeend', `
    <link rel="apple-touch-icon" sizes="180x180" href="${icons}apple-touch-icon.png">
    <link rel="icon" type="image/png" sizes="32x32" href="${icons}favicon-32x32.png">
    <link rel="icon" type="image/png" sizes="16x16" href="${icons}favicon-16x16.png">
    <link rel="manifest" href="${icons}site.webmanifest">
    <link href="${font}" rel="stylesheet" type="text/css">`)
  document.title = 'Playproject.io'
  document.body.removeAttribute('style')
  document.adoptedStyleSheets = [sheet]
  await document.fonts.ready
}

async function boot () {
  const on = {
    style: inject,
    devkit: show_devkit
  }
  const { io, _ } = net(id)
  io.on = {
    app: io_app(),
    theme_widget: io_theme_widget()
  }
  const el = document.body
  const shadow = el.attachShadow({ mode: 'closed' })
  shadow.innerHTML = `
  <div class="site"></div>
  <aside class="devkit"></aside>
  <button class="devkit-toggle">devkit</button>`
  shadow.adoptedStyleSheets = [sheet]
  const site = shadow.querySelector('.site')
  const devkit = shadow.querySelector('.devkit')
  const toggle = shadow.querySelector('.devkit-toggle')
  toggle.onclick = ontoggle_click
  const status = { devkit_open: false }
  const subs = await sdb.watch(onbatch)
  const opts = find_sub('..')
  const devkit_sub = find_sub('devkit')
  const theme_widget_invite = devkit_sub ? io.invite('theme_widget', { up: id }) : null
  site.append(await app(opts, io.invite('app', { up: id })))
  if (devkit_sub) devkit.append(await theme_widget({ ...devkit_sub }, theme_widget_invite))
  else console.error('page: no sub found for "devkit", devkit will not render')
  send_state_entries()
  admin.on(send_state_entries)

  // subs are found by type, not by position, so a different order from STATE can't mix them up
  function find_sub (name) { return subs.find(sub => sub.type && sub.type.endsWith(`>${name}`)) }

  function send_state_entries () {
    if (!_.theme_widget) return
    _.theme_widget('state_entries', {}, { root: id, entries: sdb.admin.get_all() })
  }

  async function onbatch (batch) {
    for (const { type, paths } of batch) {
      const data = await Promise.all(paths.map(path => drive.get(path).then(file => file.raw)))
      const func = on[type] || fail
      func(data, type)
    }
  }
  function fail (data, type) { console.warn('page: invalid batch', { cause: { data, type } }) }
  function show_devkit ([state]) {
    const { open } = typeof state === 'string' ? JSON.parse(state) : state
    status.devkit_open = open
    el.classList.toggle('devkit-open', open)
    toggle.textContent = open ? 'close devkit' : 'devkit'
  }
  function ontoggle_click () {
    drive.put('devkit/state.json', { open: !status.devkit_open })
  }

  function io_app () {
    const handlers = {}
    return function onmessage_from_app (msg) {
      const handler = handlers[msg.type] || fail_message
      handler(msg)
    }
    function fail_message (msg) { console.warn('page: unhandled message from app', msg) }
  }

  function io_theme_widget () {
    const handlers = {
      set_docs_mode: msg => docs_admin.set_docs_mode(msg.data.active),
      set_doc_display_handler: msg => docs_admin.set_doc_display_handler(msg.data.callback),
      focused_app_changed: send_actions,
      admin_put: handle_admin_put,
      admin_register_dataset: handle_admin_register_dataset,
      admin_switch_dataset: handle_admin_switch_dataset
    }
    return function onmessage_from_devkit (msg) {
      const handler = handlers[msg.type] || fail_message
      handler(msg)
    }

    async function handle_admin_put (msg) {
      const { path, value } = msg.data || {}
      if (!path) return
      try {
        await sdb.admin.drive.put(path, value)
      } catch (err) {
        console.error('page: admin_put failed', err)
      }
    }
    function handle_admin_register_dataset (msg) {
      const { type, name, dataset } = msg.data || {}
      if (!type || !name || !dataset) return
      sdb.admin.register({ type, name, dataset })
      send_state_entries()
    }
    function handle_admin_switch_dataset (msg) {
      const { type, name } = msg.data || {}
      if (!type) return
      sdb.admin.swtch({ type, name })
      send_state_entries()
    }
    function fail_message (msg) { console.warn('page: unhandled message from devkit', msg) }
  }
  function send_actions (msg) {
    const actions = get_actions(msg.data.sid)
    const refs = { cause: msg.head }
    _.theme_widget('update_actions_for_app', refs, actions)
    _.theme_widget('update_quick_actions_for_app', refs, actions)
    _.theme_widget('update_steps_wizard_for_app', refs, actions)
  }
  // DOCS throws for a sid without registered actions (DOCS/index.js:45),
  // the site sections have none yet
  function get_actions (sid) {
    try { return docs_admin.get_actions(sid) } catch (e) { return [] }
  }
}
function inject (data) { sheet.replaceSync(data.join('\n')) }

function defaults () {
  // every dataset of app and devkit has to be mapped to a dataset of the page
  // tabs inside devkit maps a "count" dataset up to the root
  const datasets = [
    'style', 'content', 'count', 'devkit',
    'commands', 'icons', 'scroll', 'actions', 'hardcons', 'files', 'highlight',
    'active_tab', 'entries', 'runtime', 'mode', 'flags', 'keybinds', 'undo',
    'focused', 'temp_actions', 'temp_quick_actions', 'prefs', 'variables',
    'data', 'docs_style', 'docs', 'panels'
  ]
  const mapping = {}
  const drive = {}
  for (const name of datasets) {
    mapping[name] = name
    drive[`${name}/`] = {}
  }
  drive['style/'] = {
    'demo.css': { $ref: 'demo.css' },
    // the page's own style for the devkit panel, the $ref is relative to web/
    'devkit.css': { $ref: 'devkit.css' }
  }
  drive['devkit/'] = {
    'state.json': { raw: { open: true } }
  }
  return {
    _: {
      net: 0,
      DOCS: 0,
      '..': { $: '', 0: '', mapping },
      devkit: { $: '', 0: '', mapping }
    },
    drive
  }
}
