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
import type { Ask, Chat, Entry, Talk } from '../assistant/chat'
import { useAssistant } from '../assistant/connect'
import { useChat } from '../assistant/useChat'
import { useCompany } from '../context'
import { HOME } from '../paths'
import { useAppData } from '../store'
import { titleOf } from '../../domain/requests/title'
import { RecentBeside, RecentPanel } from '../assistant/Recent'
import { AskToKeep } from '../assistant/AskToKeep'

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
  /** What they were about to go to, while they are asked about what is not saved. '' is a new chat. */
  const [ending, setEnding] = useState<string | null>(null)
  const [recent, setRecent] = useState(false)
  const [isLost, setLost] = useState(false)
  /** What was copied into the box. */
  const [copied, setCopied] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const over = useDropped((files) => chat.give(files))
  const { entries, asks, files, request, busy, changing, saying } = talk

  // Gone to look at something else, and perhaps for good.
  useEffect(() => () => chat.putDown(), [chat])

  // "Ask the assistant" on a request brings it along, once.
  const brought = (location.state as { request?: string } | null)?.request
  useEffect(() => {
    if (brought === undefined) return
    chat.about(brought)
    navigate(location.pathname, { replace: true, state: null })
  }, [brought, chat, navigate, location.pathname])

  // The document made in answer to the last thing said, and the last of them if there are several.
  const shownCard = entries.slice(entries.map(({ kind }) => kind).lastIndexOf('said') + 1).filter((entry) => entry.kind === 'card' && ['document', 'pdf', 'pages', 'prices'].includes(talk.cards.get(entry.id)?.kind ?? '')).at(-1)?.id ?? null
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
    const { current: field } = box
    field.style.height = 'auto'
    // Its border is not in what it says it needs, and two points short is a scroll bar on an empty box.
    const needs = field.scrollHeight + field.offsetHeight - field.clientHeight
    field.style.height = `${Math.min(needs, 220)}px`
    field.style.overflowY = needs > 220 ? 'auto' : 'hidden'
  }, [text])

  const from = useMemo(() => chat.asked(text, copied), [chat, text, copied])
  const emptied = (): void => {
    setText('')
    setCopied('')
  }
  const send = (what: string, words: string | null = null): void => {
    if (busy || what.trim() === '') return
    emptied()
    void chat.send(what, words)
  }
  /** It goes in. Whatever else is in the box stays there, and is about it. */
  const keep = (ask: Ask, name: string): void => {
    const words = chat.wordsOf(ask)
    const rest = (words === undefined ? text : text.replace(words, '')).trim()
    if (words !== undefined && text.includes(words)) {
      emptied()
      setText(rest)
    }
    void chat.keep(ask.id, name, rest !== '')
  }
  const goTo = (id: string): void => {
    setLost(false)
    if (id === '') chat.clear()
    else void chat.goBack(id).then((isBack) => setLost(!isBack))
  }
  /** A document nobody has saved is asked about first, whichever way out it is. */
  const leaveFor = (id: string): void => {
    if (id === chat.current()) return
    if (chat.unsaved().length > 0) setEnding(id)
    else goTo(id)
  }
  const [ask] = asks
  const reading = files.filter((file) => file.state === 'reading')
  const enquiries = files.filter((file) => file.enquiry)
  const offered = files.length > 0 && reading.length === 0 && !busy
  /** Not in Requests yet. */
  const loose = offered ? files.filter(({ id }) => !chat.inRequests(id)) : []

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader
        title={s.title}
        onBack={() => navigate(-1)}
        backLabel={strings.common.back}
        trailing={
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setRecent(true)} aria-label={s.recent.title} title={s.recent.title} className="tap-scale grid size-11 shrink-0 place-items-center rounded-full border border-current text-white xl:hidden">
              <Icon name="list" size={1.15} />
            </button>
            {entries.length > 0 && (
              <button type="button" onClick={() => leaveFor('')} className="tap-scale min-h-tap rounded-full border border-current px-4 text-[13px] font-semibold text-white">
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
      <RecentBeside current={chat.current()} kept={talk.kept} onOpen={leaveFor} />
      {recent && (
        <RecentPanel
          current={chat.current()}
          kept={talk.kept}
          onClose={() => setRecent(false)}
          onOpen={(id) => {
            setRecent(false)
            leaveFor(id)
          }}
        />
      )}
      {ending !== null && (
        <SaveFirst
          onBack={() => setEnding(null)}
          onDone={() => {
            setEnding(null)
            goTo(ending)
          }}
        />
      )}
      {ask !== undefined && <AskToKeep key={ask.id} ask={ask} chat={chat} onYes={(name) => keep(ask, name)} />}
      {settings && <MySettings onClose={() => setSettings(false)} />}
      {over && (
        <div className="scrim pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-8">
          <p className="rounded-2xl border-2 border-dashed border-brand bg-surface px-8 py-10 text-lg font-semibold">{s.drop}</p>
        </div>
      )}

      <div role="log" aria-label={s.title} className="mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 py-5">
        {isLost && <p role="alert" className="text-sm font-medium">{s.recent.lost}</p>}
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
                <p className="text-[13px] font-medium">{s.whatNow}</p>
              )}
              <div className="flex flex-wrap gap-2">
                {(request !== null || enquiries.length > 0) && (
                  <button type="button" className={CHIP} onClick={() => send(enquiries.length > 1 ? s.quoteEachSaid : s.quoteSaid)}>
                    {enquiries.length > 1 ? s.quoteEach : s.quoteNow}
                  </button>
                )}
                {loose.length > 0 && (
                  <button type="button" className={CHIP} onClick={() => loose.forEach(({ id }) => chat.askFor([id], true))}>
                    {s.saveRequest}
                  </button>
                )}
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
              // Enter is a new line, on every keyboard. Only the button sends (owner, 29 Dec 2026).
              enterKeyHint="enter"
              onPaste={(event) => {
                const pasted = [...event.clipboardData.files]
                if (pasted.length === 0) {
                  const words = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
                  const contact = text.trim() === '' && !busy && files.length === 0 && changing === null ? chat.contactWords(words, true) : null
                  if (contact === null) {
                    // Once the words are in the box: a sheet takes the cursor, and they would go nowhere.
                    setTimeout(() => chat.askAbout(words))
                    return setCopied(words)
                  }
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
      return <KeptEntry saved={entry.saved} before={entry.before === true} chat={chat} busy={talk.busy} />
    case 'contact':
      return <ContactEntry entry={entry} chat={chat} />
    case 'noted':
      return <NotedEntry entry={entry} chat={chat} />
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
      return card === undefined ? null : <CardEntry chat={chat} card={card} entry={entry} busy={talk.busy} onChange={onChange} />
    }
  }
}

/** What it is to do from now on, in their own words, and a way to say it was not meant. */
function NotedEntry({ entry, chat }: { entry: Extract<Entry, { kind: 'noted' }>; chat: Chat }) {
  const { strings } = useCompany()
  const s = strings.assistant
  const [state, setState] = useState<'ready' | 'busy' | 'failed'>('ready')
  const undo = (): void => {
    setState('busy')
    chat.unlearn(entry.id).then(() => setState('ready'), () => setState('failed'))
  }
  return (
    <div role="status" className="flex items-center justify-between gap-2 rounded-2xl bg-ink/5 px-4 py-2">
      <div className="min-w-0 text-[13px] [overflow-wrap:anywhere]">
        <p className="font-semibold">{entry.undone === true ? s.notedUndone : s.noted}</p>
        {entry.undone !== true && entry.lessons.map((each) => <p key={each} className="opacity-70">{each}</p>)}
        {state === 'failed' && <p className="font-medium">{s.mine.failed}</p>}
      </div>
      {entry.undone !== true && (
        <button type="button" className={CHIP} disabled={state === 'busy'} onClick={undo}>
          {s.contact.undo}
        </button>
      )}
    </div>
  )
}

/** In Requests by now, and the next thing to do with it. */
function KeptEntry({ saved, before, chat, busy }: { before: boolean; saved: Extract<Entry, { kind: 'kept' }>['saved']; chat: Chat; busy: boolean }) {
  const { strings } = useCompany()
  const { documents, requests } = useAppData()
  const navigate = useNavigate()
  const s = strings.assistant
  const request = requests.find(({ id }) => id === saved.id)
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2">
      <p className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{format(before ? s.already.kept : s.requestKept, { number: request === undefined ? saved.name : titleOf(request) })}</p>
      <div className="flex flex-wrap gap-2">
        {!busy && request !== undefined && request.quotationId === undefined && (
          <button type="button" className={CHIP} onClick={() => void chat.quote(request.id)}>
            {s.quoteNow}
          </button>
        )}
        <button type="button" className={CHIP} onClick={() => navigate(pathOf(saved, documents))}>
          {s.open}
        </button>
      </div>
    </div>
  )
}
