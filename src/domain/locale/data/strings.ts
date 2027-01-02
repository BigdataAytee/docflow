/**
 * UI strings (§S: "all UI strings" follow the language).
 *
 * Separate from the §D terminology tables on purpose: terminology is what a
 * DOCUMENT is called and varies by region; these are the surrounding words and
 * vary by language. A French-speaking business in Lagos gets FR strings with
 * EN-NG terminology, which only works if the two are looked up independently.
 *
 * English is complete. FR, ES and AR are deliberately ABSENT rather than
 * machine-filled: §D says machine translation is a draft and §S says no
 * non-working language toggle ever ships, so `stringsFor` throws for a
 * language with no catalogue instead of silently serving English under a
 * French flag.
 *
 * Interpolation is `{name}`, substituted by `format`.
 */

export interface UiStrings {
  readonly common: {
    readonly back: string
    readonly next: string
    readonly cancel: string
    readonly close: string
    readonly search: string
    readonly loading: string
    readonly retry: string
    readonly saved: string
    readonly savingAutomatically: string
    readonly remove: string
    /**
     * §G's two round controls on Home. The names are here rather than in
     * `home` because the same two capabilities are reached from the builder
     * as well, and one word for one thing is the whole point of §D.
     */
    readonly voice: string
    readonly scan: string
  }
  /**
   * Signing in, and the first business (§R, §S).
   *
   * Every word here goes through the catalogue like every other word: an
   * account screen is not exempt from §S because it happens before the app.
   */
  /**
   * Settings → Help & support (§G: "WhatsApp + FAQ").
   *
   * Every answer describes a rule this build actually enforces. A FAQ that
   * describes behaviour the app does not have creates the support calls it
   * was written to prevent.
   */
  readonly help: {
    readonly title: string
    readonly chatWithSupport: string
    readonly onWhatsApp: string
    readonly gettingStarted: string
    readonly gettingStartedHint: string
    readonly faq: readonly { readonly question: string; readonly answer: string }[]
  }
  readonly account: {
    /** Settings → Your account (§P, and the reference's account screen). */
    readonly title: string
    readonly signedIn: string
    readonly noSession: string
    readonly noSessionBody: string
    readonly changePassword: string
    readonly changePasswordHint: string
    readonly resetSentToYou: string
    readonly signInTitle: string
    readonly signInBody: string
    readonly email: string
    readonly password: string
    readonly passwordRule: string
    readonly signIn: string
    readonly createAccount: string
    readonly haveAccount: string
    readonly noAccount: string
    readonly forgotPassword: string
    readonly resetSent: string
    readonly continueWithGoogle: string
    readonly needsConnection: string
    readonly signOut: string
    /**
     * Confirming it (§P). What the copy promises is only what is true:
     * records are on the device and export is free forever (Rule #6), so
     * signing out never takes a document away.
     */
    readonly signOutTitle: string
    readonly signOutBody: string
    readonly signOutConfirm: string
    readonly signOutCancel: string
    readonly businessTitle: string
    readonly businessBody: string
    readonly businessName: string
    readonly businessCountry: string
    readonly createBusiness: string
    readonly creating: string
    readonly demoTitle: string
    /**
     * Two answers, because "no account" and "nothing is kept" are different
     * facts and the banner was stating the second on a build where only the
     * first was true. §R's requirement is that a local demo is never passed
     * off as an account — both sentences keep that, and only the one about
     * where the records go differs.
     */
    readonly demoBody: string
    readonly demoBodyKept: string
    /** One tab holds the records at a time. */
    readonly openElsewhere: string
    readonly openElsewhereBody: string
    readonly useItHere: string
    /**
     * What a refused sign-in says (§P, §S). The provider's own English —
     * "Email rate limit exceeded", "Invalid login credentials" — used to
     * reach the screen verbatim: untranslated, jargon, and a description of
     * how the system is built handed to whoever is probing it.
     *
     * `wrongDetails` is deliberately ONE sentence for "no such account" and
     * "wrong password" both. Telling them apart tells a stranger which
     * addresses are registered.
     */
    readonly tooManyTries: string
    readonly tooManyTriesIn: string
    readonly wrongDetails: string
    /**
     * The password was RIGHT. Says the one thing that will work, and never
     * "try again" — trying again does exactly nothing until a link in an
     * inbox is opened.
     */
    readonly confirmEmailFirst: string
    readonly noAnswer: string
    readonly weakPassword: string
    readonly samePassword: string
    readonly emailTaken: string
    readonly badEmail: string
    readonly emailNotSent: string
    /** What came of a link in an email. */
    readonly linkExpired: string
    readonly linkConfirmed: string
    readonly linkOtherBrowser: string
    readonly linkUnchecked: string
    readonly googleStopped: string
    readonly sendConfirmAgain: string
    readonly confirmSentAgain: string
    readonly sending: string
    /** After a reset link. */
    readonly newPasswordTitle: string
    readonly newPasswordBody: string
    readonly newPasswordFor: string
    readonly newPassword: string
    readonly savePassword: string
    readonly savingPassword: string
    /** The app could not find out who this is. */
    readonly notReached: string
    readonly notReachedBody: string
    readonly notSetUp: string
    /** Said the moment a sign-up succeeds but cannot be used yet. */
    readonly confirmSent: string
    /** While the request is in flight, so the wait is not silent. */
    readonly signingIn: string
    readonly creatingAccount: string
    /** A method the project does not have. Points at the one that works. */
    readonly signInUnavailable: string
    readonly signInProblem: string
  }
  readonly nav: {
    /**
     * The NAME OF THE NAVIGATION LANDMARK, not of a destination in it. It was
     * `nav.home`, so the tab bar announced as "Home, navigation" while also
     * containing a link called Home — the screen-reader sweep's
     * landmark-name-collides rule is the one that noticed.
     */
    readonly sections: string
    readonly home: string
    readonly customers: string
    readonly business: string
    readonly settings: string
    readonly openSettings: string
    readonly notFound: string
    readonly notFoundBody: string
    readonly goHome: string
    /** A part of the app that the connection lost on the way. */
    readonly screenNotArrived: string
    readonly screenNotArrivedBody: string
    readonly somethingWrong: string
  }
  /** One part of the records that could not be read, said where it would have been. */
  readonly unavailable: {
    readonly title: string
    readonly body: string
    readonly partly: string
    /** In the place of a figure. */
    readonly figure: string
    readonly broken: string
    readonly everything: string
    readonly parts: Readonly<
      Record<
        | 'company' | 'customers' | 'documents' | 'payments' | 'items' | 'expenses'
        | 'shares' | 'creditNotes' | 'assets' | 'requests' | 'recurrences',
        string
      >
    >
  }
  /**
   * The command palette (§Q Phase 7, §V). Every word here names a way to
   * REACH something that already exists — the palette adds no feature of its
   * own, and the catalogue should read that way.
   */
  /**
   * Ending the account (§S; Apple 5.1.1(v)). Plain words for a serious
   * action: no "deactivate", no "we hope you come back", and a date rather
   * than a period, because a date is what a person can act on.
   */
  readonly deleteAccount: {
    readonly title: string
    readonly rowLabel: string
    readonly body: string
    readonly exportFirst: string
    readonly exportAction: string
    readonly exportDone: string
    readonly typeName: string
    readonly confirm: string
    readonly ownerOnly: string
    readonly nameMismatch: string
    readonly scheduledTitle: string
    readonly scheduledBody: string
    readonly daysLeft: string
    readonly keep: string
    readonly whatGoes: string
    readonly whatStays: string
  }
  readonly palette: {
    readonly title: string
    readonly placeholder: string
    readonly open: string
    readonly goTo: string
    readonly create: string
    readonly records: string
    readonly noMatch: string
    readonly resultCount: string
    readonly oneResult: string
    /**
     * The RESULT LIST's own name. It was `title`, so the dialog, the field
     * and the list were all called "Go anywhere" and a reader heard the same
     * three words three times before reaching a row.
     */
    readonly results: string
    /** "All Invoices" — the plural label goes in. */
    readonly openList: string
  }
  readonly sync: {
    readonly savedLocal: string
    /** Signed in, and nothing can be saved until it is back. */
    readonly noConnection: string
    readonly waiting: string
    readonly uploaded: string
    readonly needsReview: string
    /** What was read last time is on the screen, and newer is being asked for. */
    readonly updating: string
    /** Nobody answered: the records are as they were then. */
    readonly asOf: string
    readonly refused: string
    readonly leaveOut: string
    readonly leaveOutSure: string
    /** Said before signing out, over changes not in the account yet. */
    readonly stillHere: string
  }
  readonly logo: {
    readonly create: string
    readonly title: string
    readonly what: string
    readonly whatHint: string
    readonly generate: string
    readonly more: string
    readonly noMore: string
    readonly idea: string
    readonly onHome: string
    readonly use: string
    readonly back: string
    readonly save: string
    readonly fileName: string
    readonly notUnique: string
    readonly failed: string
  }
  readonly lock: {
    readonly locked: string
    readonly how: string
    readonly open: string
    readonly refused: string
    readonly another: string
    readonly setting: string
    readonly settingWhat: string
    readonly notSet: string
  }
  readonly customers: {
    readonly importList: string
    readonly importColumn: string
    readonly importUnreadable: string
    readonly importWhich: string
    readonly importNone: string
    readonly importNeedsName: string
    readonly importNew: string
    readonly importMore: string
    readonly importHere: string
    readonly importNameless: string
    readonly importDo: string
    readonly importing: string
    readonly imported: string
    readonly importStopped: string
    readonly title: string
    readonly searchPlaceholder: string
    readonly emptyTitle: string
    readonly emptyBody: string
    readonly addFirst: string
    readonly noMatchTitle: string
    readonly noMatchBody: string
    readonly owes: string
    readonly settled: string
    readonly billedAllTime: string
    readonly paid: string
    readonly owingNow: string
    readonly paysLate: string
    readonly paysEarly: string
    readonly paysOnTime: string
    readonly considerPartPayment: string
    readonly labels: string
    readonly addLabel: string
    readonly filterByLabel: string
    readonly clearLabelFilter: string
    readonly noneWithLabel: string
    readonly add: string
    readonly newCustomer: string
    readonly name: string
    readonly phone: string
    readonly email: string
    readonly address: string
    readonly isCompany: string
    readonly isPerson: string
    readonly save: string
    readonly edit: string
    readonly remove: string
    readonly removeAsk: string
    readonly removeWhy: string
    readonly removeFailed: string
    readonly archive: string
    /** Beside each one in the list, read with whose it is. */
    readonly removeOne: string
    readonly archiveOne: string
    readonly archiveAsk: string
    readonly archiveWhy: string
    readonly archiveFailed: string
    readonly archived: string
    readonly bringBack: string
  }
  readonly contact: {
    readonly chat: string
    readonly call: string
    readonly statement: string
    readonly noPhone: string
    readonly balance: string
    readonly history: string
    readonly noHistory: string
    readonly noHistoryBody: string
    readonly notes: string
    readonly notesHint: string
    readonly notesPlaceholder: string
    readonly newLabel: string
    readonly saveLabel: string
    readonly removeLabel: string
    readonly back: string
    readonly edit: string
  }
  readonly builder: {
    readonly stepOf: string
    readonly saveDocument: string
    /** §G step 5: which design, and the shape it prints at. */
    readonly designAndSize: string
    /** The header when the builder is CREATING — "New invoice". */
    readonly newDocument: string
    readonly missingTitle: string
    readonly fixThis: string
    readonly couldNotIssue: string
  }
  readonly details: {
    readonly numberAndDates: string
    /** The small label above the reference in step 1's first card. */
    readonly numberLabel: string
    readonly reference: string
    readonly editReference: string
    /** §K: said beside the field, about what SURVIVES a filename and a link. */
    readonly referenceTooLong: string
    readonly referenceUnusable: string
    readonly issueDate: string
    readonly dueDate: string
    readonly validUntil: string
    readonly datePaid: string
    readonly dispatchDate: string
    /** A delivery's two dates: when it leaves, and when it should land. */
    readonly dispatch: string
    readonly expected: string
    readonly expectedDelivery: string
    readonly today: string
    readonly tomorrow: string
    readonly yesterday: string
    readonly inDays: string
    /** The calendar's month arrows, and the name of the picker itself. */
    readonly previousMonth: string
    readonly nextMonth: string
    readonly chooseDate: string
    readonly currencyAndPayment: string
    readonly currency: string
    readonly paymentReady: string
    readonly paymentsReady: string
    readonly paymentNotSet: string
    readonly setUpPayment: string
    /** §G: the blue return band over a Settings panel reached from a draft. */
    readonly settingUpPayment: string
    readonly backToDraft: string
    readonly signature: string
    readonly tapToSign: string
    readonly deliveryAddress: string
    readonly linkedInvoice: string
    readonly chooseCustomer: string
    readonly searchCustomers: string
    readonly nobodyChosen: string
    readonly addNamed: string
    readonly noCustomerMatch: string
    readonly change: string
    readonly method: string
    readonly paymentReference: string
  }
  readonly items: {
    readonly addItem: string
    /** The column that numbers the items on every document. */
    readonly serial: string
    readonly fullWording: string
    readonly shortNames: string
    readonly shortNamesWhat: string
    readonly shortNamesLong: string
    readonly description: string
    readonly quantity: string
    readonly unitPrice: string
    readonly unit: string
    /** An example unit, shown as the placeholder — "cartons", not a rule. */
    readonly unitExample: string
    /** The Goods card's title on a delivery — money types say "Add an item". */
    readonly goods: string
    /** The description field's placeholder, which also explains autocomplete. */
    readonly typeAnItem: string
    readonly add: string
    readonly none: string
    readonly noneBody: string
    readonly savedToCatalogue: string
    readonly change: string
    readonly changing: string
    readonly saveChange: string
    readonly scan: string
    readonly scanView: string
    readonly scanHint: string
    readonly cameraRefused: string
    readonly cameraFailed: string
    readonly newCode: string
  }
  readonly settings: {
    readonly regionAndLanguage: string
    readonly businessCountry: string
    readonly countryHint: string
    readonly appLanguage: string
    readonly oneLanguageOnly: string
    readonly documentsAreCalled: string
    readonly namesFollowCountry: string
    readonly useRegionalName: string
    readonly currencyIs: string
    readonly taxIsCalled: string
    readonly bankFieldsAre: string
    readonly effectiveImmediately: string
    readonly savedAutomatically: string
    readonly savedField: string
    readonly savingField: string
    readonly saveFailed: string
    readonly howYouGetPaid: string
    readonly methodsOn: string
    readonly noMethodsYet: string
    readonly bankTransfer: string
    readonly paymentMethods: string
    /** Money that has come in, wherever it was handed over. */
    readonly cash: string
    readonly cashOnDelivery: string
    readonly cashOnDeliveryHint: string
    readonly methodOn: string
    readonly methodAdd: string
    readonly noAccountYet: string
    readonly currencyChanged: string
    /** §J: the account's own country, which chooses the field set. */
    readonly accountCountry: string
    readonly accountCountryHint: string
    readonly accountFieldsFollowCountry: string
    readonly saveAccount: string
    readonly accountSaved: string
    /** §J's pasted payment links. */
    readonly paymentLinks: string
    readonly addLink: string
    readonly pasteIt: string
    readonly nothingToPaste: string
    readonly clipboardRefused: string
    readonly thisPrints: string
    readonly useAnother: string
    readonly hideAnother: string
    readonly otherServices: string
    readonly printOnInvoices: string
    readonly mobileMoney: string
    readonly walletNumber: string
    readonly walletName: string
    readonly walletNotANumber: string
    readonly notInCountry: string
    readonly linkNotThisProvider: string
    readonly linkNoHandle: string
    readonly linkNotALink: string
    readonly removeLink: string
    readonly editLink: string
    readonly linkField: string
    readonly methodOff: string
    /** §J's + on the document itself. */
    readonly addToThisDocument: string
    readonly onlyThisDocument: string
    readonly savedAsDefault: string
    readonly undoDefault: string
    readonly doneWithLinks: string
    readonly company: string
    readonly businessName: string
    readonly businessAddress: string
    /** The footer strip's three (§I). */
    readonly businessPhone: string
    readonly businessEmail: string
    readonly businessWebsite: string
    readonly quotationNote: string
    readonly quotationNoteHint: string
    /** The logo holder and the two ways to fill it (§F, §Q). */
    readonly noLogoYet: string
    readonly uploadLogo: string
    readonly replaceLogo: string
    readonly logoUnreadable: string
    readonly nameStyle: string
    readonly logoSize: string
    readonly numberingPrefixes: string
    readonly prefixHint: string
    readonly tax: string
    readonly taxRate: string
    readonly withholdingRate: string
    readonly workedExample: string
    readonly savedItems: string
    readonly savedItemsHint: string
    readonly perUnit: string
    /** The two groups the settings index is divided into. */
    readonly groupBusiness: string
    readonly groupYou: string
    /** Row sublabels, which say the current value rather than repeating the row. */
    readonly notSetUpYet: string
    readonly notSet: string
    readonly itemCount: string
    readonly oneItem: string
    readonly noSavedItems: string
    readonly noSavedItemsBody: string
    readonly usedTimes: string
    readonly theme: string
    readonly themeHint: string
    readonly themeSystem: string
    readonly themeLight: string
    readonly themeDark: string
    readonly legal: string
    readonly legalUnfinished: string
    readonly defaultSignature: string
    readonly signatureHint: string
  }
  readonly conflict: {
    readonly title: string
    readonly body: string
    readonly seeBoth: string
    readonly useMine: string
    readonly useTheirs: string
    readonly bothSaved: string
    readonly mine: string
    readonly theirs: string
  }
  /**
   * The four-page welcome (§R). Every one of these is a whole sentence in the
   * catalogue rather than a fragment assembled at the call site — a language
   * that orders a clause differently cannot be served by concatenation (§S).
   */
  readonly welcome: {
    readonly brand: string
    readonly headline: string
    readonly body: string
    readonly step1: string
    readonly step1Body: string
    readonly step2: string
    readonly step2Body: string
    readonly step3: string
    readonly step3Body: string
    readonly getStarted: string
    readonly explore: string
    readonly offlineNote: string
    /** The progress bar's three names. */
    readonly progressLabel: string
    readonly stepBusiness: string
    readonly stepTask: string
    readonly stepReady: string
    readonly back: string
    readonly setupTitle: string
    /** Page 1 — the two answers §R requires, country pre-filled. */
    readonly businessTitle: string
    readonly businessBody: string
    readonly nameLabel: string
    readonly namePlaceholder: string
    readonly nameHelp: string
    readonly countryLabel: string
    readonly countryHelp: string
    readonly saveContinue: string
    readonly skipBusiness: string
    /** Page 2 — which document, explained by what it is for. */
    readonly taskTitle: string
    readonly taskBody: string
    /**
     * What each document is FOR, in one line.
     *
     * Descriptions, not names — the names come from the terminology catalogue
     * through `label()` (Rule #4). A hint may say "invoice" in prose; the
     * heading beside it is whatever this region calls one.
     *
     * Keys spelled out rather than `Record<DocumentType, string>`: this file
     * imports nothing, and it is the leaf on purpose — the words must not
     * depend on the domain that uses them.
     */
    readonly hints: {
      readonly invoice: string
      readonly quotation: string
      readonly receipt: string
      readonly waybill: string
    }
    readonly continueOn: string
    /** Page 3 — what happens next, and where things live. */
    readonly readyTitle: string
    readonly readyBody: string
    readonly ready1: string
    readonly ready1Body: string
    readonly ready2: string
    readonly ready2Body: string
    readonly ready3: string
    readonly ready3Body: string
    readonly findYourWay: string
    readonly whereHome: string
    readonly whereCustomers: string
    readonly whereAnalytics: string
    readonly whereSettings: string
    readonly startMine: string
    readonly homeFirst: string
  }
  readonly firstRun: {
    readonly title: string
    readonly body: string
    readonly createFirst: string
    readonly viewSample: string
    readonly sampleBadge: string
    readonly sampleNotice: string
  }
  readonly lists: {
    /** Over a list that shows only some, and the way to the rest. */
    readonly only: Readonly<Record<'unanswered' | 'overdue' | 'owing', string>>
    readonly showAll: string
    readonly eyebrow: string
    readonly countLine: string
    readonly newDocument: string
    readonly searchIn: string
    readonly none: string
    readonly noneBody: string
    readonly noMatch: string
    /** §G's first-run nudge that a row does more than open. */
    readonly rowActionHint: string
  }
  readonly search: {
    readonly documents: string
    readonly customers: string
    readonly items: string
    readonly matches: string
    readonly noMatch: string
    readonly noMatchBody: string
    readonly tryOneOfThese: string
    readonly clear: string
    readonly openInSettings: string
  }
  /** The enquiry inbox (the owner's decision of 22 Dec 2026). Not a document type. */
  /** The assistant: a chat that works the app, and saves nothing by itself. */
  readonly assistant: {
    readonly title: string
    readonly setup: {
      readonly title: string
      readonly what: string
      readonly account: string
      readonly unreachable: string
      readonly signedOut: string
      /** `{why}` is the one word it gave. */
      readonly refused: string
      readonly rest: string
    }
    readonly intro: string
    readonly warning: string
    readonly examples: readonly string[]
    readonly placeholder: string
    readonly send: string
    readonly stop: string
    readonly again: string
    readonly newChat: string
    readonly attach: string
    readonly remove: string
    readonly drop: string
    readonly talk: string
    readonly listening: string
    readonly hearing: string
    readonly doing: { readonly thinking: string; readonly looking: string; readonly preparing: string }
    readonly you: string
    readonly reading: string
    readonly unread: string
    readonly enquiry: string
    readonly notNow: string
    readonly sentOn: string
    readonly whatNow: string
    readonly saveRequest: string
    readonly quoteNow: string
    readonly quoteEach: string
    readonly quoteSaid: string
    readonly quoteEachSaid: string
    readonly askAbout: string
    readonly create: string
    readonly save: string
    readonly change: string
    readonly contact: Readonly<Record<'like' | 'saving' | 'saved' | 'updated' | 'nothingNew' | 'blank' | 'was' | 'person' | 'edit' | 'undo' | 'undone' | 'putBack' | 'inUse' | 'gone' | 'failed' | 'tooMany' | 'logged', string>> & { readonly matched: Readonly<Record<'phone' | 'email' | 'name' | 'asked', string>> }
    readonly notYet: string
    readonly leaving: Readonly<Record<'one' | 'many' | 'before' | 'save' | 'saveAll' | 'no' | 'back' | 'saved', string>>
    readonly changing: string
    readonly saving: string
    readonly attachIt: string
    readonly keepYes: string
    readonly already: Readonly<Record<'kept' | 'page' | 'pageWhat' | 'pageYes' | 'document' | 'another', string>>
    readonly failedToSave: string
    readonly gone: string
    readonly movedOn: string
    readonly created: string
    readonly changed: string
    readonly open: string
    readonly replaced: string
    readonly markup: string
    readonly blank: string
    readonly lastTime: string
    readonly lastSaved: string
    readonly use: string
    readonly pricedFrom: string
    readonly pricedFromSaved: string
    readonly checkQuantity: string
    readonly asOrder: string
    readonly withholdingPercent: string
    readonly notAsOrder: string
    readonly corrects: string
    readonly cancelFirst: string
    readonly newCustomer: string
    readonly noCustomer: string
    readonly askAddress: string
    readonly askAddressWhat: string
    readonly keepsFiles: string
    readonly answers: string
    readonly keepRequest: string
    readonly requestKept: string
    readonly link: string
    readonly linked: string
    readonly pdfMaking: string
    readonly pdfReady: string
    readonly pdfFailed: string
    readonly pdfShare: string
    readonly subject: string
    readonly message: string
    readonly emailOpen: string
    readonly emailShare: string
    readonly emailAttach: string
    readonly emailDraft: string
    readonly orderIs: string
    readonly others: string
    readonly requestIs: string
    readonly tableNo: string
    readonly tablePart: string
    readonly inTable: string
    readonly tableIs: string
    readonly recent: Readonly<Record<'title' | 'none' | 'what' | 'now' | 'today' | 'yesterday' | 'close' | 'lost', string>>
    readonly morePages: string
    /** What parts sell for on the web. */
    readonly web: Readonly<Record<'title' | 'from' | 'noPrice' | 'see' | 'use' | 'useSaid' | 'none' | 'limit' | 'unreachable' | 'check', string>>
    readonly openToIssue: string
    readonly goTo: string
    readonly switch: string
    readonly switchWhat: string
    readonly switchOwner: string
    /** What the owner wants from it every time. */
    readonly mine: {
      readonly title: string
      readonly what: string
      readonly owner: string
      readonly placeholder: string
      readonly ideas: string
      readonly examples: readonly string[]
      readonly save: string
      readonly failed: string
      readonly learned: string
      readonly learnedWhat: string
      readonly forget: string
    }
    readonly noted: string
    readonly notedUndone: string
    readonly done: string
    readonly doneNothing: string
    readonly seeAll: string
    readonly terms: { readonly reference: string; readonly place: string; readonly time: string; readonly availability: string }
    readonly problems: Readonly<Record<string, string>>
    readonly did: Readonly<Record<string, string>>
    readonly screens: Readonly<Record<string, string>>
  }
  /** One just like it is here already, asked when it is about to be issued. */
  readonly documentTwin: Readonly<Record<'title' | 'why' | 'open' | 'another', string>>
  readonly requests: {
    readonly title: string
    readonly tile: string
    readonly eyebrow: string
    readonly countLine: string
    readonly oneCount: string
    readonly partNumber: string
    readonly none: string
    readonly noneBody: string
    readonly noMatch: string
    readonly add: string
    readonly addPage: string
    readonly received: string
    readonly deadline: string
    readonly changed: string
    readonly quotedOn: string
    readonly noDeadline: string
    readonly notQuoted: string
    readonly quoted: string
    readonly dueSoon: string
    readonly overdue: string
    readonly show: string
    readonly filterAll: string
    readonly filterNotQuoted: string
    readonly filterQuoted: string
    readonly searchIn: string
    readonly buyer: string
    readonly buyerUnknown: string
    readonly reference: string
    readonly referenceNone: string
    readonly delivery: string
    readonly deliveryNone: string
    readonly items: string
    readonly itemsNone: string
    readonly pages: string
    readonly pageAlt: string
    readonly sheet: string
    readonly sheetAll: string
    readonly sheetFewer: string
    readonly pageMissing: string
    readonly pageClose: string
    readonly readOff: string
    readonly addTitle: string
    readonly addHint: string
    readonly clipboardEmpty: string
    readonly duplicateTitle: string
    readonly callTitle: string
    readonly callFound: string
    readonly callNone: string
    readonly callHint: string
    readonly callYes: string
    readonly callChange: string
    readonly callGive: string
    readonly callSave: string
    readonly callLeave: string
    readonly callToSay: string
    readonly tabRequests: string
    readonly tabOrders: string
    readonly tabs: string
    readonly ordersEyebrow: string
    readonly ordersTitle: string
    readonly ordersNone: string
    readonly ordersNoneBody: string
    readonly ordersAdd: string
    readonly ordersAddHint: string
    readonly ordersAddTitle: string
    readonly orderNumber: string
    readonly orderBuyer: string
    readonly orderItems: string
    readonly orderReceived: string
    readonly orderReceivedNamed: string
    readonly orderOpen: string
    readonly orderFor: string
    readonly orderForOpen: string
    readonly orderNoRequest: string
    readonly orderNoRequestBody: string
    readonly orderWhich: string
    readonly orderChoose: string
    readonly orderChange: string
    readonly orderNoneOfThese: string
    readonly orderMatching: string
    readonly orderFindRequest: string
    readonly orderSorted: string
    readonly orderMove: string
    readonly orderMoveBack: string
    readonly orderDelete: string
    readonly whoTitle: string
    readonly whoLater: string
    readonly addFromPhoto: string
    readonly addFromCamera: string
    readonly addPasted: string
    readonly reading: string
    readonly sameImage: string
    readonly sameReference: string
    readonly sameThings: string
    readonly heldAlready: string
    readonly putTogether: string
    readonly addToThat: string
    readonly keepSeparate: string
    readonly createQuotation: string
    readonly done: string
    readonly answeredBy: string
    readonly answeredByDraft: string
    readonly openQuotation: string
    readonly fromRequest: string
    readonly actions: string
    readonly delete: string
    readonly pagesOf: string
    readonly pageOf: string
    readonly pageNext: string
    readonly pagePrevious: string
    readonly details: string
    readonly view: string
    readonly viewGallery: string
    readonly viewTiles: string
    readonly onPage: string
    readonly foundOn: string
    readonly addFromFile: string
    readonly dropHere: string
    /** Under a page while it is read, and before its turn. */
    readonly readingPart: string
    readonly readingNext: string
    readonly opening: string
    readonly arriving: string
    readonly tookTooLong: string
    readonly photoLost: string
    /** Whether a page was read: the few words on a row, then the sentence. */
    readonly notRead: string
    readonly notReadBody: string
    readonly notKeptBody: string
    readonly noWords: string
    readonly noWordsBody: string
    /** Read, and mostly wrong: a photo of handwriting. Never called a failure. */
    readonly poor: string
    readonly poorBody: string
    readonly typeIn: string
    readonly typeInLabel: string
    readonly typeInHint: string
    readonly typeInSave: string
    readonly typedIn: string
    readonly typedChange: string
    readonly searchPoor: string
    readonly fileLockedShort: string
    readonly fileLocked: string
    readonly fileUnreadableShort: string
    readonly fileUnreadable: string
    readonly readAgain: string
    readonly offerReading: string
    readonly offerTitle: string
    readonly offerWhat: string
    readonly offerUse: string
    readonly offerLeave: string
    readonly offerUseAndQuote: string
    readonly findPrices: string
    readonly pricesTitle: string
    readonly pricesItem: string
    readonly pricesNext: string
    readonly pricesPrevious: string
    readonly pricesSearch: string
    readonly pricesWhere: string
    readonly pricesHow: string
    readonly pricesAmount: string
    readonly pricesCurrency: string
    readonly pricesSupplier: string
    readonly pricesLink: string
    readonly pricesRate: string
    readonly pricesRateOn: string
    readonly pricesRateNone: string
    readonly pricesRatesBy: string
    readonly pricesAdd: string
    readonly pricesNotAmount: string
    readonly pricesNotRate: string
    readonly pricesNotLink: string
    readonly pricesNotSaved: string
    readonly pricesFound: string
    readonly pricesNone: string
    readonly pricesAt: string
    readonly pricesOn: string
    readonly pricesUnnamed: string
    readonly pricesRemove: string
    readonly pricesUse: string
    readonly pricesUsing: string
    readonly pricesBefore: string
    readonly pricesBeforeWho: string
    readonly pricesMarkup: string
    readonly pricesNotMarkup: string
    readonly pricesAsk: string
    readonly pricesPut: string
    readonly pricesYours: string
    readonly pricesSaved: string
    readonly offerShort: string
    readonly offerMissing: string
    readonly offerNoQuantity: string
    readonly offerDeadline: string
    readonly offerNone: string
    readonly offerAgain: string
    /** By why nobody could say. */
    readonly offerProblems: Readonly<Record<string, string>>
    readonly searchMissed: string
    readonly searchReading: string
    readonly fileUnnamed: string
    readonly fileSave: string
    readonly fileFailed: string
  }
  readonly home: {
    readonly outstanding: string
    readonly receivedThisMonth: string
    readonly nothingOutstanding: string
    readonly nothingReceived: string
    readonly ofWhichLate: string
    readonly ofWhichToday: string
    /** Between two sums in two currencies, which are never added. */
    readonly and: string
    /**
     * §L4: a long gap's missed months, said out loud.
     *
     * The catch-up creates the recent ones and bounds itself; the older ones
     * are named rather than dropped, so an owner is told rather than counting
     * backwards and finding eleven invoices absent.
     */
    readonly repeatsSkipped: string
    readonly needsAttention: string
    /** One each, and never for a count of nothing. */
    readonly attention: {
      readonly due: string
      readonly today: string
      readonly tomorrow: string
      readonly todayOf: string
      readonly unquoted: string
      readonly toBill: string
      readonly unanswered: string
      readonly toDeliver: string
      readonly overdue: string
      /** Since today, since yesterday, and longer. */
      readonly oldest: readonly [string, string, string]
      readonly lateBy: readonly [string, string, string]
    }
    /** The line at the top: for one of a thing, and for more. */
    readonly hideMoney: string
    readonly showMoney: string
    /** Covered with none on the page: said, so that the tap did something. */
    readonly nothingToHide: string
    /** Read aloud in place of a sum that is covered. */
    readonly moneyHidden: string
    /** Says a sum is there, and not what it is. */
    readonly someMoney: string
    readonly summary: {
      /** By the number. Past these, figures. */
      readonly numbers: readonly string[]
      readonly dueToday: readonly [string, string]
      readonly dueTomorrow: readonly [string, string]
      readonly late: readonly [string, string]
      readonly overdue: string
      readonly toDeliver: readonly [string, string]
      readonly toBill: readonly [string, string]
      readonly unquoted: readonly [string, string]
      readonly owed: string
      readonly unanswered: readonly [string, string]
      readonly calm: string
      readonly clear: string
      readonly first: string
    }
    readonly sign: string
    readonly greetingMorning: string
    readonly greetingAfternoon: string
    readonly greetingEvening: string
    readonly searchEverything: string
    readonly addLogo: string
    readonly logOut: string
    /** Every payment that came in, behind the figure that adds them up. */
    readonly received: { readonly today: string; readonly none: string; readonly noneBody: string; readonly nobody: string; readonly all: string }
  }
  /**
   * Home's "Your next steps" card (§18, §R).
   *
   * Every item is DERIVED from the state it describes, so these words label a
   * question the app can answer rather than a box somebody ticked.
   */
  readonly setup: {
    readonly title: string
    readonly body: string
    readonly progress: string
    readonly start: string
    readonly viewGuide: string
    readonly hide: string
    readonly businessDetails: string
    readonly logo: string
    readonly payment: string
    readonly firstDocument: string
  }
  readonly payments: {
    /** The card's own heading on a saved invoice (§G — the saved document). */
    readonly title: string
    readonly paidOfTotal: string
    readonly amountLeft: string
    readonly billBalance: string
    readonly billBalanceLine: string
    readonly billBalanceFailed: string
    /**
     * WHAT A RECORDED PAYMENT JUST MADE (§K, §V).
     *
     * A part payment produces two documents without another tap, so the
     * owner is told plainly which two and can open either — otherwise the
     * app has quietly created and issued paperwork they never saw.
     *
     * NO TYPE WORD IN EITHER. "Invoice for the balance" would be wrong for
     * a business whose documents are called Bills (Rule #4), and the
     * sentence-case form read as a lowercase "invoice" starting a line.
     * The heading above already says two documents were made.
     */
    readonly settledMade: string
    readonly savingPayment: string
    readonly makingReceipt: string
    readonly notSaved: string
    readonly settledReceipt: string
    readonly settledBalance: string
    readonly undo: string
    readonly undoAsk: string
    readonly undoWhy: string
    readonly undoDo: string
    readonly movedToBill: string
    readonly undoLater: string
    readonly undoFailed: string
    readonly undoInstead: string
    readonly billBalanceWhy: Readonly<Record<string, string>>
    readonly billsBalanceOf: string
    readonly splitReceived: string
    readonly splitBilledOn: string
    readonly balanceBilledBy: string
    readonly openIt: string
    readonly settled: string
    readonly recordPayment: string
    readonly amount: string
    readonly method: string
    readonly reference: string
    readonly datePaid: string
    readonly none: string
    readonly noneBody: string
    readonly creditedLine: string
    readonly partPaymentNote: string
    readonly save: string
  }
  /** The §L1 reminder templates. `{customer}` `{business}` `{reference}` `{amount}` `{due}`. */
  readonly chase: {
    readonly softerOpening: string
    readonly firmerOpening: string
    readonly amountLine: string
    readonly dueLine: string
    readonly overdueLine: string
    readonly howToPay: string
    readonly closing: string
    readonly softer: string
    readonly firmer: string
    readonly title: string
    readonly nothingToChase: string
    readonly sendOnWhatsApp: string
    readonly nothingSendsUnseen: string
  }
  /** §M: a handoff, never a claim of delivery. `{label}` `{reference}` etc. */
  readonly share: {
    readonly title: string
    readonly line: string
    readonly forCustomer: string
    readonly totalLine: string
    readonly outstandingLine: string
    readonly dueLine: string
    readonly fromBusiness: string
    readonly openSheet: string
    readonly copyInstead: string
    readonly handedOff: string
    readonly copied: string
    readonly dismissed: string
    readonly failed: string
    readonly unavailable: string
    readonly neverClaimsDelivery: string
    readonly fileMaking: string
    readonly fileFailed: string
    readonly fileGoes: string
    readonly fileApart: string
    readonly sendText: string
    readonly download: string
    readonly downloadFailed: string
    readonly savePdf: string
    readonly savedPdf: string
    readonly sharedOnce: string
    readonly sharedTimes: string
    readonly lastSharedOn: string
    readonly preview: string
  }
  /** §G's convert action. `{label}` is the target type's own name (§D). */
  /** Every paper of one piece of business. */
  readonly chain: {
    readonly title: string
    readonly thisOne: string
    readonly request: string
    readonly payment: string
    readonly signedFor: string
    readonly notSigned: string
    readonly otherDeliveries: string
  }
  /** What is waiting to be done: bills and waybills for orders, and requests to quote. */
  readonly jobs: {
    readonly only: Readonly<Record<'today' | 'tomorrow' | 'due' | 'late' | 'unquoted' | 'toBill', string>>
    readonly title: string
    readonly one: string
    readonly count: string
    readonly seeAll: string
    readonly none: string
    readonly noneBody: string
    readonly toMake: string
    readonly toQuote: string
    readonly missing: string
    readonly neither: string
    readonly started: string
    readonly part: string
    readonly made: string
    readonly nothingToGo: string
    readonly first: string
    readonly open: string
    readonly allDone: string
    readonly finish: string
    readonly finishWhy: string
    readonly finished: string
    readonly undo: string
    readonly failed: string
  }
  /** Goods owed, beside money owed. */
  readonly deliveries: {
    readonly title: string
    readonly make: string
    readonly finish: string
    readonly progress: string
    readonly states: { readonly not_delivered: string; readonly partly_delivered: string; readonly delivered: string }
    readonly stillOwed: string
    readonly tooMany: string
    readonly notOrdered: string
    readonly notOnThis: string
    readonly putOn: string
    readonly quantityOf: string
    readonly failed: string
    readonly stillToFollow: string
    readonly orderComplete: string
    readonly ordersWaiting: string
    readonly oneWaiting: string
    readonly nothing: string
    readonly nothingBody: string
    readonly item: string
    readonly since: string
    readonly addNote: string
    readonly changeNote: string
    readonly noteFor: string
    readonly notePlaceholder: string
    readonly owedGoods: string
    readonly broughtBy: string
    readonly noGoods: string
    readonly noGoodsWhy: string
    readonly noGoodsUndo: string
  }
  readonly convert: {
    readonly title: string
    readonly turnInto: string
    readonly nothingToConvert: string
    readonly needsPrices: string
    readonly alreadyMade: string
    readonly openIt: string
    readonly madeFrom: string
    readonly originalUntouched: string
    readonly failed: string
  }
  /** Rule #5's corrections: void, credit, reissue. */
  /** §G: a receipt is evidence of a payment, and the payment comes first. */
  readonly newReceipt: {
    readonly title: string
    readonly explain: string
    readonly amount: string
    readonly method: string
    readonly reference: string
    readonly datePaid: string
    readonly whoPaid: string
    readonly pathOwed: string
    readonly pathCash: string
    readonly pickWhoOwes: string
    readonly owesAmount: string
    readonly nobodyOwes: string
    readonly receivedFrom: string
    readonly receivedFromHint: string
    readonly addReference: string
    readonly theyPaid: string
    readonly acceptedQuote: string
    readonly bothMade: string
    readonly against: string
    readonly owesOne: string
    readonly owesMany: string
    readonly applyToInvoice: string
    readonly pickInvoice: string
    readonly leaveUnapplied: string
    readonly owingLine: string
    /** The readable invoice row, and the one page Path A ends on. */
    readonly andMoreItems: string
    readonly originalTotal: string
    readonly payingLine: string
    readonly leavesOwing: string
    readonly clearsIt: string
    readonly overpayingNote: string
    readonly recordPayment: string
    /** Path B's totals block, and the invoice a short payment produces. */
    readonly willBill: string
    readonly billedAndPaid: string
    readonly standalone: string
    readonly standaloneNote: string
    readonly pickWhoFirst: string
    readonly lineStandalone: string
    readonly lineAgainst: string
    readonly record: string
    readonly alreadyHasOne: string
    readonly openReceipt: string
    readonly noPayment: string
    readonly failed: string
  }
  readonly publicLink: {
    readonly checking: string
    readonly wrong: string
    readonly expired: string
    readonly used: string
    readonly notAnswerable: string
    readonly rateLimited: string
    readonly from: string
    readonly accept: string
    readonly reject: string
    readonly accepted: string
    readonly rejected: string
    readonly signHere: string
    readonly whoAreYou: string
    readonly yourRole: string
    /** The goods table on the recipient's own page (§P, §V). */
    readonly goodsHeading: string
    readonly expected: string
    readonly signedThanks: string
    readonly optionalSignature: string
    readonly deliverTo: string
    readonly sending: string
    readonly failed: string
    readonly copyAccept: string
    readonly copySign: string
    /**
     * The sheet the link appears in (§G). `{label}` is the document's own
     * name through the terminology catalogue, never the word "waybill"
     * written here (Rule #4).
     */
    readonly signingLinkTitle: string
    readonly signingLinkBody: string
    readonly sendLink: string
    readonly copyLink: string
    readonly copiedShort: string
    readonly backTo: string
    readonly copied: string
    readonly expiresIn: string
    readonly needsInternet: string
    readonly mintFailed: string
  }
  /**
   * Dictating or photographing a document (§N).
   *
   * Two ways in, one review screen, and one rule over all of it: nothing is
   * saved until a person has looked. Every word here is about what the PHONE
   * did or could not do — never about a model, a confidence or a percentage,
   * which §N forbids showing as if it were calibrated.
   */
  readonly capture: {
    readonly speakTitle: string
    readonly speakHint: string
    readonly listening: string
    readonly working: string
    readonly getting: string
    readonly speakWhere: string
    readonly didYouMean: string
    readonly sayAgain: string
    readonly missed: string
    readonly stop: string
    readonly readText: string
    readonly scanHint: string
    readonly scanTitle: string
    readonly reading: string
    /** What came back, shown verbatim — §N: "the original text is preserved". */
    readonly heard: string
    readonly reviewTitle: string
    readonly reviewHint: string
    /** A line the engine gave up part-way through. */
    readonly partial: string
    readonly customer: string
    readonly noCustomer: string
    readonly noPrice: string
    readonly nothingFound: string
    readonly confirm: string
    readonly continueManually: string
    readonly tryAgain: string
    /**
     * The line beside the picture chooser, where reading one is not possible.
     *
     * §N keeps the gallery wherever recognition is absent — Tier C's Scan
     * column reads "Gallery/manual", and "the web app keeps a gallery/file
     * entry point". So this says what choosing a picture DOES when nothing
     * can read it: it comes along, and the words are typed beside it. It
     * never implies the picture will be read.
     */
    readonly pictureKept: string
    /** The hint over an empty line, under a picture nothing could read. */
    readonly typeFromPicture: string
    /** What a reader says about the picture itself. */
    readonly pictureAlt: string
    /**
     * Why it could not run, per refusal code.
     *
     * `notOnDevice` is the one §N exists for and it is deliberately blunt:
     * this phone can only do it by sending the recording away, so the app
     * will not. Never dressed up as a connection problem to retry.
     */
    readonly why: Readonly<Record<string, string>>
  }
  readonly photo: {
    readonly add: string
    readonly change: string
    readonly taken: string
    readonly title: string
    readonly explain: string
    readonly sealed: string
    readonly notAnImage: string
    readonly failed: string
    /** The quiet per-line control in the Items step (§G step 2). */
    readonly addToItem: string
    readonly onItem: string
    readonly replaceOnItem: string
    readonly removeFromItem: string
    /** The two ways to get one, asked once the owner has asked for a photo. */
    readonly takeNow: string
    readonly chooseExisting: string
    readonly closeChoices: string
  }
  readonly signature: {
    readonly title: string
    readonly explain: string
    readonly pad: string
    readonly hint: string
    readonly undo: string
    readonly clear: string
    readonly use: string
    readonly nothingDrawn: string
    readonly drawn: string
    readonly useDefault: string
    readonly signHere: string
    readonly whoSigned: string
    readonly theirRole: string
    readonly rolePlaceholder: string
    readonly nameFirst: string
    /** The remote path, offered inside the sheet rather than ahead of it. */
    readonly sendLinkInstead: string
    readonly sendOnItsWay: string
    readonly onItsWay: string
    readonly markOnTheWay: string
    readonly linkLater: string
    readonly confirmDelivery: string
    readonly deliveredOn: string
    readonly signedBy: string
    readonly sealed: string
    readonly failed: string
  }
  readonly answer: {
    readonly title: string
    readonly explain: string
    readonly accepted: string
    readonly rejected: string
    readonly recorded: string
    readonly linkLater: string
    readonly failed: string
  }
  readonly revision: {
    readonly explain: string
    readonly cancelFirst: string
    readonly supersedes: string
    readonly openIt: string
    readonly failed: string
  }
  readonly reissue: {
    readonly action: string
    readonly explain: string
    readonly openInvoice: string
    readonly replacedBy: string
    readonly replaces: string
    readonly moneyStays: string
    readonly paymentReversed: string
    readonly failed: string
  }
  /** The Bin, the record of what was done, and who may (owner, 1 Jan 2027). */
  readonly bin: {
    readonly title: string
    readonly explain: string
    readonly staffNote: string
    readonly empty: string
    readonly emptyBody: string
    readonly putBack: string
    readonly putBackFailed: string
    readonly left: string
    readonly lastDay: string
    readonly by: string
    readonly when: string
    readonly emptyIt: string
    readonly emptyAsk: string
    readonly emptyWhy: string
    readonly emptyFailed: string
    readonly ownersOnly: string
    readonly ask: string
    /** In place of any of them, where there is no Bin to go to. */
    readonly noBinWhy: string
    readonly askWhy: string
    readonly notDeleted: string
    readonly notYet: string
    readonly deleted: string
    readonly undo: string
    readonly draft: string
    readonly kinds: Readonly<Record<'customers' | 'items' | 'expenses' | 'request' | 'order' | 'payment_link' | 'payments', string>>
  }
  readonly activity: {
    readonly title: string
    readonly explain: string
    readonly empty: string
    readonly emptyBody: string
    readonly noMatch: string
    readonly search: string
    readonly everyone: string
    readonly person: string
    readonly from: string
    readonly to: string
    readonly did: Readonly<Record<'deleted' | 'cancelled' | 'restored', string>>
    readonly emptied: string
    readonly madeOwner: string
    readonly madeStaff: string
    readonly reason: string
  }
  readonly people: {
    readonly title: string
    readonly explain: string
    readonly staffNote: string
    readonly owner: string
    readonly staff: string
    readonly you: string
    readonly makeOwner: string
    readonly makeStaff: string
    readonly changeAsk: string
    readonly ownerWhy: string
    readonly staffWhy: string
    readonly add: string
    readonly email: string
    readonly addHow: string
    readonly waiting: string
    readonly takeOff: string
    readonly failed: string
    readonly joinTitle: string
    readonly joinBody: string
    readonly join: string
  }
  readonly voidIt: {
    readonly typeIt: string
    readonly reason: string
    readonly reasonHint: string
    readonly because: string
    readonly title: string
    readonly explain: string
    readonly done: string
    readonly alreadyVoid: string
    readonly notAllowed: string
    readonly moneyReceived: string
    readonly creditTheBalance: string
    readonly reverseThePayment: string
    readonly paymentsStay: string
    readonly receiptPaymentStays: string
    readonly failed: string
  }
  readonly savedDocument: {
    readonly title: string
    readonly actions: string
    readonly sharePdf: string
    readonly voidIt: string
    readonly creditNote: string
    readonly openStatement: string
    readonly notIssuedYet: string
    /** Said once, on arriving from a Save that could not issue it. */
    readonly keptAsDraft: string
    readonly continueEditing: string
    readonly deleteDraft: string
    readonly deleteDraftAsk: string
    readonly deleteDraftWhy: string
    readonly more: string
    /**
     * What can be done with a document (`features/documents/actions.ts`).
     * Short, and each says what it DOES rather than naming a noun.
     */
    readonly action: {
      readonly sharePdf: string
      readonly convert: string
      readonly recordPayment: string
      readonly chase: string
      readonly copyAcceptLink: string
      readonly theyPaid: string
      readonly edit: string
      readonly recordAnswer: string
      readonly voidAndReissue: string
      readonly openInvoice: string
      readonly copySigningLink: string
      readonly addPhoto: string
    }
  }
  readonly design: {
    readonly addressedTo: string
    readonly addressedToWhat: string
    readonly orderNumber: string
    readonly taxNumber: string
    readonly letterheadWhat: string
    readonly logoOn: string
    readonly logoOff: string
    readonly logoOnHint: string
    readonly logoOffHint: string
    readonly newTag: string
    readonly chooseDesign: string
    /** The row of brand-colour swatches above the strip (§H). */
    readonly brandColour: string
    /**
     * The page size every document prints at (§I: "A4 portrait, always").
     * A sentence in the catalogue rather than a literal at the call site, so
     * a region that prints Letter says so in one place.
     */
    readonly paper: string
    /**
     * The line above a saved document's page: what it is, which design, on
     * what paper. `{design}` is the design's OWN name and is never localised
     * (§H); `{type}` is the printed title, which for an issued document is
     * the frozen one (§D.2).
     */
    readonly caption: string
  }
  readonly totals: {
    /** The card's own title on a priced document. */
    readonly title: string
    /** The card's title on a delivery, which carries no money at all. */
    readonly dispatch: string
    readonly subtotal: string
    readonly discount: string
    readonly tax: string
    readonly withholding: string
    readonly payable: string
    /** A receipt states what arrived; it is not asking for anything (§H). */
    readonly received: string
    /**
     * A BALANCE INVOICE'S THREE EXTRA LINES (§K).
     *
     * It carries the original's goods, states what the original came to,
     * deducts each payment with the day it arrived, and asks for what is
     * left — so the customer sees a remainder rather than a second bill:
     *
     *     Total billed ......... ₦145,000
     *     Less: paid on 21 Sep ...... −₦50,000
     *     Balance due .......... ₦95,000
     *
     * `payable` is the wrong word on this document: nothing here is being
     * charged that was not charged on the original.
     *
     * NO TYPE NAME IN ANY OF THEM. "Invoice total" was the obvious wording
     * and the Rule #4 lint rule refused it, correctly — a business whose
     * documents are called Bills would have read "Invoice total" on its own
     * paper. "Total billed" says the same thing and belongs to no type.
     */
    readonly totalBilled: string
    readonly lessPaidOn: string
    readonly balanceDue: string
    /** "VAT 7.5%" — the rate beside the word, so no figure is unexplained. */
    readonly atRate: string
    /** Where the tax rates come from, said once rather than guessed at (§J). */
    readonly ratesFromSettings: string
    /**
     * THE ONE STATED FIGURE, under a heading of its own.
     *
     * Everything above it on this step is COMPUTED — what the goods cost.
     * This is what the customer actually handed over. Nobody should be able
     * to think that changing it changes the price, so it does not sit in the
     * same block as the arithmetic and does not read like another line of it.
     */
    readonly whatTheyPaid: string
    readonly paidNow: string
    readonly paidNowHint: string
    /**
     * WHERE THE RATE CAME FROM, beside the figure it explains.
     *
     * An owner who cannot see whether 7.5% is their settings default or
     * something typed on this invoice last week is editing blind, and the two
     * have different consequences for the next document.
     */
    /** §I's block heading for the owner's payment terms. */
    readonly noteToCustomer: string
    readonly terms: string
    readonly termsHint: string
    readonly everyQuotation: string
    readonly everyQuotationDone: string
    readonly everyQuotationFailed: string
    readonly fromSettings: string
    readonly onThisOne: string
    readonly driver: string
    readonly vehicle: string
    readonly noMoneyOnDelivery: string
  }
  readonly analytics: {
    readonly title: string
    readonly eyebrow: string
    readonly moneyIn: string
    readonly moneyOut: string
    readonly kept: string
    readonly keptHelp: string
    readonly inVsOut: string
    readonly howLate: string
    readonly bucketNotDue: string
    readonly bucket1to30: string
    readonly bucket31to60: string
    readonly bucket60plus: string
    readonly worstBucket: string
    readonly nothingLate: string
    readonly whatSellsBest: string
    readonly soldAcross: string
    readonly noSales: string
    readonly nothingYet: string
    readonly nothingYetBody: string
    readonly askAnything: string
    /**
     * The FIELD's name. `askAnything` labels the card, and `askPlaceholder` is
     * an example question — announcing either as the field's name tells a
     * reader the card's title twice or reads an example as an instruction.
     */
    readonly askOffline: string
    /** One per `AskChip`. */
    readonly askChips: Readonly<Record<string, string>>
  }
  readonly expenses: {
    readonly title: string
    readonly add: string
    readonly amount: string
    readonly date: string
    readonly whatFor: string
    readonly category: string
    readonly attachPhoto: string
    readonly photoAttached: string
    readonly fromPhoto: string
    readonly save: string
    readonly edit: string
    readonly saveChange: string
    readonly remove: string
    readonly none: string
    readonly noneBody: string
    readonly photoNeverSetsAmount: string
  }
  readonly statements: {
    readonly title: string
    readonly period: string
    readonly from: string
    readonly to: string
    readonly openingBalance: string
    readonly charged: string
    readonly paid: string
    readonly credited: string
    readonly closingBalance: string
    readonly balance: string
    readonly date: string
    readonly nothingInPeriod: string
    readonly nothingInPeriodBody: string
    /**
     * Names the scrollable table. Five money columns do not fit 320px, so the
     * table scrolls inside the page rather than dragging the page sideways —
     * and a region that scrolls has to be reachable by keyboard and named
     * when it takes focus (WCAG 2.1.1).
     */
    readonly rowsRegion: string
    readonly currencyNote: string
    readonly pickPeriod: string
    readonly thisMonth: string
    readonly last3Months: string
    readonly last12Months: string
    readonly everything: string
    readonly share: string
  }
  readonly recurring: {
    readonly repeat: string
    readonly repeatOn: string
    readonly repeatOff: string
    readonly repeatHint: string
    readonly repeatOffHint: string
    /** Said when this install has no repeats at all (§N). */
    readonly repeatUnavailable: string
    readonly everyMonth: string
    readonly nextOn: string
    readonly draftsWaiting: string
    readonly reviewBeforeSending: string
    readonly stopRepeating: string
  }
  readonly credits: {
    readonly title: string
    readonly create: string
    readonly reason: string
    readonly amount: string
    readonly against: string
    readonly none: string
    readonly noneBody: string
    readonly sheetTitle: string
    readonly howMuchLeft: string
    readonly creditAll: string
    readonly issue: string
    readonly issued: string
    readonly nothingLeft: string
    readonly failed: string
    readonly neverMovesIncome: string
    readonly reducesWhatIsOwed: string
  }
  readonly dataSync: {
    readonly title: string
    readonly uploadState: string
    readonly readOnline: string
    readonly readOnlineWhat: string
    readonly readOnlineAll: string
    readonly readOnlineAllWhat: string
    readonly readOnlineOff: string
    readonly noAccountToSyncTo: string
    readonly storageTitle: string
    readonly storageDocuments: string
    readonly storageImages: string
    readonly exportAll: string
    readonly exportAlwaysFree: string
    /** After a successful export. Names the file, so it can be found again. */
    readonly exportDone: string
    /**
     * Said when the archive could not be read whole. It is never handed over
     * in that state: an owner who keeps a short export believes it complete.
     */
    readonly exportIncomplete: string
    readonly exportUnavailable: string
    readonly exportFailed: string
    /** Why it matters, where there is no account keeping a second copy. */
    readonly onlyCopy: string
    readonly lastBackup: string
    readonly noBackupYet: string
    readonly putBack: string
    readonly putBackWhere: string
    readonly putBackAsk: string
    readonly putBackHolds: string
    readonly putBackDo: string
    readonly putBackUnreadable: string
    readonly putBackNewer: string
    readonly putBackFailed: string
    readonly conflictDemo: string
    readonly conflictDemoHint: string
    readonly showExample: string
    readonly hideExample: string
    readonly demoNotice: string
  }
  /** One word per status token the §F tone map knows — stored and derived. */
  readonly statuses: Readonly<Record<string, string>>
  /** One message per `IssueProblem.field` token the builder can return. */
  readonly problems: Readonly<Record<string, string>>
}

const EN: UiStrings = {
  common: {
    back: 'Back',
    next: 'Next',
    cancel: 'Cancel',
    close: 'Close',
    search: 'Search',
    loading: 'Loading',
    retry: 'Try again',
    saved: 'Saved',
    savingAutomatically: 'Draft saved automatically',
    remove: 'Remove',
    voice: 'Say it out loud',
    scan: 'Photograph a document',
    /** §N: a missing model says so plainly — never "needs internet". */
  },
  help: {
    title: 'Help & support',
    chatWithSupport: 'Chat with support',
    onWhatsApp: 'On WhatsApp',
    gettingStarted: 'Getting started',
    gettingStartedHint: 'The four document types, explained again',
    faq: [
      {
        question: 'How do I work without internet?',
        answer:
          'With an account, everything is saved to the account, so DocFlow needs a connection and says so when there is none. Without an account, records are kept in this browser and nothing needs a connection.',
      },
      {
        question: 'When does an invoice become overdue?',
        answer:
          'On its own, the day after the due date. Nothing needs to be marked — the status is worked out from the date and what has been paid, every time you look.',
      },
      {
        question: 'Can I change a document I already sent?',
        answer:
          'No, and that is deliberate: the copy your customer is holding must keep saying what it said. Void it and issue a replacement, or add a credit note. Open the new one in DocFlow to see which one it replaces. That is not printed on what your customer gets.',
      },
      {
        question: 'Do I have to pay every month?',
        answer:
          'No. There is no subscription, no trial and nothing that expires. Everything you make stays yours to open, change, send and export.',
      },
    ],
  },
  account: {
    title: 'Your account',
    signedIn: 'Signed in on this device.',
    noSession: 'No account on this device',
    noSessionBody: 'Everything here is kept on this device. There is nothing to sign out of.',
    changePassword: 'Change password',
    changePasswordHint: 'We email you a link to choose a new one.',
    resetSentToYou: 'A link is on its way to your email. It expires after an hour.',
    signInTitle: 'Sign in to DocFlow',
    signInBody: 'Your records are kept in your account, so they are on every device you use.',
    email: 'Email',
    password: 'Password',
    passwordRule: 'At least {count} characters.',
    signIn: 'Sign in',
    createAccount: 'Create an account',
    haveAccount: 'Already have an account? Sign in',
    noAccount: 'New here? Create an account',
    forgotPassword: 'Forgot your password?',
    resetSent: 'If that email has an account, a reset link is on its way.',
    continueWithGoogle: 'Continue with Google',
    // §R: "Initial auth needs a connection." Said plainly, before the
    // attempt, rather than as an error afterwards (§N).
    needsConnection: 'Signing in needs an internet connection, and so does using DocFlow with an account.',
    signOut: 'Sign out',
    signOutTitle: 'Sign out of DocFlow?',
    signOutBody:
      'You’ll need your email and password to get back in. Your records stay safe in your account.',
    signOutConfirm: 'Sign out',
    signOutCancel: 'Stay signed in',
    businessTitle: 'Name your business',
    businessBody:
      'This goes at the top of every document you send. Your country sets the words, the currency and the payment details — you can change all of it later.',
    businessName: 'Business name',
    businessCountry: 'Business country',
    createBusiness: 'Create my business',
    creating: 'Creating your business…',
    demoTitle: 'Demo',
    // §R: "a local demo is never passed off as an account".
    demoBody:
      'This is a demo with sample records on this device only. Nothing is saved to an account, and it is cleared when you close the tab.',
    demoBodyKept:
      'Your records are kept in this browser only. Nothing is saved to an account, so nothing appears on another device.',
    openElsewhere: 'DocFlow is open in another tab',
    openElsewhereBody: 'Your records are safe. Only one tab can use them at a time, so nothing gets written twice.',
    useItHere: 'Use it here',
    tooManyTries: 'Too many tries. Wait a moment and try again.',
    tooManyTriesIn: 'Too many tries. Try again in {wait}.',
    wrongDetails: 'That email and password do not match.',
    confirmEmailFirst: 'Open the confirmation link in your email, then sign in.',
    noAnswer: 'No answer. Check your internet connection and try again.',
    weakPassword: 'That password is too easy to guess. Use a longer one, with letters and numbers.',
    samePassword: 'That is the password you already have. Choose a different one.',
    emailTaken: 'That email already has an account. Sign in instead, or ask for a reset link.',
    badEmail: 'That does not look like an email address. Check it and try again.',
    emailNotSent: 'The email could not be sent. This is a fault on our side: try again later.',
    linkExpired: 'That link has expired or has already been used. Type your email and ask for a new one.',
    linkConfirmed: 'Your email is confirmed. Sign in to carry on.',
    linkOtherBrowser: 'That link only works in the browser you asked for it from. Open it there, or type your email here and ask for a new one.',
    linkUnchecked: 'No answer, so that link was not used. Check your internet connection and open it again.',
    googleStopped: 'Signing in with Google was not finished. Try again, or use your email and password.',
    sendConfirmAgain: 'Send the confirmation email again',
    confirmSentAgain: 'Sent. Look in your inbox and your spam folder for a link to {email}.',
    sending: 'Sending…',
    newPasswordTitle: 'Choose a new password',
    newPasswordBody: 'You will use it next time you sign in.',
    newPasswordFor: 'For {email}. You will use it next time you sign in.',
    newPassword: 'New password',
    savePassword: 'Save new password',
    savingPassword: 'Saving…',
    notReached: 'Could not reach your account',
    notReachedBody: 'Check your internet connection. Your records are safe.',
    notSetUp: 'This app is not set up correctly. Whoever installed it needs to check its configuration.',
    confirmSent: 'We sent a confirmation link to {email}. Open it, then sign in. Nothing there? Look in spam. If you already have an account, sign in instead.',
    signingIn: 'Signing in…',
    creatingAccount: 'Creating your account…',
    signInUnavailable: 'That way of signing in is not available. Use your email and password.',
    signInProblem: 'Something went wrong. Try again.',
  },
  nav: {
    sections: 'Sections',
    home: 'Home',
    customers: 'Customers',
    business: 'Business',
    settings: 'Settings',
    openSettings: 'Open settings',
    notFound: 'That page is not here',
    notFoundBody: 'The link may be old, or the record may have been removed.',
    goHome: 'Go to Home',
    screenNotArrived: 'This screen has not arrived yet',
    screenNotArrivedBody: 'The connection dropped while the app was still being fetched. Your work is safe.',
    somethingWrong: 'Something went wrong loading your work',
  },
  unavailable: {
    title: 'Not available right now: {what}',
    body: 'This part could not be loaded. The rest of the app still works.',
    partly: 'Could not be loaded: {what}. What depends on it is left out here.',
    figure: 'Not available',
    broken: 'This screen could not be shown',
    everything: 'Your records could not be reached. Check your connection, then try again. Nothing has been lost.',
    parts: {
      company: 'business details',
      customers: 'customers',
      documents: 'documents',
      payments: 'payments',
      items: 'saved items',
      expenses: 'expenses',
      shares: 'what was shared',
      creditNotes: 'credit notes',
      assets: 'pictures and signatures',
      requests: 'requests',
      recurrences: 'repeats',
    },
  },
  deleteAccount: {
    title: 'Delete this business',
    rowLabel: 'Delete this business',
    body:
      'Everything goes: documents, customers, payments, photos and signatures. ' +
      'Nobody at DocFlow keeps a copy you cannot reach.',
    exportFirst: 'Take your records with you first. A backup is free, always.',
    exportAction: 'Back up everything',
    exportDone: 'Backed up',
    typeName: 'Type the business name to confirm',
    confirm: 'Delete in {days} days',
    ownerOnly: 'Only the owner can delete the business.',
    nameMismatch: 'That is not the business name.',
    scheduledTitle: 'This business will be deleted',
    scheduledBody:
      'Everything is still here until then. Sign in and tap Keep it to stop the deletion.',
    daysLeft: '{days} days left',
    keep: 'Keep it',
    whatGoes: 'Deleted: every document, customer, payment, photo and signature, and the sign-in itself.',
    whatStays: 'Kept: the date it was deleted, and nothing else about it.',
  },
  palette: {
    title: 'Go anywhere',
    placeholder: 'Search, or jump to a page',
    open: 'Open the command palette',
    goTo: 'Go to',
    create: 'Create',
    records: 'Records',
    noMatch: 'Nothing matches that',
    resultCount: '{count} results',
    oneResult: '1 result',
    results: 'Results',
    openList: 'All {label}',
  },
  sync: {
    savedLocal: 'Saved on this device',
    waiting: 'Waiting to upload',
    uploaded: 'Saved to your account',
    noConnection: 'No connection',
    needsReview: 'Needs review',
    updating: 'Checking for changes',
    asOf: 'Your account could not be reached. These are your records as they were on {when}.',
    refused: 'A change you made was not accepted, so it is not in your account: {what}.',
    leaveOut: 'Leave it out',
    leaveOutSure: 'Tap again to leave it out',
    stillHere: 'Some changes have not reached your account yet. They stay on this device until you sign in here again.',
  },
  logo: {
    create: 'Create a logo',
    title: 'Create a logo',
    what: 'What the business does',
    whatHint: 'We sell and repair generators',
    generate: 'Show me ideas',
    more: 'More ideas',
    noMore: 'Those are all the ideas for this description. Change the words for others.',
    idea: 'Idea {number}',
    onHome: 'At the top of Home, and on a page:',
    use: 'Use this logo',
    back: 'Back to the ideas',
    save: 'Save as a picture',
    fileName: 'logo',
    notUnique: 'Somebody else may have a logo like it. Check before you register it as a trademark.',
    failed: 'That did not work. Try again.',
  },
  lock: {
    locked: 'DocFlow is locked',
    how: 'Open it with this device’s own lock: a fingerprint, your face or its PIN.',
    open: 'Unlock',
    refused: 'That did not open it. Try again.',
    another: 'Still not opening? Set it up again',
    setting: 'Lock DocFlow',
    settingWhat: 'Asks for this device’s own lock when DocFlow is opened, or left for half a minute. It keeps other people out of the app. It does not encrypt what is saved.',
    notSet: 'This device did not confirm it was you, so the lock is still off.',
  },
  customers: {
    importList: 'Add from a spreadsheet',
    importColumn: 'Column {number}',
    importUnreadable: 'No list was found in that file. Save it as CSV or Excel and choose it again.',
    importWhich: 'Check which column is which. Nothing is added until you say so.',
    importNone: 'Not in the list',
    importNeedsName: 'Choose the column with their names.',
    importNew: 'New customers: {count}',
    importMore: 'and {count} more',
    importHere: 'Already here, and left as they are: {count}',
    importNameless: 'Left out, because they have no name: {count}',
    importDo: 'Add {count}',
    importing: 'Added {done} of {count}',
    imported: 'Customers added: {count}',
    importStopped: 'It stopped part of the way. Choose the file again and only the ones still missing are added.',
    title: 'Customers',
    searchPlaceholder: 'Search customers…',
    emptyTitle: 'No customers yet',
    emptyBody: 'Add the people and businesses you sell to. You can add one while making a document too.',
    addFirst: 'Add your first customer',
    noMatchTitle: 'Nothing matched',
    noMatchBody: 'Try a different name, phone number or address.',
    owes: 'Owes {amount}',
    settled: 'Settled',
    billedAllTime: 'Billed all time',
    paid: 'Paid',
    owingNow: 'Owing now',
    paysLate: 'Pays on average {days} days late.',
    paysEarly: 'Pays on average {days} days early.',
    paysOnTime: 'Pays on time.',
    labels: 'Labels',
    addLabel: 'Add a label',
    filterByLabel: 'Filter by label',
    clearLabelFilter: 'Show everyone',
    noneWithLabel: 'Nobody has that label yet.',
    considerPartPayment: 'Consider part payment up front.',
    add: 'Add a customer',
    newCustomer: 'New customer',
    name: 'Name',
    phone: 'Phone',
    email: 'Email',
    address: 'Address',
    isCompany: 'A business',
    isPerson: 'A person',
    save: 'Save',
    edit: 'Edit customer',
    remove: 'Delete this customer',
    removeAsk: 'Delete {name}?',
    removeWhy: 'They go to the Bin for 30 days, and can be put back from there.',
    removeFailed: 'They could not be deleted. Check your connection and try again.',
    archive: 'Archive this customer',
    removeOne: 'Delete: {name}',
    archiveOne: 'Archive: {name}',
    archiveAsk: 'Archive {name}?',
    archiveWhy: 'They have documents, so they cannot be deleted. Archived, they go from your customers and every list, and their documents stay as they are. You can bring them back at any time.',
    archiveFailed: 'They could not be archived. Check your connection and try again.',
    archived: 'Archived ({count})',
    bringBack: 'Bring back',
  },
  contact: {
    chat: 'Chat',
    call: 'Call',
    statement: 'Statement',
    noPhone: 'Add a phone number to chat or call.',
    balance: 'Balance',
    history: 'History',
    noHistory: 'Nothing yet',
    noHistoryBody: 'Everything you make for this customer shows up here.',
    notes: 'Notes',
    notesHint: 'Only you see this. It never prints on a document.',
    notesPlaceholder: 'Anything worth remembering',
    newLabel: 'New label',
    saveLabel: 'Add',
    removeLabel: 'Remove {label}',
    back: 'All customers',
    edit: 'Edit',
  },
  builder: {
    stepOf: 'Step {current} of {total}',
    saveDocument: 'Save {label}',
    designAndSize: '{design} · A4 portrait',
    newDocument: 'New {label}',
    missingTitle: 'Before you can issue this',
    couldNotIssue: 'That could not be issued: {reason}',
    fixThis: 'Fix this',
  },
  details: {
    numberAndDates: 'Number & dates',
    numberLabel: 'Number',
    reference: 'Reference',
    referenceTooLong: 'Keep it to {count} characters.',
    referenceUnusable: 'Letters, numbers, spaces, dots and dashes — no slashes.',
    editReference: 'Edit reference',
    issueDate: 'Date',
    dueDate: 'Due',
    validUntil: 'Valid until',
    datePaid: 'Date paid',
    dispatchDate: 'Dispatch date',
    dispatch: 'Dispatch',
    expected: 'Expected',
    expectedDelivery: 'Expected delivery',
    today: 'Today',
    tomorrow: 'Tomorrow',
    yesterday: 'Yesterday',
    inDays: '{days} days',
    previousMonth: 'Previous month',
    nextMonth: 'Next month',
    chooseDate: 'Choose a date',
    currencyAndPayment: 'Currency & payment',
    currency: 'Currency',
    paymentReady: '{count} payment method ready',
    paymentsReady: '{count} payment methods ready',
    paymentNotSet: 'No payment method yet',
    setUpPayment: 'Set up payment',
    settingUpPayment: 'Setting up payment for your document',
    backToDraft: 'Back to draft',
    signature: 'Signature',
    tapToSign: 'Tap to sign',
    deliveryAddress: 'Delivery address',
    linkedInvoice: 'Linked invoice',
    chooseCustomer: 'Choose who this is for',
    searchCustomers: 'Search or type a new name',
    nobodyChosen: 'Nobody chosen yet',
    addNamed: 'Add "{name}"',
    noCustomerMatch: 'No match. Type a name and add it.',
    change: 'Change',
    method: 'Method',
    paymentReference: 'Payment reference',
  },
  items: {
    addItem: 'Add an item',
    serial: 'S/N',
    fullWording: 'Use the full wording',
    shortNames: 'Use short names',
    shortNamesWhat: 'Items from a request are called by a short name.',
    shortNamesLong: 'Long descriptions can be made short.',
    description: 'Description',
    quantity: 'Qty',
    unitPrice: 'Unit price',
    unit: 'Unit',
    unitExample: 'cartons, bags, pallets…',
    goods: 'Goods',
    typeAnItem: 'Type an item — saved ones appear',
    add: 'Add',
    none: 'Nothing added yet',
    noneBody: 'Type what you are selling and it is saved for next time.',
    savedToCatalogue: 'Saved to your items',
    change: 'Change {name}',
    changing: 'Change this item',
    saveChange: 'Save the change',
    scan: 'Scan a barcode',
    scanView: 'What the camera sees',
    scanHint: 'Point the camera at the barcode. It is read by itself.',
    cameraRefused: 'The camera is not allowed. Allow it in your browser’s settings for this site, or type the item.',
    cameraFailed: 'The camera did not open. Try again, or type the item.',
    newCode: 'New barcode {code}. Type what it is once, and it is known next time.',
  },
  settings: {
    regionAndLanguage: 'Region & language',
    businessCountry: 'Business country',
    countryHint: 'Sets what your documents are called, your currency, your bank fields and your tax wording.',
    appLanguage: 'App language',
    oneLanguageOnly: 'More languages appear here as each one is finished. DocFlow never ships a half-translated screen.',
    documentsAreCalled: 'Your documents are called',
    namesFollowCountry:
      'DocFlow works this out from your country — change the country above and these change with it. You never have to type them.',
    useRegionalName: 'Use the usual name',
    currencyIs: 'Currency',
    taxIsCalled: 'Tax is called',
    bankFieldsAre: 'Bank details',
    /*
     * THE SAME PROMISE THE BUILDER MAKES, in the same words.
     *
     * The builder says "Draft saved automatically" at the top of every step;
     * Settings saved automatically too and never said so, and never said when
     * it FAILED either — the write's promise was discarded, so a save that
     * did not land looked exactly like one that did.
     */
    savedAutomatically: 'Saved automatically',
    savedField: 'Saved',
    savingField: 'Saving…',
    saveFailed: 'Not saved. Check and try again.',
    effectiveImmediately: 'Changes apply everywhere straight away, with or without internet.',
    howYouGetPaid: 'How you get paid',
    methodsOn: '{count} switched on',
    noMethodsYet: 'None switched on yet',
    bankTransfer: 'Bank transfer',
    paymentMethods: 'Payment methods',
    cash: 'Cash',
    cashOnDelivery: 'Cash on delivery',
    cashOnDeliveryHint: 'Pay the driver',
    methodOn: 'On',
    methodAdd: 'Add',
    noAccountYet: 'No account details yet',
    currencyChanged: 'Your currency changed, so these fields changed too.',
    accountCountry: 'Which country is the account in?',
    accountCountryHint: 'This decides which details your customers need.',
    accountFieldsFollowCountry: '{country} — the details banks there ask for.',
    saveAccount: 'Save and close',
    accountSaved: 'Saved.',
    paymentLinks: 'Payment links',
    addLink: 'Add {provider}',
    pasteIt: 'Paste',
    nothingToPaste: 'Nothing copied yet.',
    clipboardRefused: 'Could not read what you copied — paste it in by hand.',
    thisPrints: 'This prints on your invoice as:',
    useAnother: 'Use a different service',
    hideAnother: 'Hide the other services',
    otherServices: 'Other services',
    printOnInvoices: 'Show this on my invoices',
    mobileMoney: 'Mobile money',
    walletNumber: '{provider} number',
    walletName: 'Name on the account',
    walletNotANumber: 'That does not look like a phone number.',
    notInCountry: 'This may not be able to receive money in {country}.',
    linkNotThisProvider: 'That does not look like a {provider} link.',
    linkNoHandle: 'Add your name or page after {prefix}',
    linkNotALink: 'That does not look like a web address.',
    removeLink: 'Remove {provider}',
    editLink: 'Edit the {provider} link',
    linkField: '{provider} link',
    methodOff: 'Off',
    addToThisDocument: 'Add a payment method',
    onlyThisDocument: 'Changes here apply to this document only.',
    savedAsDefault: 'Saved for your future documents too.',
    undoDefault: 'Just this one',
    doneWithLinks: 'Done',
    company: 'Company & logo',
    businessName: 'Business name',
    businessPhone: 'Phone',
    businessEmail: 'Email',
    businessWebsite: 'Website',
    quotationNote: 'Note to the customer on every quotation',
    quotationNoteHint: 'Availability, delivery, how long the price stands. One to a line.',
    businessAddress: 'Address',
    noLogoYet: 'No logo yet',
    uploadLogo: 'Upload',
    replaceLogo: 'Replace',
    logoUnreadable: 'That file could not be read as an image.',
    nameStyle: 'Name style',
    logoSize: 'Logo size',
    numberingPrefixes: 'Numbering prefixes',
    prefixHint: 'Your prefix is always used, whatever the region suggests.',
    tax: 'Tax',
    taxRate: '{label} rate',
    withholdingRate: 'Withholding tax rate',
    workedExample: 'On {subtotal} you would charge {tax} and withhold {wht}, leaving {payable}.',
    savedItems: 'Saved items',
    savedItemsHint: 'Built from what you type. Change a price on a document and it applies next time.',
    perUnit: 'per {unit}',
    groupBusiness: 'Your business',
    groupYou: 'You & your data',
    notSetUpYet: 'Not set up yet',
    notSet: 'Not set',
    itemCount: '{count} items',
    oneItem: '1 item',
    noSavedItems: 'Nothing saved yet',
    noSavedItemsBody: 'Items you type into a document are kept here for next time.',
    usedTimes: 'used {count}×',
    theme: 'Dark mode',
    themeHint: 'Follows this device unless you choose.',
    themeSystem: 'Follow device',
    themeLight: 'Light',
    themeDark: 'Dark',
    legal: 'Privacy & terms',
    legalUnfinished: 'These documents still have blanks to fill in before release.',
    defaultSignature: 'Default signature',
    signatureHint: 'Signs new documents unless you draw a different one.',
  },
  conflict: {
    // §L7: plain language, in the active language. No "merge", no "revision".
    title: '{person} changed this too',
    body: 'You both edited the same thing while apart.',
    seeBoth: 'See both',
    useMine: 'Use mine',
    useTheirs: 'Use theirs',
    bothSaved: 'Both versions are saved until you choose.',
    mine: 'Yours',
    theirs: 'Theirs',
  },
  welcome: {
    brand: 'DocFlow',
    headline: 'Your paperwork. One clear place.',
    body: 'Create invoices, quotations, receipts and waybills. Keep customers and payments together.',
    step1: '1. Set up your business',
    step1Body: 'Add a business name and choose your country. You can finish the rest later.',
    step2: '2. Choose your first task',
    step2Body: 'We’ll explain which document fits what you need.',
    step3: '3. Follow your next steps',
    step3Body: 'A short checklist stays on Home while you get started.',
    getStarted: 'Get started',
    explore: 'Look around first',
    offlineNote: 'Everything works without a signal. Your records stay on this device.',
    progressLabel: 'Setup progress',
    stepBusiness: '1. Your business',
    stepTask: '2. Your first task',
    stepReady: '3. Ready',
    back: '← Back',
    setupTitle: 'DocFlow setup',
    businessTitle: 'First, your business.',
    businessBody:
      'Start with the basics. You can add your logo, payment details and address in Settings later.',
    nameLabel: 'Business name',
    namePlaceholder: 'e.g. Chidinma Building Supplies',
    nameHelp: 'This prints at the top of every document you make.',
    countryLabel: 'Business country',
    countryHelp: 'Sets your currency, document names, bank fields and tax wording.',
    saveContinue: 'Save and continue',
    skipBusiness: 'Skip for now',
    taskTitle: 'What do you need to do?',
    taskBody: 'Pick one to start. All four are always available on Home.',
    hints: {
      invoice: 'Ask a customer to pay you.',
      quotation: 'Send a price before work begins.',
      receipt: 'Confirm a payment you received.',
      waybill: 'Record goods being delivered.',
    },
    continueOn: 'Continue',
    readyTitle: 'You’re ready to begin.',
    readyBody: 'Your first {label} follows a guided process. Review the details before you finish.',
    ready1: 'Choose a customer',
    ready1Body: 'Pick someone you have saved, or add a contact as you go.',
    ready2: 'Add the details',
    ready2Body: 'Items, quantities and prices — or goods and delivery details.',
    ready3: 'Review your document',
    ready3Body: 'Choose a design, check everything, then share it.',
    findYourWay: 'Find your way around',
    whereHome: 'Home: documents and next steps',
    whereCustomers: 'Customers: contacts and history',
    whereAnalytics: 'Analytics: money and activity',
    whereSettings: 'Settings: company, payments and preferences',
    startMine: 'Start my {label}',
    homeFirst: 'Go to Home first',
  },
  firstRun: {
    title: 'Make your first document',
    body: 'Or look at a sample first, to see how one turns out.',
    createFirst: 'Create my first {label}',
    viewSample: 'View a sample',
    sampleBadge: 'SAMPLE',
    sampleNotice: 'This is a sample. Its figures are not counted anywhere, and you can delete it whenever you like.',
  },
  lists: {
    only: { unanswered: 'Waiting on a reply', overdue: 'Overdue', owing: 'Still to be paid' },
    showAll: 'Show all',
    eyebrow: 'DOCUMENTS',
    countLine: '{count} {label}',
    newDocument: '+ New {label}',
    searchIn: 'Search {label}…',
    none: 'Nothing here yet',
    noneBody: 'Make your first one — it takes a minute.',
    noMatch: 'Nothing matched that search.',
    rowActionHint: 'Tap a row to open it, or use the button to go straight there.',
  },
  search: {
    documents: 'Documents',
    customers: 'Customers',
    items: 'Things you sell',
    matches: '{count} found',
    noMatch: 'Nothing matched "{query}"',
    noMatchBody: 'Search by a name, a number, an amount, or what you sold.',
    tryOneOfThese: 'Try one of these',
    clear: 'Clear the search',
    openInSettings: 'In your saved list',
  },
  /*
   * THE ENQUIRY INBOX (the owner's decision of 22 Dec 2026).
   *
   * "Request" is this build's word for what a customer asked for before
   * anybody answered it. It is NOT a document type and resolves nothing
   * through §D's terminology tables — those are for what a customer receives.
   * It is still here rather than in the screens, because Rule #4's reason
   * holds for every word: one place, one language, and a translator who can
   * see them together.
   */
  assistant: {
    title: 'Assistant',
    setup: {
      title: 'The assistant is not available',
      what: 'It answers questions about your records and prepares quotations from enquiries.',
      account: 'It works for people signed in to an account. This copy of DocFlow has no accounts: everything is kept on this device.',
      unreachable: 'It did not answer. Check your connection and try again.',
      signedOut: 'It could not tell who you are. Sign out in Settings, sign in again, and come back.',
      refused: 'It answered, but could not start ({why}). Try again in a minute.',
      rest: 'Everything else works without it.',
    },
    intro: 'Tell me what you need: a document made, an enquiry quoted, an answer from your records, a message written.',
    warning: 'What you send here, and the records it looks up, are answered by Cloudflare, which already serves this app. They are not kept there or learned from. If you talk, your browser’s own service writes it down first. Check what it makes before you use it.',
    examples: ['Who owes me money?', 'What came in this month?', 'What should I follow up on today?', 'Write a polite reminder to ', 'Find the request with part number '],
    placeholder: 'Ask anything',
    send: 'Send',
    stop: 'Stop',
    again: 'Try again',
    newChat: 'New chat',
    attach: 'Add files',
    remove: 'Take {name} off',
    drop: 'Drop the files here',
    talk: 'Tap to talk',
    listening: 'Listening. Tap again when you are done.',
    hearing: 'Writing down what you said',
    doing: { thinking: 'Thinking', looking: 'Looking through your records', preparing: 'Preparing it' },
    you: 'You',
    reading: 'Reading {name}',
    unread: 'Nothing could be read in {name}. Tell me what it says and I can go on.',
    enquiry: 'This looks like a request. Add it to your Requests?',
    notNow: 'No, thanks',
    sentOn: 'This is from a customer. Do what is best with it.',
    whatNow: 'What should I do with this?',
    saveRequest: 'Add to Requests',
    quoteNow: 'Quote it now',
    quoteEach: 'Quote each one',
    quoteSaid: 'Quote this enquiry.',
    quoteEachSaid: 'Quote each of these enquiries, one for each.',
    askAbout: 'Ask the assistant',
    create: 'Create it',
    save: 'Save the change',
    change: 'Change something',
    contact: {
      saving: 'Saving the contact',
      saved: 'Saved to your customers',
      updated: 'Updated {name}, who you had already',
      nothingNew: '{name} is in your customers already, with nothing new',
      matched: {
        phone: 'It has the same phone number as {name}, so no second one was made.',
        email: 'It has the same email as {name}, so no second one was made.',
        name: 'It has the same name as {name}, so no second one was made.',
        asked: 'Added to {name}, as you asked.',
      },
      like: 'You also have {name}. If they are the same, undo this one.',
      blank: 'Not on it',
      was: 'It was {before}',
      person: 'Your own note',
      edit: 'Edit',
      undo: 'Undo',
      undone: 'Taken out of your customers again',
      putBack: '{name} is back as before',
      inUse: 'It could not be taken back: something has been made for them since. You can edit it.',
      gone: 'This one is no longer in your customers',
      failed: 'It was not saved.',
      tooMany: 'I saved the first {count}. For a whole address book, use Import in Customers.',
      logged: 'new details to {name}',
    },
    leaving: {
      one: 'Save this draft before you go?',
      many: 'Save these {count} drafts before you go?',
      before: 'You left the chat without saving this. Save it now?',
      save: 'Save as a draft',
      saveAll: 'Save them all as drafts',
      no: 'Don’t save',
      back: 'Back to the chat',
      saved: 'Saved with your drafts',
    },
    notYet: 'Not saved yet. Press “{button}” to keep it with your documents.',
    changing: 'Say what to change',
    saving: 'Saving',
    attachIt: 'Attach it',
    keepYes: 'Yes, add it',
    already: {
      kept: 'You already have this: {number}. It was not added again.',
      page: 'This looks like {number}, which you already have.',
      pageWhat: 'Is it another page of that one? Then it goes with it, and nothing is added twice.',
      pageYes: 'Yes, put it there',
      document: 'You already have this one: {document}. It was not made again.',
      another: 'Make another anyway',
    },
    failedToSave: 'It was not saved. {reason}',
    gone: 'What this was about is no longer there.',
    movedOn: 'It has been changed or issued since this was shown. Ask again.',
    created: '{type} is saved as a draft. It gets its number when you issue it',
    changed: '{type} is changed. It is still a draft',
    open: 'Open it',
    replaced: 'Changed: see the newer one below',
    markup: '{percent}% added to every price',
    blank: '{count} with no price',
    lastTime: '{line}: {price} last time, in {document}, {date}',
    lastSaved: '{line}: {price} is its last price',
    use: 'Use {price}',
    pricedFrom: '{line}: price from {document}, {date}',
    pricedFromSaved: '{line}: its last price',
    checkQuantity: 'Check the quantity: {line}',
    withholdingPercent: 'Withholding tax %',
    asOrder: 'The same total as the purchase order',
    notAsOrder: 'The purchase order comes to {total}. This does not: check it before you send it.',
    corrects: 'A corrected copy of {reference}, which stays exactly as it is',
    cancelFirst: 'Cancel {reference} before you issue this one',
    newCustomer: '{name} is new, and is added to your customers with this',
    noCustomer: 'No customer on it yet',
    askAddress: 'What is the address of {name}?',
    askAddressWhat: 'It goes on this, and is kept with their details. Leave it empty if you do not have it.',
    keepsFiles: 'The enquiry is kept as a request, and the two are linked',
    answers: 'Linked to {number}, which is marked quoted',
    keepRequest: 'Add this to your Requests?',
    requestKept: 'In Requests, as {number}',
    link: 'Attach {document} to {request}? The request is then marked quoted.',
    linked: '{document} is attached to {request}',
    pdfMaking: 'Making the PDF',
    pdfReady: 'The PDF is ready',
    pdfFailed: 'The PDF could not be made.',
    pdfShare: 'Share PDF',
    subject: 'Subject',
    message: 'Message',
    emailOpen: 'Open in your email',
    emailShare: 'Send with the PDF',
    emailAttach: 'The PDF is not added by itself here. Save it first, then attach it.',
    emailDraft: 'This is still a draft. Issue it before it goes to anybody.',
    orderIs: 'Purchase order {number}',
    others: 'There are {count} more. Say the number or the customer to see another.',
    requestIs: 'Request {number}',
    tableNo: 'No.',
    tablePart: 'Part number',
    inTable: 'What they asked for, in a table',
    tableIs: 'A table',
    recent: {
      title: 'Recent chats',
      none: 'Your chats will be listed here, so you can go back to one and carry on.',
      what: 'Kept on this device until you sign out.',
      now: 'Open now',
      today: 'Today',
      yesterday: 'Yesterday',
      close: 'Close',
      lost: 'That chat could not be opened. It is no longer on this device.',
    },
    morePages: '{count} more pages',
    web: {
      title: 'Prices online for {part}',
      from: 'from',
      noPrice: 'Price not shown',
      see: 'See the page',
      use: 'Use this price',
      useSaid: 'Use {price} for {part}, the price from {shop}.',
      none: 'No page with this part number was found.',
      limit: 'The free search has reached its limit for now. Try again in about ten minutes.',
      unreachable: 'The search did not answer. Try again in a moment.',
      check: 'These are other sellers’ prices, before shipping and duty. Check on the page that it is the same part.',
    },
    openToIssue: 'Open it to issue it',
    goTo: 'Go there',
    switch: 'Assistant',
    switchWhat: 'Answers questions about your records and prepares drafts, on Home. What you ask it, the files you give it and the records it looks up go to Cloudflare to be answered, and are not kept there. This turns it on or off for everybody in your business.',
    switchOwner: 'Only the owner of the business can switch it.',
    mine: {
      title: 'My settings',
      what: 'Say how you want things done. The assistant follows this every time, without being asked.',
      owner: 'Only the owner of the business can change this.',
      placeholder: 'For example: add 20% to every price, and delivery takes two weeks.',
      ideas: 'Ideas to start from',
      examples: ['Prices are valid for 14 days.', 'Delivery takes 2 weeks.', 'Keep answers short.', 'Tell me when a price is far from the last one.'],
      save: 'Save my settings',
      failed: 'It could not be saved. Check your connection and try again.',
      learned: 'What it has learned from you',
      learnedWhat: 'When you correct it, it keeps what you said and follows it from then on.',
      forget: 'Forget this: {what}',
    },
    noted: 'Noted for next time',
    notedUndone: 'Forgotten',
    done: 'What it has done',
    doneNothing: 'Nothing yet.',
    seeAll: 'See all of it',
    terms: {
      reference: 'Your reference',
      place: 'Delivery to',
      time: 'Delivery time',
      availability: 'Availability',
    },
    problems: {
      signed_out: 'Sign in again to use the assistant.',
      no_account: 'The assistant works for people signed in to an account.',
      off: 'The assistant is switched off for your business. The owner can turn it on in Settings.',
      spent: 'Cloudflare, which runs the assistant, answers no more today. It is back at {time}. Everything else works as always.',
      too_often: 'That is a lot of questions at once. Try again in a minute.',
      too_long: 'This conversation has grown too long. Start a new chat.',
      busy: 'The assistant is busy just now. Try again in a minute. Everything else works as always.',
      cut: 'This was left before it was answered.',
      not_made: 'The document was not made. Press Try again, or say it once more.',
      cut_short: 'The answer was too long to finish. Ask for less at once.',
      unreachable: 'The assistant cannot be reached. Check your connection. Everything else works as always.',
      slow: 'The assistant is taking too long. Try again.',
      failed: 'It could not answer just now. It is not your connection. Try again in a moment.',
      rounds: 'I could not finish that one. Press Try again, or ask it another way.',
    },
    did: {
      draft_created: 'Saved {label} as a draft',
      draft_changed: 'Changed {label}',
      request_created: 'Kept {label}',
      customer_added: 'Added {label}',
      linked: 'Linked {label}',
      pdf_made: 'Made the PDF of {label}',
      email_drafted: 'Wrote an email for {label}',
    },
    screens: {
      document: 'Open it',
      edit_draft: 'Open the draft',
      customer: 'Open the customer',
      request: 'Open the request',
      requests: 'Go to requests',
      deliveries: 'Go to awaiting delivery',
      jobs: 'Go to jobs to do',
      customers: 'Go to customers',
      analytics: 'Go to analytics',
      saved_items: 'Go to saved items',
      business_details: 'Go to business details',
      payment_details: 'Go to payment details',
      tax: 'Go to tax',
    },
  },
  documentTwin: {
    title: 'You already have this one: {document}',
    why: 'Same customer, same items, same prices, same day.',
    open: 'Open that one',
    another: 'Issue this one too',
  },
  requests: {
    title: 'Requests',
    tile: 'Requests',
    eyebrow: 'ENQUIRIES',
    countLine: '{count} requests',
    oneCount: '1 request',
    partNumber: 'Their part number',
    none: 'No enquiries yet',
    noneBody: 'Screenshot a customer’s email and share it here — it becomes a record you can answer later.',
    noMatch: 'Nothing matched that search.',
    add: '+ New request',
    addPage: 'Add another page',
    /* The four dates, each named for the question it answers. */
    received: 'Came in',
    deadline: 'They need it by',
    changed: 'Last changed',
    quotedOn: 'Quoted',
    noDeadline: 'No deadline given',
    /* The two states. Neither is a toggle anybody can set. */
    notQuoted: 'Not quoted yet',
    quoted: 'Quoted',
    dueSoon: 'Due soon',
    overdue: 'Deadline passed',
    /* The one filter. */
    show: 'Show',
    filterAll: 'All',
    filterNotQuoted: 'Not quoted',
    filterQuoted: 'Quoted',
    searchIn: 'Any word or part number…',
    /* The record. */
    buyer: 'Who asked',
    buyerUnknown: 'Nobody named yet',
    reference: 'Their reference',
    referenceNone: 'None given',
    delivery: 'Deliver to',
    deliveryNone: 'Not stated',
    items: 'What they asked for',
    itemsNone: 'Nothing read off the pages yet',
    pages: 'Pages',
    pageAlt: 'Page {n} of this enquiry',
    sheet: 'The table on this page',
    sheetAll: 'Show all {count} columns',
    sheetFewer: 'Show fewer columns',
    pageMissing: 'This page is missing its picture.',
    pageClose: 'Close this page',
    readOff: 'Read off the pages. Change anything that is wrong.',
    /* Adding one. */
    addTitle: 'New request',
    addHint: 'Pick a screenshot, a PDF or any file. Everything else is read off it.',
    clipboardEmpty: 'Nothing on the clipboard to add.',
    duplicateTitle: 'You may already have this',
    callTitle: 'What this request is called',
    callFound: 'Is this its number?',
    callNone: 'I found no RFQ or PR number. Does it have one, or what do you want to call it?',
    callHint: 'Such as RFQ 0001234',
    callYes: 'Yes, that is it',
    callChange: 'Change it',
    callGive: 'Give it a name',
    callSave: 'Save this name',
    callLeave: 'Leave it as {number}',
    callToSay: 'Is it {name}?',
    tabRequests: 'Requests',
    tabOrders: 'PO',
    tabs: 'Requests or purchase orders',
    ordersEyebrow: 'FROM YOUR CUSTOMERS',
    ordersTitle: 'Purchase orders',
    ordersNone: 'No purchase orders yet',
    ordersNoneBody: 'Drop in a PO as it comes: a PDF, a photo or any file. It finds the request it is for by itself.',
    ordersAdd: '+ New PO',
    ordersAddHint: 'Pick a PDF, a screenshot or any file. Everything else is read off it.',
    ordersAddTitle: 'New PO',
    orderNumber: 'PO number',
    orderBuyer: 'Who ordered',
    orderItems: 'What they ordered',
    orderReceived: 'PO received',
    orderReceivedNamed: 'PO received: {number}',
    orderOpen: 'Open the PO',
    orderFor: 'For {number}',
    orderForOpen: 'Open the request',
    orderNoRequest: 'No request found for this',
    orderNoRequestBody: 'It will be matched by itself if the request comes in later.',
    orderWhich: 'Which request is this for?',
    orderChoose: 'Choose the request',
    orderChange: 'Not this one? Change it',
    orderNoneOfThese: 'None of them',
    orderMatching: 'Looking for its request…',
    orderFindRequest: 'Search your requests…',
    orderSorted: 'This is a purchase order, so it was put under PO.',
    orderMove: 'Move to PO',
    orderMoveBack: 'Move to Requests',
    orderDelete: 'Delete this PO',
    whoTitle: 'Who is this from?',
    whoLater: 'Leave it blank for now',
    addFromPhoto: 'Add a screenshot',
    addFromCamera: 'Take a photo',
    addPasted: 'Paste',
    reading: 'Reading…',
    /* The duplicate checks. */
    sameImage: 'That is already on {number}.',
    sameReference: '{number} already has reference {reference}.',
    sameThings: '{number} asks for the very same things.',
    heldAlready: 'You already have this: {number}. It was not added again.',
    putTogether: 'This is {number} again. It was put with it, and not added twice.',
    addToThat: 'Add to {number}',
    keepSeparate: 'Keep as separate',
    /* The two options, neither of them forced. */
    createQuotation: 'Create quotation',
    done: 'Done',
    answeredBy: 'Answered by {reference}',
    answeredByDraft: 'Answered by a draft {label}',
    openQuotation: 'Open the quotation',
    fromRequest: 'From {number}',
    /* The sheet. */
    actions: 'Actions',
    delete: 'Delete this request',
    /* The gallery, and the picture full screen. */
    pagesOf: 'Pages of {number}',
    pageOf: '{n} of {total}',
    pageNext: 'Next page',
    pagePrevious: 'Previous page',
    details: 'Details',
    view: 'View as',
    viewGallery: 'Gallery',
    viewTiles: 'Tiles',
    /* Why a search found it. */
    onPage: 'Page {n}:',
    foundOn: 'Found on page {n}',
    addFromFile: 'Add a PDF or file',
    dropHere: 'Let go to add it',
    readingPart: 'Reading… {percent}%',
    readingNext: 'Next in line to be read',
    opening: 'Getting it ready…',
    arriving: 'Adding it…',
    tookTooLong: 'It took too long to open. Try it again.',
    photoLost:
      'Your phone closed this page while the camera was open, so the photo did not get here. Take it with your camera first, then add it with “Add a screenshot”.',
    notRead: 'Words not read',
    notReadBody: 'The picture is kept, but its words could not be read. Try again, or type in what matters.',
    notKeptBody: 'The app was closed before this picture was kept. Add it again, or type in what it says.',
    noWords: 'No words found',
    noWordsBody:
      'Saved. There are no printed words on it. If it is written by hand, type the lines that matter and a search will find them.',
    poor: 'Photo saved',
    poorBody:
      'Its words are hard to make out here, so a search may miss them. Type the lines that matter and it will not.',
    typeIn: 'Type the details in myself',
    typeInLabel: 'What it says',
    typeInHint: '20 bags of cement',
    typeInSave: 'Save',
    typedIn: 'Typed in by you',
    typedChange: 'Change what I typed',
    searchPoor: 'Hard to read, so a word on them may be missed: {count}. Open one to type in what it says.',
    fileLockedShort: 'Needs a password',
    fileLocked: 'This file is kept, but it wants a password, so a search will not find what is in it.',
    fileUnreadableShort: 'File kept, not read',
    fileUnreadable: 'This file is kept, but this kind cannot be read here, so a search will not find what is in it.',
    readAgain: 'Try reading it again',
    /* What a picture asks for, before anybody has agreed to it. */
    offerReading: 'Reading what they asked for…',
    offerTitle: 'Is this right?',
    offerWhat: 'Read off the picture. Nothing is added until you say so, and you can change any of it after.',
    offerUse: 'Yes, use this',
    offerLeave: 'No, leave it out',
    offerUseAndQuote: 'Use this and quote',
    /* What a part sells for elsewhere. */
    findPrices: 'Find prices',
    pricesTitle: 'Prices for {item}',
    pricesItem: 'Item {n} of {total}',
    pricesNext: 'Next item',
    pricesPrevious: 'Previous item',
    pricesSearch: 'What to search for',
    pricesWhere: 'Search on',
    pricesHow: 'Tap one to open it with this typed in. Come back and add the price you like.',
    pricesAmount: 'Price for one',
    pricesCurrency: 'Currency',
    pricesSupplier: 'Supplier, if you like',
    pricesLink: 'Link to the page, if you like',
    pricesRate: '{home} for 1 {currency}',
    pricesRateOn: 'Rate of {day}. Change it if yours is different.',
    pricesRateNone: 'Type the rate you use.',
    pricesRatesBy: 'Rates by ExchangeRate-API',
    pricesAdd: 'Add this price',
    pricesNotAmount: 'Type the price as a number.',
    pricesNotRate: 'Type the rate as a number.',
    pricesNotLink: 'That is not a web address. Correct it, or leave it blank.',
    pricesNotSaved: 'That was not saved. Try again.',
    pricesFound: 'Prices found, cheapest first',
    pricesNone: 'None added yet.',
    pricesAt: '{price} at {rate}',
    pricesOn: 'Found {day}',
    pricesUnnamed: 'Supplier not given',
    pricesRemove: 'Remove this price',
    pricesUse: 'Use this',
    pricesUsing: 'In use',
    pricesBefore: 'You last asked {price} for one',
    pricesBeforeWho: '{reference}, {day}',
    pricesMarkup: 'Your markup, %',
    pricesNotMarkup: 'Type the markup as a number, or leave it blank for none.',
    pricesAsk: 'Your price for one',
    pricesPut: 'Quote at {price}',
    pricesYours: 'Your price: {price}',
    pricesSaved: 'Your price is {price} for one. It goes on the {label}.',
    offerShort: 'Check the details',
    offerMissing: 'Not found on it: {what}.',
    offerNoQuantity: 'How many is not clear',
    offerDeadline: 'It says “{said}”, which could be two dates. Type the right one in below.',
    offerNone: 'Nothing they want to buy was found on it. Type it in if there is something.',
    offerAgain: 'Read the details now',
    offerProblems: {
      no_account: 'The picture is saved and can be searched. Its details are only read for you when you are signed in, so type in what matters.',
      switched_off: 'The picture is saved and can be searched. Reading details off pictures is switched off on this device, in Settings, Data & sync.',
      off: 'The picture is saved and can be searched. The owner has switched off reading details off pictures.',
      spent: 'The picture is saved and can be searched. Today’s free reading is used up. It is back at {time}, or type in what matters.',
      many: 'This is a long file, so the details of {count} of its pages have not been read yet.',
      unreachable: 'The picture is saved. Its details could not be read, because the reader did not answer.',
      failed: 'The picture is saved. Its details could not be read this time.',
    },
    searchMissed: 'Not searched, because their words were never read: {count}. They are marked in the list.',
    searchReading: 'Still being read, so not searched yet: {count}.',
    fileUnnamed: 'File',
    fileSave: 'Save {name}',
    fileFailed: 'That could not be added. {reason}',
  },
  home: {
    outstanding: 'Owed to you',
    receivedThisMonth: 'Received this month',
    nothingOutstanding: 'All paid up',
    nothingReceived: 'None so far',
    ofWhichLate: '{amount} overdue',
    ofWhichToday: '{amount} today',
    and: ' and ',
    repeatsSkipped:
      'Repeats: {count} older months were not created because the gap was too long ({months}). Everything since is here.',
    needsAttention: 'Needs attention',
    attention: {
      due: 'Quotes due',
      today: 'today',
      tomorrow: 'tomorrow',
      todayOf: '{n} today',
      unquoted: 'Not yet quoted',
      toBill: '{bills} to make',
      unanswered: 'Waiting on a reply',
      toDeliver: 'To deliver',
      overdue: 'Overdue',
      oldest: ['since today', 'oldest 1 day', 'oldest {n} days'],
      lateBy: ['since today', 'oldest 1 day late', 'oldest {n} days late'],
    },
    hideMoney: 'Hide amounts',
    showMoney: 'Show amounts',
    nothingToHide: 'Amounts will stay hidden here.',
    moneyHidden: 'Amount hidden',
    someMoney: 'Money',
    summary: {
      numbers: ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'],
      dueToday: ['One quote due today.', '{n} quotes due today.'],
      dueTomorrow: ['One quote due tomorrow.', '{n} quotes due tomorrow.'],
      late: ['One quote is past its deadline.', '{n} quotes are past their deadline.'],
      overdue: '{amount} is overdue.',
      toDeliver: ['One delivery still to go out.', '{n} deliveries still to go out.'],
      toBill: ['One purchase order to bill.', '{n} purchase orders to bill.'],
      unquoted: ['One request to quote.', '{n} requests to quote.'],
      owed: '{amount} waiting to be collected.',
      unanswered: ['One quote waiting on a reply.', '{n} quotes waiting on a reply.'],
      calm: 'Nothing urgent.',
      clear: 'All clear — nothing waiting on you.',
      first: 'Ready when you are. Make your first {bill}.',
    },
    sign: 'Sign',
    greetingMorning: 'Good morning',
    greetingAfternoon: 'Good afternoon',
    greetingEvening: 'Good evening',
    searchEverything: 'Search everything',
    addLogo: 'Tap to add your logo',
    logOut: 'Log out',
    received: {
      today: 'Received today',
      none: 'No payments here yet',
      noneBody: 'Each payment you record shows here with who it came from.',
      nobody: 'No name',
      all: 'Show the whole month',
    },
  },
  setup: {
    title: 'Your next steps',
    body: 'Use your own details, or explore with the sample data.',
    progress: '{done} of {total} complete',
    start: 'Start',
    viewGuide: 'View guide',
    hide: 'Hide checklist',
    businessDetails: 'Set up your business',
    logo: 'Add your logo',
    payment: 'Set up how you get paid',
    firstDocument: 'Complete your first document',
  },
  payments: {
    title: 'Payments',
    paidOfTotal: '{paid} paid of {total}',
    amountLeft: '{amount} left',
    /*
     * The way to ask for the rest. It sits beside the balance because that is
     * where somebody reads the number and thinks "so send them a bill for it"
     * — not behind More, and not in the four-action row, which §G fills.
     */
    billBalance: 'Invoice the balance',
    billBalanceLine: 'Balance of {reference}',
    billBalanceFailed: 'That could not be drawn up: {reason}',
    settledMade: 'Payment saved',
    savingPayment: 'Saving the payment…',
    makingReceipt: 'Making the {label}…',
    notSaved: 'The payment was not saved: {reason}',
    settledReceipt: 'Receipt {reference}',
    settledBalance: 'For the balance: {reference}',
    undo: 'Cancel payment',
    undoAsk: 'Cancel this payment of {amount}?',
    undoWhy: 'For a payment recorded by mistake. The amount is owed again, and the papers made for it are cancelled. The payment stays on your records, marked cancelled.',
    undoDo: 'Cancel payment',
    movedToBill: 'Put on {reference}',
    undoLater: 'A later payment was taken on {reference}. Undo that one first.',
    undoFailed: 'That could not be undone: {reason}',
    undoInstead: 'This bills what was left after a payment. Undo that payment instead, and this is cancelled with it.',
    /*
     * The reasons, in words, keyed by the code the domain throws.
     *
     * The domain throws a CODE and never a sentence: its first version threw
     * English prose naming the document type, which the Rule #4 lint rule
     * refused — a business whose documents are called something else would
     * have been told about a type it does not have.
     */
    /*
     * The two ends of the link, in words.
     *
     * ONE DEBT ASKED FOR TWICE. Without these the pair sit in the list looking
     * like two separate charges for the same goods — to the owner reading
     * their own documents as much as to the customer receiving them.
     */
    /*
     * THE SPLIT, SAID PLAINLY.
     *
     * On an invoice where ₦50,000 of ₦145,000 arrived and the rest is billed
     * elsewhere, neither "Paid" nor "Part paid" is the truth. These two lines
     * are: what came in, and where the rest is being asked for.
     */
    splitReceived: '{amount} received',
    splitBilledOn: '{amount} billed on {reference}',
    billsBalanceOf: 'Bills the balance of {reference}',
    balanceBilledBy: 'The balance of this is billed on {reference}',
    openIt: 'Open it',
    billBalanceWhy: {
      wrong_type: 'Only something that was billed has a balance to chase.',
      not_issued: 'This has not been sent yet, so nothing is outstanding.',
      voided: 'This one was cancelled, so nothing is owed on it.',
      nothing_owed: 'This is settled in full. There is nothing left to bill.',
      currency_mismatch: 'The balance is in a different currency.',
    },
    settled: 'Settled in full',
    recordPayment: 'Record a payment',
    amount: 'Amount',
    method: 'Method',
    reference: 'Reference',
    datePaid: 'Date paid',
    none: 'No payments yet',
    noneBody: 'Record one when the money arrives.',
    creditedLine: '{amount} credited back',
    partPaymentNote: 'Less than the balance is recorded as a part payment.',
    save: 'Record it',
  },
  chase: {
    softerOpening: 'Hello {customer}, hope business is good.',
    firmerOpening: 'Hello {customer}, this is a reminder about {reference}.',
    amountLine: '{amount} is still outstanding on {reference}.',
    dueLine: 'It falls due on {due}.',
    overdueLine: 'It was due on {due}.',
    howToPay: 'You can pay into:',
    closing: 'Thank you. — {business}',
    softer: 'Softer',
    firmer: 'Firmer',
    title: 'Chase this money',
    nothingToChase: 'Nothing is outstanding on this one.',
    sendOnWhatsApp: 'Open in WhatsApp',
    nothingSendsUnseen: 'Nothing is sent until you send it.',
  },
  share: {
    title: 'Send this document',
    line: '{label} {reference}',
    forCustomer: 'For {customer}',
    totalLine: 'Total {amount}',
    outstandingLine: '{amount} still outstanding',
    dueLine: 'Due {due}',
    fromBusiness: '— {business}',
    openSheet: 'Send it',
    copyInstead: 'Copy the text',
    handedOff: 'Handed to the app you picked.',
    copied: 'Copied. Paste it wherever you like.',
    dismissed: 'Nothing was sent.',
    failed: 'That did not go through. Try again, or copy the text.',
    unavailable: 'This browser cannot open a share sheet. Save the PDF instead.',
    neverClaimsDelivery: 'DocFlow cannot tell whether it arrived — only that you sent it.',
    fileMaking: 'Getting the PDF ready…',
    fileFailed: 'The PDF could not be made on this device. The text can still be sent.',
    fileGoes: '{file} goes with it.',
    fileApart: 'This browser cannot attach {file}. Save it, then attach it yourself.',
    sendText: 'Send the text',
    download: 'Download PDF',
    downloadFailed: 'The PDF could not be made. Try again.',
    savePdf: 'Save the PDF',
    savedPdf: '{file} is in your downloads.',
    sharedOnce: 'Sent once',
    sharedTimes: 'Sent {count} times',
    lastSharedOn: 'Last sent {date}',
    preview: 'What goes out',
  },
  chain: {
    title: 'Everything on this job',
    thisOne: 'This one',
    request: 'Request {number}',
    payment: 'Payment of {amount}',
    signedFor: 'Signed for',
    notSigned: 'Not signed for yet',
    otherDeliveries: 'Other deliveries to {name}',
  },
  jobs: {
    only: { today: 'Due today', tomorrow: 'Due tomorrow', due: 'Due today or tomorrow', late: 'Past the deadline', unquoted: 'Not yet quoted', toBill: 'Purchase orders to bill' },
    title: 'Jobs to do',
    one: '1 job to do',
    count: '{count} jobs to do',
    seeAll: 'See all {count}',
    none: 'Nothing waiting',
    noneBody: 'Every request is quoted and every PO is billed and delivered. New jobs show here by themselves.',
    toMake: '{label} to make',
    toQuote: 'Requests to quote',
    missing: 'No {label} yet',
    neither: 'No {first} or {second} yet',
    started: 'The {label} is started, not finished',
    part: 'Some of the goods have still to go',
    made: '{label} made',
    nothingToGo: 'Nothing to deliver',
    first: 'The {label} comes first',
    open: 'Open the {label}',
    allDone: 'All done',
    finish: 'It is already done',
    finishWhy: 'Billed and delivered outside the app? Tap this and it stops asking.',
    finished: 'You said this one is done',
    undo: 'It is not done',
    failed: 'That did not work. {reason}',
  },
  deliveries: {
    title: 'Awaiting delivery',
    make: 'Make {label}',
    finish: 'Finish the {label}',
    progress: '{done} of {all} items delivered · {left} still to go',
    states: { not_delivered: 'Not delivered', partly_delivered: 'Partly delivered', delivered: 'Delivered' },
    stillOwed: '{left} of {all} still owed',
    tooMany: 'Only {left} left to deliver. {all} ordered, {gone} already gone.',
    notOrdered: 'This is not on {reference}, so it cannot go out against it.',
    notOnThis: 'Not on this one',
    putOn: 'Add {name}',
    quantityOf: 'Quantity: {name}',
    failed: 'That could not be made: {reason}',
    stillToFollow: 'Still to follow',
    orderComplete: 'Order complete',
    ordersWaiting: '{count} orders with goods still to go',
    oneWaiting: '1 order with goods still to go',
    nothing: 'Nothing waiting',
    nothingBody: 'Every order has been delivered in full. New ones appear here by themselves.',
    item: '{count} × {name}',
    since: 'Ordered {date}',
    addNote: 'Say why: {name}',
    changeNote: 'Change the note: {name}',
    noteFor: 'Why {name} has not gone',
    notePlaceholder: 'Waiting on the supplier…',
    owedGoods: 'Goods still to go',
    broughtBy: 'Brought by',
    noGoods: 'Nothing to deliver',
    noGoodsWhy: 'It is for work, or was handed over.',
    noGoodsUndo: 'There is something',
  },
  convert: {
    title: 'Turn this into something else',
    // No article before {label}: the word comes from the region's own table,
    // and "a"/"an" cannot be chosen for it here without guessing (§D, §S).
    turnInto: 'Turn into {label}',
    nothingToConvert: 'Nothing to make from this one.',
    needsPrices: 'Prices needed — the delivery carried none.',
    alreadyMade: 'Already made: {label}',
    openIt: 'Open it',
    madeFrom: 'Made from {reference}',
    originalUntouched: 'This document stays exactly as it is.',
    failed: 'That could not be made: {reason}',
  },
  newReceipt: {
    title: 'Acknowledge a payment',
    explain: 'Record what came in first. The document is evidence of it.',
    amount: 'How much came in?',
    method: 'How?',
    reference: 'Their reference',
    datePaid: 'When?',
    whoPaid: 'Who paid?',
    /*
     * TWO PATHS, IN PLAIN WORDS, and no explanation under either.
     *
     * The owner built this app and could not work out how to create a
     * receipt — a Rule #1 failure. The form asked "Who paid?" from a list of
     * existing customers, which is the wrong first question for the commonest
     * case: cash from somebody who is not in the book yet.
     *
     * Anybody must be able to tell instantly which of these is theirs, so
     * neither says "allocation", "ledger" or "outstanding".
     */
    pathOwed: 'Payment towards money owed',
    pathCash: 'New sale / cash payment',
    pickWhoOwes: 'Who is paying?',
    owesAmount: '{name} — {amount}',
    nobodyOwes: 'Nobody owes anything right now.',
    /*
     * TYPE ANY NAME. Matching customers appear as suggestions; a name that
     * matches nobody is used as typed and kept for next time. Never a choice
     * between "existing" and "new" before a single letter is typed, and never
     * a contact that has to be created first — a cash sale to a stranger is
     * the common case on this path.
     */
    receivedFrom: 'Received from',
    receivedFromHint: 'Type any name',
    // One tap away rather than one field in the way — almost nobody has one.
    addReference: '+ Add their reference',
    /*
     * A QUOTATION THAT HAS BEEN PAID becomes a bill and its evidence in one
     * act — the offer is agreed, the money arrived, and what was missing was
     * the invoice in between. Named in the flow rather than announced: this
     * is something the owner just did, not news to interrupt them with.
     */
    theyPaid: 'They’ve paid',
    acceptedQuote: '{label} {reference} · {amount} · accepted',
    bothMade: '{invoiceLabel} {invoice} was created from this {quotationLabel}, and {receiptLabel} {receipt} records the payment.',
    against: 'Against',
    /*
     * THE INVOICE LINK, SAID OUT LOUD.
     *
     * It was a `<select>` labelled "Against" with a faint line under it — a
     * control somebody has to already know about to notice. The one act that
     * makes a receipt do any work beyond acknowledging cash was the quietest
     * thing on the form.
     */
    owesOne: '{name} owes {amount} on 1 invoice',
    owesMany: '{name} owes {amount} across {count} invoices',
    applyToInvoice: 'Apply this to an invoice',
    pickInvoice: 'Which one is this paying?',
    leaveUnapplied: 'None of them — this stands on its own',
    owingLine: '{amount} left',
    /*
     * THE READABLE INVOICE ROW.
     *
     * A reference and a balance is not enough to recognise a bill by: a trader
     * with four out to the same customer cannot tell one number from another.
     * What they remember is the job and roughly when, so the row leads with
     * the goods and carries the face value beside the balance — the pair is
     * what says a part payment already happened.
     */
    andMoreItems: '+{count} more',
    originalTotal: 'Total {amount}',
    /*
     * PATH A'S ONE PAGE. Who paid and which bill, as a LINE rather than two
     * controls to re-answer: both were chosen on the way here, and offering
     * them again invites changing one after the amount was worked out from it.
     */
    payingLine: '{name}, paying {label} {reference}',
    leavesOwing: 'Leaves {amount} owing',
    clearsIt: 'This clears it',
    overpayingNote: '{amount} more than is owed — it becomes credit for them',
    recordPayment: 'Record payment',
    /*
     * PATH B'S TOTALS BLOCK — two lines, not a step coming back.
     *
     * A receipt has nothing to compute: no tax, no discount, no subtotal that
     * differs from the total. What it does have on this path is ITEMS, and
     * somebody typing them could not see what they came to until the document
     * was saved.
     *
     * `willBill` is said BEFORE it happens. A second document appearing
     * unannounced is the surprise §N exists to prevent, and the sentence is
     * also the reason the app is allowed to create one.
     */
    willBill: '{amount} still owed — an invoice will record it',
    billedAndPaid:
      '{invoiceLabel} {invoice} records the {owed} still owed, {receiptLabel} {receipt} records the {paid} paid.',
    standalone: 'Nothing — it stands on its own',
    standaloneNote: 'Nothing is billed for it. The money sits as customer credit.',
    pickWhoFirst: 'Say who paid, and anything they still owe appears here.',
    lineStandalone: 'Payment received',
    /*
     * THE DESCRIPTION COMES FROM THE INVOICE IT SETTLES.
     *
     * A receipt that settles an invoice asks for no line items — the goods
     * were described on the document the customer is holding — so its one
     * line names that document instead: "Payment for invoice INV-0004".
     *
     * `{label}` rather than the word: Rule #4 allows exactly one place for a
     * type name, and it is not this file. A business whose invoices are
     * called something else gets their word here.
     */
    lineAgainst: 'Payment for {label} {reference}',
    record: 'Record it',
    alreadyHasOne: 'This payment already has one.',
    openReceipt: 'Open it',
    noPayment: 'Record the payment first.',
    failed: 'That could not be recorded: {reason}',
  },
  publicLink: {
    checking: 'One moment…',
    // §P: a wrong token and an unknown document say the same thing, and
    // neither says whether a document is there.
    wrong: 'This link does not work. Ask whoever sent it for a new one.',
    expired: 'This link has expired. Ask whoever sent it for a new one.',
    used: 'This link has already been used.',
    notAnswerable: 'This has already been dealt with. Nothing more to do here.',
    rateLimited: 'Too many tries. Wait a minute and open the link again.',
    from: 'From {business}',
    accept: 'Accept',
    reject: 'Turn it down',
    accepted: 'Thank you — {business} has been told you accepted.',
    rejected: 'Thank you — {business} has been told.',
    signHere: 'Sign to confirm you received these goods',
    whoAreYou: 'Your name',
    yourRole: 'Your role (optional)',
    goodsHeading: 'Goods received',
    expected: 'Expected: {quantity}',
    signedThanks: 'Thank you. {business} has been told this arrived.',
    optionalSignature: 'Add your signature (optional)',
    deliverTo: 'Delivered to',
    sending: 'Sending…',
    failed: 'That did not go through. Check your connection and try again.',
    copyAccept: 'Copy a link for them to accept',
    copySign: 'Copy a link for them to sign',
    signingLinkTitle: '{label} signing link',
    signingLinkBody:
      'A private link for the recipient to check the goods and sign for them. It works once, for 14 days.',
    sendLink: 'Send it',
    copyLink: 'Copy the link',
    copiedShort: 'Copied',
    backTo: 'Back to the {label}',
    copied: 'Copied. It works for 14 days, once.',
    expiresIn: 'A link is already out. Copying again replaces it.',
    // §Q: "Copy-link actions disabled with a 'needs internet' note until
    // synced." The link opens a page on the web, so it cannot be made offline.
    needsInternet: 'Needs internet — the link opens a page on the web.',
    mintFailed: 'That link could not be made: {reason}',
  },
  capture: {
    speakTitle: 'Say what you are making',
    speakHint: 'For example: "Invoice for Okoro, 20 bags of cement at 5,000 each."',
    listening: 'Listening…',
    working: 'Working out what you said…',
    getting: 'Getting ready…',
    speakWhere: 'Your browser turns this into words using its maker’s service, so what you say is sent to them. It needs a connection.',
    didYouMean: 'Did you mean',
    sayAgain: 'Say it again',
    missed: 'A price was found here, but not a full line. Add it in the next step: “{text}”',
    stop: 'I have finished',
    scanTitle: 'Photograph it',
    reading: 'Reading the picture…',
    heard: 'What was heard',
    readText: 'What the picture says',
    scanHint: 'Take a picture of an order, a list or an old document. It is read here and never leaves this device.',
    reviewTitle: 'Check this before it is saved',
    reviewHint: 'Nothing is saved until you tap the button below. Change anything that is wrong.',
    partial: 'Only part of this came through. What was caught is below.',
    customer: 'Customer',
    noCustomer: 'No name heard — choose one in the next step',
    noPrice: 'No price heard',
    nothingFound: 'Nothing could be read from that. You can still type it.',
    confirm: 'Create the draft',
    continueManually: 'Continue manually',
    tryAgain: 'Try again',
    pictureKept:
      'The picture can still come with you — choose it and it lands on the draft, where you type what it says beside it.',
    typeFromPicture: 'No lines could be read from it, so type what it says. The picture stays on the line.',
    pictureAlt: 'The picture you chose',
    why: {
      not_native: 'This browser cannot do this. Type it instead.',
      no_permission: 'Permission was declined. You can turn it on in this browser’s settings for this page, or type it instead.',
      no_microphone: 'No microphone could be used. Type it instead.',
      no_connection: 'Speaking needs an internet connection. Connect and try again, or type it instead.',
      no_service: 'This browser’s speech service is switched off or did not answer. Try again, or type it instead.',
      not_on_device:
        'This device can only do this by sending the recording away, so DocFlow will not use it. Type it instead.',
      no_engine: 'This browser cannot do this. Type it instead.',
      cancelled: '',
      nothing_captured: 'Nothing could be read from that. You can still type it.',
      engine_failed: 'That did not work. You can still type it.',
    },
  },
  photo: {
    add: 'Add a photo',
    change: 'Take another',
    taken: 'Photo attached',
    title: 'Proof of delivery',
    explain: 'The goods at the gate, the stack, the plate number — whatever settles an argument later.',
    sealed: 'This was taken at delivery and cannot be changed.',
    notAnImage: 'That file is not a photo.',
    failed: 'That photo could not be saved: {reason}',
    /*
     * NAMED FOR SCREEN READERS, not drawn as words.
     *
     * The control on a line is a camera the size of the delete button beside
     * it, because most traders will not use it most of the time and Rule #1
     * says ignoring it must cost nothing — including the width of a label. A
     * row with no photo has to look finished, not unfinished.
     */
    addToItem: 'Add a photo to {item}',
    onItem: 'Photo of {item}',
    replaceOnItem: 'Change the photo of {item}',
    removeFromItem: 'Remove the photo of {item}',
    takeNow: 'Take a photo',
    chooseExisting: 'Choose a picture',
    closeChoices: 'Close the photo choices',
  },
  signature: {
    title: 'Sign',
    explain: 'Draw with a finger or a stylus.',
    pad: 'Signing area',
    hint: 'Sign above the line',
    undo: 'Undo',
    clear: 'Start again',
    use: 'Use this',
    nothingDrawn: 'Nothing drawn yet.',
    drawn: 'Signed',
    useDefault: 'Use my saved signature',
    signHere: 'Tap to sign',
    whoSigned: 'Who received it?',
    theirRole: 'Their role',
    rolePlaceholder: 'Storekeeper, driver, owner…',
    sendLinkInstead: 'They are not here — send a link instead',
    nameFirst: 'Add who received it, then hand this over to be signed.',
    sendOnItsWay: 'Send it on its way',
    onItsWay: 'On its way. Sign for it when it arrives.',
    markOnTheWay: 'Mark it on the way',
    linkLater: 'A link they can sign on their own phone arrives with the web app.',
    confirmDelivery: 'Confirm delivery',
    deliveredOn: 'Delivered {date}',
    signedBy: 'Signed by {name}',
    sealed: 'This cannot be changed once signed.',
    failed: 'That could not be saved: {reason}',
  },
  answer: {
    title: 'What did they say?',
    explain: 'Record their answer so the rest of the app knows where this stands.',
    accepted: 'They accepted',
    rejected: 'They turned it down',
    recorded: 'Answered {answer} — this cannot be changed. Withdraw it or send a new version instead.',
    linkLater: 'A link they can answer on themselves arrives with the web app.',
    failed: 'That could not be recorded: {reason}',
  },
  revision: {
    // Never "Rev 2" (owner, 26 Dec 2026): naming the one it replaces says which
    // is newer, in words nobody has to learn.
    explain: 'This is a new version of {reference}. The one they already have stays exactly as it is.',
    cancelFirst: 'This is to replace {reference}, which still stands. Cancel that one before you issue this one.',
    supersedes: 'Replaces {reference}',
    openIt: 'Open it',
    failed: 'That could not be copied: {reason}',
  },
  reissue: {
    action: 'Cancel and draw a new one',
    explain: 'This one is cancelled and a fresh copy is drawn for the same money.',
    openInvoice: 'Open what it paid for',
    replacedBy: 'Replaced by {reference}',
    replaces: 'Replaces {reference}',
    moneyStays: 'The money stays exactly as recorded. Nothing is received twice.',
    paymentReversed: 'That payment was reversed, so there is nothing left to acknowledge. Cancel this one on its own.',
    failed: 'That could not be done: {reason}',
  },
  bin: {
    title: 'Bin',
    explain: 'What was deleted waits here for 30 days, then goes for good. Put back, it is exactly as it was.',
    staffNote: 'The owner can put these back.',
    empty: 'Nothing in the Bin',
    emptyBody: 'Anything deleted in the last 30 days shows here.',
    putBack: 'Put back',
    putBackFailed: 'It could not be put back. Check your connection and try again.',
    left: '{count} days left',
    lastDay: 'Goes today',
    by: 'Deleted by {name}, {date}',
    when: 'Deleted {date}',
    emptyIt: 'Empty the Bin',
    emptyAsk: 'Empty the Bin?',
    emptyWhy: 'Everything in it goes for good, and cannot be put back.',
    emptyFailed: 'The Bin could not be emptied. Check your connection and try again.',
    ask: 'Delete {name}?',
    noBinWhy: 'The Bin is not set up on your account yet, so this may be gone for good.',
    askWhy: 'It goes to the Bin in Settings for 30 days, and can be put back from there.',
    ownersOnly: 'Only the owner can delete this one.',
    notDeleted: 'It could not be deleted. Check your connection and try again.',
    notYet: 'This is not set up on your account yet.',
    deleted: '{what} deleted',
    undo: 'Undo',
    draft: 'Draft {label}',
    kinds: {
      customers: 'Customer',
      items: 'Saved item',
      expenses: 'Expense',
      request: 'Request',
      order: 'Purchase order',
      payment_link: 'Payment link',
      payments: 'Payment',
    },
  },
  activity: {
    title: 'Activity',
    explain: 'Everything deleted, cancelled or put back. Nobody can change or clear this.',
    empty: 'Nothing yet',
    emptyBody: 'Anything deleted, cancelled or put back is written down here.',
    noMatch: 'Nothing matches that.',
    search: 'Search the activity',
    everyone: 'Everyone',
    person: 'Person',
    from: 'From',
    to: 'To',
    did: { deleted: '{what} deleted', cancelled: '{what} cancelled', restored: '{what} put back' },
    emptied: 'Bin emptied ({count})',
    madeOwner: '{name} made an owner',
    madeStaff: '{name} made staff',
    reason: 'Reason: {reason}',
  },
  people: {
    title: 'People',
    explain: 'An owner can do everything. Staff make and send documents and delete drafts, but cannot cancel anything issued or empty the Bin.',
    staffNote: 'Only the owner can change this.',
    owner: 'Owner',
    staff: 'Staff',
    you: 'you',
    makeOwner: 'Make owner',
    makeStaff: 'Make staff',
    changeAsk: '{action}: {name}?',
    ownerWhy: 'They will be able to do everything you can, this page included.',
    staffWhy: 'They will not be able to cancel anything issued, put things back or empty the Bin.',
    add: 'Add staff',
    email: 'Their email address',
    addHow: 'Then ask them to open this app and make an account with that email. They will be asked to join you.',
    waiting: 'Has not joined yet',
    takeOff: 'Take off',
    failed: 'That could not be saved. Check your connection and try again.',
    joinTitle: '{name} has added you',
    joinBody: 'Join them to work on the same customers and documents.',
    join: 'Join {name}',
  },
  voidIt: {
    title: 'Cancel {label}',
    typeIt: 'Type {reference} to go on',
    reason: 'Why is it cancelled?',
    reasonHint: 'It is kept with the record, for anybody who looks later.',
    because: 'Cancelled: {reason}',
    explain: 'It stays on your records, marked cancelled. Nothing is deleted.',
    done: 'Cancelled.',
    alreadyVoid: 'Already cancelled.',
    notAllowed: 'This one cannot be cancelled from where it is.',
    moneyReceived: 'Money has already come in against this, so cancelling it would leave that payment attached to nothing.',
    creditTheBalance: 'Credit the balance back instead',
    reverseThePayment: 'Reverse the payment first, if it was recorded by mistake',
    paymentsStay: 'Payments already recorded stay exactly as they are.',
    receiptPaymentStays: 'The payment stays on your records — only this receipt is cancelled.',
    failed: 'That could not be cancelled: {reason}',
  },
  savedDocument: {
    title: 'Saved',
    actions: 'Actions',
    sharePdf: 'Share the PDF',
    voidIt: 'Cancel it',
    creditNote: 'Credit some of this back',
    openStatement: 'Statement',
    notIssuedYet: 'This is still a draft.',
    keptAsDraft: 'Saved as a draft.',
    action: {
      sharePdf: 'Share PDF',
      convert: 'Convert to…',
      recordPayment: 'Record a payment',
      chase: 'Chase',
      /*
       * What it DOES, not what it puts on the clipboard.
       *
       * These read "Copy signing link" and "Copy accept link" — the mechanism
       * rather than the purpose. An owner does not want a link; they want the
       * customer to sign. The clipboard is an implementation detail of that,
       * and naming it made the shortest, most common action on a delivery the
       * hardest one to recognise.
       */
      copyAcceptLink: 'Ask them to accept',
      /*
       * The same words as the receipt flow's own row for this, because it is
       * the same act reached from the other end (§G).
       */
      theyPaid: 'They’ve paid',
      edit: 'Edit {label}',
      recordAnswer: 'Their answer',
      voidAndReissue: 'Void and reissue',
      openInvoice: 'Open the invoice',
      copySigningLink: 'Ask them to sign',
      addPhoto: 'Add photo',
    },
    continueEditing: 'Carry on editing',
    deleteDraft: 'Delete draft',
    more: 'More',
    deleteDraftAsk: 'Delete this draft?',
    deleteDraftWhy: 'It was never sent, so nothing else changes. It goes to the Bin in Settings for 30 days.',
  },
  design: {
    addressedTo: 'Who it is addressed to',
    addressedToWhat: 'Starts from the customer’s details. Change any line you like, or clear it to start again.',
    orderNumber: 'L.P.O. or PR number',
    taxNumber: 'TIN number',
    letterheadWhat: 'Printed on the Sikky Equipments letterhead, with its own logo and office address.',
    logoOn: 'Logo on',
    logoOff: 'Logo off',
    logoOnHint: 'Your logo prints at the top of every design',
    logoOffHint: 'Logo hidden — only your business name prints',
    newTag: 'NEW',
    chooseDesign: 'Choose a design',
    brandColour: 'Brand colour',
    paper: 'A4 portrait',
    caption: '{type} · {design} · {paper}',
  },
  totals: {
    title: 'Totals',
    dispatch: 'Dispatch',
    subtotal: 'Subtotal',
    discount: 'Discount',
    tax: 'Tax',
    withholding: 'Less withholding tax',
    payable: 'Payable',
    received: 'Received',
    totalBilled: 'Total billed',
    lessPaidOn: 'Less: paid on {date}',
    balanceDue: 'Balance due',
    atRate: '{label} {rate}%',
    noteToCustomer: 'NOTE TO CUSTOMER',
    terms: 'Terms on this one',
    termsHint: 'Delivery time, availability, how VAT stands. One to a line.',
    everyQuotation: 'Use this on every quotation',
    everyQuotationDone: 'Every new quotation will say this.',
    everyQuotationFailed: 'It could not be saved. Try again.',
    fromSettings: 'From Settings',
    onThisOne: 'Set on this one',
    ratesFromSettings: 'Tax rates come from Settings → Tax, and are saved onto the document when you issue it.',
    whatTheyPaid: 'What they paid',
    paidNow: 'How much did they pay now?',
    paidNowHint:
      'Leave as is if they paid everything. Enter less if they paid part and still owe you.',
    driver: 'Driver',
    vehicle: 'Vehicle',
    noMoneyOnDelivery: 'Delivery documents carry no prices.',
  },
  analytics: {
    title: 'Your business',
    eyebrow: 'This month',
    moneyIn: 'In',
    moneyOut: 'Out',
    kept: 'Kept',
    keptHelp: 'Kept is the money you recorded coming in, less the expenses you recorded.',
    inVsOut: 'In and out, last six months',
    howLate: 'How late the money is',
    bucketNotDue: 'Not due yet',
    bucket1to30: '1-30 days late',
    bucket31to60: '31-60 days late',
    bucket60plus: 'Over 60 days late',
    worstBucket: 'Most of what is late sits in {bucket}.',
    nothingLate: 'Nothing is late.',
    whatSellsBest: 'What sells best',
    soldAcross: 'across {count}',
    noSales: 'Nothing has sold yet.',
    nothingYet: 'Nothing to show yet',
    nothingYetBody: 'Record a payment or an expense and this page fills itself in.',
    askAnything: 'Quick answers about your business',
    askOffline: 'Answered on this device, offline.',
    askChips: {
      who_owes_most: 'Who owes me the most?',
      best_seller: 'What sells best?',
      kept_this_month: 'What did I keep this month?',
      how_late: 'How late is my money?',
    },
  },
  expenses: {
    title: 'Expenses',
    add: 'Add an expense',
    amount: 'Amount',
    date: 'Date',
    whatFor: 'What was it for?',
    category: 'Category',
    attachPhoto: 'Attach the receipt',
    photoAttached: 'Receipt attached',
    fromPhoto: 'From the receipt photo',
    save: 'Add it',
    edit: 'Change this expense',
    saveChange: 'Save',
    remove: 'Delete this expense',
    none: 'No expenses yet',
    noneBody: 'Add what you spend and "Kept" starts telling you the truth.',
    photoNeverSetsAmount: 'Type the amount yourself — a photo is kept as proof, never read for figures.',
  },
  statements: {
    title: 'Statement',
    period: 'Period',
    from: 'From',
    to: 'To',
    openingBalance: 'Balance brought forward',
    charged: 'Charged',
    paid: 'Paid',
    credited: 'Credited',
    closingBalance: 'Balance carried forward',
    balance: 'Balance',
    date: 'Date',
    rowsRegion: 'Statement rows',
    nothingInPeriod: 'Nothing in this period',
    nothingInPeriodBody: 'Pick a wider period, or start from this customer first document.',
    currencyNote: 'All amounts in {currency}.',
    pickPeriod: 'Period',
    thisMonth: 'This month',
    last3Months: 'Last 3 months',
    last12Months: 'Last 12 months',
    everything: 'Everything',
    share: 'Share the statement',
  },
  recurring: {
    repeat: 'Repeat',
    repeatOn: 'Repeating',
    repeatOff: 'Not repeating',
    repeatHint: 'A fresh draft appears each month for you to check and send.',
    repeatOffHint: 'This one is a one-off.',
    repeatUnavailable: 'Repeats are not available on this version. Everything else works.',
    everyMonth: 'Every month on day {day}',
    nextOn: 'Next draft on {date}',
    draftsWaiting: '{count} waiting for you to check',
    reviewBeforeSending: 'Nothing is sent until you look at it.',
    stopRepeating: 'Stop repeating',
  },
  credits: {
    title: 'Credits',
    create: 'Credit some of this back',
    reason: 'Why?',
    amount: 'How much?',
    against: 'Against {reference}',
    none: 'No credits',
    noneBody: 'Credit money back when you have overcharged, without touching what you already sent.',
    sheetTitle: 'Credit some of this back',
    howMuchLeft: '{amount} of this can still be credited.',
    creditAll: 'All of it',
    issue: 'Credit it back',
    issued: 'Credited {amount}.',
    nothingLeft: 'This one is fully credited already.',
    failed: 'That could not be credited: {reason}',
    neverMovesIncome: 'A credit lowers what is owed. It never changes money you have already received.',
    reducesWhatIsOwed: 'Reduces what is owed by {amount}.',
  },
  dataSync: {
    title: 'Data & sync',
    uploadState: 'Upload state',
    readOnline: 'Read details off pictures',
    readOnlineWhat:
      'Pictures added to Requests, or given to the assistant, are sent to Cloudflare to find who asked, for what and by when. It uses the same free daily allowance as the assistant. Nothing is added to a request until you agree. Finding words by searching never needs it.',
    readOnlineAll: 'For everyone in the business',
    readOnlineAllWhat: 'Switched off, nobody’s pictures are sent, whatever their own device says.',
    readOnlineOff: 'The owner has switched off reading details off pictures for the whole business.',
    noAccountToSyncTo: 'There is no account on this device, so nothing is uploaded anywhere.',
    storageTitle: 'Storage on this device',
    storageDocuments: 'Documents',
    storageImages: 'Photos, logos, signatures',
    exportAll: 'Back up all my records',
    exportAlwaysFree: 'Your documents and backups are never locked, on any plan.',
    exportDone: 'Backed up everything as',
    exportIncomplete:
      'Not backed up — some of your records could not be read, so the file would have been ' +
      'incomplete. Nothing was saved. What failed:',
    exportUnavailable: 'This device has no way to save or share a file.',
    exportFailed: 'Nothing was backed up.',
    onlyCopy:
      'Your records are only in this browser. If it is cleared or the phone is lost, a backup is the ' +
      'only way to get them back. Keep the file somewhere else, like your email.',
    lastBackup: 'Last backup: {date}',
    noBackupYet: 'No backup saved from here yet.',
    putBack: 'Put a backup back',
    putBackWhere:
      'A backup goes back into an empty DocFlow: open it on the new phone or browser and choose ' +
      '“Put a backup back” on the first screen.',
    putBackAsk: 'Put this backup back?',
    putBackHolds: 'Saved {date}. Customers: {customers}. Documents: {documents}. Payments: {payments}.',
    putBackDo: 'Put it back',
    putBackUnreadable: 'That is not a whole DocFlow backup, so nothing was changed.',
    putBackNewer: 'That backup came from a newer DocFlow. Update this one first. Nothing was changed.',
    putBackFailed: 'Nothing was changed. {reason}',
    conflictDemo: 'See what happens when two phones edit at once',
    conflictDemoHint: 'A worked example. Nothing on this device changes.',
    showExample: 'Show me',
    hideExample: 'Close',
    demoNotice: 'This is an example, not your data.',
  },
  statuses: {
    draft: 'Draft',
    issued: 'Issued',
    void: 'Cancelled',
    sent: 'Sent',
    accepted: 'Accepted',
    rejected: 'Turned down',
    dispatched: 'Sent out',
    in_transit: 'On the way',
    delivered: 'Delivered',
    unpaid: 'Not paid',
    partially_paid: 'Part paid',
    paid: 'Paid',
    /*
     * NEVER A WORD IMPLYING THE MONEY CAME IN.
     *
     * On an invoice where ₦50,000 of ₦145,000 arrived and the rest is billed
     * elsewhere, "Paid" is false and "Part paid" leaves it looking like
     * something still to chase here. This says what actually happened, and
     * the screen beneath says the split.
     */
    balance_billed: 'Balance billed',
    replaced: 'Replaced',
    overdue: 'Late',
    expired: 'Out of date',
    money_out: 'Money out',
    settled: 'Settled',
  },
  problems: {
    party: 'Choose who this is for.',
    issue_date: 'Add the date.',
    line_items: 'Add at least one item.',
    line_description: 'Give every item a description.',
    line_price: 'Give every item a price.',
    delivery_carries_no_money: 'A delivery document cannot carry prices.',
    payment_method: 'Set up how you get paid.',
    // Named so the fix is obvious: the method is on, the details are not.
    payment_details: 'Finish your bank details — the method is on, but the account is empty.',
    recorded_payment: 'Record the payment first.',
    delivery_address: 'Add the delivery address.',
    over_delivered: 'More is going out than was ordered.',
    not_ordered: 'Something going out was never ordered.',
    dispatch_date: 'Add the dispatch date.',
    signature: 'Add your signature.',
  },
}

const CATALOGUES: Readonly<Record<string, UiStrings>> = { en: EN }

export class MissingStringsError extends Error {}

/**
 * §S — no non-working language toggle ever ships. A language with no catalogue
 * is an error, not a silent fall back to English.
 */
export function stringsFor(language: string): UiStrings {
  const catalogue = CATALOGUES[language]
  if (catalogue === undefined) {
    throw new MissingStringsError(
      `No UI strings for "${language}". §S ships a language only when it is complete — serving English under another flag is worse than not offering it.`,
    )
  }
  return catalogue
}

export const hasStringsFor = (language: string): boolean => language in CATALOGUES

/**
 * The languages a person may actually choose (§S).
 *
 * DERIVED FROM THE CATALOGUES, never a list written beside them. §S says no
 * non-working language toggle ever ships, and a hand-kept list is exactly how
 * one does: somebody adds "Français" to the picker, the catalogue is not
 * there, and `stringsFor` throws on the next render.
 *
 * So the picker offers what exists. Today that is English alone; the day a
 * complete FR catalogue is added to `CATALOGUES`, the row appears with no
 * screen changed.
 *
 * The names are the language's OWN — a person looking for Yorùbá is not
 * looking for "Yoruba", and someone who cannot read the current language
 * needs their own name to find their way out.
 */
const LANGUAGE_NAMES: Readonly<Record<string, string>> = {
  en: 'English',
  fr: 'Français',
  es: 'Español',
  ar: 'العربية',
}

export interface AvailableLanguage {
  readonly code: string
  /** In the language itself. */
  readonly name: string
}

export function availableLanguages(): AvailableLanguage[] {
  return Object.keys(CATALOGUES).map((code) => ({
    code,
    name: LANGUAGE_NAMES[code] ?? code.toLocaleUpperCase(),
  }))
}

/** `format('Owes {amount}', { amount: '₦95,000' })`. Unknown keys stay literal. */
export function format(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in values ? String(values[key]) : whole,
  )
}
