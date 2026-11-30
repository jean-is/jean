# Product

## Who and what

- **One sentence:** create with any AI, keep everything. It starts as one box, takes anything in and gives anything back, with GPT, Claude, Gemini or a brain on the device, and keeps the person's history, files and memory on their device, brought in from other assistants and theirs to take anywhere. In a browser tab: nothing to install, free and open source (D2 · D395 · D566).
- **Who:** everyone, non-technical people first, in three places:
  - **at home:** a person with a question, a letter, a budget, a trip, a song to write;
  - **in a family:** a profile for each child, set by a parent (D228, D389);
  - **at work:** a knowledge worker, often on a managed laptop, and the IT team that deploys Jean like a web page ([enterprise.md](enterprise.md)).
- **Design for the weakest device:** a managed Windows laptop running Edge or Chrome, a weak graphics chip and IT policies; a family's shared computer; a phone.
- **What it does:** people ask in words, aloud, or with a file, a folder, a picture or another assistant's export, and get back what they asked for, made: an answer with its sources, a Word document, a spreadsheet, a deck, a chart, a score that plays, a picture, a page that works, a map, a routine. Numbers are worked out by code Jean runs, not guessed. Files in, files out is the job people search for most, so it leads the examples, never the identity.
- **What sets it apart,** in this order:
  1. **Simple.** One box. The rest is offered when a moment calls for it, and the first load stays small ([Progressive discovery](#progressive-discovery)).
  2. **Universal.** Anything in, anything out, with any brain: one on the device, a free one, a plan already paid for, or a company's gateway. In 54 languages, in any recent browser, a phone's included.
  3. **Confidential.** What Jean keeps is encrypted on the device, and no Jean server can read it. On a computer with 12 GB of memory and a recent graphics chip, the answers can be written there too, offline (D319, D371).
  4. **Ready for a family.** A profile per child, set by a parent: topics by age, an under-13 lock and a danger notice (D389, D390). Learning's skills help a child learn rather than do the work (D394).
  5. **Open.** MIT, open standards (MCP, `SKILL.md`, ACP, the OpenAI-compatible and Anthropic APIs), plain files readable without Jean, extensions, and a static folder anyone can host.
  6. **Shareable.** A task, or anything Jean made, goes out as a link sealed in the browser, which the host can't read (D361); or as a web page that opens anywhere (D305).
- **Behind those six:** honest (each answer says where it was done, with a certificate, D252, D274), careful (Do it, Ask me first or Never, and a sandbox for code), multilingual (right to left included, voice on the device), accessible (WCAG AA, with dictation and read-aloud always there).
- **The browser is the security model.** The category's biggest problem is agents with shell access on your laptop. Jean stays inside the most battle-tested sandbox there is.
- **Open source and reputation come first.** Revenue is secondary. Everything a person or a team uses is MIT. Organisations pay only for the enterprise integrations their IT, security or compliance teams ask for, in `ee/` (open core, D139).

## What Jean does

At a glance, each offered when a moment calls for it ([Progressive discovery](#progressive-discovery)):

- **Reads files:** PDF, Word (older `.doc` files too), OpenDocument text, Rich Text, Excel, PowerPoint, CSV and text, and pictures for brains that can see ([Files and outputs](#files-and-outputs)).
- **Does the maths instead of guessing:** calculations run as real code, in JavaScript, Python or bash, in a sandbox inside the tab, never on the person's machine ([Computer](architecture.md#computer)).
- **Hands back files people can use:** Word documents, spreadsheets, decks, charts, pictures and short films, seen beside the conversation and saved with a click ([Files made for you](architecture.md#files-made-for-you)).
- **Works on folders where they are:** it finds, reads and changes files in place, shows each change first, and undoes it when asked ([Folders](architecture.md#folders)).
- **Follows the person to their other devices:** a phone added with a QR code and six digits keeps the same tasks, files and settings, sealed so only their devices can open them; or a folder in OneDrive, Dropbox, iCloud Drive or Google Drive does ([Your devices](architecture.md#your-devices), [Sync](architecture.md#sync)).
- **Works with other people:** a task or what Jean made goes to someone added, and their answer comes back into the same task; or a collection, a document, slides, a task or a whole project is worked on together, each person keeping their own copy and their own Jean answering them ([together.md](together.md)).
- **Remembers, if asked to:** what it should know about the person, standing instructions, projects, and skills it learns from requests they repeat ([Instructions and memory](#instructions-and-memory)).
- **Reaches services and the web,** each source a numbered citation ([Sources and citations](#sources-and-citations)).
- **Repeats on a schedule:** a routine is a request Jean sends itself every hour, day or week, or once later ([Skills and routines](architecture.md#skills-and-routines)).
- **Takes on bigger tasks:** helpers work on a task's parts at once, and Double-check compares each cited claim with its source ([Sources and citations](#sources-and-citations)).
- **Speaks the person's language,** one of 54, right to left included ([Languages](#languages)).
- **Listens and speaks:** dictation, read-aloud and talking hands-free, and recordings heard, with speech recognised on the device ([Voice](#voice)).
- **Asks first:** by default before sending, sharing, deleting or anything external, and it never touches passwords or payments; the person chooses *Do it*, *Ask me first* or *Never* for each kind of action ([Rules and approvals](#rules-and-approvals)).

## Vocabulary

The UI never says "agent", "model", "MCP" or "token".

| Concept | Word in the UI |
|---|---|
| What Jean is as a whole, where tasks, creations and projects meet: said in the pitch, on the site and in the guide | Atelier, in each language where it isn't the everyday word its own word for a craftsperson's workshop (мастерская, ورشة, 工坊, taller); never a screen, a tab or a mode; never "workspace", "studio", "forge" or "canvas" (D765) |
| Model / provider | Jean's brain |
| Capability (a module unlocked by discovery) | What Jean can do; skills are one of them |
| Skill (`SKILL.md`) | Skill (D115) |
| Conversation | Task: New task, Tasks (D165) |
| A request Jean sends itself on a schedule, once later, or when something happens: a file comes, the person comes back | Routine (D115, D122) |
| A task's steps, kept to see and run again | Flow (D218) |
| MCP server / connector | Connection |
| Artifact kept in the project (a document, a table, a picture, a score…) | Creation: Creations (D497) |
| A table Jean keeps (Tables), its rows and typed columns | Collection, shown as a table, a board, a gallery, a calendar or a timeline (D758), or a list, the one a narrow pane starts in (D757); "table" is only a grid (D507) |
| What a creation uses of another, its frozen states, and what people outside propose to a collection (composition) | Linked creations, its Used in five at a time, then Show all and Find among them; a version, Publish version, Live, Published, Version N; Update now; Proposals; drawn: See them drawn, and Links among Creations' sorts; never "artifact", "dependency", "snapshot", "pipeline" or "graph" (D763, D764) |
| What a collection shows, arranged and kept under a name | View; All rows is the collection itself (D753) |
| Something laid out to print, post or send (Designs): an invitation, a poster, a flyer, a post | Design, Visuel in French; its three layouts are takes, its fonts voices (D572) |
| An original game made to play here (Games), its skill and its kind among the creations | Game, Jeu in French; what it is, how it plays and how it grows is its design card (D648) |
| A website of a few pages (Sites), its skill and its kind among the creations | Site, in every language its own word for a website; never "website builder", "deploy" or "hosting" (D720); the three it is dealt are its colours and style (elegant, vibrant, soft, corporate or minimal, D780), each named by its palette (D739) |
| A clickable mockup of an app or a flow (Prototypes), its skill and its kind among the creations | Prototype, in every language its own word for one; its pages, never screens; All pages, its board; Back, Start over and Build it; never "canvas", "artboard", "mockup" or "wireframe" (D742) |
| Notes in named sections that people and Jean sort together (Whiteboards), its skill and its kind among the creations | Whiteboard, Tableau blanc in French; its areas are sections; the shelf holds the notes that wait; Show as Whiteboard, Lanes or Table; never "canvas" or "Post-it" (D747) |
| A deck (Slides), its skill and its kind among the creations | Slides, Diapos in French: one name in each language, its shortest word for slides, never "presentation" |
| Output (a file made in an answer) | Files made for you |
| Project folder | **Project** — "anything you keep coming back to" |
| Sub-agent | Helper |
| Reflexes (the small decision model) | Intuition |
| Approval rule | Do it / Ask me first / Never |
| Look (`ui/looks/`, D111, D120) | Theme (twelve in a gallery, Tilde, Jean's own, first and to start); light or dark, motion and contrast are separate |
| Add-on, mod, plugin | Extension (D296, D552) |
| A page or small tool Jean wrote in an answer | App, under Creations (D553) |
| Account, user | Profile (D228); a child's is "set by a parent" (D389), never an account |
| Working on one thing at once with other people (Together) | Work on it together, or Only on my devices; its members are People in this collection (task, document, these slides); an assistant's answer is "{assistant} · {person}", never a possessive (D733, D734) |

These are i18n strings, so the UI words can change later at no cost. Folder names on disk are permanent and must be settled before launch.

## Progressive discovery

Jean is learned the way *A Dark Room* is played: the first screen holds a single box ("What can I do for you?"; once something is asked, a line under it says "Jean is AI and can make mistakes", D273), and capabilities show up when a situation calls for them.

**How it works:**

- **Three triggers, never keywords or rules,** so it works in every language:
  1. Events that carry no language: a file dropped, a long paste, a download finishing.
  2. Reflex questions answered by a local multilingual decision model (see [architecture.md](architecture.md#reflexes)).
  3. The model's own `offer(capability)` tool, as a backstop.
- **Offers are short.** Jean introduces a capability in one sentence. If the user accepts, that capability's code loads and its tools join the conversation. Once discovered, it stays visible until the user turns it off. "No thanks" is for good (kept in `offers`): nothing offers it again, above the box or in an answer, where the brain's `offer` hears it was turned down and shows no card, and its trophy still turns it on (D219); stopping the answer, or walking into another project, while its card waits isn't a no. The brain's `offer` waits inside the answer, which goes on once the capability is turned on or down, the brain told, on a yes, to use its new tools now; its description of each capability, a few words, goes with every request, those policy denies left out. "Turn on everything" never downloads weights without consent.
- **One offer at a time,** above the box, and above the ideas where they are above it too (a phone). One about what the user is doing now (a paste, a file, a reflex, a request of a kind, a server refused, coming back) takes the place of the one shown, unless a download is under way; one merely due (a count reached), like Backup after three conversations, waits until nothing is shown, then the next due in turn (Backup, Intuition, Search), so an offer left unanswered hides none for good. Conversations are counted in every project, since Backup, Search and Intuition are about all of them (D281), and nothing of a capability shows before it is found.
- **"What Jean can do"**, Settings' Capabilities section, is a case of trophies (D127, D316). Each undiscovered one is a silhouette that says how it is found ("Share a spreadsheet"), so the case doubles as a list of things to try. Curious users can open a row's page and turn it on early, and power users can unlock everything at once.
  - **Turned off** (D433): a capability found turns off from its page, asked first, and on again. Off, it is still found, but nothing of it shows or loads, and what would find it does nothing, until its page turns it on. Jean then opens afresh where it was, once no answer is being written, since a capability's code can't be unloaded. Files made for you doesn't turn off, being always there, nor do a lock and the brain on this device, which are removed where they are set (Your data, Brains); and nothing turns off in a private window, which opening afresh would empty, nor what the organisation, or a parent in a child's profile, turned on.
- **Asked what it can do, or where something is,** Jean reads its own guide, which says where each capability stands for this person, never one the organisation denies, and names each menu and button as the screen does, in its language (D423). It answers with two or three things that fit, one to try now, rather than the whole list.
- **Discovery and code loading are one decision.** Each capability is a module loaded on demand, so the simple first screen and the small first load are the same thing.
- **Capabilities are granted with consent, never present by default.**
- **Enterprise policy can unlock or deny capabilities in advance.** A denied capability is never offered and never downloaded.

**Always available, never gated:** the box, read-aloud, dictation (for accessibility), the language switch, light or dark, the activity view, and "unlock everything" in settings. Files made for you, questions (`ask`) and noting the user's name (`you`) are capabilities that are always there; formulas (`math`, D185) load with the first one in an answer, and layouts (`layouts`, D291) with the first answer; and the receipt (`receipt`) with the first message, for About this answer (D252); and pages (`interactive`), with the first message too, so that a tool to play with can run in the answer as it is written, a diagram in Mermaid is drawn and a map shows places and routes, once the user allows maps (D289, D291).

| Capability | Offered when… | What appears |
|---|---|---|
| Files | The user pastes long text (over 2,000 characters), drops a file, or a reflex or the brain says a document would help | "You can drop files on me," plus a file shelf |
| Folders | A folder is dropped, or the brain sees a request about files on the computer | "Work in this folder?": Jean changes its files where they are, showing each change first. Chrome and Edge; elsewhere, a read-only copy, and what Jean changed is saved as one zip (D141, D149, D152) |
| Files made for you | The first message (D119) | Files Jean writes, as cards under the answer, seen beside the conversation and saved with a click: Word documents, spreadsheets, text and drawings, changed on request (D119, D126) |
| Documents | Jean writes a Word document or a Markdown file again, or the brain offers it when the user will go on changing their writing (D485) | "Keep documents like this one beside the conversation?" A document in the project, written in as in Notion beside the task; Jean's changes wait for Accept or Reject (D488, D505, D663, D664) |
| Collections (Tables) | The brain offers it when the user wants to keep track of something, with a brain in the cloud or a plan (D491) | "Keep track of this in a collection beside the conversation?" A table or a board Jean makes and keeps up to date (D507). The brain on this device or a server on this computer, which don't make them reliably yet, only reads them (D664) |
| Designs | The brain offers it when asked for something to print, post or send, with every brain (D572); Jean offers it above the box once the brain writes such a thing as a web page or an SVG (D587) | "Lay this out as a design you can change by hand, print and send?" Three takes beside the conversation, changed by hand or by asking; a dot marks what needs a look before printing |
| Games | Asked for a game, the brain reads the skill "Make a game", which brings it; or Create's Game among the creations (D648) | Jean decides what the request leaves open, says the game's idea in a short card, makes it, and plays it out of sight, fixing what broke before showing it |
| Sites | Asked for a website, the brain reads the skill "Make a site", which brings it; or Create's Site among the creations (D720) | Jean decides what the request leaves open, makes the site in a direction it chooses for the subject (a poster, a magazine's opening, a shop's counter, a gallery, an invitation…; D778) and checks each page from its files and at a phone's and a computer's width, by day and by night, fixing what fails before showing it beside the task, at a phone's, a tablet's or a computer's width, in three looks to pick from, the project's first; its words are retyped in place and its parts pointed at for Jean, whose later changes wait for Accept or Reject (D741); it leaves as one web page that plays or a zip, or goes online at a name of hst.ing the person picks, asked each time, for a year from each publish, what visitors send its forms coming back sealed into a collection for each (D751) |
| Prototypes | Asked for a prototype or a clickable mockup of an app, with a brain that isn't the device's or a local server's, the brain reads the skill "Make a prototype", which brings it; or Create's Prototype among the creations (D742) | Its pane opens beside the task while Jean still writes it, on its pages: a board without edges that fills the pane, where each page comes and runs where it lies, under its name and what leads to it, moved, zoomed from its bottom corner and walked with the keys along the flow. Made, Jean presses every control from the first page and checks each page at a phone's and a computer's width, fixing what does nothing. A page pressed opens to be tried, in a phone's shape or a computer's, a tablet's width on offer too, with Back, Start over and the page's name, a strip of its pages beside it, three looks, its words retyped in place and its parts pointed at, and Build it, which asks Jean for the app it shows, one that works; its later changes wait for Accept or Reject; it leaves as one web page that plays or a zip |
| Whiteboards | Asked for a whiteboard, a brainstorm, a retrospective or a plan to sort with others, with a brain that isn't the device's or a local server's, the brain reads the skill "Make a whiteboard", which brings it; or Create's Whiteboard among the creations; or a whiteboard someone shares (D747) | Its pane opens beside the task with the sections and notes Jean made; people move, write and draw on it, live, and Jean's changes wait for Accept or Reject |
| Backup | After three conversations (never in a private window), or an export of Gemini's from Google Takeout, of ChatGPT's or of Claude's is shared in the box (D340, D341) | "Keep a copy of everything?" plus a request for persistent storage; Restore and Bring in also bring in what Gemini, ChatGPT and Claude kept |
| Search by meaning | A search of the project's files by their words finds nothing, and the brain offers it (D302) | "Find what your files say, even in other words or another language?" A small helper on this device (about 175 MB, once) reads each file into the meaning of its passages |
| Search | From the start, a way around besides the drawer (RGAA 12.1) | ⌘K: the conversations of every project, files, creations (D497), Settings and connections, in any script |
| Computer in this tab | A spreadsheet (CSV, TSV, XLSX) is shared, or a reflex or the brain says exact numbers would help | A computer in the sandbox, never the user's machine: JavaScript (QuickJS), Python (about 14 MB the first time) and bash, over the files of the conversation's folder or the project's workspace (D162, D176, D249) |
| This computer | The sandbox refuses a server, such as `npm run dev` (the brain offers it too), or a plan's brain, in Settings › Brains, needs it | This computer, whose page gives a line to paste in a terminal, runs commands on this machine, each asked first (D248; in the desktop app nothing to paste, D198). Through it, plans the user already pays for answer as brains (D235 · D262) |
| Intuition | After two conversations with a brain, on a computer, never a phone or a tablet (D660) | "Let Jean pick the right brain for each request and suggest next steps?" A small helper on this device (about 345 MB, once); nothing leaves it |
| Feedback | An answer is asked again twice (Try again, an edit, a smarter brain), Intuition reads a reply as unhappy, or the brain offers it when the user says an answer missed (D712) | Good and Not right in the last answer's More options. Not right asks what missed and answers again a level up with those words; Try again and keep it in mind turns memory on for the brain to note what will still matter and mend the skill it followed. Marks stay in the task, on this device; Settings' Skills says how often a skill's answers were not right |
| Memory | The user states a lasting preference or correction, or says again something from an earlier task (D286) | "Want me to remember things like this from now on?" |
| Skills | The same kind of request comes up a third time (its first words compared with earlier conversations', D83), the user asks for a skill (D322), or the assistant reads one of Jean's own for what was asked (D406) | "Save it as a skill?" (saved as `SKILL.md`), or "See a skill that does this" when one fits, read before it is added (D121, D196). Asked for a new skill, Jean asks what it needs to know, saves it, and suggests an example first (D322) |
| Routines | The same kind of request on three different days (D122), or the brain offers it when the user wants something done regularly, or each time a file comes | "Make it a routine?": Jean sends the request itself on a schedule or once later, while it is open or as soon as the user is back; or each time a file is shared or made, if it is what the routine asks for (D294) |
| Flows | A request took four calls or more, twice (D218), or the brain offers it when the user wants a task of several steps done the same way again | "Save steps like these as a flow?" Steps as cards joined by wires; Run goes one step after another with no brain between them; Schedule makes it a routine |
| Ideas | The same kind of request comes up a third time once Skills is found or turned down, or the brain offers it when the user wants a request a click away (D743) | "Keep it under the box, a click away?" The ideas under the box become the user's: a project's own, then those for everywhere, then what is often asked there; Settings › Ideas changes them |
| Projects | A distinct ongoing project shows up, or memories conflict across contexts (the brain offers it), or one task goes on over three different days (D286) | "Shall I make this a project? Its notes and files would stay separate." A room with its own light; once there are two, their assistants meet when asked (D224) |
| Assistant name | After some use inside a project (three conversations) | "Want to give this project's assistant a name?" A name and a few words on how it should be, in the project's dialog; the header shows the name |
| Web search | After five conversations, a request needs facts the conversation doesn't hold (the brain offers it; a reflex question later) (D145) | The brain's own search, or Wikipedia in the user's language, or the Kiwix server chosen in Settings › Web search (D254); answers cite their pages (D91) |
| Browser | The user has opened three links from answers, or a request is about a web page or site (the brain offers it) | Pages open beside the conversation; links from answers open there, and Jean can open a page there and read it (D140) |
| Pictures and films | The brain offers it when asked for a picture or a film, or a picture is shared (D286) | Pictures and short films by the brains the user connects or Ollama, or on this device (about 2.5 to 11.6 GB, once, D251, D263, D545, D585); a film is asked first. With nothing here to make one, its place in the answer offers this device's maker or a brain, and the request waits there until one is ready; a click opens it beside the task, with its versions. A picture is cut to where it goes, a post, a story, a screen or a page to print, on the device and to the pixel, and only the part the user points at is changed, the rest kept as it was. Under a picture, what its maker was asked, changed and asked again; a film approved on the picture it starts from and the time it takes. What is made on this device or this computer is checked there before it shows (D275, D280), and says that a trained model made it (D279, D324) |
| Connections | A request needs one of the user's services, like their email (the brain offers it, and the answer waits while they connect it), or an email, an invitation or a contact card is shared (`.eml`, `.ics`, `.vcf`), read or not (D286) | "Connect a service": one Jean knows, read first, or an address, then a sign-in or a key (MCP behind the scenes, D87–D89, D95), once for all its products (D344, D382); used in every project or in those ticked (D191) |
| Talking hands-free | The user has dictated three times | Hands-free: it listens, answers aloud, stops when they speak (about 82 MB, once, D93) |
| Camera | The user shares a second picture from a phone or tablet, or the brain offers it when they ask about something in front of them (D645) | "Show me what you're looking at?" The camera opens with live conversation, each message with a picture of what it shows; Watch has Jean look on its own, for ten minutes |
| Screen sharing | The user captures their screen, or the brain offers it when they ask how to do something in an app on their computer (D699) | "Show me your screen as you work?" A window, a tab or the screen goes with each message as a picture; Watch has Jean look on its own, for ten minutes. Jean only sees, never clicks or types |
| Natural voice | Three answers have been read aloud in one of its six languages | "Hear answers in a natural voice?" A voice made on this device (about 108 MB for the first language, 97 MB for another; D455) |
| Helpers | A big request with several parts (the brain offers it), or one that made three files or more, or ran past the brain's length (D286) | Jean splits the work into parts that helpers do at the same time; they appear nested in the activity view, and their approvals wait in the decision inbox and their questions in the box (D98, D99, D343) |
| Double-check | Citations are in regular use (three answers that cite sources, D100) | Jean checks each claim against the source it cites, and shows what the sources don't support |
| Since last time | The user returns after time away (8 hours) and has connections | A routine that runs each time they come back, a brief of what is new in their services that only reads, in front when no task is open; Settings › Routines changes or stops it (D101) |
| Notifications | A task is done while the user is in another tab or app, in a browser that shows notifications | "A task finished while you were away. Want a notification next time?" Its title only, never its answer or the question |
| Synced folder (`sync`) | Another computer is mentioned (the brain offers it), or a backup is restored here (`restored` in settings), in Chrome or Edge on a computer (D286) | "Keep your conversations, files and memory the same on your other computers?" A folder their cloud drive syncs (OneDrive, Dropbox, iCloud Drive, Google Drive), chosen on each computer; settings and keys never go in the folder, and those that follow go only between devices added in Your devices (D157, D700) |
| Lock | A service is connected, or after ten tasks (D371) | "Lock your tasks, files and keys, so only you can open them on this device?" A passkey or a password, then a recovery code. Everything Jean keeps is encrypted on the device either way; a backup and Sync's folder stay readable copies |
| Sharing | A copy of a task is saved, where whoever serves Jean names a host for shares (D361) | *Share…*, two tabs: *Share*, to the people chosen, in their own Jean, *Send a copy* or *Work on it together*; *Publish*, a link to a copy sealed on this device, opening for 30 days or a year, with a password if wanted (D470); never the notes, memory or keys, and what Jean read only when ticked |

## Projects

A project is a self-contained folder with its own files, conversations, instructions, memory, skills, rules and preferred brain. **A project that has been given a name and persona is what other products call an agent.**

| Level | Lifetime | Has its own |
|---|---|---|
| Profile (D228) | Permanent | A whole Jean: settings and keys, a lock, the person's instructions and memory, its projects |
| Jean (the house) | Permanent | Global instructions and memory about the person |
| Project ("Bakery · with Margot") | Permanent | Files, memory, conversations, rules, brain; optionally a name, persona and colour |
| Helper | One task | A temporary sub-session, shown nested in the activity view |

- **Inheritance.** Global instructions and memory apply in every project; each project adds its own on top.
- **Isolation.** A project cannot see another project's memory or files unless the user allows it (default rule: Ask me first). When a lasting fact is detected, a second reflex question decides whether it belongs to the person in general or to this project.
- **Privacy by project.** A "Health" project can be pinned to the on-device brain, which is more reliable than any classifier. Rules can also be set per project, e.g. "Client X: never use the cloud".
- **Small context.** Memory per project stays small, so it fits the on-device brain's context.
- **Easy to move.** Backing up, exporting, sharing, syncing or deleting a project is one folder operation.
- **Meetings** (D224). Asked to hold a meeting, Jean has the assistants of the other projects speak on the topic in rounds, each from its own project's instructions, memory and latest tasks ([architecture.md](architecture.md#meetings)); then it says what was decided and what needs the user. A project kept on this device doesn't hear a brain in the cloud.
- **Its name** (D18). The home project's name is never translated: the UI calls it by its assistant's.
- **Hidden default.** There is always a default project, invisible until the Projects capability is discovered.
- **Tasks that go together** (D716). Once the home project holds thirty tasks, once a week, and once a bring-in ends, Jean looks on this device for tasks about one thing, by the telling words of their titles, four at least. A toast offers the first group not offered before as a project; taken, its tasks move there with the files they shared or Jean made, and its dialog opens, to name it otherwise.

## Profiles

A profile is a whole Jean on the device: a personal one and a work one, or one per child (D228). Nothing crosses between them.

- **Unseen until a second.** The person's menu has "Add a profile" at its top. Once there are two, its top is the current profile's row, with a caret up and a caret down at its end, which shows the others and "Add a profile". Choosing another opens it afresh, where this tab left it, its lock first if it has one, and the lock screen lists the others too. A locked profile closes as it is left: coming back asks again, unless another tab has it open. A curtain with the profile's badge and name carries the person across, with Lock now and an unlock, and nothing freezes or goes blank; going elsewhere while an answer is being written asks first ([design.md](design.md#moving-between-profiles)). ⌘⇧P goes to the next profile, and ⌘K lists them. Each profile's badge has its own colour, the first Jean's sunflower, and its page in Settings › Privacy › Profiles changes it.
- **An address opens its profile,** whichever was open last in that tab.
- **A child's profile** (D389), set by a parent:
  - Never in an organisation's copy, one whose policy signs in, names the brains or holds a key: there, Add a profile makes a grown-up's at once, without asking whom it is for, and the family page's address opens nothing.
  - Adding one goes in steps: whom it is for; for a child, the year of birth and what their profile does at that age, with who answers: the parent's own brains, their keys copied into it, but OpenRouter, whose terms are for adults, and a ChatGPT, Claude, Gemini or Copilot plan; then the parent's own lock, set right there if they have none, so the child can't open it, and their password or passkey.
  - Under 13, the profile opens only with the parent's password or passkey; from the school year the child turns 13 (4e in France), on its own, or with the child's own lock.
  - Settings › Set by a parent shows what the profile is set to, and a parent's password or passkey opens it to change. Start for free is never offered there, and pictures are checked at the strictest. Whatever it locks says "Set by a parent", and the child's approval cards offer Allow once and Not now, never Always allow or Never.
  - Each message the child sends comes with Learn it's steps, as if they had named it, so the brain helps them learn rather than do their work (D394); a parent's and grown-ups' profiles are as they were.
  - The child sees, until they say they read it, that if they write about a danger their parent is told that a concern came up and when, never their words, and not when the danger is at home.
- **The family page**: jean.is/family and /fr/famille tell parents what a child's profile does and what it can't, and how a child learns with Learn it, Jean only helping, with how often each brain gives the answer anyway as its proof.
- **What a parent sees** in their own profile: in Settings › Privacy › Profiles, each child's age and minutes today, and a concern not yet seen; above the box until "Seen", and as a notification, a concern that came up in a child's profile, its kind and when; never what was written (D390). A child's row opens their page, from which the parent changes what the profile is set to, who answers included, with their password or passkey, but for a teenager with a lock of their own. A parent's own Remove waits while a child under 13 opens only with their key, and only another profile removes a locked one, the lock screen deleting nothing while a way in may turn up (D371).
- **Honest limits:** a parent's settings decide how Jean answers, not what the device allows, which its own parental controls do; a child who opens the browser's developer tools, or clears the site's data, can get round them, as they can open another AI. Intuition reads a danger right a bit more than half the time across languages, so the brain's own reading backs it up; where Intuition isn't on, a phone or a tablet, the brain answering reads each message for a danger beside its answer, right 84 to 95% of the time with the brains measured (D661).

## Instructions and memory

One section of Settings, **About you** ("What Jean knows about you"), in two parts (D134), under a line saying that the instructions and the lines are sent with each task to the brain that answers, or that the oldest lines are no longer read. The user's name comes first, which no brain is sent. Then:

1. **Your instructions** (`instructions.md`). Written by the user, authoritative, always included. They come in three layers: organisation policy (locked), then global, then project. In a child's profile it is Set by a parent, in the child's words, never what the brain is told of them.
2. **What Jean noticed** (`memory.md`). Curated by Jean, newest first, each saying when and in which task it was noted, to edit, make an instruction or delete.

Settings' Skills lists the user's skills, then Jean's own ready-made skills as tiles by what they are for (D261): everyday ones (D208, D223), learning and methods for work (below), and the sources of skills from elsewhere (D121, D196, D207). One of Jean's own changes as Jean's do, unless the user had Jean change it, which makes it theirs. Four ready-made routines fill a new routine's form (D122, D509).

**Skills that draw** (D196). A skill can say which kinds of block it writes, and while one of the room's skills says so, those blocks are drawn in the answer instead of shown as code: Charts (ECharts); Music scores (ABC notation) draws the score and plays it on real instruments, MuseScore's (D338); Slides (Slidev's Markdown, D591) draws a deck slide by slide as the answer writes it, then keeps it as a file of the project, saved as PowerPoint, a PDF, its file or a link, each slide Jean changes accepted or rejected (D505). None needs adding by hand: asked for sheet music, a chart, a deck or anything else one of Jean's own does, the assistant reads the one that fits, which comes into the user's skills as it does, and a toast says so (D401, D406). Deleting the skill turns its blocks back into code. Whatever comes from someone else adds the ones it draws, and the toast says which, so that someone who never found charts sees the chart they were sent: a shared task brought in with Continue with Jean, a task sent through People, each time it shows, or a task, document or project worked on together, whose documents, collections, slides, designs and files open even for someone who never made one (D378).

**Methods** (D225). Six ready-made skills hold the methods people at work recognise, one for each kind of work: Project plan, Goals and strategy, Problem solving, Improve a process, What could go wrong and Design something new. Each picks the method the situation calls for, keeps to the one the room's instructions name, and asks with `ask_user`, recommending one, when it isn't clear. Their practices are rewritten from DEVS's 38 methodologies, as ideas and never files (D38).

**Learning** (D394). Three ready-made skills help someone learn, often a child, and never do the work that is theirs. Learn it (Apprendre sa leçon) starts from what the child sent: their own answer is right or not yet, never corrected for them; and their work gets one rung of help at a time (a question, the rule, an example with other numbers, then a note for the teacher), never its answer. Flash cards (Fiches) keep Leitner's five boxes, in a CSV that Anki imports. Study plan turns each weekday's minutes, the subjects and the tests into today's session, and drops missed days rather than piling them up. All three keep to the same rules: no marks, percentages or streaks, praise for the strategy and the effort, and "too hard" always works. `npm run tutor` measures how often brains give the answer anyway ([architecture.md](architecture.md#skills-and-routines)).

**Memory that switches itself on:**

- **Detecting.** Before memory is on, a reflex question asks whether the message states a lasting fact, preference or correction, and offers memory when it does; the brain can offer it too (D79, D84).
- **Writing.** Once memory is on, the brain has a `remember(text, scope)` tool in every new conversation, with one rule: remember only what will still matter later. It writes one line in the user's language, about the person or about the current project, and a toast shows "Remembered: … · Undo".
- **Opting in.** The first time, it is an offer. Once accepted, memory runs automatically. It can be switched off in About you.
- **Reading back.**
  - The newest lines of `memory.md` that fit in about 1,000 tokens go into the prompt, the same for every brain.
  - `recall(query)` searches past conversations with the same engine as documents.
- **Transparency.** Memory is a local file. With a cloud brain it is sent as context, and About you's line says so plainly, as it says when the oldest lines no longer fit.

## Rules and approvals

Every kind of action has one of three settings: **Do it / Ask me first / Never**.

| Defaults | |
|---|---|
| Reading and writing Jean's own files | Do it |
| Changing files in the user's own folder (D152) | Ask me first, with the change shown; "Always allow" holds for that folder only |
| Sending, sharing, deleting, anything external | Ask me first |
| Making a film, which costs far more than a picture (D251) | Ask me first; "Always allow" holds for films only, until Settings › Approvals › Exceptions or Brains asks first again |
| Starting a long task on a plan, once plans are found (D364) | Ask me first: the plan waits for Go ahead |
| Passwords, payments | Never (reserved for humans) |

- **For this task** (D710). From a task's second card of a kind, "Allow for this task" lets that kind go ahead there without asking (for that folder, site or service when the card has one), until the page reloads. It writes no rule, never shows on a guard's card, and a child's profile has none.
- **Setting rules from approvals.** On an approval card, "Always allow" writes a "Do it" rule and "Never allow" writes a "Never" rule. On a connection's call, either is kept for that service alone, and says so, leading to its page in Connections.
- **Overrides.** Projects can override rules, organisation policy can lock them, and a parent locks them all in a child's profile (D389).
- **Rules for one kind of action or one service** (D295): Be more careful for…, on Approvals' Exceptions, adds one: Ask me first or Never, for a kind of action or a connected service, and if the user likes only when the answer to their own question about it is yes ("Is it to a client?"). They only ever make Jean more careful; an organisation's come first, locked.

## What Jean is doing

A live, inspectable activity view built from standard ACP events:

- **The plan** (D364): for a task of three steps or more, its steps above the activity, each with its status, ticked off as they are done. The first waits at the top of the box for Go ahead, and the user's own words there change it. A confirmed plan carries the task on while it moves; a task that runs out of steps pauses there instead, with how far it got and what it cost so far, and Keep going.
- **In the answer, as it happened** (D103, D769): the work between two things Jean says is one line. While Jean works, it names what is under way and counts the seconds, the end of what the brain is thinking fading beneath; afterwards it says how long the work took ("Worked for 9 sec", "Thought for 1 sec"), with a glyph and a number for each kind of work: files read, things changed, run, searched for and opened, red where one failed. Opened, it shows what the brain thought, round by round, and each action in plain words, naming what it worked on ("Read sales.csv and notes.md", "Searched the web · “rent prices Lyon”"); each name opens where it is on what it was given and what came back. The answer's last stretch ends on the brain Jean asked, how often, and how much it read and wrote.
- **Approval cards.**
- **Pause and stop,** and **Answer now** while a brain thinks at length with nothing written yet; on this computer, Jean does it itself when the thinking runs on (D414).
- **Steering** (D365): what the user writes in the box while Jean works is read before its next step, as in Cowork, the work going on; until then it waits under the answer, and can be taken back.
- **Where it waits** (D771): when a step lasts, the line says what Jean waits on (choosing a brain, a check, the brain's first words), and after twenty seconds offers Report a problem; a message the box couldn't send says so beside it. The report holds what support needs to see why and none of the person's words, names or keys, shown before it is copied, saved, written to support or sent as a link that ends in a week.

Jean's "computer" is the user's own browser, so the view can show everything: files read, code run, sources used, files made.

- **Decision inbox** (D99). During long tasks or work by helpers, approvals queue as cards under the answer being written, each saying which part it is for, answered in any order while the work goes on.
- **Questions** (D146). When Jean needs the user's choices before it can do a task well, it asks them all at once, at the top of the box, one question at a time: a few answers to pick from, the one it recommends picked already and marked, and room for the user's own words. Like the inbox, it is always there.
- **Since last time** (D101). A routine set off by coming back after time away: a read-only pass over the connected services produces a short brief, in front when no task is open. Jean cannot work while the tab is closed, and says so.
- **Routines** (D122). Requests Jean sends itself on a schedule, once later, when a file comes or as the user comes back, each in a conversation of its own, under the same rules as any. They run while the tab is open, when they fall due, out of sight, so nothing the user is doing is interrupted, and only Run now opens a run (D317, D583); one that fell due while it was closed runs at the next visit, once. A run starts from the one before, as it went, so a daily summary can say what changed since. A routine answers with the brain the user's messages have, unless one is picked for it in Settings › Routines: Auto, or one of those the picker offers (D303).
- **Flows** (D218). A flow is the steps of a task, drawn on a canvas, each taking the results of the steps wired to it. An Only if step (D717) asks a yes-or-no question about what it takes and goes on only when yes, or only when no; two on one question make an if and an else. Jean draws one when asked, or from a task it just did. A step can go through a list, an item at a time, and one that gives nothing stops what follows.
- **Explanations for Auto.** Auto mode explains its choices in collapsed "thinking" entries ("Chose the on-device brain: personal content").

## / and @ in the box

Typed at the start of a word, / and @ open a menu above the box that narrows as the user types on (D199):

- **/** names what Jean uses for the message: one of the project's skills or connections, or something Jean can do (Web search, Computer, Documents and spreadsheets…).
- **@** points at what Jean reads: a file or folder of the conversation's folder, a document the project keeps, opened beside the conversation (D488), a file shared or made in the project, attached again, or one of the project's earlier tasks.

What is picked stays in the message as words ("/chart", "@Budget 2026"), and Jean is told what each one names. Picked, or typed whole, a skill, a connection or something Jean can do becomes a chip in the box, by its name in the user's language, in the direction of the words around it whatever its script, which Backspace or Delete removes whole and which is sent as its / word; a request sent shows it as a mode at the foot of the box does, and a #tag in it, once Creations is found, looks for it there with a click.

+ in the box groups its rows by what they do, a line between each group: what it adds (files, a folder, a screenshot), what shows Jean something live (the camera, screen sharing), what shapes the answer (Visual answers, Web search) and what opens more (skills, connections, flows); a row that stays on is ticked while it is (D292). Once Skills or Connections is found, + has a row for each (D292). Once Web search is found, + also has a switch for it (D304). Once pages in answers are on, + also has Visual answers, a mode (D300), which asks for maps, diagrams, timelines, checklists and pages whose form, figures, tables and charts change together, where they help.

## Brains: picker and Auto

**The first brain** (D329). The first message, or the chip, while there is no brain, shows "One step before I answer" in the page, which keeps the request and the files it shares (D366): Start for free, a free account on OpenRouter's site, then back to the request, answered; where this computer can run a private brain, a box beside it gets that one too, downloaded in the background while OpenRouter answers, Auto then having both. Two doors lead on: "I already use ChatGPT, Claude, Gemini or Copilot", to Settings › Brains, and "I'd rather choose", by what matters most (my words staying on this computer, starting right away, or the best answers). A line says Jean has no tie to OpenRouter nor to any other service there. Offline, Settings › Brains opens in its place and says a brain needs the internet to set up, unless one already runs on this computer; the request stays in the box (D667).

A chip in the message box, beside its send button, reads **Auto ▾**, or the name of the brain picked by hand (its provider is in the picker). It opens a menu above it:

- **Auto** (recommended)
- **On this device:** private, free, works offline
- **Fast / Smart / Best,** Auto's three steps (D773), by default the versions of the connected provider. Each shows the real model name and a plain cost ("about 1¢ per answer") on hover; a plan's say "in your Claude plan", "in your Gemini plan", "in your Copilot plan" or "in your ChatGPT plan" instead (D235 · D262, D756).
- **All brains**
- **Keep on this device,** an explicit switch, while a brain is in the cloud. While it is on, the picker offers no brain in the cloud, and one picked by hand gives way to Auto. In a project kept on this device, it is on and can't be turned off, and says why (D307)

Organisation policy can hide or lock any of these.

**At work** (D385), the organisation's policy names its own brains, behind its AI gateway, and its sign-in.

The picker offers the brains of the project the user is in. A brain is used in every project, or only in those ticked under it in Settings › Brains, so a key a client pays for answers for that client only (D194).

**How Auto decides** (reflex questions, asked locally, per request):

| Question | Effect |
|---|---|
| How demanding is this? (chat → reading → multi-step → expert) | Use the cheapest brain that can do it |
| Does it involve personal, health, financial or confidential information? | Prefer the on-device brain when one is installed |
| Does it need the web or image input? | Only brains that support it |
| Is the user unhappy with the last answer? | Step up a level |
| Is the browser offline? | The on-device brain, when one is installed (D269) |

- **Stable choices.** Auto steps up when needed and never steps down within a conversation; a new conversation starts again from the bottom. This keeps the provider's cache warm and the tool-call format consistent.
- **Its steps** (D773). Adjust, at the end of Auto's row in Settings › Brains, opens How Auto chooses: a line saying each brain there reads the messages it answers, at its service's price and under its terms, then who answers each kind of message: a quick question, an everyday task, a demanding task, then anything personal and while offline. Each of the three steps is, by default, the Fast, Smart or Best version of the brain Auto leans on (the one last picked by hand); any of them can be another brain connected, whoever makes it, at any of its Fast, Smart and Best versions, any version a plan offers, or the version it is set to, or a brain on this device or on this computer, free, with how much it thinks: Auto, Quick, Balanced or Thorough. Picking the default again gives the step back to Auto. The picker's Fast, Smart and Best are these three steps.
- **What matters most** (D773), above the steps: **Balanced** (the default) starts each message on the step its demand needs; **Spend less** starts every message on the quick step, thinking Quick there, a step up only when an answer falls short; **Best answers** sends everything past a quick question to the demanding step, thinking Thorough. A step's own thinking, then its brain's, comes before the mix's.
- **Its own kinds of message** (D777). Once Intuition is on, Add a kind of message, under Who answers on How Auto chooses, adds a row above the three steps, which it wins over: the kind in the person's own words, in their language ("Contracts and law"), then its brain and version and how much it thinks, as a step's, and Remove. Intuition reads each message for the kinds added: the first it finds answers with that brain for the rest of the task, the line under the answer saying so in the person's words. Anything personal, or sent offline, still stays on this device. Kev reads a person's words less well in Japanese than in French or English, but when it names a kind it is nearly always right; when it isn't sure, Auto's steps answer.
- **A skill's own brain** (D775). A skill's page in Settings › Skills has a Brain menu, Auto by default: a task whose first message names that skill with / answers with the brain picked, all through, while the chip says Auto.
- **Without Intuition,** Auto picks the everyday step of its mix: Smart when Balanced (D70).
- **How much it thinks** (D414). Auto asks each brain to think as much as the request demands, more when the user seems unhappy, never less within a conversation. Once the user has asked for an answer now, Settings › Brains lets each brain keep its own: Auto, Quick, Balanced or Thorough. A plan's brain thinks as asked too, its program taking the level.
- **A month's limit** (D711). What it cost, under Brains' title, holds a Monthly limit: once this month's answers reached it, the next request to a brain that costs money asks first, Not now recommended, and Allow for this task lets that task go on. The brain on this device, a server on this computer and a plan don't count.
- **Visible.** Every answer shows where it came from ("answered on this device"), with a one-tap "Ask a smarter brain".
- **Private · offline, shown**. While the next message can only be answered by the brain in this browser tab, the box is sealed: its border and chip take the theme's accent, and a legend says **Private · offline** (**Offline · still answering** while the browser is offline). The legend opens a card that says what that means and why it is rare, by itself once, as the brain's download ends.
- **About this answer** (D252). Among an answer's buttons, one, a shield when the answer was done on this device, shows how long it took, what it cost, which brains answered (D264) and the addresses outside this device the page reached meanwhile, as the browser itself recorded them. It says first where the answer was done: on this device, in the cloud, or sent outside this device when a brain here still reached addresses outside. *Kept private* is said only when all of these agree. Its certificate says how the answer was made and holds salted fingerprints of its words and files, never the words, sealed with a key the device never gives out (D274). Anyone can check it on Jean's check page, which keeps nothing and sends nothing anywhere ([architecture.md](architecture.md#about-this-answer)).

## Files and outputs

- **Recordings and films** (D713). A recording or a film shared is heard on this device by dictation's writer, downloaded once with consent: its text is what is said, a line for each half minute or so with when it starts, so "minutes and actions from this meeting" works with any brain, and only words go to one in the cloud.
- **Dropped files are kept** in the project's library. Each file is stored as the original, an extracted text version and a metadata file; files are named by content hash, so duplicates are stored once. Conversations reference files rather than copying them.
- **Or left where they are** (D141, D149). A project or a conversation opened on a folder works on that folder's files in place, and each keeps its own. Nothing is copied, and a change Jean makes is in the folder as soon as the user has seen and allowed it.
- **Pictures and the screen.** Brains that can see are shown it, and the pages of a scanned PDF too (D105 · D479).
- **Seen without leaving Jean** (D126). A file Jean made, or one the user shared, opens in a pane beside the conversation (over it on a phone), as what it is, Office files as Office draws them (D183), a workbook's cells changing there, which Jean hears of (D229), a web page with its own look and, by default, its own scripts, without the internet (D143, D158; five switches in Approvals change what a page may do). A click opens it for a look, in the pane of the last look, so that going through several files doesn't pile panes up; changed there, moved, or its head double-clicked, it stays, and the next opens beside it (D640). Another task closes a look, and coming back to a task shows again what it was looking at (D497).
- **Outputs fit office life without any dependency** (D119): Word documents and Excel spreadsheets Jean writes, each change a new version (D164), their formulas written with symbols, since Office reads no LaTeX (D185); an answer copied as rich text, which pastes formatted into Word, Outlook and Google Docs; a table as CSV.

## Sources and citations

- **Numbered sources.** Every tool that brings in outside content returns numbered sources (file and page, URL and title, memory item, past conversation). The brain cites them as `[n]`, and the UI shows each as a chip (D210).
- **Citations that say where** (D481). The brain cites a passage of a file by its exact words, `[n: "…"]`; hovering its chip shows them, and clicking opens the file there, the words lit. Words the file doesn't hold open it at the top and say so. A picture's area (`[n: x,y,w,h]`, in percent) is drawn the same way, once brains are measured at it.
- **Pointing, both ways** (D715). An answer that cites an area of a picture shows the picture small under its mark, the area boxed, a click opening it there: while the screen is shared or the camera is on, the brain is asked to point that way, so "click here" is a box on what the person sees. The other way, the person draws over a picture beside the task, or picks a part with the arrow keys in thirds, and Ask Jean tells the brain of that area with the next message, as a passage is.
- **One format for all providers** (D90). Shared files, a connection's emails and documents, Wikipedia's pages and the brain's own search share one numbering per conversation. Each answer lists its sources under "Sources".
- **Honest even with small brains.** Small on-device brains cite unreliably, so a "What Jean read" list is always built from the actual tool calls.
- **Dated** (D719). A source read a month or more before the answer is said so to Double-check, which may call a claim dated: it matches, but a price, a schedule or a figure may have changed since; it shows with the clock.
- **Double-check** (D100). Each sentence that cites a source (12 at most) is checked against that source's words by the brain that wrote the answer, in one short request outside the conversation; the reflex model was not up to it. Once Double-check is found and a brain of another maker is connected, a switch on Auto's page in Settings › Brains, off by default, has that brain check instead, its service then reading the passages it checks (D100). The verdicts show under the answer: what matches, what the source doesn't say or contradicts, and a follow-up to correct it. A sentence whose quoted words its source doesn't hold is not in it, without asking (D481).

## Web search

Jean runs no search server of its own, so search comes from something the user or their organisation already has:

1. The connected cloud brain's own search, with its sources (Anthropic and OpenRouter, which search only when a question needs it; OpenAI and Gemini later), while Wikipedia is the one source on.
2. The sources built into Jean, in Settings › Web search (D271), for everyone else, the on-device brain included: Wikipedia, in the user's language, on from the start, free and callable from a browser; Vikidia, the encyclopedia for 8 to 13 year olds; and an offline library, a Kiwix server (D254). A browser reaches such a server only on this computer or at an https:// address, so a hotspot elsewhere on the network that serves plain HTTP stays out of reach, the desktop app included (D260). With another one on, every brain searches what was chosen, its own search set aside.
3. A search service on the user's own account (D671): Brave Search, Tavily, Google Custom Search or Kagi, each a source with a page in Settings › Web search for its key, which one search tries before it is kept. Every brain then searches there. Brave Search and Kagi can't be reached from a browser alone, and say so until a gateway reaches them; Google gives no new keys, and ends its service on 1 January 2027, which its page says.
4. A search service connected like any other (D192): Exa, which needs no key and no sign-in, is among the services Jean knows, and an organisation can add its own.

Once found, web search has a switch in + in the box (D304). Off, Jean searches nowhere in tasks started meanwhile, and a task under way is told not to; on again, it searches when a question needs it.

When no route exists, Jean says so and suggests connecting a cloud brain. A shared community proxy should only be considered if real demand appears; DEVS's `proxy.devs.new` is the warning.

## Browser

Once it is found (D140), pages open in a pane beside the conversation, or over it on a phone, so the user can look while they talk:

- **What opens there:** links from answers, their sources included, and pages Jean opens with `browse`. Jean asks first, since an address it picks could carry something away, and reads the page's words when the site allows it.
- **What Jean knows:** which page is open, by its address. It can't see the page itself, nor where it went once the user follows a link in it.
- **Sites that won't show.** Many sites refuse to be shown inside another page, and many accounts only work in their own site's tab. The browser can't tell, so a page from a site not seen working yet comes with "Page not showing?" and a new tab; a site Jean knows refuses, Vikidia's (D271), opens in a new tab at once. A site opened that way opens in a tab of its own from then on, and Jean recommends installing it as an app, which gives it its own window and a place on the desktop, with the steps for the browser in use.
- **The conversation's folder** (D156). Its pages show there as a site's would, with their styles, pictures and scripts, and their links lead to its other pages. A page Jean makes or changes in the folder opens by itself (the first time, Jean offers the browser), and the page on show comes again whenever one of its files changes, in Jean's hands or the user's own editor.
- **Where it was** (D220). Reloading, going back to a task, or a link to it shows it with what was open beside it, in the same order.

## Reply suggestions

- **Actions from a translated catalogue**:
  - "Shorter" when the answer is over 220 words. That is a length, so it works in every language, with or without Intuition.
  - "As a table" and "Draft an email" when Intuition says they fit.
  - "Simpler" and "Translate" were dropped: the small reflex model can't tell whether a text is wordy or full of jargon, and the language to translate into is the user's call.
- **Follow-ups tied to the content:** the brain ends its reply with up to 3 follow-ups in a hidden block, and the UI turns them into buttons under the last answer. They cost a few output tokens and are automatically in the user's language.
- **"Ask a smarter brain"** sits with them when Auto chose the brain and a higher level is available.
- **Under each request,** Try again, which, once the user agrees, goes back to it: everything after it in the task is removed and it is answered again, and Continue in a new task, which answers it in a new task made of what led up to it. A double click on a request puts its words in a box in their place, and sent, once the user agrees, it is answered again in the new words, as Try again does (D188, D230, D312).
- **A task saved as a web page** (D305). *Save a copy*, in its ⋮ menu in the drawer, or ⌘S for the open task (D313), saves it as a web page, which opens in any browser and looks as the task did in Jean, its pages working, in the look and the language it was saved in.
- **The first screen** (D366) is the question with the box under it, the same for someone new as for someone with tasks: on jean.is in a browser's tab, the page under every new task says what Jean does and what it is (D397).
- **Installed, a place to send to** (D714). Jean, installed, is among the apps a phone's or a computer's Share offers, and opens PDF, Office, CSV, text and sound files from the system's Open with: what was shared lands in the box, words to send or not and files shared as dropped ones.
- **Ideas on the first screen** help non-technical users begin: first "Try a sample spreadsheet", so files in and files out are tried in one click, then "Compose a tune", "Make a quiz" and "Savings plan" (D366). Their requests are short and plain, so that the brain on this device understands them too. A click puts an idea's request in the box and never sends it.
- **The ideas become the user's** (D743). Once Ideas is found, four at most show: the project's own, then those for everywhere, then what is often asked in the project (a kind of request made three times or more, and its flows, which open where they run). Settings › Ideas has a list for everywhere and one per project: each idea's words and request, moved, removed or added; on the list of the project the user is in, what is often asked there, kept (it becomes theirs) or hidden. With none of these, an organisation's copy shows policy's `starters`, in the user's language, else Jean's four; under `only`, the organisation's alone, which no one changes ([enterprise.md](enterprise.md#policy-model-sketch)).
- **The Help center.** jean.is/help and /fr/aide: Show me in Jean opens the reader's own Jean at the right page of Settings and points at each button an article's steps name, changing nothing. A brain whose key was refused, or that couldn't be reached, says How to fix it beside the message.
- **Suggestions double as discovery.** A "Chart this" button is how the computer gets discovered.

## Settings and the drawer

**Settings** (D113) is a menu beside the section open, in three groups, each list a rounded group of rows: General, Brains, Appearance, Keyboard shortcuts; About you, then Skills, Routines, Connections, Web search, Computer and Extensions once found, then Capabilities; Approvals, Privacy once something of it is found, Your data, then Your devices once found. The middle group goes from the person outwards: what Jean knows of them and has learned from them, then what it reaches and runs, as the case of trophies finds them, so a section found later mostly joins below the ones already known.

- **General:** the language, reading aloud (a voice picked reads its language even where the natural voice could), notifications once found, and at its foot which version of Jean this is and when it was made, Report a problem, and Open a report, which makes a report someone sent, its file, link or page, a stand-in to restore in a new profile: the same setup, with filler words (D771).
- **Brains** says first who answers, one choice: Auto, Always the same, or Keep on this device. The pictures this device makes are a row and a page of their own (D331). A brain's page lists its Fast, Smart and Best versions, then any other found by name; a plan's lists every version its program offers, Fast, Smart and Best first, by its program's names ("Opus 5.5").
- **Appearance:** Light or dark and Motion are kept on the device and applied before the first paint; Contrast too, as the app starts. Contrast, Auto, Usual or More, turns the style sheets' rules for more contrast on or off whatever the device asks, the control on the page RGAA counts for 3.2 and 3.3. Design system, once documents, collections or a deck are found, is the look they wear; its first button proposes one from the person's logo, brand guide or a screenshot of their site, and Jean does too when asked for their brand's look in a task (D740). A proposal reads at AA by day and by night and shows in the page's previews, Accept or Reject over them; nothing wears it before.
- **Connections:** a connection's page says what Jean may do there, reading and searching apart from writing, sending and changing, each Do it, Ask me first or Never for that service alone, and what goes only to brains that never train on it.
- **Web search** has web search's own switch, who searches where in a whole sentence a line, then where to look and search services. What an organisation or a parent chose says so, locked, and what an organisation refuses isn't shown.
- **Extensions** says that each runs apart from the files and keys, with no internet, and does only what the user allows. One is read on its own page before it is added, In its maker's words apart from What Jean will let it do, its code at the end.
- **Capabilities** is the case of trophies; each opens `settings/capabilities/<id>`.
- **Approvals** holds the kinds of action under Do it, Ask me first and Never, which holds passwords and payments for good, then what is allowed without asking and the stricter rules. Web pages and apps (what a page or an app may do) is a page of its own.
- **Your data** draws where the person's things are first (D728): this device in the middle, the backup and the synced folder on one side, the other devices on the other, each with how it stands, a line moving while it is in step; while this device has no other, a dashed phone (a computer, on a phone) is the offer, where Your devices is found and adding starts. Then it says the one thing that matters most, with its fix: a part that needs the person (a synced folder that can't go on, with Allow access or Sync now; the devices' sealed copy wanting a look or a device two weeks unseen, with See your devices), a private window, nothing backed up yet, a browser that may clear it, a backup a week old with tasks done since, otherwise when the last was made; while this device has no other, Add a device sits under the first two, and while the person's devices keep their things in step, that is what it says. The capability called Sync in the code is shown as Synced folder. Delete old tasks (D718), on this device, deletes for good the tasks nothing changed in for one, three or twelve months, pinned ones kept, once confirmed and then each day. Certificates, on this device, holds its seal, who dates certificates and the public log. A child's profile has no Bring in.
- **Privacy** (D729) says who can open the person's things or see them. On this device: Lock and Profiles, always a row once profiles are found, whose page (`settings/profiles`) has no row of its own in the menu, which marks Privacy while it is open. Who else sees it: Your devices and People, each a way to its section, Shared links and Your organisation. Each row says how it stands; there is no verdict.
- **Your devices** (D726), once found, is a section of its own, also an icon at the end of the person's row, breathing while the devices sync and dotted while they want a look, which opens how they stand, or, while this device is alone, what adding one brings (D729): cards for this device and the person's others, each with the picture of its kind, when it was last seen, a device two weeks unseen as a state that waits (D728), the sealed copy's room as a meter and what each device keeps for itself; it adds one with a QR code or a link and six digits typed here, which go at the sixth, both devices naming the same three steps (Show the code, Match the digits, Done) and the new one asking Is this yours? over a card of the profile that came before it joins it, keeping all it had, which goes to the others, and taking theirs (D748), and removes one, erasing Jean there unless unticked and listing the keys it held, to replace (D700). Joining starts on the new device: the link opened, pasted in its box, or pasted on its page for joining (`settings/devices/join`), which its welcome offers until Your devices is found there, and Your devices, by Join another device beside Add a device, while this device is alone.

**The drawer** (after Manus): New task; Routines once found (Skills and Connections are only in Settings, D554); Creations once documents, tables, pictures or skills are found, or the project holds an app (D497, D553); the tasks under their heading, those pinned above them, with the creations pinned (D605); and the user at its foot, whose menu holds Settings and the language, then, on jean.is and in its desktop app, Homepage, which leads to the page under a new task (from the desktop app, to the site's in a new tab), and Help, in a new tab. The UI calls a conversation a task.

**The Creations page**, in place of a new task's welcome: a bar to find them by their words, every one of them in any order, and sort them, and a chip for each kind that holds some, with its count of those found, which Show's menu takes the place of on a narrow page, all three kept in the page's address and nowhere else, so that the drawer opens it as it first shows (D220); Create, the one way to make one there, its menu naming each kind with its few words, in three groups, and, one kind shown, naming that kind and making one at once: a new document or collection written only once the user writes in it or names it, the others putting a request in the box, its example selected for the user's own words (D542, D558); then one grid, those pinned first, each with its pin, the rest by when they changed, an earlier month's under its name, a card each showing what it holds, its name on two lines at most, and opening beside the task; found by words, they are one grid under no month's name, and a card marks them in its name and, unless its name has them all, in a passage of its words under it. Once three creations are linked, Sort offers Links, which shows how they link in place of the grid ([composition.md](composition.md#the-map), D764): what is used at the start, what uses it further along, each opening beside the task and saying how it stands, those the chips and the words leave out soft. With nothing made yet, the page says so around Create, once the project's are read, and so does a kind that holds none; a kind that holds none of those found, while others do, says that it alone is shown, beside All's count, which shows them; words that nothing has are said to match none, beside Clear, where nothing is made too. Pressed from the keyboard, All's count leaves it on the first found, and Clear in the search. Delete is undone for five seconds, a deck, a score or an app only taken off the page.

- **Unread:** an answer that comes while its task isn't on screen marks it unread. A task's name, pin and unread mark are `meta` records in the conversation (`title`, `pinned`, `unread`), the latest winning, and none moves a task among the others: its place is when something was last said or done in it. A pin and a name are kept when the user goes back to a request; a routine's runs are neither pinned nor renamed, as the next run takes the row and the routine's name.
- **Beside the conversation:** on a window at least 48rem wide the drawer stays open beside the conversation or is put away, as the user left it on that device (`app.sidebar`), and until the user opens it, it stays put away in every look, tasks or not (D369): the window is the conversation's, and the header's button or ⌘B brings the drawer in.

## Keyboard shortcuts

As in the Claude apps (D118), Ctrl outside Apple's systems: ⌘, Settings; ⌘⇧O a new task (ChatGPT's key), shown everywhere, since a browser tab keeps ⌘N for a new window, and ⌘N too where the page gets it (an installed Jean, Firefox); ⌘⇧D light or dark (D130); ⌘⇧E the next theme and ⌘⇧L the next language, its name shown in its own words, unless the organisation sets it; ⌘⇧P the next profile, ⌘⌥⇧P the one before; ⌥ added to either, ⌘⌥⇧E or ⌘⌥⇧L, the one before (D584), by the key's place, since ⌥ changes the letter on many keyboards, and never as AltGr, which is Ctrl+Alt outside Apple's systems and types letters; ⌘⇧S dictation, ⌘K search, ⌘⇧B the browser (D142) and ⌘⇧H talking hands-free, once each is found; ⌘J the terminal (D166) and ⌘B the drawer (D234), as in code editors (a dialog over the room closes, and the drawer shows); ⌘S a copy of the open task, as a web page, shown beside its action in the open task's ⋮ menu (D313); no key deletes a task, which its menu does after asking, and ⌘⇧U shares it once sharing is found, opening the dialog that asks how before anything leaves (D377). ⌥↓ opens the project's next task and ⌥↑ the one before, in the drawer's order, pinned first, the first again after the last, its name shown, as Slack goes through its channels, unless the keyboard is in words being written, where ⌥ moves through them on a Mac: the box counts once empty, as for ↑; on a Mac, ⌥↓ no longer scrolls the conversation a page. ⌃Tab and ⌃⇧Tab do the same, from words too, and are listed beside them, where Jean has a window of its own (an installed Jean, the desktop app), since a browser's tab keeps them for its tabs (Firefox's and Zen's whatever the page does): Control on every system, as tabs have it, since ⌘Tab is macOS's own. Escape stops the answer being written, as Esc interrupts Claude Code, once nothing else takes it, and before the browser's pane closes, so a stopped answer leaves the page it reached on screen (D315). In a collection's row opened as a sheet, ⌘ with the up or down arrow goes to the row before or the one after, the keyboard staying in the cell it is in.

- **How keys are read:** from `event.key`, or from where the key sits on another alphabet, never while an IME composes, and announced with `aria-keyshortcuts`. ⌘B is the page's, not Firefox's bookmarks, ⌘S not the browser's Save As, which would keep Jean's own page, and so are the ⌘⇧ keys a browser has a use for (⌘⇧D, ⌘⇧S, ⌘⇧H, ⌘⇧U) while its tab has the keyboard; nothing Jean lets the user type is bold.

## Voice

| Need | Default (private) | Option |
|---|---|---|
| Dictation (speech to text) | A model in the page: Whistle in English, German, French, Spanish, Italian and Dutch, Whisper base through Transformers.js in the other languages (D205) | Chrome's on-device recognition (`processLocally: true`) where available; cloud speech-to-text from the connected provider |
| Read-aloud (text to speech) | `speechSynthesis` with operating-system voices, using only voices where `localService` is true, in the answer's own language (D109), by the most natural voice there for it; when none speaks it, Jean says so (D114) | A natural voice on this device, Kyutai's Pocket TTS, in English, French, German, Spanish, Italian and Portuguese (D455); cloud text-to-speech |
| Talking hands-free | A chain: Silero voice detection → speech-to-text → brain (streamed) → speech, sentence by sentence, in read-aloud's voice (the natural voice where it is on); speaking over Jean interrupts it. Works with any brain. | Real-time speech models from the connected provider (OpenAI Realtime over WebRTC with the user's key, Gemini Live) |

Dictation and read-aloud are always there, for accessibility. Talking hands-free is discovered after three dictations (D93); once on, it starts from the box's button while the box is empty, and its state shows in the box (D123, D374).

The camera (D645) is found from a phone's photos or when the brain offers it, and needs a brain that can see. Opened, it starts live conversation: a picture of what the camera shows goes with each thing they say, never the video ([architecture.md](architecture.md#camera)).

Screen sharing (D699), on a computer, is found from a capture of the screen or when the brain offers it, and needs a brain that can see: a picture of the window, tab or screen shared goes with each message, never the video, and Jean never clicks or types there ([architecture.md](architecture.md#screen-sharing)).

## Languages

- **Coverage.** 54 locales. They cover right-to-left languages (Arabic, Hebrew, Persian, Urdu, Pashto), Chinese, Japanese and Korean, the major Indic and Southeast Asian languages (Punjabi, Gujarati and Burmese among them), African languages (Igbo, Oromo and Zulu among them), Breton and Corsican, French as Canada writes it (D496), Latin, and ten of the European Union's official languages Jean lacked (D563). Translations are machine-made, with no per-language review (D44).
- **Instant switching.** The language changes immediately, with no reload, including in past conversations (activity labels are rendered from structured data).
- **Conversations.** Jean replies in the language of the user's last message, and otherwise in the UI language.
- **Register** (D776). Under the language in Settings › General, Tone sets how answers speak to the person: Formal, Everyday, which is the default, or Casual, as each language marks them (*vous* or *tu*, *Sie* or *du*, Japanese's polite forms). A few languages have their own too, for the pleasure of it, in one scale with the others, each named in its language: in French, Vieux françois above Formal, the French of Rabelais and Montaigne, and Argotique below Casual, the slang of the cités, its verlan and its words from Arabic, Romani, African languages and English; in English, Shakespearean; in Spanish, Siglo de Oro, as Cervantes wrote; in Russian, Старый слогъ, Tolstoy's Russian in its spelling from before 1918; in Japanese, 武士言葉, a samurai's speech, above, and 関西弁, Osaka's dialect, below. It changes Jean's answers only: the interface keeps its own form of address, and a letter or a document Jean writes for someone else takes the register it needs.

## In an editor

People at home in a code editor can have Jean there, through `npx jean-cli acp` in any editor that speaks ACP, such as Zed (D241). It is the same Jean: the projects, memory, skills and conversations of the folder Sync keeps ([jean-cli](architecture.md#jean-cli)). `npx jean-cli gateway` runs the gateway for whoever serves Jean.

## Good to know

- **Data lives in one browser,** at the address Jean was opened from. Clearing the site's data clears Jean's too, so a backup or a synced folder matters.
- **Folders and syncing need Chrome or Edge.** Elsewhere Jean works on a copy of a folder, and the person saves what changed.
- **Browsers:** Chrome or Edge 108, Safari 16.4 or Firefox 114, or later. The brain on this device also needs WebGPU with `shader-f16`, on a computer rather than a phone or a tablet.

## Deliberately out of scope

- An always-on cloud computer, and working while the user is away
- Controlling the user's computer outside the browser
- A proprietary app catalogue (Jean uses MCP)
- Persona-heavy prompts, and assistants that work among themselves without the user
- Built-in browser models (`LanguageModel`), and native code beyond the window the desktop version opens and Sync's folder (D155, D169), for now
