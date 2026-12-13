// SPDX-License-Identifier: MIT
// Shared types for core/ and ui/, referenced from JSDoc as import('./types.js').Name.

// ─── Brains (model providers) ────────────────────────────────────────────────

export type ProviderId = 'device' | 'openrouter' | 'openai' | 'anthropic' | 'gemini' | 'vertex' | 'mistral' | 'meta' | 'huggingface' | 'vercel'
  | 'groq' | 'cerebras' | 'together' | 'fireworks' | 'xai' | 'ollama' | 'lmstudio' | 'claudecode' | 'copilot' | 'antigravity' | 'chatgpt' | 'custom'
/** Wire protocol spoken by the provider ('device': the on-device brain). */
export type WireApi = 'device' | 'openai' | 'anthropic'

/** A connected brain. Secrets (API keys) are never stored here; see ui/secrets.js. */
export interface BrainConfig {
  /** ULID */
  id: string
  provider: ProviderId
  api: WireApi
  /** e.g. https://openrouter.ai/api/v1, https://api.anthropic.com/v1, http://localhost:11434/v1 */
  baseURL: string
  model: string
  label?: string
  /** Extra non-secret headers */
  headers?: Record<string, string>
  /** The projects it is used in, by id; without them, every one (D194) */
  projects?: string[]
  /** Where it answers, ISO 3166, as the user or policy declares it: certificates name it (D274) */
  jurisdiction?: string
  /** A policy brain whose key is the organisation's sign-in (D385) */
  auth?: 'oidc'
  /**
   * False on a policy brain whose contract says its service never trains on what it is sent, or on a Gemini brain whose owner
   * says its key's project is billed, or used from the EEA, the UK or Switzerland, where Google's paid terms cover free use (D440)
   */
  trains?: boolean
  /** How much it thinks before answering, as the user or policy set it; without it, Auto decides (D414) */
  effort?: Effort
  /** AI included's (D784), Jean's inference gateway with a secret of its own: free, paid for by this person, or by whoever invited them */
  included?: 'free' | 'owner' | 'member'
}

/** How much a brain thinks before answering, as providers name it (D414). */
export type Effort = 'low' | 'medium' | 'high'

/** One of Auto's three steps as the user set it (D773): a brain in the cloud by its id and its version, how much it thinks. */
export type Step = { brain?: string, model?: string, effort?: Effort }

/** A kind of message the person named in their own words, which Auto gives the brain, version and thinking they chose once Intuition says a message is of it (D777). */
export type OwnKind = { id: string, about: string, brain: string, model: string, effort?: Effort }

// ─── Provider-neutral chat ───────────────────────────────────────────────────

export type ToolCall = { id: string, name: string, args: any }
/**
 * parameters = JSON Schema. native: an adapter whose provider runs this tool itself renders it
 * as the provider's own (the brain's own web search); others declare it as a function.
 */
export type ToolSpec = { name: string, description: string, parameters: object, native?: 'web_search' }
/** Outside content the brain can cite as [n]: a web page, an email, a document from a connection. picture: its own picture's address, which an answer may show (D35). */
export type Source = { title: string, url?: string, quote?: string, picture?: string }
/** A shared file's text, as the brain sees it; images: a picture, or a scan's pages, base64, for brains that can see. */
export type DocumentPart = { name: string, text: string, source?: number, images?: { mimeType: string, data: string }[] }
export type UserMessage = { role: 'user', content: string, documents?: DocumentPart[] }
/**
 * raw = provider-native content blocks, echoed verbatim to the model in rawModel only
 * (Anthropic thinking blocks must come back unchanged, or the cache breaks; so must Gemini's signature on a call, or it refuses).
 */
export type AssistantMessage = { role: 'assistant', content: string, toolCalls?: ToolCall[], raw?: any, rawModel?: string }
export type ToolMessage = { role: 'tool', toolCallId: string, name: string, content: string, isError?: boolean }
/** A mid-conversation note (D46); never the first message. */
export type SystemNote = { role: 'system', content: string }
export type ChatMessage = UserMessage | AssistantMessage | ToolMessage | SystemNote

// Events yielded by llm.streamChat().
/** pause: the provider paused its own tools' loop (Anthropic's pause_turn); sending the reply back resumes it. */
export type StopReason = 'end' | 'tool_use' | 'max_tokens' | 'refusal' | 'pause' | 'other'
/** inputTokens counts every input token, cached ones included. */
export type Usage = { inputTokens?: number, outputTokens?: number, cacheReadTokens?: number, cacheWriteTokens?: number }
export type StreamEvent =
  | { type: 'text', delta: string }
  | { type: 'thinking', delta: string }
  | { type: 'tool_call', call: ToolCall }
  /** a call being written: its tool's name and its arguments so far, as text */
  | { type: 'tool_writing', name: string, args: string }
  /** sources the text just written cites (the brain's own search) */
  | { type: 'cite', sources: Source[] }
  | { type: 'done', stopReason: StopReason, usage?: Usage, message: AssistantMessage }

/** pricing in USD per token when known; input and output: what it can read and make (OpenRouter), e.g. ['text', 'image']. */
export type ModelInfo = { id: string, name?: string, contextLength?: number, pricing?: { prompt?: number, completion?: number, cacheRead?: number }, input?: string[], output?: string[] }

// Requests made by llm.js and anthropic.js.
export type LLMErrorCode = 'auth' | 'credits' | 'rate_limit' | 'network' | 'cors_or_offline' | 'bad_request' | 'not_found' | 'server' | 'aborted' | 'bad_response' | 'refusal' | 'too_long'
export type Connection = { brain: BrainConfig, apiKey?: string, signal?: AbortSignal, fetch?: typeof globalThis.fetch }
export type Prompt = { system?: string, messages: ChatMessage[], tools?: ToolSpec[], maxTokens?: number, effort?: Effort }
export type WireRequest = { url: string, headers: Record<string, string>, body: Record<string, any> }

// ─── Storage ─────────────────────────────────────────────────────────────────

/**
 * Paths are relative POSIX paths without a leading slash, e.g. "projects/01J…-home/project.md".
 * Segments "", "." and ".." are rejected.
 */
export type DirEntry = { name: string, kind: 'file' | 'directory' }
export interface FS {
  /** null when missing */
  read: (path: string) => Promise<string | null>
  /** null when missing */
  readBytes: (path: string) => Promise<Uint8Array | null>
  /** whole-file replace, parents created */
  write: (path: string, text: string) => Promise<void>
  /** whole-file replace, parents created */
  writeBytes: (path: string, bytes: Uint8Array) => Promise<void>
  /** appends text as-is, parents created */
  append: (path: string, text: string) => Promise<void>
  /** [] when missing; "" lists the root */
  list: (dir: string) => Promise<DirEntry[]>
  /** file or directory (recursive); no-op when missing */
  remove: (path: string) => Promise<void>
  exists: (path: string) => Promise<boolean>
  /** a file's size and when it last changed, in ms; null when missing (a folder's, D141) */
  stat?: (path: string) => Promise<{ size: number, lastModified: number } | null>
  /** changes made by other tabs, and this one's too when `all`; returns unsubscribe */
  watch?: (cb: (path: string) => void, options?: { all?: boolean }) => () => void
  estimate?: () => Promise<{ usage?: number, quota?: number, persisted?: boolean }>
  /** stops what it runs (a folder's storage worker) */
  close?: () => void
}

// ─── Conversations (JSONL) and ACP events ────────────────────────────────────

/*
 * ACP content blocks (subset). A resource link points at a file in the project (uri relative
 * to the project folder); `_meta.pages` records which pages went into the brain's context, as ranges,
 * `_meta.source` the number the brain cites it by.
 */
export type TextBlock = { type: 'text', text: string }
/** title: what it is called where it opens, as MCP's own field, a creation's name; else its name without its extension (`fileTitle()`, core/files.js). */
export type ResourceLink = { type: 'resource_link', uri: string, name: string, title?: string, mimeType?: string, size?: number, _meta?: { pages?: [number, number][], of?: number, source?: number } }
export type ContentBlock = TextBlock | ResourceLink
export type ToolKind = 'read' | 'edit' | 'delete' | 'move' | 'search' | 'execute' | 'think' | 'fetch' | 'switch_mode' | 'other'
export type ToolStatus = 'pending' | 'in_progress' | 'completed' | 'failed'
export type ToolCallLocation = { path: string, line?: number }
/** diff: a file changed in the user's folder (D141), as it was (null: made) and as it is now */
/** image: a picture as it forms, in base64, shown while its call runs and never kept */
export type ImageBlock = { type: 'image', mimeType: string, data: string }
export type ToolCallContent = { type: 'content', content: TextBlock | ImageBlock } | { type: 'diff', path: string, oldText: string | null, newText: string }
export type PlanEntry = { content: string, priority: 'high' | 'medium' | 'low', status: 'pending' | 'in_progress' | 'completed' }

export interface ToolCallInfo {
  toolCallId: string
  title: string
  name?: string
  kind?: ToolKind
  status?: ToolStatus
  content?: ToolCallContent[]
  locations?: ToolCallLocation[]
  rawInput?: any
  rawOutput?: any
  /**
   * ACP extension data, e.g. { raw } on brain entries; sources: what it brought in, by the
   * number the brain cites (D71); picture: a picture or a film it made, as a project file (D251); file: a file it made (D119);
   * making: how a picture or a film it makes is coming, live only
   */
  _meta?: Record<string, any> & { sources?: (Source & { n: number })[], picture?: { uri: string, name: string, mimeType: string, size: number, version?: number }, file?: { uri: string, name: string, mimeType: string, size: number } }
}

/** ACP session/update payloads used by Jean (https://agentclientprotocol.com). */
export type AcpUpdate =
  /** steer: sent while the task worked, read before its next step (D365); theirs: someone else's, in a task they sent or shared */
  | { sessionUpdate: 'user_message_chunk', content: ContentBlock, _meta?: { steer?: boolean, theirs?: true } }
  | { sessionUpdate: 'agent_message_chunk', content: TextBlock }
  | { sessionUpdate: 'agent_thought_chunk', content: TextBlock }
  | ({ sessionUpdate: 'tool_call' } & ToolCallInfo)
  | ({ sessionUpdate: 'tool_call_update' } & Partial<ToolCallInfo> & { toolCallId: string })
  /** the task's plan (D364): confirmed by the user or their rule, it may carry the task past its steps */
  | { sessionUpdate: 'plan', entries: PlanEntry[], _meta?: { confirmed?: boolean } }
  | { sessionUpdate: '_system_note', text: string, data: SystemNoteData }
  | CompactionUpdate

/**
 * A summary of the conversation so far, ACP's (D359): `summary` the brain's, for the user to read; in `_meta`, what the
 * brain reads on from instead of what came before it, why it was summed up (near its window, or past it), by which brain,
 * and what the summary cost. Only a completed one is kept.
 */
export type CompactionUpdate = { sessionUpdate: 'compaction_update', compactionId: string, status: 'in_progress' | 'completed' | 'failed' | 'cancelled', summary?: TextBlock[],
  _meta?: { text: string, reason: 'window' | 'too_long', brain?: { provider: ProviderId, model: string }, usage?: Usage } }

/**
 * What a system note changed, for the UI label; `text` is what the brain reads (D46). `others`: what it holds is of a thing others work on
 * with the person, so it is from elsewhere (D673, ui/send.js).
 */
export type SystemNoteData = { others?: true } & (
  | { kind: 'language', language: string }
  | { kind: 'date', date: string }
  | { kind: 'tools', added: string[] }
  /** tools the user turned off, still declared, or on again (D304) */
  | { kind: 'switch', off?: string[], on?: string[] }
  /** version: the section's fingerprint now, '' when it is empty */
  | { kind: 'section', name: 'register' | 'project' | 'instructions' | 'memory' | 'skills' | 'connections' | 'documents' | 'tables' | 'designs' | 'folder' | 'page', version: string }
  /** the user came back: a routine's run set off by it only reads ("Since last time", D101) */
  | { kind: 'since', since: string }
  /** the user marked the answer to the request at `answer` as not right, its words the next message, and asked it kept in mind (D712) */
  | { kind: 'feedback', answer: string, keep?: boolean }
  /** a routine's request, sent by Jean on its schedule (D122): its file, its title, when it fell due, or that the user ran it */
  | { kind: 'routine', routine: string, title: string, due: string, asked?: boolean, file?: string }
  /** when requests like this one were made before, for a routine to fit the habit (D122) */
  | { kind: 'habit', at: string[] }
  /** what / and @ named in the user's next message, by the words in it (D199), and the skills among them, each used (D421) */
  | { kind: 'mentions', words: string[], skills: string[] }
  /** a mode of the box was on for the user's next message: Visual answers, by its skill's name */
  | { kind: 'mode', mode: string }
  /** the user's camera came on or went off, or watching ended while it was on (D645) */
  | { kind: 'camera', on: boolean }
  /** the user began or stopped sharing their screen, or watching it ended while it was shared (D699) */
  | { kind: 'screen', on: boolean }
  /** a look the camera or screen sharing took while Jean watched, which said something (D645, D699) */
  | { kind: 'look', cap: 'camera' | 'screen' }
  /** the user pointed at a passage of a file of the project with Ask Jean (D690) */
  | { kind: 'passage', uri: string }
  /** the user undid a change made in their folder, by its call (D141) */
  | { kind: 'undone', call: string, path: string }
  /** the user ran a command on the computer, in the terminal (D166) */
  | { kind: 'terminal', command: string, exit: number }
  /** the user changed a workbook's cells: in the preview, the file at `was` is the copy at `uri` now; in a folder or the workspace, where it is (D229) */
  | { kind: 'cells', was?: string, uri?: string }
  /** the document on show beside the conversation as it is now, with what the user selected in it (D485) */
  | { kind: 'document', uri: string }
  /** where the caret is in a document on show, under which heading and in which line, so that "here" is a place */
  | { kind: 'place', uri: string }
  /** the table on show beside the conversation, its columns and how many rows it has (D491) */
  | { kind: 'table', uri: string }
  /** the whiteboard on show beside the conversation, how many sections and notes it has, and the notes the user selected, by id (D747) */
  | { kind: 'whiteboard', uri: string }
  /** the design on show beside the conversation, its parts and the one the user points at (D572) */
  | { kind: 'design', uri: string }
  /** the deck on show beside the conversation as it is now, its slide on show and the words the user points at (D591) */
  | { kind: 'deck', uri: string }
  /** the game on show beside the conversation, its code as it is now (D648) */
  | { kind: 'game', uri: string }
  /** the site on show beside the conversation, its page on show as it is now (D720) */
  | { kind: 'site', uri: string }
  /** the prototype on show beside the conversation, its page on show and the part the user points at (D742) */
  | { kind: 'prototype', uri: string }
  /** what follows came from someone else's Jean, shared through the host named (D361) or sent by a person met, and where the user's own requests start again (end) */
  | { kind: 'shared', from?: string, person?: string, name?: string, thread?: { task: string, id: string }, id?: string, end?: true }
  /** Intuition read a danger in a child's message, told to their parent unless it is at home (D228) */
  | { kind: 'concern', concern: string })

/**
 * What a conversation's brain was told, frozen at its start (D46), then changed by notes.
 * tools: declared to the brain; deferred: known to exist, reached with find_tools (D47);
 * off: declared or deferred, but turned off by the user since (D304);
 * sections: a fingerprint of each context section the brain has (project, instructions, memory, skills)
 */
export type PromptState = { language: string, date: string, tools: string[], deferred?: string[], off?: string[], sections?: Record<string, string> }

/** One JSONL line after the header. Exactly one of update/meta is present. */
export interface Envelope {
  /** ISO timestamp */
  at: string
  /** 'user' | 'jean' | a device id */
  by: string
  /** agent records only: model call index within the turn */
  step?: number
  update?: AcpUpdate
  meta?: { title?: string, pinned?: boolean, unread?: boolean, prompt?: { system: string, state: PromptState }, [key: string]: any }
}

/** First JSONL line of a conversation file. */
export interface ConversationHeader {
  format: 1
  kind: 'conversation'
  /** ULID */
  id: string
  /** ISO timestamp */
  createdAt: string
  /** device id */
  by: string
}

/** routine: the routine's file, for one of its runs (D122); pinned: above the others in the list; unread: answered since the user last opened it */
export type ConversationSummary = { id: string, path: string, title: string, opening: string, createdAt: string, updatedAt: string, routine?: string, pinned?: true, unread?: true }

// ─── Rules ───────────────────────────────────────────────────────────────────

/** UI: "Do it" / "Ask me first" / "Never" */
export type RuleValue = 'allow' | 'ask' | 'never'

// ─── Settings ────────────────────────────────────────────────────────────────

/** settings.json (core/settings.js): what the person chose on this device. Only its secrets live elsewhere. */
export interface Settings {
  format: 1
  locale: string | null
  brains: BrainConfig[]
  activeBrain: string | null
  rules: Record<string, RuleValue>
  guards?: import('./rules.js').Guard[]
  voice: string | null
  /** the register answers address the person in, none for the everyday one; or a language's own: French's `old` and `street`, English's `shakespeare`, Spanish's `golden`, Russian's `prereform`, Japanese's `samurai` and `kansai` (D776) */
  register?: 'formal' | 'casual' | 'old' | 'street' | 'shakespeare' | 'golden' | 'prereform' | 'samurai' | 'kansai'
  /** what the user is called, set by them or once by Jean from a conversation; '' when they cleared it */
  name?: string
  /** capabilities discovered so far */
  unlocked: string[]
  /** turned off by the user since (D433) */
  off?: string[]
  /** Auto picks the brain for each message */
  auto: boolean
  /** false: keep messages on this device */
  cloud: boolean
  /** Auto as it was before keeping messages on this device set it */
  wasAuto?: boolean
  /** How Auto climbs its steps: less, balanced (none) or best (D773) */
  mix?: 'less' | 'balanced' | 'best'
  /** Auto's quick, everyday and demanding steps as the user set them, null where Auto chooses (D773) */
  steps?: (Step | null)[]
  /** Kinds of message the person named, the first Intuition finds a task's message of answering it for the rest of the task (D777) */
  kinds?: OwnKind[]
  /** true: Double-check asks a brain of another maker than the one that answered (D100) */
  crossCheck?: boolean
  /** The brain a task that starts with a skill answers with, by the skill's name, while Auto chooses (D773) */
  skillBrains?: Record<string, { brain: string, model?: string }>
  /** offer id → when the user answered it (ISO) */
  offers: Record<string, string>
  /** false: Jean neither notes nor reads what it noticed */
  memory?: boolean
  /** services connected through MCP (their keys and tokens are secrets) */
  connections?: ServiceConnection[]
  /** a connection's own rules, by its id */
  services?: Record<string, Record<string, RuleValue>>
  /** how many times the user dictated (live conversation is offered) */
  dictated?: number
  /** how many times the user asked an answer again: the second offers Feedback (D712) */
  retried?: number
  /** the groups of tasks offered as projects, by name, and when they were last looked for (D716) */
  grouped?: string[]
  groupedAt?: string
  /** how many days a task nothing changed in is kept, pinned ones aside, and when that was last looked at (D718) */
  forget?: number
  forgotAt?: string
  /** a month's limit on answers, in US dollars, past which one that costs money asks first (D711) */
  limit?: number
  /** how many answers cited their sources (Double-check is offered) */
  cited?: number
  /** how many links from answers the user opened (the browser is offered) */
  browsed?: number
  /** how many pictures the user shared from a touch screen (the camera is offered, D645) */
  photos?: number
  /** how many answers were read aloud in one of the natural voice's languages (from the third, it is offered, D455) */
  readAloud?: number
  /** false: answers are read aloud in the browser's own voices, never the natural one (D455) */
  naturalVoice?: boolean
  /** false: no notification when a task is done out of sight */
  notifications?: boolean
  /** how many requests took several calls (Flows is offered, D218) */
  stepped?: number
  /** a brain was told to answer now: Settings › Brains says how much each thinks (D414) */
  hurried?: boolean
  /** a backup was restored here (Sync is offered, D286) */
  restored?: boolean
  /** when the last backup was made here */
  backedUp?: string
  /** sites that open in a tab of their own, not in the browser (D140) */
  windowed?: string[]
  /** the user opened the terminal: the bar has a button for it (D166) */
  terminal?: boolean
  /** how wide the panes' side is beside the conversation, a share of the window, as the user set it (D144, D635) */
  dock?: { width?: number }
  /** what a web page in a pane may do, and which sites it may reach (D143, D291; ui/csp.js's PAGE_DEFAULTS) */
  pages?: { [right in import('../ui/csp.js').PageRight]?: boolean } & { sites?: string[] }
  /** the map service's styles, light and dark, when the user named another (D291) */
  mapStyles?: { light: string, dark: string }
  /** overrides of the default addresses */
  urls?: Partial<Record<keyof typeof import('./settings.js').DEFAULT_URLS, string>>
  /** what the Computer may reach, and where its packages come from (D162) */
  computer?: import('../caps/computer/net.js').ComputerSettings
  /** how Jean looks, and the user's own touches (D111) */
  look?: Look
  /** addresses of skills indexes, when the user changed the default list (D121) */
  sources?: string[]
  /** projects whose assistants meet without asking first (D224) */
  meet?: string[]
  /** films are made without asking first (D251) */
  films?: boolean
  /** which makes pictures on this device (D263) */
  pictures?: string
  /** certificates dated by witnesses, recorded in a public log, as the user chose (D276) */
  certificates?: { date?: boolean, log?: boolean }
  /** web search's sources on (D271) */
  searches?: string[]
  /** false: web search is off, from + in the box (D304) */
  search?: boolean
  /** each extension on this device: on or not, turned off for failing, where its files came from, the rights taken back (D552) */
  extensions?: import('../caps/extensions/extensions.js').Switches
  /** words the person added for masked requests to hide, never fewer (D681) */
  maskWords?: string[]
}

/**
 * A look by its id (Tilde when absent, D373), and what the user changed over it: colours as
 * `#rrggbb`, a text size as a share of the browser's, a typeface, and their own CSS.
 */
export type Look = { id?: string, accent?: string, background?: string, size?: number, font?: string, css?: string }

/**
 * A service connected (D21, D87): the further servers its one sign-in reaches (D344), the projects
 * it is kept to, whether it is reached through the gateway (D191), and who signed in.
 */
export type ServiceConnection = { id: string, name: string, url: string, servers?: string[], auth: 'none' | 'key' | 'oauth' | 'oidc', projects?: string[], gateway?: boolean, account?: string }
