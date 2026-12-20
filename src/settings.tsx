import { useTranslation } from './i18n/useTranslation'
import { languages, locales, resolveLanguage } from './i18n'
import { useEffect, useState } from 'react'
import { Popover } from 'radix-ui'
import { Monitor, Moon, Sun, X } from 'lucide-react'
import { desktop, native } from './desktop'
import { darkPapers, defaults, lightPapers, update, useApp, validateSettings, type Settings } from './state'
import { Modal } from './ui'
import type { Command } from './search'
import { releasesUrl, updateInfo, type useUpdater } from './updater'

type Updater = ReturnType<typeof useUpdater>

const change = <K extends keyof Settings,>(key: K, value: Settings[K]) =>
  update((s) => ({ settings: validateSettings({ ...s.settings, [key]: value }) }))

function PaperPicker({ dark }: { dark: boolean }) {
  const tr = useTranslation()
  const key = dark ? 'darkPaper' : 'lightPaper'
  const selected = useApp(s => s.settings[key])
  return <fieldset className="paper-picker">
    <legend>{tr(dark ? 'paper.dark' : 'paper.light')}</legend>
    <div>{(dark ? darkPapers : lightPapers).map(paper =>
      <button key={paper} aria-pressed={selected === paper} onClick={() => change(key, paper)}>
        <span data-paper={paper} aria-hidden="true">Aa</span>{tr(`paper.${paper}`)}
      </button>)}</div>
    <p>{tr('paper.hint')}</p>
  </fieldset>
}

export function Appearance({ dark }: { dark: boolean }) {
  const tr = useTranslation()
  const { fontSize, fontFamily, theme, layout } = useApp(s => s.settings)
  const serif = '"Noto Serif SC", "STZhongsong", "Songti SC", serif'
  return <Popover.Root>
    <Popover.Trigger className="icon-button appearance-trigger" aria-label={tr('reader.appearance')} title={tr('reader.appearance')}>Aa</Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="appearance menu" align="end" sideOffset={8} collisionPadding={12} aria-label={tr('reader.appearance')}>
        <div className="appearance-row"><strong>{tr('reader.appearance')}</strong>
          <Popover.Close className="icon-button" aria-label={tr('common.close')}><X size={17}/></Popover.Close></div>
        <div className="appearance-row">{tr('settings.fontSize')}
          <div className="switches">
            <button disabled={fontSize <= 12} aria-label={tr('reader.decrease')} onClick={() => change('fontSize', fontSize - 1)}>−</button>
            <output>{fontSize}</output>
            <button disabled={fontSize >= 28} aria-label={tr('reader.increase')} onClick={() => change('fontSize', fontSize + 1)}>+</button>
          </div>
        </div>
        <div className="appearance-row">{tr('settings.fontFamily')}
          <div className="switches">
            <button aria-pressed={!fontFamily} onClick={() => change('fontFamily', '')}>{tr('reader.sans')}</button>
            <button style={{ fontFamily: serif }} aria-pressed={fontFamily === serif} onClick={() => change('fontFamily', serif)}>{tr('reader.serif')}</button>
          </div>
        </div>
        <div className="switches layout-picker" role="group" aria-label={tr('reader.layout')}>
          {(['standard', 'wide', 'full'] as const).map(value =>
            <button key={value} aria-pressed={layout === value} onClick={() => change('layout', value)}>{tr(`layout.${value}`)}</button>)}
        </div>
        <div className="switches" role="group" aria-label={tr('settings.theme')}>
          {([['system', Monitor], ['light', Sun], ['dark', Moon]] as const).map(([value, Icon]) =>
            <button key={value} aria-pressed={theme === value} onClick={() => change('theme', value)}>
              <Icon size={15}/>{tr(`theme.${value}`)}
            </button>)}
        </div>
        <PaperPicker dark={dark}/>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
}

export function SettingsPanel({ close, commands, report, updater, dark }: {
  dark: boolean
  close: () => void; commands: Command[]; report: (message: unknown) => void; updater: Updater
}) {
  const tr = useTranslation()
  const settings = useApp((s) => s.settings)
  const [section, setSection] = useState('appearance')
  const select = <K extends keyof Settings,>(label: string, key: K, options: [string, string][]) =>
    <label className="setting-row"><span>{label}</span><select value={String(settings[key])}
      onChange={(event) => change(key, event.target.value as Settings[K])}>
      {options.map(([value, title]) => <option key={value} value={value}>{title}</option>)}
    </select></label>
  const range = (label: string, key: 'fontSize' | 'lineHeight' | 'paragraphGap' | 'maxWidth', min: number, max: number, step = 1) =>
    <label className="setting-row"><span>{label}</span><input type="range" value={settings[key]} min={min} max={max} step={step}
      onChange={(event) => change(key, Number(event.target.value))}/><output>{settings[key]}</output></label>
  const toggle = (label: string, key: 'autosave' | 'remoteImages' | 'wrapCode' | 'lineNumbers') =>
    <label className="setting-row"><span>{label}</span><input type="checkbox" checked={settings[key]}
      onChange={(event) => change(key, event.target.checked)}/></label>
  const text = (label: string, key: 'fontFamily' | 'codeFont') =>
    <label className="setting-row"><span>{label}</span><input defaultValue={settings[key]} placeholder={tr('settings.systemDefault')}
      onBlur={(event) => change(key, event.target.value)}/></label>
  const options = [['appearance', tr('settings.appearance')], ['files', tr('settings.files')],
    ['keys', tr('settings.shortcuts')], ['about', tr('settings.about')]]
  return <Modal open close={close} title={tr('settings.title')} className="settings-modal">
    <div className="settings-content">
      <nav>{options.map(([id, title]) => <button key={id} className={section === id ? 'selected' : ''}
        onClick={() => setSection(id)}>{title}</button>)}</nav>
      <div className="settings-page" key={section}>
        {section === 'appearance' && <>
          <label className="setting-row"><span>{tr('settings.language')}</span>
            <select value={settings.language} onChange={event => change('language', resolveLanguage(event.target.value))}>
              {languages.map(id => <option key={id} value={id} lang={locales[id].tag}>{locales[id].name}</option>)}
            </select>
          </label>
          {select(tr('settings.theme'), 'theme', [['system', tr('theme.system')], ['light', tr('theme.light')],
            ['dark', tr('theme.dark')]])}
          <PaperPicker dark={dark}/>
          {select(tr('settings.layout'), 'layout', [['standard', tr('layout.standard')], ['wide', tr('layout.wide')], ['full', tr('layout.full')]])}
          {range(tr('settings.fontSize'), 'fontSize', 12, 28)}
          {range(tr('settings.lineHeight'), 'lineHeight', 1.3, 2.5, .05)}
          {range(tr('settings.paragraphGap'), 'paragraphGap', 4, 32)}
          {range(tr('settings.maxWidth'), 'maxWidth', 520, 2000, 20)}
          {text(tr('settings.fontFamily'), 'fontFamily')}
          {text(tr('settings.codeFont'), 'codeFont')}
          <label className="setting-row"><span>{tr('settings.accent')}</span>
            <input type="color" value={settings.accent || (dark ? '#8cd1ad' : settings.lightPaper === 'sepia' ? '#a24f2f' : '#21634d')} onChange={(e) => change('accent', e.target.value)}/>
            <button onClick={() => change('accent', '')}>{tr('settings.reset')}</button></label>
          <label className="setting-field">{tr('settings.css')}<textarea defaultValue={settings.css}
            placeholder="h1 { letter-spacing: -0.02em; }" rows={4} onBlur={(e) => change('css', e.target.value)}/></label>
        </>}
        {section === 'files' && <>
          {toggle(tr('settings.autosave'), 'autosave')}
          {toggle(tr('settings.remoteImages'), 'remoteImages')}
          {toggle(tr('settings.wrapCode'), 'wrapCode')}
          {toggle(tr('settings.lineNumbers'), 'lineNumbers')}
          <label className="setting-field">{tr('settings.ignored')}
            <textarea rows={6} defaultValue={settings.ignored.join('\n')} onBlur={(e) =>
              change('ignored', e.target.value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean))}/></label>
        </>}
        {section === 'keys' && commands.filter((command) => command.key).map((command) =>
          <label key={command.id} className="setting-row"><span>{command.title}</span>
            <input aria-label={command.title} key={settings.keys[command.id] ?? command.key} defaultValue={settings.keys[command.id] ?? command.key}
              onBlur={(event) => {
                const value = event.target.value.trim()
                const key = value.toLowerCase()
                if (value && commands.some((other) => other.id !== command.id &&
                  (settings.keys[other.id] ?? other.key)?.toLowerCase() === key)) {
                  event.target.value = settings.keys[command.id] ?? command.key ?? ''
                  report(tr('settings.keyConflict'))
                  return
                }
                const keys = { ...settings.keys }
                if (value) keys[command.id] = value
                else delete keys[command.id]
                change('keys', keys)
              }}/></label>)}
        {section === 'about' && <About updater={updater} report={report}/>}
      </div>
    </div>
    <footer className="modal-footer">
      <button className="secondary" onClick={() => void native.importSettings().then((value) => {
        if (value) update({ settings: validateSettings(value) })
      }).catch(report)}>{tr('settings.import')}</button>
      <button className="secondary" onClick={() => void native.exportText('settings', 'leafnote-settings.json', JSON.stringify(settings, null, 2)).catch(report)}>
        {tr('settings.export')}</button>
      <button className="secondary" onClick={() => update({ settings: defaults })}>{tr('settings.defaults')}</button>
    </footer>
  </Modal>
}

function About({ updater, report }: { updater: Updater; report: (message: unknown) => void }) {
  const tr = useTranslation()
  const [info, setInfo] = useState<Awaited<ReturnType<typeof updateInfo>>>()
  useEffect(() => {
    let active = true
    void updateInfo().then((result) => { if (active) setInfo(result) }).catch((error) => { if (active) report(error) })
    return () => { active = false }
  }, [report])
  const { status } = updater
  const message = {
    idle: info && !info.available ? tr('update.manual') : '',
    checking: tr('update.checking'),
    downloading: tr('update.downloading'),
    saving: tr('update.saving'),
    installing: tr('update.installing'),
    latest: tr('update.latest'),
    error: status.stage === 'error' ? {
      checking: tr('update.checkError'),
      downloading: /signature|pubkey|public key/i.test(status.detail) ?
        tr('update.signatureError') :
        tr('update.downloadError'),
      saving: tr('update.saveError'),
      installing: tr('update.installError'),
    }[status.failedAt] : '',
  }[status.stage]
  return <div className="about">
    <strong>LeafNote</strong>{info && <span>v{info.version}</span>}
    <p>{tr('about.description')}</p>
    <div className="about-actions">
      <button className="secondary" disabled={!info?.available || updater.busy} onClick={() => void updater.run()}>{tr('update.action')}</button>
      <a href={releasesUrl} target="_blank" rel="noreferrer" onClick={(event) => {
        if (!desktop) return
        event.preventDefault()
        void native.openUrl(releasesUrl).catch(report)
      }}>{tr('update.releases')}</a>
    </div>
    {message && <p role="status" className={status.stage === 'error' ? 'update-error' : undefined}
      title={status.stage === 'error' ? status.detail : undefined}>{message}
      {'version' in status && status.version ? ' v' + status.version : ''}</p>}
    {status.stage === 'downloading' && <progress aria-label={tr('update.progress')} max={100} value={status.percent}/>}
  </div>
}
