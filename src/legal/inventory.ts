/**
 * What DocFlow actually collects, who sees it, and for how long (§P, §T).
 *
 * THE POLICIES ARE GENERATED FROM THIS FILE. That is the whole point of it
 * existing: a privacy policy written from a template describes a different
 * app, and the gap only shows up when a regulator or a store reviewer asks.
 * `documents.ts` turns these rows into prose, and `policy/checks.ts` already
 * answers the Play Data Safety form from the repository — so when a field is
 * added, the thing to update is here, and both follow.
 *
 * IT DESCRIBES THIS BUILD, NOT AN AMBITION. Every row below was read out of
 * the code: `src/data/repositories/types.ts` for the records, `port.ts` and
 * the file inputs for the device permissions, `package.json` for the processors.
 * Nothing is listed because it seemed likely.
 *
 * The two absences are as load-bearing as the entries, because they are what
 * makes most of a normal policy inapplicable here:
 *
 *  · **No analytics, no error tracking, no advertising, no CDN.** The
 *    dependency list is nineteen packages and none of them is any of those.
 *    §V forbids the CDN outright ("nothing needed to open a saved document
 *    touches a CDN"), and nothing was ever added for the rest.
 *  · **No cookies.** The app sets none. What it keeps is a short list of
 *    browser-storage keys, every one of them functional, listed below.
 */

/** Who the data is about. A business tool holds two kinds of person. */
export type Subject =
  /** The person using DocFlow. */
  | 'owner'
  /** Someone the owner sells to, entered BY the owner. */
  | 'customer'

export interface DataCategory {
  readonly id: string
  readonly what: string
  /** Why it exists. A field with no answer here should not be collected. */
  readonly why: string
  readonly subject: Subject
  /** GDPR Art. 6. Named per category rather than once, because they differ. */
  readonly basis: 'contract' | 'legitimate_interest' | 'legal_obligation' | 'consent'
  /** Where the bytes live. */
  readonly storedIn: readonly ('device' | 'account')[]
  readonly optional: boolean
}

/**
 * Every field, from `src/data/repositories/types.ts`.
 *
 * RULE #1 RUNS THROUGH THE `optional` COLUMN: "no new required fields, ever".
 * Everything a business can work without is optional, and the app is usable
 * with almost all of it empty.
 */
export const DATA_CATEGORIES: readonly DataCategory[] = [
  {
    id: 'account',
    what: 'Email address, and the password you choose (held by our authentication provider, never by us in readable form)',
    why: 'To sign you in and to put your records on every device you use',
    subject: 'owner',
    basis: 'contract',
    storedIn: ['account'],
    optional: false,
  },
  {
    id: 'business',
    what: 'Business name, address, logo, bank details, tax rates and numbering prefixes',
    why: 'These print on the documents you send. The bank details are what your customer pays into',
    subject: 'owner',
    basis: 'contract',
    storedIn: ['device', 'account'],
    optional: true,
  },
  {
    id: 'customers',
    what: 'The names, phone numbers, email addresses, delivery addresses, labels and private notes you enter for the people and businesses you sell to',
    why: 'To address a document to somebody, and to reach them about it',
    subject: 'customer',
    basis: 'legitimate_interest',
    storedIn: ['device', 'account'],
    optional: true,
  },
  {
    id: 'documents',
    what: 'Your invoices, quotations, receipts and delivery notes — line items, amounts, dates, delivery addresses and the payments recorded against them',
    why: 'They are the product. This is the thing you came to make',
    subject: 'owner',
    basis: 'contract',
    storedIn: ['device', 'account'],
    optional: false,
  },
  {
    id: 'requests',
    what: 'The requests and purchase orders your customers send you, as you add them: screenshots, photographs and files, and the words read off them',
    why: 'So you can find a request again and answer it',
    subject: 'customer',
    basis: 'legitimate_interest',
    storedIn: ['device', 'account'],
    optional: true,
  },
  {
    id: 'signatures',
    what: 'Signatures drawn on a delivery, the name and role of whoever signed, and any delivery photo attached',
    why: 'Evidence that goods arrived. It is what settles a dispute weeks later',
    subject: 'customer',
    basis: 'legitimate_interest',
    storedIn: ['device', 'account'],
    optional: true,
  },
  {
    id: 'deleted',
    what: 'What you delete, kept in the Bin for 30 days, and a record of what was deleted, cancelled or put back: who did it, when, and the reason given',
    why: 'So a mistake can be put right, and nothing goes missing without anybody knowing. The Bin can be emptied sooner; the record cannot be changed',
    subject: 'owner',
    basis: 'legitimate_interest',
    storedIn: ['device', 'account'],
    optional: false,
  },
  {
    id: 'device',
    what: 'A random identifier for this installation, and the app settings you choose',
    why: 'To tell your devices apart when they sync, and to remember your choices',
    subject: 'owner',
    basis: 'contract',
    storedIn: ['device'],
    optional: false,
  },
]

export interface Processor {
  readonly name: string
  readonly role: string
  /** What this one actually sees. Never "all data". */
  readonly sees: string
  readonly where: string
  /** Reads what somebody gives it, and can be switched off in Settings. */
  readonly switchedOff?: true
}

/**
 * Everyone outside DocFlow who touches any of it.
 *
 * Short, and it is short for a reason that should survive: every addition
 * here is a new place a customer's address ends up. `package.json` is the
 * check — if a name appears there that is not here, one of the two is wrong.
 */
export const PROCESSORS: readonly Processor[] = [
  {
    name: 'Supabase',
    role: 'Database, authentication and server functions',
    sees: 'Everything stored in your account: your email address, your business details, your customers and your documents',
    where: '[[SUPABASE_REGION]]',
  },
  {
    name: 'Cloudflare',
    switchedOff: true,
    role: 'Serving the app, reading what a picture of an enquiry asks for, and answering what you ask the assistant',
    sees: 'That the app was opened, and from which address. When you add a picture or a scanned page to Requests or PO, or give one to the assistant: that picture, made smaller, to find who asked, their address, for what, how many, where to and by when, and on a purchase order its prices, tax and total. That is only when you are signed in, and never while reading details off pictures is switched off in Settings → Data & sync. The searchable words on it are read on your own device, and “Photograph a document” is never sent. When you ask the assistant something: what you type to it, what the owner wrote under “My settings”, what you have put it right about, the words read off files you give it, contact details you paste or a business card you photograph, to save them to your customers, and the records it looks up to answer: names and contact details of your customers, their documents, requests and purchase orders, the driver and vehicle on a delivery, what they owe and have paid, what you spent, and what has and has not been delivered to them, with your notes on why. That is only when you ask it something, only when you are signed in, and never while the assistant is switched off in Settings → Data & sync. What you say aloud is turned into words by your browser’s own service, below, and only the words are sent to Cloudflare',
    where: 'Cloudflare’s network, worldwide. Per Cloudflare’s own terms it does not keep the pictures or what the assistant is sent, or train on them. DocFlow keeps there only how much of the day’s allowance is used, your account’s number for a minute at a time, and whether the owner has switched either off, and what the owner wrote under “My settings” for the assistant to do every time and the sentences in which you put it right or said how you want things done, until they are taken out',
  },
  {
    name: 'The maker of your browser (Google for Chrome, Apple for Safari, Microsoft for Edge)',
    role: 'Turning what you say into words, when you tap a microphone in DocFlow',
    sees: 'The sound from your microphone, from when you tap it until you finish, and nothing from your records. Never unless you tap it. DocFlow keeps no recording and does not receive one, only the words. To stop it, refuse your browser the microphone for this page',
    where: 'Per the terms of whoever makes your browser',
  },
  {
    name: 'ExchangeRate-API',
    role: 'Today’s exchange rates, when you open Find prices on a request or ask the assistant for prices online',
    sees: 'That somebody asked for the day’s rates, and from which address. Nothing from your records',
    where: 'Per its own terms, at exchangerate-api.com',
  },
  {
    name: 'Tavily',
    role: 'Searching the web for what a part sells for, when you ask the assistant to',
    sees: 'The part’s name and number, and your internet address. Never who asked you for it, and nothing else from your records. Only when you ask for prices online',
    where: 'Per its own terms, at tavily.com',
  },
  {
    name: 'The shop or search engine you tap under Find prices (Google, Jiji, Alibaba, eBay, Amazon)',
    role: 'Looking up what a part sells for',
    sees: 'The words in the search box, which are the part’s name and number, and your visit to their site. Never who asked you for it. Nothing is sent until you tap one',
    where: 'Per the terms of each',
  },
  {
    name: 'Paystack',
    role: 'Payment notifications',
    sees: 'Only the payment events it sends us for payments its own customers make. It receives no customer list and no documents from DocFlow',
    where: 'Nigeria',
  },
]

export interface StorageKey {
  readonly key: string
  readonly purpose: string
  /** Strictly necessary keys are the only kind this app has. */
  readonly essential: true
  readonly lifetime: string
}

/**
 * Browser storage, in full.
 *
 * NOT COOKIES — the app sets none, which is why there is no consent banner:
 * there is nothing non-essential to consent to. Every key below is here
 * because a feature stops working without it.
 */
export const STORAGE_KEYS: readonly StorageKey[] = [
  {
    key: 'docflow.auth',
    purpose: 'Keeps you signed in, so you are not asked for your password on every launch',
    essential: true,
    lifetime: 'Until you sign out',
  },
  {
    key: 'docflow.newPassword',
    purpose: 'Remembers that you followed a reset link, so a reload still lets you choose the new password',
    essential: true,
    lifetime: 'Until you choose one, or close the tab',
  },
  {
    key: 'docflow.deviceId',
    purpose: 'Tells your devices apart when they sync, so an edit made on one is not applied twice',
    essential: true,
    lifetime: 'Until you clear your browser data for DocFlow',
  },
  {
    key: 'docflow.theme',
    purpose: 'Remembers whether you chose light, dark, or to follow the phone',
    essential: true,
    lifetime: 'Until you change it',
  },
  {
    key: 'docflow.onboarding',
    purpose: 'Keeps your place while you set up, so a reload does not start again',
    essential: true,
    lifetime: 'Until you finish, or close the tab',
  },
  {
    key: 'docflow.onboarded',
    purpose: 'Remembers that you have seen the welcome, so it is not shown again',
    essential: true,
    lifetime: 'Until you clear your browser data for DocFlow',
  },
  {
    key: 'docflow.checklistHidden',
    purpose: 'Remembers that you dismissed the setup checklist on the home screen',
    essential: true,
    lifetime: 'Until you clear your browser data for DocFlow',
  },
  {
    key: 'docflow.ratings',
    purpose: 'Remembers that you were asked to rate the app, so you are not asked again',
    essential: true,
    lifetime: 'Until you clear your browser data for DocFlow',
  },
  {
    key: 'docflow.lastBackup',
    purpose: 'The day you last saved a backup, so Settings can tell you',
    essential: true,
    lifetime: 'Until you clear your browser data for DocFlow',
  },
  {
    key: 'docflow-records',
    purpose: 'The records themselves: your business, customers, documents, payments and pictures',
    essential: true,
    lifetime: 'Until you clear your browser data for DocFlow',
  },
  {
    key: 'docflow-last',
    purpose: 'With an account: your records as they were last loaded, so the app opens at once on a slow connection',
    essential: true,
    lifetime: 'Until you sign out',
  },
  {
    key: 'docflow-chats',
    purpose: 'With an account: your last 30 chats with the assistant, so you can go back to one and carry on. They stay on this device',
    essential: true,
    lifetime: 'Until you sign out',
  },
  {
    key: 'docflow.waiting.',
    purpose: 'With an account: changes you have made that have not reached it yet, so none is lost',
    essential: true,
    lifetime: 'Until they reach your account',
  },
  {
    key: 'docflow-shared',
    purpose: 'Holds a picture you shared to DocFlow from another app until it becomes a request, then it is removed',
    essential: true,
    lifetime: 'Until you clear your browser data for DocFlow',
  },
  {
    key: 'docflow-app',
    purpose: 'A copy of DocFlow, so it opens without a connection',
    essential: true,
    lifetime: 'Until you clear your browser data for DocFlow',
  },
  {
    key: 'docflow-engines',
    purpose: 'The parts that read pictures, so they work without a connection',
    essential: true,
    lifetime: 'Until you clear your browser data for DocFlow',
  },
  {
    key: 'docflow.builder.step',
    purpose: 'Remembers how far you had got with a document you are still making',
    essential: true,
    lifetime: 'Until you clear your browser data for DocFlow',
  },
  {
    key: 'docflow.seen.',
    purpose: 'Remembers which explanations you have already read, so they are not shown again',
    essential: true,
    lifetime: 'Until you clear your browser data for DocFlow',
  },
  {
    key: 'docflow.camera',
    purpose: 'Remembers that you opened the camera from here, so a photo your phone lost on the way back can be explained',
    essential: true,
    lifetime: 'Until the camera closes, or you close the tab',
  },
  {
    key: 'docflow.logo',
    purpose: 'What you typed to be shown ideas for a logo, and how many you have seen, so they are there when you come back',
    essential: true,
    lifetime: 'Until you clear your browser data for DocFlow',
  },
  {
    key: 'docflow.lock',
    purpose: 'The name of the key your device made for the lock, if you turned it on. Your fingerprint, face and PIN never reach DocFlow',
    essential: true,
    lifetime: 'Until you turn the lock off',
  },
  {
    key: 'docflow.readOnline',
    purpose: 'Remembers that you switched off reading pictures online',
    essential: true,
    lifetime: 'Until you switch it on again',
  },
  {
    key: 'docflow.assistant',
    purpose: 'Remembers that your business has the assistant, so its button is there at once',
    essential: true,
    lifetime: 'Until the assistant is switched off',
  },
  {
    key: 'docflow.assistantLog',
    purpose: 'Holds what the assistant did until it can be written to your account’s list of it',
    essential: true,
    lifetime: 'Until it is written there',
  },
  {
    key: 'docflow.assistantUnsaved',
    purpose: 'Keeps a document the assistant made for you and you have not saved yet, so that you are asked about it if the app closes',
    essential: true,
    lifetime: 'Until you save it or say you do not want it',
  },
  {
    key: 'docflow.hideMoney',
    purpose: 'Remembers that you covered the amounts on the home screen',
    essential: true,
    lifetime: 'Until you show them again',
  },
  {
    key: 'docflow.requestsView',
    purpose: 'Remembers whether you chose the large or the small view of requests',
    essential: true,
    lifetime: 'Until you clear your browser data for DocFlow',
  },
]

export interface DevicePermission {
  readonly name: string
  readonly askedWhen: string
  readonly ifRefused: string
}

/** What the browser asks for, at the point of use. */
export const DEVICE_PERMISSIONS: readonly DevicePermission[] = [
  {
    name: 'Camera',
    askedWhen: 'Only when you tap to take a photo or scan a barcode',
    ifRefused: 'Everything else works. You can attach a picture from your files, or type an item, instead',
  },
  {
    name: 'Microphone',
    askedWhen: 'Only when you tap to say what you are making',
    ifRefused: 'Everything else works. You can type it instead',
  },
]

/** Nothing this app does not do, stated so a reviewer does not have to guess. */
export const NOT_COLLECTED: readonly string[] = [
  'No analytics, and no behavioural tracking of any kind',
  'No advertising, and no advertising identifier',
  'No location, and no background location',
  'No card numbers — Apple, Google and your customers’ payment providers handle those, never DocFlow',
  'No recording of your voice, by us. Your browser’s own service hears it while you hold or tap the microphone, and we receive only the words',
  'No selling or sharing of personal information to anybody, for any purpose',
]
