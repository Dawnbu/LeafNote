import { Dialog, DropdownMenu } from 'radix-ui'
import { useTranslation } from './i18n/useTranslation'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'

export function Modal({ open, close, title, children, className = '' }: {
  open: boolean; close: () => void; title: string; children: ReactNode; className?: string
}) {
  const tr = useTranslation()
  return <Dialog.Root open={open} onOpenChange={(value) => !value && close()}>
    <Dialog.Portal>
      <Dialog.Overlay className="overlay"/>
      <Dialog.Content className={'modal ' + className} aria-describedby={undefined} onOpenAutoFocus={(event) => {
        const preferred = document.querySelector<HTMLElement>('.modal [data-autofocus]')
        if (preferred) { event.preventDefault(); preferred.focus() }
      }}>
        <div className="modal-head"><Dialog.Title>{title}</Dialog.Title>
          <Dialog.Close className="icon-button" aria-label={tr('common.close')}><X size={17}/></Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
export type MenuItem = { text: string; run: () => void; disabled?: boolean; danger?: boolean }
export function Menu({ label, children, items, labelVisible = false }: {
  label: string; children: ReactNode; items: MenuItem[]; labelVisible?: boolean
}) {
  return <DropdownMenu.Root>
    <DropdownMenu.Trigger className={labelVisible ? 'tool-button' : 'icon-button'} title={label} aria-label={label}>{children}</DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content className="menu" sideOffset={5} align="end">
        {items.map((item) => <DropdownMenu.Item key={item.text} disabled={item.disabled}
          className={item.danger ? 'danger' : undefined} onSelect={item.run}>{item.text}</DropdownMenu.Item>)}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>
}
