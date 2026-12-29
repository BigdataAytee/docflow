/**
 * The assistant: what was said, what it offers, and one box to say more in.
 *
 * Nothing here writes a record but the button on a card, and "Save as a
 * request", which puts files in the inbox as dropping them there would.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'

import { format } from '../../domain/locale/data/strings'
import { Answer } from '../../features/assistant/Answer'
import { backAt } from '../../features/assistant/backAt'
import { HoldToTalk } from '../../features/assistant/HoldToTalk'
import { MySettings } from '../../features/assistant/MySettings'
import { NotSetUp } from '../../features/assistant/NotSetUp'
import { capturePorts } from '../../features/capture/ports'
import { useDropped } from '../../features/requests/useDropped'
import { Icon, PageHeader } from '../../ui'
import { CardEntry, pathOf } from '../assistant/Cards'
import { SaveFirst } from '../assistant/SaveFirst'
import { ContactEntry } from '../assistant/ContactEntry'
import type { Chat, Entry, Talk } from '../assistant/chat'
import { useAssistant } from '../assistant/connect'
import { useChat } from '../assistant/useChat'
import { useCompany } from '../context'
import { HOME } from '../paths'
import { useAppData } from '../store'
import { titleOf } from '../../domain/requests/title'
import { CallIt, NameField } from '../../features/requests/CallIt'

const { speech } = capturePorts()
const CHIP = 'raised tap-scale min-h-tap rounded-full bg-surface px-4 text-start text-sm font-semibold'

export function AssistantScreen() {
  const known = useAssistant(true)
  const held = useChat()
  // The owner switched it off; a link kept from before leads home.
  if (!known.shown) return <Navigate to={HOME} replace />
  if (held !== null && known.usable) return <Conversation {...held} mine={known.standing !== null} />
  return <NotSetUp known={known} />
}

function Conversation({ chat, talk, mine }: { chat: Chat; talk: Talk; /** What it follows every time is known, so it can be shown. */ mine: boolean }) {
  const { strings } = useCompany()
  const navigate = useNavigate()
  const location = useLocation()
  const s = strings.assistant
  const [text, setText] = useState('')
  const [settings, setSettings] = useState(false)
  const [ending, setEnding] = useState(false)
  /** What was copied into the box, and what they have said is not for Requests. */
  const [copied, setCopied] = useState('')
  const [refused, setRefused] = useState('')
  /** What they call the request in the box, once they have changed it. */
  const [named, setNamed] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const over = useDropped((files) => chat.give(files))
  const { entries, files, request, busy, changing, saying } = talk

  // "Ask the assistant" on a request brings it along, once.
  const brought = (location.state as { request?: string } | null)?.request
  useEffect(() => {
    if (brought === undefined) return
    chat.about(brought)
    navigate(location.pathname, { replace: true, state: null })
  }, [brought, chat, navigate, location.pathname])

  // The document made in answer to the last thing said, and the last of them if there are several.
  const shownCard = entries.slice(entries.map(({ kind }) => kind).lastIndexOf('said') + 1).filter((entry) => entry.kind === 'card' && ['document', 'pdf'].includes(talk.cards.get(entry.id)?.kind ?? '')).at(-1)?.id ?? null
  // The newest thing in sight, however it came.
  useLayoutEffect(() => {
    // In braces: a new Chrome answers with a promise, and an effect may not.
    const card = shownCard === null ? null : document.querySelector(`[data-card="${shownCard}"]`)
    if (card === null) end.current?.scrollIntoView?.({ block: 'end' })
    // A document is what they asked for: its top is what they see, and stays so while more is said under it.
    else card.scrollIntoView?.({ block: 'start' })
  }, [entries.length, busy, files.length, shownCard])
  // Followed down as it is written, unless they have gone up to read something.
  useLayoutEffect(() => {
    if (saying === '' || shownCard !== null || end.current === null) return
    if (end.current.getBoundingClientRect().top < window.innerHeight + 80) end.current.scrollIntoView?.({ block: 'end' })
  }, [saying, shownCard])
  // As tall as what is in it, up to a third of a phone.
  useLayoutEffect(() => {
    if (box.current === null) return
    box.current.style.height = 'auto'
    box.current.style.height = `${Math.min(box.current.scrollHeight, 220)}px`
  }, [text])

  const from = useMemo(() => chat.asked(text, copied), [chat, text, copied])
  const emptied = (): void => {
    setText('')
    setCopied('')
    setRefused('')
    setNamed(null)
  }
  const send = (what: string, words: string | null = null): void => {
    if (busy || what.trim() === '') return
    if (alone && named !== null) chat.callAs([only.id], named)
    emptied()
    void chat.send(what, words, words !== refused, words === null ? null : named)
  }
  /** The enquiry goes in, and whatever else was in the box stays. */
  const addWords = (words: string, name: string): void => {
    emptied()
    setText(text.replace(words, '').trim())
    void chat.keepWords(words, name)
  }
  const reading = files.filter((file) => file.state === 'reading')
  const enquiries = files.filter((file) => file.enquiry)
  const offered = files.length > 0 && reading.length === 0 && !busy
  const [only] = enquiries
  const alone = offered && from === null && files.length === 1 && only !== undefined
  const foundOnIt = alone ? chat.numberOn([only.id]) : from !== null ? chat.numberOf(from) : undefined
  const calling = named ?? foundOnIt ?? ''
  const keepFile = (): void => {
    setNamed(null)
    void chat.keepAll(alone ? calling : undefined)
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader
        title={s.title}
        onBack={() => navigate(-1)}
        backLabel={strings.common.back}
        trailing={
          <div className="flex items-center gap-2">
            {entries.length > 0 && (
              <button type="button" onClick={() => (chat.unsaved().length > 0 ? setEnding(true) : chat.clear())} className="tap-scale min-h-tap rounded-full border border-current px-4 text-[13px] font-semibold text-white">
                {s.newChat}
              </button>
            )}
            {mine && (
              <button type="button" onClick={() => setSettings(true)} aria-label={s.mine.title} title={s.mine.title} className="tap-scale grid size-11 shrink-0 place-items-center rounded-full border border-current text-white">
                <Icon name="settings" size={1.15} />
              </button>
            )}
          </div>
        }
      />
      {ending && (
        <SaveFirst
          onBack={() => setEnding(false)}
          onDone={() => {
            setEnding(false)
            chat.clear()
          }}
        />
      )}
      {settings && <MySettings onClose={() => setSettings(false)} />}
      {over && (
        <div className="scrim pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-8">
          <p className="rounded-2xl border-2 border-dashed border-brand bg-surface px-8 py-10 text-lg font-semibold">{s.drop}</p>
        </div>
      )}

      <div role="log" aria-label={s.title} className="mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 py-5">
        {entries.length === 0 && (
          <div className="space-y-4">
            <p className="text-[15px] leading-relaxed">{s.intro}</p>
            <ul className="flex flex-wrap gap-2">
              {s.examples.map((example) => (
                <li key={example}>
                  {/* Into the box, not sent: it costs, and the last one wants finishing. */}
                  <button
                    type="button"
                    className={CHIP}
                    onClick={() => {
                      setText(example)
                      box.current?.focus()
                    }}
                  >
                    {example.trim()}
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-xs opacity-70">{s.warning}</p>
          </div>
        )}
        {entries.map((entry) => (
          <Row key={entry.id} entry={entry} chat={chat} talk={talk} onChange={() => {
            chat.changeCard(entry.id)
            box.current?.focus()
          }} />
        ))}
        {/* Read out once, whole, when it is. Half a bold word is closed until the rest comes. */}
        {saying !== '' && <div aria-hidden="true"><Answer text={saying.split('**').length % 2 === 0 ? `${saying}**` : saying} /></div>}
        {busy && saying === '' && (
          <p role="status" className="text-sm opacity-70 motion-safe:animate-pulse">
            {s.doing[talk.doing]}
          </p>
        )}
        {/* Clear of the box it would otherwise stop behind. */}
        <div ref={end} className="scroll-mb-52" />
      </div>

      <div className="glass-solid sticky bottom-0 z-10 border-t border-edge/5 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-2xl space-y-2">
          {(files.length > 0 || request !== null || changing !== null) && (
            <ul className="flex flex-wrap gap-2">
              {files.map((file) => (
                <Chip
                  key={file.id}
                  name={file.state === 'reading' ? format(s.reading, { name: file.name }) : file.name}
                  remove={format(s.remove, { name: file.name })}
                  onRemove={() => chat.takeOff(file.id)}
                />
              ))}
              {request !== null && <Chip name={request.number} remove={format(s.remove, { name: request.number })} onRemove={() => chat.notAbout()} />}
              {changing !== null && <Chip name={s.changing} remove={strings.common.cancel} onRemove={() => chat.changeCard(null)} />}
            </ul>
          )}
          {files.filter((file) => file.state === 'unread').map((file) => (
            <p key={file.id} role="status" className="px-1 text-[13px]">
              {format(s.unread, { name: file.name })}
            </p>
          ))}
          {(offered || (request !== null && !busy)) && (
            <div className="space-y-2 px-1">
              {offered && (
                <p className="text-[13px] font-medium">
                  {enquiries.length === 0 ? s.whatNow : enquiries.length === 1 ? s.enquiry : format(s.enquiries, { count: enquiries.length })}
                </p>
              )}
              {alone && <NameField found={foundOnIt} value={calling} onChange={setNamed} onDone={keepFile} />}
              <div className="flex flex-wrap gap-2">
                {(request !== null || enquiries.length > 0) && (
                  <button type="button" className={CHIP} onClick={() => send(enquiries.length > 1 ? s.quoteEachSaid : s.quoteSaid)}>
                    {enquiries.length > 1 ? s.quoteEach : s.quoteNow}
                  </button>
                )}
                {offered && (
                  <button type="button" className={CHIP} onClick={keepFile}>
                    {files.length > 1 ? format(s.saveRequests, { count: files.length }) : s.saveRequest}
                  </button>
                )}
              </div>
            </div>
          )}
          {from !== null && from !== refused && (
            <div className="space-y-2 px-1">
              <p role="status" className="text-[13px] font-medium">{s.enquiry}</p>
              <NameField found={foundOnIt} value={calling} onChange={setNamed} onDone={() => addWords(from, calling)} />
              <div className="flex flex-wrap gap-2">
                <button type="button" className={CHIP} onClick={() => addWords(from, calling)}>
                  {s.saveRequest}
                </button>
                {!busy && (
                  <button type="button" className={CHIP} onClick={() => send(`${s.quoteSaid}\n${from}`, from)}>
                    {s.quoteNow}
                  </button>
                )}
                <button type="button" className={CHIP} onClick={() => setRefused(from)}>
                  {s.notNow}
                </button>
              </div>
            </div>
          )}
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              send(text, from)
            }}
          >
            <label className="tap-scale grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-ink/5 focus-within:ring-2" title={s.attach}>
              <input
                type="file"
                multiple
                aria-label={s.attach}
                className="sr-only"
                onChange={(event) => {
                  const picked = [...(event.target.files ?? [])]
                  event.target.value = ''
                  if (picked.length > 0) chat.give(picked)
                }}
              />
              <Icon name="plus" size={1.15} />
            </label>
            <textarea
              ref={box}
              value={text}
              rows={1}
              aria-label={s.placeholder}
              placeholder={changing === null ? s.placeholder : s.changing}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
                event.preventDefault()
                send(text, from)
              }}
              onPaste={(event) => {
                const pasted = [...event.clipboardData.files]
                if (pasted.length === 0) {
                  const words = event.clipboardData.getData('text/plain')
                  const contact = text.trim() === '' && !busy && files.length === 0 && changing === null ? chat.contactWords(words, true) : null
                  if (contact === null) return setCopied(words)
                  event.preventDefault()
                  return void chat.takeContact(contact)
                }
                event.preventDefault()
                chat.give(pasted)
              }}
              className="recessed min-h-11 min-w-0 flex-1 resize-none rounded-2xl px-4 py-2.5 text-[15px]"
            />
            <HoldToTalk
              speech={speech}
              disabled={busy}
              onHeard={(heard) => {
                setText((before) => (before.trim() === '' ? heard : `${before.trimEnd()} ${heard}`))
                box.current?.focus()
              }}
            />
            {busy ? (
              <button type="button" onClick={() => chat.stop()} className="tap-scale min-h-tap rounded-full bg-ink/10 px-4 text-sm font-semibold">
                {s.stop}
              </button>
            ) : (
              <button
                type="submit"
                aria-label={s.send}
                title={s.send}
                disabled={text.trim() === ''}
                className="raised tap-scale grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-b from-brand-light to-brand text-white disabled:opacity-40"
              >
                <Icon name="send" size={1.15} />
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  )
}

function Chip({ name, remove, onRemove }: { name: string; remove: string; onRemove: () => void }) {
  return (
    <li className="flex max-w-full items-center rounded-full bg-ink/5 ps-3 text-[13px] font-medium">
      <span className="min-w-0 truncate">{name}</span>
      <button type="button" aria-label={remove} onClick={onRemove} className="tap-scale grid size-11 shrink-0 place-items-center">
        <Icon name="x" size={0.9} />
      </button>
    </li>
  )
}

function Row({ entry, chat, talk, onChange }: { entry: Entry; chat: Chat; talk: Talk; onChange: () => void }) {
  const { strings } = useCompany()
  const s = strings.assistant
  switch (entry.kind) {
    case 'said':
      return (
        <div className="ms-10 rounded-2xl rounded-ee-md bg-brand-tint px-4 py-3 text-[15px]">
          <span className="sr-only">{s.you}: </span>
          {entry.names.length > 0 && <p className="mb-1 text-xs font-medium opacity-70 [overflow-wrap:anywhere]">{entry.names.join(', ')}</p>}
          {entry.text !== '' && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{entry.text}</p>}
        </div>
      )
    case 'answer':
      return <Answer text={entry.text} />
    case 'kept':
      return <KeptEntry saved={entry.saved} chat={chat} />
    case 'ask':
      return <AskEntry entry={entry} chat={chat} />
    case 'contact':
      return <ContactEntry entry={entry} chat={chat} />
    case 'problem':
      return (
        <div role="alert" className="space-y-2">
          <p className="text-sm font-medium">{format(s.problems[entry.reason] ?? s.problems['failed'] ?? '', { time: backAt(new Date()) })}</p>
          {entry.again && !talk.busy && (
            <button type="button" className={CHIP} onClick={() => void chat.again()}>
              {s.again}
            </button>
          )}
        </div>
      )
    case 'card': {
      const card = talk.cards.get(entry.id)
      return card === undefined ? null : <CardEntry chat={chat} card={card} entry={entry} onChange={onChange} />
    }
  }
}

/** In Requests by now. One nobody has named yet is asked about here, and answers to its name at once. */
function KeptEntry({ saved, chat }: { saved: Extract<Entry, { kind: 'kept' }>['saved']; chat: Chat }) {
  const { strings } = useCompany()
  const { documents, requests } = useAppData()
  const navigate = useNavigate()
  const s = strings.assistant
  const request = requests.find(({ id }) => id === saved.id)
  return (
    <div className="space-y-2">
      <div role="status" className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{format(s.requestKept, { number: request === undefined ? saved.name : titleOf(request) })}</p>
        <button type="button" className={CHIP} onClick={() => navigate(pathOf(saved, documents))}>
          {s.open}
        </button>
      </div>
      {request !== undefined && <CallIt request={request} onCall={(name) => void chat.callIt(request.id, name)} />}
    </div>
  )
}

/** "Add it to your Requests?", with the number it would go in under. */
function AskEntry({ entry, chat }: { entry: Extract<Entry, { kind: 'ask' }>; chat: Chat }) {
  const { strings } = useCompany()
  const s = strings.assistant
  const [typed, setTyped] = useState<string | null>(chat.calledSoFar(entry.fileIds) ?? null)
  const found = chat.numberOn(entry.fileIds)
  const name = typed ?? found ?? ''
  const keep = (): void => void chat.keep(entry.id, name)
  return (
    <div className="raised space-y-3 rounded-2xl bg-surface p-4">
      <p role="status" className="text-sm font-semibold">{s.enquiry}</p>
      <p className="text-[13px] opacity-70 [overflow-wrap:anywhere]">{chat.fileNames(entry.fileIds).join(', ')}</p>
      {entry.problem !== undefined && <p role="alert" className="text-[13px] font-medium">{entry.problem}</p>}
      {entry.busy === true ? (
        <p className="text-sm opacity-70">{s.saving}</p>
      ) : (
        <>
          <NameField
            found={found}
            value={name}
            onChange={(next) => {
              setTyped(next)
              chat.callAs(entry.fileIds, next)
            }}
            onDone={keep}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={CHIP} onClick={keep}>
              {s.saveRequest}
            </button>
            <button type="button" className={CHIP} onClick={() => chat.leave(entry.id)}>
              {s.notNow}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
