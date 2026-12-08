import { useState } from 'react'
import { native } from './desktop'
import { defaults, update, useApp, validateSettings, type Settings } from './state'
import { Modal } from './ui'
import type { Command } from './search'

export function SettingsPanel({ close, commands, report, tr }: {
  close: () => void; commands: Command[]; report: (message: unknown) => void; tr: (zh: string, en: string) => string
}) {
  const settings = useApp((s) => s.settings)
  const [section, setSection] = useState('appearance')
  const change = <K extends keyof Settings,>(key: K, value: Settings[K]) =>
    update((s) => ({ settings: validateSettings({ ...s.settings, [key]: value }) }))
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
    <label className="setting-row"><span>{label}</span><input defaultValue={settings[key]} placeholder={tr('系统默认', 'System default')}
      onBlur={(event) => change(key, event.target.value)}/></label>
  const options = [['appearance', tr('外观与阅读', 'Appearance')], ['files', tr('文件与编辑', 'Files and editing')],
    ['keys', tr('快捷键', 'Shortcuts')], ['about', tr('关于', 'About')]]
  return <Modal open close={close} title={tr('设置', 'Settings')} className="settings-modal">
    <div className="settings-content">
      <nav>{options.map(([id, title]) => <button key={id} className={section === id ? 'selected' : ''}
        onClick={() => setSection(id)}>{title}</button>)}</nav>
      <div className="settings-page" key={section}>
        {section === 'appearance' && <>
          {select(tr('语言', 'Language'), 'language', [['zh', '简体中文'], ['en', 'English']])}
          {select(tr('主题', 'Theme'), 'theme', [['system', tr('跟随系统', 'System')], ['light', tr('浅色', 'Light')],
            ['dark', tr('深色', 'Dark')], ['paper', tr('护眼', 'Paper')]])}
          {select(tr('阅读宽度', 'Reading layout'), 'layout', [['standard', tr('标准', 'Standard')], ['wide', tr('宽屏', 'Wide')], ['full', tr('全宽', 'Full width')]])}
          {range(tr('正文字号', 'Body font size'), 'fontSize', 12, 28)}
          {range(tr('行高', 'Line height'), 'lineHeight', 1.3, 2.5, .05)}
          {range(tr('段落间距', 'Paragraph spacing'), 'paragraphGap', 4, 32)}
          {range(tr('宽屏最大宽度', 'Maximum wide width'), 'maxWidth', 520, 2000, 20)}
          {text(tr('正文字体', 'Body font'), 'fontFamily')}
          {text(tr('代码字体', 'Code font'), 'codeFont')}
          <label className="setting-row"><span>{tr('自定义主题强调色', 'Custom theme accent')}</span>
            <input type="color" value={settings.accent || '#6486a6'} onChange={(e) => change('accent', e.target.value)}/>
            <button onClick={() => change('accent', '')}>{tr('重置', 'Reset')}</button></label>
          <label className="setting-field">{tr('正文自定义 CSS', 'Custom reader CSS')}<textarea defaultValue={settings.css}
            placeholder="h1 { letter-spacing: -0.02em; }" rows={4} onBlur={(e) => change('css', e.target.value)}/></label>
        </>}
        {section === 'files' && <>
          {toggle(tr('自动保存', 'Autosave'), 'autosave')}
          {toggle(tr('加载网络图片', 'Load remote images'), 'remoteImages')}
          {toggle(tr('代码自动换行', 'Wrap code'), 'wrapCode')}
          {toggle(tr('代码行号', 'Code line numbers'), 'lineNumbers')}
          <label className="setting-field">{tr('忽略名称，每行一个', 'Ignored names, one per line')}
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
                  report(tr('该快捷键已被占用', 'This shortcut is already assigned'))
                  return
                }
                const keys = { ...settings.keys }
                if (value) keys[command.id] = value
                else delete keys[command.id]
                change('keys', keys)
              }}/></label>)}
        {section === 'about' && <div className="about"><strong>LeafNote</strong><span>0.1.0</span>
          <p>{tr('本地 Markdown 桌面阅读器', 'Local Markdown desktop reader')}</p></div>}
      </div>
    </div>
    <footer className="modal-footer">
      <button className="secondary" onClick={() => void native.importSettings().then((value) => {
        if (value) update({ settings: validateSettings(value) })
      }).catch(report)}>{tr('导入设置', 'Import settings')}</button>
      <button className="secondary" onClick={() => void native.exportText('settings', 'leafnote-settings.json', JSON.stringify(settings, null, 2)).catch(report)}>
        {tr('导出设置', 'Export settings')}</button>
      <button className="secondary" onClick={() => update({ settings: defaults })}>{tr('恢复默认', 'Restore defaults')}</button>
    </footer>
  </Modal>
}
