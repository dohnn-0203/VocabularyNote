import { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, Volume2, X } from 'lucide-react'
import { colors } from './model'

export const Feedback = createContext({ speed: 1, notify: (_message: string) => {} })

export function Speaker({ text, label, lang = 'en-US', caption }: {
  text: string, label?: string, lang?: 'en-US' | 'en-GB', caption?: string,
}) {
  const { speed, notify } = useContext(Feedback)
  const [playing, setPlaying] = useState(false)
  function play() {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      notify('이 브라우저에서는 음성 재생을 지원하지 않아요.')
      return
    }
    window.speechSynthesis.cancel()
    if (playing) { setPlaying(false); return }
    const speech = new SpeechSynthesisUtterance(text)
    speech.lang = lang
    speech.voice = window.speechSynthesis.getVoices().find(v => v.lang.replace('_', '-') === lang) ?? null
    speech.rate = speed
    speech.onstart = () => setPlaying(true)
    speech.onend = () => setPlaying(false)
    speech.onerror = e => {
      setPlaying(false)
      if (!['interrupted', 'canceled'].includes(e.error)) notify('음성을 재생할 수 없어요. 기기의 영어 음성 설정을 확인해 주세요.')
    }
    window.speechSynthesis.speak(speech)
  }
  return <button className={'speaker icon ' + (playing ? 'playing' : '')} type="button" aria-label={label ?? text + ' 발음 듣기'} title={label ?? '발음 듣기'} onClick={play}><Volume2 size={17} />{caption}</button>
}

export function BookIcon({ color }: { color: number }) {
  return <svg aria-hidden width="21" height="23" viewBox="0 0 22 24" fill="none">
    <rect x="2.2" y="2" width="17.6" height="20.4" rx="3.1" fill={colors[color]} />
    <path d="M5.7 2.3v16.3" stroke="#31314b" strokeOpacity=".17" strokeWidth="1.4" />
    <path d="M18.8 18.4H5.6a1.1 1.1 0 1 0 0 2.2h13.2z" fill="white" fillOpacity=".9" />
    <path d="M12.6 2v7l2-1.5 2 1.5V2" fill="white" fillOpacity=".86" />
  </svg>
}

type ModalProps = { title: string, onClose: () => void, children: ReactNode, className?: string }
export function Modal({ title, onClose, children, className = '' }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    if (window.matchMedia('(pointer:fine)').matches) {
      dialog.querySelector<HTMLInputElement>('input[data-initial-focus="true"]')?.focus()
    }
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className={'modal ' + className} aria-labelledby={id}
    onCancel={e => { e.preventDefault(); onClose() }}
    onClick={e => { if (e.target === ref.current) onClose() }}>
    <div className="modal-body">
      <header><h2 id={id}>{title}</h2><button type="button" className="icon close" aria-label="닫기" onClick={onClose}><X size={22} /></button></header>
      {children}
    </div>
  </dialog>
}

export function Confirm({ title, message, accept, danger = true, onClose, onAccept }: {
  title: string, message: string, accept: string, danger?: boolean, onClose: () => void, onAccept: () => void
}) {
  return <Modal title={title} onClose={onClose} className="compact">
    <p className="explain">{message}</p>
    <div className="actions"><button className="btn" onClick={onClose}>취소</button><button className={danger ? 'btn danger' : 'btn primary'} onClick={onAccept}>{accept}</button></div>
  </Modal>
}

type MenuProps = {
  label: string, trigger: ReactNode, children: ReactNode, buttonClass?: string, className?: string
}
export function Menu({ label, trigger, children, buttonClass = 'icon', className = '' }: MenuProps) {
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    function outside(e: Event) { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') { setOpen(false); button.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return <div className={'menu ' + className} ref={ref}>
    <button type="button" className={buttonClass} aria-expanded={open} aria-label={label} ref={button}
      onClick={e => {
        const box = e.currentTarget.getBoundingClientRect()
        setUp(box.bottom + 218 > window.innerHeight && box.top > 220)
        setOpen(!open)
      }}>{trigger}</button>
    {open && <div className={'popup ' + (up ? 'above' : '')} onClick={() => setOpen(false)}>{children}</div>}
  </div>
}

export function CheckButton({ known, toggle, term }: { known: boolean, toggle: () => void, term: string }) {
  const label = known ? '암기 취소' : '암기 완료'
  return <button type="button" className={'check icon ' + (known ? 'known' : '')}
    aria-pressed={known} aria-label={term + ' ' + label} title={label} onClick={toggle}><span><Check size={15} strokeWidth={3} /></span></button>
}

export function GoalIcon() {
  return <svg viewBox="0 0 52 52" width="46" height="46" fill="none" aria-hidden>
    <circle cx="23" cy="29" r="20.5" fill="#ff7972"/>
    <circle cx="23" cy="29" r="15" fill="white"/>
    <circle cx="23" cy="29" r="10" fill="#ff7972"/>
    <circle cx="23" cy="29" r="5" fill="white"/>
    <path d="M23 29 43 9" stroke="#5d51dc" strokeWidth="3.4" strokeLinecap="round"/>
    <path fill="#8171ff" d="m35 16 1-7 9-8v6h6l-9 9z"/>
  </svg>
}
