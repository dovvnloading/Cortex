# Changelog

All notable changes to Cortex are recorded here, newest first, in the
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) layout. The number of
the pull request behind a change is given in parentheses.

The declared version is 2.0.0 (`backend/cortex_backend/__init__.py`). **It is
not published:** there is no download, so run Cortex from source. The newest
published release is v1.0.0, from the Qt-era application that the web rewrite
replaced. Nothing after v1.0.0 (2026-01-20) has been published, so both the
summary below and the dated entries under it are unreleased. When a release is
cut, `[Unreleased]` becomes `## [<version>] - <date>`.

## [Unreleased]

### Changed

- Refine the composer, thread library, and Settings without changing the warm
  neutral and copper visual identity. Thread titles have their own full-width
  reading area above dates and actions, with a full-row selection target.
  Settings categories and generation controls adapt to the space beside the
  library, and category descriptions and persistent save feedback clarify
  where changes apply. Local and cloud chat parameter panels share the same
  header, reset control, and scope hint.
- Replace the Cortex icon with a new mark: one strip, paper on one face and
  copper on the other, makes a single half-twist and lays its end over its own
  beginning -- a Möbius band that closes like an ouroboros, and whose loop
  reads as a speech bubble. `tools/cortex_mark.py` generates
  `assets/cortex.svg` from that geometry. At 36 px and below the SVG switches
  to bolder proportions so the mark stays legible in the title bar and
  taskbar, and `assets/cortex.ico` now has an exact frame for every size
  Windows asks for, from 16 to 256 px (#572).
- The Agent task benchmark reports elapsed minutes and provider-reported prompt
  and completion tokens per task; unavailable model usage is unknown, while
  deterministic `--check` explicitly reports zero. Read-and-answer now
  requires a citation to a file line or Markdown section containing the
  reported fact (#552).
- Fold the separate Project workspace page into Agent mode (#549), removing its
  page and navigation links. The **Saved recovery checkpoints** panel now lives
  in Agent mode even when Agent execution is disabled. It lists legacy,
  installation-owned checkpoints with Refresh and separately confirmed
  restore/discard; Agent-run undo is a separate, session-scoped action in run
  review. Old `/workspace` bookmarks redirect to `/agent`. Historical
  journals, authenticated recovery/workspace APIs and the read-only CLI
  remain available without data migration or automatic source writes.

### Fixed

- Keep composer controls stationary when focus reveals the keyboard hint,
  and show complete runtime recovery messages below the toolbar. Attachment
  controls have clearer disabled and keyboard-focus states; removing an
  attachment returns focus to the message field, whose accessible description
  now includes request and attachment errors. Desktop notifications no longer
  cover the Send control while confirming model or settings changes.
- Make the compact thread library a keyboard-contained drawer with a close
  control, Escape dismissal, and focus restoration. Nested dialogs retain
  their drafts across window resizing, and Escape closes a Move menu before
  dismissing the drawer. Thread actions no longer cover titles or dates;
  narrow delete confirmations retain an outer margin.
- Include unadded memory text in the Settings leave guard and persistent Save
  action. Save pending memory and settings through their existing independent
  writes, retain drafts on failure, and preserve newer input during a save.
  Switching Settings categories returns the scroll position to the heading,
  and the selected category keeps its underline in compact layouts.
- The release-signing script no longer deletes an existing `-WorkDirectory`:
  it accepts only a new or empty directory and by default uses a fresh one per
  run. It refuses a release that is not a draft before downloading anything,
  and checks again right before upload that the tag still names the same draft
  (#704, #705; #724).
- Stop always wins over a code job's approval. Pressing Stop while another
  window approves the job cancels it instead of reporting success and leaving
  the approval live, and Stop pressed before the approval prompt exists ends
  the job at once instead of showing a prompt for work already cancelled.
  A code, scratch or image worker that finishes starting up after Stop is
  never told to run (#579, #622, #593; #725).
- The README tour recorder no longer deletes an existing `csv-importer`
  folder under `-ProjectParent`: it refuses to start instead, and on exit it
  removes only the sample project it created (#706; #726).
- A pull request that moves code into `docs/` no longer skips the Quality
  checks: the document-only classifier now sees both sides of a rename (#714;
  #727).
- The release workflow builds only an existing tag that points at the
  verified commit: a dispatched name is resolved as a tag, never a branch of
  the same name, and the draft is created with `--verify-tag` only after
  checking the tag still names that commit (#715; #728).
- A re-run of a failed Quality shard can replace its own artifacts, so a
  retried shard whose tests pass no longer fails on its upload (#721; #729).
- Dependency refresh always starts from main, so a run dispatched from
  another branch cannot carry that branch into the lock-only pull request,
  and it updates its existing pull request instead of failing on a stale
  lease every month after the first (#703, #720; #730).
- Every job the previous process left unfinished is recovered at startup: a
  scratch or image job whose worker died within its 60-second lease is
  relaunched (or finished as cancelled) instead of staying stuck until a later
  restart, and the recovery scan is no longer capped at 200 jobs (#577, #623;
  #737).
- The Windows build's packaged smoke test, the release and Quality package
  smoke steps, and the README tour recorder quote the arguments they pass to
  `Start-Process`, so a path with a space (for example in `TEMP`) no longer
  splits into extra arguments and fails the run (#707, #708; #731).
- Git commands in the Agent's AppContainer sandbox start again: the launch
  environment now admits the ten Git isolation variables the sandbox sets,
  and still refuses every other name (#614; #732).
- The scratch and typed calculators no longer return wrong results as
  successes: decimal literals are read as written instead of through a
  float, results are rounded in the calculator's own 34-digit context, and
  `//` and `%` follow Python's floor semantics (#595, #616, #617; #733).
- A code, scratch or image worker that stalls partway through sending a
  message is stopped by its deadline or by Stop, instead of holding the
  supervising thread indefinitely (#624; #734).
- A scratch or image job is no longer marked failed by a second coordinator
  that lost the race for its lease while the first was still running it
  (#627; #735).
- A shutdown whose worker or heartbeat threads outlive the deadline is
  reported as incomplete and keeps its supervisor lease, so Cortex does not
  start a second coordinator beside a worker that is still running; stopping
  again retries (#618; #736).
- A zero-byte database file is no longer taken for a healthy SQLite database,
  so it cannot be kept as the chat or settings store and rotate the real
  backups out (#636; #738).
- A permanent-memory save that fails leaves the saved memories as they were
  instead of keeping the rejected change in memory (#637; #738).
- Rotating the chat backup no longer loses the older generation when the file
  system cannot make hard links and the new snapshot is refused (#647; #738).
- A conversation keeps the order its turns were written in when the system
  clock steps back; a regenerated reply keeps its place (#648; #738).
- Quarantining or archiving a legacy chat file never overwrites one preserved
  earlier (#649; #738).
- A deeply nested, corrupt memory or legacy chat file is treated as unreadable:
  the memory backup is used, and the legacy file is quarantined while the rest
  migrate, instead of startup failing (#650, #651; #738).
- A Windows registry error partway through reading the legacy settings fails
  the one-time migration so it is retried, instead of committing a partial
  import (#652; #738).
- A rejected stale settings save no longer rotates away the recovery backups
  (#653; #738).
- An extended-length local data folder (`\\?\C:\...`) is accepted instead of
  being refused as a network path (#654; #738).
- A second launch of Cortex no longer deletes the instance record and handoff
  secret the next launcher has just published: the files are removed while
  the lock is still held (#662; #739).
- A launch that finds Cortex still starting up waits up to 10 seconds for
  it and hands off, instead of failing with an error dialog (#663; #739).
- The source build's install cache can no longer vouch for a half-copied
  `node_modules`, keeps the relative links npm puts in `node_modules/.bin`,
  and always installs the build tools even under `NODE_ENV=production` or an
  npm `omit` setting. Existing caches are rebuilt once (#664, #665, #670;
  #739).
- A changed image or other non-code file under `frontend/src` now triggers a
  rebuild of the bundle (#667; #739).
- Raw exception text no longer reaches the console through uvicorn's own log
  handlers: every one of them redacts (#668; #739).
- A build killed between its two renames no longer leaves the source launch
  without a bundle: the newest complete backup is restored first (#669;
  #739).
- A brief store error while recording how a job ended no longer leaves the
  job running with no worker: the write is retried, and a job still
  unfinished is picked up by startup recovery (#625; #741).
- A code result close to the 64 KiB limit is measured the same way by the
  worker and the app, so a valid result is no longer refused, and a result
  whose dictionary keys were shortened says it was truncated (#594, #599;
  #741).
- Stop during attachment staging ends the job as cancelled instead of as a
  storage failure, and a later output that fails to save, or an image job
  whose completion cannot be recorded, no longer leaves earlier outputs
  published (#596, #597, #598; #741).
- Artifact retention keeps moving past an expired artifact whose path cannot
  be checked, and two overlapping passes no longer orphan a quarantined file
  (#619, #620; #741).
- Run workspaces of finished jobs that a crash left behind are removed at
  startup; links and junctions are never followed (#621; #741).
- Retrying an image request after its input expired returns the original job
  instead of a 404 (#578; #741).
- A folder name with an emoji or another character outside the Basic
  Multilingual Plane no longer makes every AppContainer launch fail (#615;
  #741).
- An Ollama pull whose tag is missing afterwards fails with an explanation
  instead of being recorded as a success, and Stop ends a model check or a
  pull's final verification while Ollama's inventory read is stalled (#628,
  #629; #743).
- Stop ends a GGUF generation or token count still waiting for llama-server's
  response headers, and a GGUF or runtime download stalled before its headers
  or trickling bytes, instead of waiting for the read timeout (#630, #642,
  #658; #743).
- GGUF models are named the same way in the model list, the loader and
  runtime status: a model behind a link out of the models folder is no longer
  listed, and two models with the same file name in different subfolders are
  told apart (#631, #632; #743).
- Runtime status no longer reports a llama-server that has exited as ready
  (#641; #743).
- A remembered GPU failure applies only to the launch options that failed, so
  changing them lets Auto try the GPU again (#640; #743).
- A GGUF file replaced on disk is loaded again instead of being served from
  the old weights (#639; #743).
- Cortex never starts a second llama-server while an earlier one will not
  exit (#638; #743).
- A Stop that arrives as a GGUF download is published no longer reports the
  download cancelled while it stays installed; a split set counts as complete
  only when every part is a real GGUF file; and a split name that cannot be
  fetched is refused before anything is transferred (#643, #644, #645; #743).
- The runtime installer keeps its free-space reserve while unpacking, and
  staging left behind by an interrupted model or runtime download is
  reclaimed (#659, #660, #661; #743).
- Stop ends an Ollama turn while the "is the model loaded" check is stalled,
  and a streamed Ollama answer finishes at its final frame instead of waiting
  for the connection to close (#602, #613; #743).
- A translation that ran into its length or context limit no longer
  replaces the complete answer with its first part (#585; #744).
- A deeply nested, malformed memory proposal is ignored instead of failing
  the turn (#586; #744).
- A regeneration answers the saved user turn and its saved attachments, so
  the reply always matches the question in the transcript (#587; #744).
- Attached documents stay within the context budget, and several documents
  share all the room the window has instead of one document's allowance
  (#588, #601; #744).
- Chat history is sized for the turns it is sent as, so a long run of short
  exchanges no longer overruns the context window (#600; #744).
- A chat's finished code runs are chosen before the observation limit is
  applied, so other chats' newer jobs no longer push them out (#666; #744).
- A turn that asks for an explanation first is admitted for code execution
  only for the action it separately asks for (#626; #744).
- Attachments keep dotfile names such as `.gitignore` and `.env`, a text
  file starting with "BM" is no longer refused as a broken bitmap, and a
  truncated image is refused at upload instead of failing the generation
  (#633, #634, #635; #745).
- A chat attachment whose success could not be recorded no longer stays
  published and holding storage (#646; #745).
- Gemini and Bedrock streams end at their final event instead of waiting for
  the connection to close, and Stop ends a cloud generation while Vertex or
  Bedrock credentials are still loading (#655, #656, #657; #745).
- An inline code example the model wrapped across lines is shown as code
  instead of breaking the rest of the paragraph (#603; #748).
- A closing tag inside a JSON string stays part of a model command instead of
  cutting it short (#612; #748).
- The model is told that earlier history was left out even when none of it
  fits the window (#611; #748).
- A stopped answer that was saved is reported in the job's status too, not
  only in its events (#604; #748).
- The API contract describes the artifact download as binary (#709; #748).
- An Agent work copy's Git history gets its baseline before the model can
  edit, so the first diff no longer counts the model's own edits as the
  starting point (#582; #746).
- The Agent's grep searches a folder whose name looks like a file name, such
  as `src.py` (#581; #746).
- Ignored files are left out before a work copy's size is checked, so a small
  project with large ignored build output can be copied (#608; #746).
- A later Agent run's changes can be accepted while an earlier run's undo
  point remains (#580; #746).
- Work copies left behind by an earlier run of Cortex are removed when the
  Agent starts (#607; #746).
- The Agent never stages a change the work copy cannot review or apply: a
  file over the review limit is refused when written, and an oversized diff
  is shown as such instead of being accepted blind (#583; #746).
- Retry after a failed or stopped regeneration regenerates the same answer
  instead of sending the question again as a new turn (#671; #747).
- A send accepted after the user opened another chat no longer leaves that
  chat stuck on "Loading conversation..." (#672; #747).
- Output that arrives after Stop no longer turns Stopping back into
  Generating (#673; #747).
- A successfully translated regeneration no longer keeps the earlier "could
  not translate" note (#674; #747).
- A regeneration sends the revision it was asked from, so a stale window
  cannot replace a newer answer silently (#685; #747).
- Drafts, staged attachments and a pending send are shared by every mount of
  the chat page: a send or upload that finishes after a Settings round trip
  no longer erases newer text, brings back a removed file, or leaves the
  composer blocked (#686, #687, #697; #747).
- A pending send keeps its replay key when the replay is refused with a 401,
  and recovering a lost first message keeps the real chat's own draft, files
  and settings (#691, #692; #747).
- A generation stream ends at its final event, so a connection left open
  afterwards no longer keeps the composer busy (#693; #747).
- A dismissed or saved memory suggestion stays gone when the same answer
  repeats it (#694; #747).
- Request ids made without `crypto.randomUUID` now match the API's format
  (#696; #747).
- A transcript reload already in flight no longer undoes a rename, move or
  delete made in the sidebar meanwhile (#698; #747).
- A code-execution refusal is announced even when only the status fallback
  delivered it (#699; #747).
- A long final Agent answer is shortened without dropping its check results
  (#610; #749).
- Agent plan steps carry the plan's items and statuses (#584; #749).
- An Agent run runs only the project check that was approved (#589; #749).
- Every output chunk a sandboxed command wrote is kept (#609; #749).
- An Agent run's time budget and Stop interrupt a model request, or a model
  check, already in flight (#605, #606; #749).
- A replayed Agent run stream always ends with the run's final status (#592;
  #749).
- Stop and the timeout end a workspace check's whole process tree, and a
  check never starts for a workspace that was revoked (#590, #591; #749).
- Agent checkpoints of a session that has ended can be restored or discarded
  from Saved recovery checkpoints, so they no longer fill the journal (#575;
  #749).
- A storage tier that refuses a newer draft drops its older copy, so stale
  text is never restored (#688; #750).
- Generation options of deleted chats are pruned in memory as well as in
  storage, so they cannot push out a chat that still exists (#689; #750).
- A refreshed chat moves out of its folder when the server says it is
  ungrouped (#690; #750).
- After a group create whose outcome is unknown, New group starts from its
  name and offers an explicit Abandon (#695; #750).
- Footnote and "#section" links in answers move within the answer instead
  of opening the app's start page in a new window (#700; #750).
- Memories are read-only while a save is out, and a save overtaken by
  another window reloads the saved list and keeps the unsaved edits (#701,
  #702; #750).
- A toast stays paused while it is hovered or focused, so a deletion's Undo
  cannot expire under the pointer or keyboard (#710; #750).
- Existing groups stay listed when one is created before the group list
  arrives (#711; #750).
- An older task list no longer undoes a confirmed approval (#722; #750).
- Each crash screen copies its own details (#723; #750).
- Stop ends an Agent run that is waiting to resume after an approval was
  recorded, and frees the Agent slot (#576; #751).
- A web fetch approval shows the exact URL and that the request uses the
  internet; one without a URL is not offered for approval (#675; #751).
- The Agent page replays events a dropped stream missed, so a pending
  approval or the final answer is not lost, and notices an approval that
  expired while the run was parked (#676, #677; #751).
- Undoing a fully accepted Agent run re-reads its staged changes instead of
  hiding the work copy (#678; #751).
- Agent cloud consent applies only to the model it was given for, so a
  catalog change that picks another provider asks again (#679; #751).
- Discarding a work copy from Agent run history keeps the run and its undo,
  and the action is named "Discard work copy" (#680; #751).
- The Agent changes review enforces the 32-file accept limit before
  confirmation (#681; #751).
- A run waiting for Resume after its approval keeps its Resume action when it
  is reopened (#682; #751).
- A late discard in Agent run history clears only the run it was for (#683;
  #751).
- The Agent starts in exactly the project folder the user approved, without
  trimming it (#684; #751).
- The Agent timeline shows the plan a plan step carries (#584; #751).
- A model download or pull is followed through a temporary 503 and keeps its
  Cancel control (#712; #752).
- A model admission keeps its request id after a 401, so the running job is
  recovered once signed in again (#713; #752).
- A GGUF runtime that failed to start no longer blocks every GGUF model: the
  next send lets the backend try again (#716; #752).
- A GGUF runtime that is still loaded is watched after another model is
  chosen, so System settings show when it unloads (#717; #752).
- A refused cancel restores only its own job's progress (#718; #752).
- Embedding-only Ollama models are no longer offered for chat (#719; #752).

### Security

- Agent AppContainer commands now kill the entire contained process tree when stdout exceeds 64 MiB, rather than silently dropping excess output. Added adversarial tests for prompt-injected repository content, work-copy path escapes, and Windows sandbox isolation.
- Upgrade Pillow to 13.0 and require certifi 2026.10.19 or later to remove
  vulnerable image decoders and a compromised certificate authority trust root.
  Both hash-pinned Python locks are refreshed for these packages. Pillow 13
  requires Python 3.11+, which is now the minimum supported Python version.

### Documentation

- Rebuild the README around five sharp tour GIFs of the redesigned workspace:
  chat, the command palette, models and parameters, approval-gated code and
  Agent mode. They replace the single demo GIF. `tools/screenshots/tour.ps1`
  records them from the real frontend against a demo workspace in which only
  the model replies are scripted; Agent mode's work copy, approvals and the
  restricted interpreter are Cortex's own.
- Refresh the README with an animated workspace tour and a Windows quick start.
  Move model setup, Agent permissions and recovery instructions into the
  [user guide](docs/user-guide.md).
- Clarify that Agent mode has no general disk quota: Job Object process,
  memory and CPU-time limits and work-copy acceptance size checks do not
  prevent a sandboxed command from filling available disk space (#554).
- Document live Agent tools, approval modes, sandbox limits, background cleanup,
  project checks and model profiles (#536; documentation #544).
- Document staged changes review, confirmed accept/discard, undo limitations,
  durable recovery and run history (#535; documentation #544).

### Added (unreleased coding workspace)

- Connect authenticated Agent changes review, explicit accept/discard and
  journal-backed undo, and selectable run history with event replay (#535).
  Restoring original source and accepting selected changes require confirmation.
- Wire bounded file tools, planning, one-shot approved web fetch, and validated
  model profiles into live Agent runs (#536).

- Agent mode adds an opt-in desktop route (off by default in Settings) for
  consented runs in separate project work copies. The page asks separately
  before sending project context to a cloud provider, follows resumable
  activity events, requests one-time human approval for gated actions, and
  offers Stop. No source changes are automatically applied.


- Durable, installation-owned checkpoints for the former Project workspace
  were saved in a private SQLite journal **before** approved patches were
  applied. After a crash or restart, Agent mode's recovery panel can list,
  manually restore or explicitly discard those legacy copies. Recovery
  verifies project identity and current source hashes before writing, never
  runs by itself, and rejects external modifications or corrupt backups.

- The former Project workspace page allowed a consented in-session source
  refresh to inspect failed tests and propose another patch without losing
  earlier edits' temporary undo. Each patch and check required separate
  approval; refresh rejected unexpected external changes to approved files.

- The former Project workspace desktop page (retired in #549) offered a native
  folder picker, bounded read-only repository snapshots, local Ollama research,
  and hash-checked in-memory patch previews.
- That page also required separate approval for applying reviewed source diffs
  and running fixed project checks (pytest, npm test, npm build), with ephemeral
  undo and bounded output. Those commands were **not** an OS sandbox: they ran
  as the current user. The page was experimental and never published.


Everything merged since 2026-09-04 (pull requests #212 to #291), which this
file had no summary of. Test-only pull requests (#228, #269, #273) and a README
edit that was later undone (#278) are left out. Some changes are also told at
length in the dated entries under [Earlier entries](#earlier-entries), which
are named where they apply.

### Added

- Answers stream into the transcript as the model writes them, reasoning
  included, instead of appearing all at once after generation (#268; see "Real
  Token Streaming" below).
- A redesigned model picker and generation-parameter controls (#271).
- Models kept in subfolders of the GGUF folder are found, and a model's id
  carries its path (#270; see "GGUF Model Discovery" below).

### Changed

- The declared version is 2.0.0, marking the rewrite as a different
  application from the Qt-era v1.0.0. It is not published (#277).
- The release workflow builds the tag it was asked to build, and only its
  upload step can write to the repository (#277).
- Startup is faster: Cortex builds one TLS context and shares it between its
  three HTTP clients instead of parsing the certificate bundle three times
  (#284).
- The README describes the app as it ships: both runtimes, screenshots of the
  current build, and what code execution can reach today (#276).
- Internal restructuring with no change in behaviour: the chat store is named
  for what it is (#212), the composition root is `app_factory` (#214), each
  local worker attempt has its own module (#221), execution capability gates
  are typed (#223), the services call the generation engine instead of
  interrogating it (#226), and the llama.cpp chat stream is stopped by closing
  it rather than through a queue (#227).
- For contributors: a Python type checker (`mypy`) is part of the checks and
  the package's `py.typed` marker now holds (#225); tests are named for what
  they cover (#220), a browser spec runs against the real API (#213, #216),
  tests that never touch a DOM no longer build one (#229), every wait in the
  suite is bounded (#282), and the GitHub Actions are pinned to commits, the
  workflows are linted and audited, and pull requests get a dependency review
  (#283). Tests share fixtures, a frozen repository clock and a check that no
  worker thread outlives the run (#285), and the repository documents were
  brought back in step with the repository (#288).

### Fixed

Chat and streaming

- Stop keeps the part of the answer already on screen instead of erasing it
  (#279; see "Stop Keeps the Answer" below).
- Stop is honoured during translation (#252), and a turn that was already
  cancelled no longer waits for the model (#242).
- A failed translation no longer breaks the live answer stream (#274; see
  "Translation Failures" below).
- Nine defects in cancellation, consent, time and startup (#266; see
  "Correctness Pass" below).
- A prompt such as "start the process of writing" is no longer treated as a
  request for code (#281).
- The transcript settles when the reload after a generation fails (#235), and a
  turn's status callback is detached when the turn ends (#264).
- An image is refused for a GGUF model that cannot see it, instead of being
  dropped (#234).
- A document in an unknown text encoding is refused rather than guessed at
  (#250), and the image capability probe no longer breaks GIF attachments
  (#248).
- An ordinary chat message can no longer freeze the backend (#247).
- Replies are parsed more carefully: an unfinished memory or code block no
  longer leaks into the answer, an identical memory block counts once, quoted
  examples are left alone, a leading `<think>` block is shown as reasoning, and
  command tags hidden in attachments, memories or tool output are neutralised
  (#291).
- An offline runtime and a timed-out model get their own messages instead of
  the generic failure, and the system message keeps the same beginning from
  turn to turn so the model's cache is reused (#291).

Interface

- Retry is offered only for failures that resending the prompt can fix (#263),
  and the composer clears when a retry succeeds (#265).
- A local generation keeps streaming while the machine is offline (#258).
- A cleared number field is no longer read as zero (#262).
- Unsaved memory edits survive when a memory is added (#261).
- Attachments that uploaded are kept when another one in the same batch fails
  (#260).
- Three state bugs that threw away visible work: a stale 401 no longer signs
  the user out of a working session, a failed chat move no longer undoes a
  later one that succeeded, and memories the server normalized away no longer
  stay on screen (#241).
- An expired session is renewed in place instead of reloading the workspace,
  a generation keeps running when its stream meets an expired session, and a
  failing memory store no longer blocks the whole workspace (#290).

Code execution

- A cancelled job no longer reports success (#239), cancelling twice stays
  idempotent (#267), and a cancelled code task can no longer run to completion
  (#266).
- Two lifecycle races that cost work: a duplicate submission no longer kills
  the job it duplicated, and reopening Cortex soon after a crash no longer
  leaves code execution disabled for the whole session (#233).
- A damaged execution store is rebuilt instead of refusing to start (#240).
- The execution event stream is never closed before its terminal event (#231),
  and events are no longer evicted from under a reader that is still attached
  (#238).
- The network address pin now takes effect (#255), the quarantine root the
  next artifact needs is kept (#246), and an attachment job fails cleanly when
  the disk does (#259).
- The user is told when a code result lost data (#256), a clamped code
  duration stays an integer (#224), and shipped code raises real errors where
  it relied on `assert` (#222).
- Engine hooks that receive host observations now declare them (#245).
- "Allow once" no longer survives a restart, a locked execution store is no
  longer discarded as if it were corrupt, a store written by a newer version is
  set aside instead of stopping startup, and one bad cleanup record no longer
  turns off all retention (#287).

API and storage

- Untrusted input gets a real status code instead of a 500 or a broken stream:
  a malformed `Host` header, an oversized image resize, a `Last-Event-ID`
  beyond SQLite's range, and ordinary states on the memory routes (#236).
- Backup rotation and artifact retention no longer leave files behind on every
  startup and every artifact (#237).
- Recovery discards the crashed database's write-ahead log instead of
  replaying it onto the restored backup (#230).
- A corrupt memory file can be repaired from the app (#253).
- The API accepts an IPv6 loopback host under Starlette 1.7's host parser
  (#272).
- Database backups use SQLite's own backup interface, a failed backup no longer
  stops Cortex from starting, the chat backup is taken before a schema upgrade,
  and recovery keeps the crashed database's write-ahead log next to the
  quarantined file instead of deleting it, which replaces the behaviour
  described under #230 (#286).

Local models and the llama.cpp runtime

- One corrupt GGUF file no longer hides every other model (#275; see "Corrupt
  Model Files" below).
- Companion files are no longer offered as models, and the model list appears
  promptly (#270).
- A GPU backend that cannot be fetched no longer blocks the CPU one (#232).
- A startup timeout is reported instead of "starting" forever (#243).
- A GGUF download cut short inside its tensor data is rejected (#244).
- A one-second network hiccup no longer aborts the runtime download (#254).
- The crash-loop warning no longer turns into its own opposite (#257).
- The context window reported by Ollama is the one that is read (#249).
- The llama.cpp child no longer inherits `LLAMA_ARG_*` overrides, runs a
  single slot, and has its web page switched off, and the context size the
  server actually loaded is read back (#289).

Launcher

- A second Ctrl+C force-quits (#251).

### Removed

- The signed native worker that was never built (#215), the broker transport
  the coordinator never used (#217), the fake execution preview that shipped in
  the production app (#218), the `cryptography` dependency nothing imported
  (#219), and the consumed `findings.json` working file (#280).

## Earlier entries

Long-form entries from before this layout, newest first. Their `Version` lines
are pass names, not release numbers, unless a number is given. Entries dated
after v1.0.0 (2026-01-20) have not been part of a published release; the 0.95.x
entries describe Qt-era releases.

### **Stop Keeps the Answer**

**Date:** 2026-09-25
**Version:** Bug-fix pass

* Pressing Stop keeps the part of the answer you already watched appear.
  Since answers started streaming, Stop visibly erased text that was on
  screen: the turn was thrown away and the chat reloaded without it. The
  kept answer is saved with the chat, survives a restart, and is marked
  "Stopped" where the token count would be.
* Only text that actually reached the screen is kept, so the answer never
  ends with words you did not see.
* Stopping during translation keeps the untranslated answer instead of
  discarding a finished one.
* Stopping a regenerated answer leaves the original in place, as before.
* A stop that kept an answer no longer shows an error banner. When nothing
  had been written yet, the banner and its Retry remain, since Retry is then
  the way to ask again.

---

### **Cortex 2.0.0**

**Date:** 2026-09-25
**Version:** 2.0.0

* The declared version is 2.0.0, marking the rewrite as a different
  application from the Qt-era v1.0.0 so it sorts above it. There is no
  published download of 2.0.0; run Cortex from source.
* The release workflow now builds the tag it was asked to build (a manual run
  used to build whatever `main` held), and only its upload step can write to
  the repository.

---

### **README Accuracy**

**Date:** 2026-09-25
**Version:** Documentation pass

* The README's pictures of the code feature now show code Cortex can actually
  run. They showed a program that imported a module and read a file off the
  disk, both of which Cortex refuses. The demo is now a loan calculation, and
  a test holds every staged demo task to the real validator and its real
  output.
* All eight README screenshots are retaken from the current build, including
  the redesigned model picker and generation settings.
* The README states plainly what the code feature can reach today: a scratch
  folder that is emptied for each run, no other programs, and a few public web
  requests. It no longer describes an image-transform feature that has no
  way to be started from the app, or a setup screen the app does not show.
* Security reports now have somewhere to go: GitHub's private vulnerability
  reporting, which `SECURITY.md` pointed to, is switched on.

---

### **Corrupt Model Files**

**Date:** 2026-09-25
**Version:** Bug-fix pass

* One damaged `.gguf` file no longer hides all your other GGUF models. The
  fast model-file reader added on 2026-09-22 could crash on a file claiming
  an impossibly long entry. That error escaped the folder scan, and the model
  list quietly dropped every GGUF model, so your selected model showed as
  unavailable. A damaged file is now listed without its details, and every
  other model is listed normally.
* If the GGUF scan fails anyway, Cortex now logs that it did, instead of
  showing an empty list without explanation.

---

### **Translation Failures**

**Date:** 2026-09-25
**Version:** Bug-fix pass

* A failed translation no longer breaks the answer while it streams in. Since
  the 2026-09-12 pass, a failed translation keeps the original answer, but
  the event announcing it was not one the app's own event list allowed, so
  the live stream broke at that point, and again on every reconnect. The
  answer only appeared once the app fell back to checking the job's status.
  A test now checks that every event the server can send is on that list.
* The answer now says when it was left untranslated: "Couldn't translate this
  answer; showing the original." The note lasts until Cortex is closed,
  because the failure is not yet saved with the message.

---

### **GGUF Model Discovery**

**Date:** 2026-09-22
**Version:** Model-scan pass

* Models kept in subfolders are found. The scan looked in exactly one folder,
  which is not how any tool stores models -- each download lands in its own
  folder per repository -- so pointing Cortex at a models root showed only
  files loose at the top level, and pointing it at one model's folder showed
  that model alone. It now walks a bounded few levels, and a model's id
  carries its path.
* Companion files are no longer offered as models. A multimodal projector and
  the later slices of a split model cannot be loaded on their own; selecting
  one used to fail much later as an unexplained restart loop.
* The model list appears promptly. Reading the four details shown for each
  model used to parse the entire file including its tokenizer vocabulary,
  around eleven seconds per model; it now reads just the header block, so a
  folder of models lists in well under a second.

---

### **Real Token Streaming**

**Date:** 2026-09-12
**Version:** Streaming pass

* Responses now stream as the model writes them. Both local runtimes already
  produced a token stream; Cortex joined it, returned the finished answer, and
  only then replayed it to the interface in fixed slices, so a local model at a
  few tokens a second meant a spinner for the whole generation and then the
  answer all at once.
* Reasoning streams into the reasoning pane on the same path, so a thinking
  model shows progress instead of silence.
* Control blocks a reply may contain -- a memory proposal, a code-execution
  request, a legacy tag, or an inline reasoning trace -- are withheld from the
  live view, because the finished answer does not contain them. They no longer
  appear mid-answer and then vanish.
* Title and translation calls are unchanged: they produce nothing to watch and
  still run as a single request.

---

### **Correctness Pass: Cancellation, Consent, Time, and Startup**

**Date:** 2026-09-12
**Version:** Bug-fix pass

* A cancelled code task can no longer run to completion. Only the terminal
  writes were guarded, so a worker that read the job just before Stop
  committed overwrote the cancellation and the program finished and reported
  success. Cancellation is now one-way in the execution store, which also
  makes the suite's one intermittent failure deterministic.
* The brokered network capability refuses every non-global address. Python
  3.13 reclassified 100.64.0.0/10 -- Tailscale's range, and common
  carrier-grade NAT -- as neither private nor reserved, so it had silently
  become reachable from an approved program.
* Source too deeply nested for the parser is reported as invalid rather than
  escaping as an unhandled error, which had produced a 500 from the execution
  route and could interrupt a streaming turn.
* A failed translation keeps the answer. The turn is persisted only after
  translation, so a failure there discarded a generation the user had already
  waited for; the untranslated answer is now returned with the reason beside
  it.
* Ordinary writing turns no longer receive the code-execution contract. The
  admission gate matched prose such as "write a blog post about data science
  trends", which cost tokens and switched sampling to the coding profile, and
  its own explanation guard could never run.
* Message timestamps record their UTC offset, so times no longer display
  shifted by the viewer's time zone and no longer jump when a chat reloads.
  Existing conversations are read back correctly without a migration, and
  forking a chat keeps each message's original time.
* GGUF downloads are no longer capped at 8 GiB, which had refused most current
  mid-size models; free space remains the real limit.
* Startup readiness probes ignore the system and environment proxy settings.
  A configured proxy cannot reach Cortex's own loopback socket, so Cortex
  failed to start on proxied machines with no explanation.
* The launcher handoff secret survives a reload, so an expired session can
  still be re-exchanged instead of stranding the workspace on a retry that
  could never succeed.

---

### **Reliability, Performance, and Structure Pass**

**Date:** 2026-09-04
**Version:** Quality pass

* The settings database now runs in WAL mode. It had `synchronous = NORMAL`
  under a rollback journal, the one pairing SQLite does not make crash-safe.
  Backups checkpoint the write-ahead log before copying, and recovery drops
  sidecars belonging to the database it replaced.
* `range(0)` is accepted by the code-execution validator instead of being
  rejected as unbounded, and the durable store and the resource governor now
  share one profile-name pattern rather than two that had drifted apart.
* The execution event stream no longer runs synchronous SQLite on the event
  loop, and no longer closes after six seconds of silence -- which had been
  dropping the connection during the approval wait it exists to report on.
* The transcript no longer re-renders on every streamed frame, history
  selection renders incrementally rather than rebuilding the whole transcript
  per stored message, and a turn no longer loads a full thread three times to
  read a title or a revision.
* A worker that survives terminate and kill is reported rather than silently
  leaked.
* Removed: unused memory scaffolding, the unused execution re-export barrel,
  the dead `suggestions` setting (existing workspaces still load), a vestigial
  second entry point, and the fake model gateway that shipped inside the
  packaged application.
* One version string, read from `cortex_backend.__version__`, and a release
  workflow that refuses to build when a tag disagrees with it.
* `scripts/check.ps1` now runs the dependency lockfile check that CI enforces
  and verifies the installed environment against the declared pins.
* The 53 API routes moved from a single 1,592-line function into one module per
  resource, with no change to the generated contract.

---

### **Local GGUF Models via a Managed llama.cpp Runtime**

**Date:** 2026-08-07
**Version:** Local runtime pass

* Cortex can serve a local `.gguf` file itself, through its own managed
  llama.cpp runtime, so a model no longer needs Ollama. GGUF models appear in
  the same picker as Ollama models, as `gguf:<path>`.
* The runtime's `llama-server` is fetched once from ggml-org's llama.cpp
  releases and cached. Upstream publishes no checksums, so Cortex pins its own
  SHA-256 values in the source and verifies both the downloaded archive and
  every extracted file before launching it. Only the MIT-licensed Windows CPU
  and Vulkan builds are offered; the GPU backend setting is `auto` (try Vulkan,
  fall back to CPU), `vulkan`, or `cpu`.
* A GGUF can be downloaded into the models folder by direct URL or Hugging Face
  repository, and each model's parameter size, quantization, and context length
  are read from the file itself.
* The runtime's live status is shown beside the model picker.
* The pinned llama.cpp build is moved forward by hand with
  `tools/pin_llamacpp_release.py`; `CONTRIBUTING.md` documents the procedure.

---

### **Cortex Native Web Shell & Self-Bootstrapping Package**

**Date:** 2026-07-20
**Version:** Native web shell

* Cortex now renders its React frontend in an owned pywebview/WebView2 desktop
  window instead of launching the user's installed browser.
* The window uses a private Cortex-owned profile, remains tied to backend/Vite
  supervision, and closes the complete owned runtime when the native window exits.
* Windows packaging is configured to verify and bundle Microsoft's signed
  Evergreen WebView2 bootstrapper, install the runtime only when absent, include
  the pywebview bridge, and emit a windowed executable without a companion console.
* Second launches restore the existing Cortex window, while an explicit
  headless mode remains available for diagnostics and automation.

---

### **Cortex Web Modernization: Qt Removal and Release Candidate**

**Date:** 2026-07-20
**Version:** Web modernization — Stage 7

* The React/Vite web application and Python backend are now the only supported
  Cortex runtime; the obsolete desktop source, Qt dependencies, setup utility,
  and Visual Studio project artifacts were removed.
* Legacy SQLite, JSON-chat, permanent-memory, and Windows registry settings
  remain readable. Legacy settings are imported through a Qt-free reader while
  the original source stays untouched for documented rollback.
* Windows packaging includes prompt assets and the production frontend without
  requiring Node.js or a global Python installation at runtime.

---

### **Cortex Web Modernization: Launcher Cutover**

**Date:** 2026-07-20
**Version:** Web modernization — Stage 6

* The React/Vite web application is now the default `python main.py` runtime.
* The Python launcher owns frontend builds, backend/Vite supervision, loopback
  readiness, authenticated browser handoff, single-instance behavior, and
  graceful UI shutdown.
* Source builds use lock/source fingerprints and atomic bundle replacement;
  one-folder Windows packaging includes the frontend and does not require
  Node.js at runtime.
* The temporary compatibility path used during migration was retired in the
  following release-candidate stage.

---

### **Cortex Web Preview: System Parity & Safe Migration**

**Date:** 2026-07-20
**Version:** Staged web modernization — Stage 5

* The preview web UI now exposes complete validated generation, translation,
  suggestion, memory, and model settings.
* Legacy QSettings can be imported once into additive SQLite settings tables;
  migration status, invalid keys, and the verified database backup are exposed
  through diagnostics without writing back to the legacy source.
* Permanent-memory edits and destructive clears are explicit, validated, and
  covered by browser and API tests.
* Ollama connectivity, installed model tags, setup guidance, and streamed exact
  model-pull progress are available in the preview UI.

---

### **Cortex Remediation: Runtime, Storage, Safety, and Chat Reliability**

**Date:** 2026-07-19
**Version:** Post-0.95.7 maintenance release

This staged maintenance series improves the reliability and maintainability of the desktop application without changing its Windows-first scope:

* Runtime startup, connection checks, generation ownership, stale callbacks, and shutdown are now coordinated safely.
* SQLite persistence and legacy migration are thread-safe, transactional, and recoverable; permanent memory writes use atomic replacement and backups.
* Model-controlled memory actions are validated and destructive clears require confirmation. Rendered user, assistant, reasoning, and source content is sanitized, links are controlled, and sensitive model output is not logged.
* Chat persistence state, fork indexes, regeneration, generated titles, context sizing, and inactive vector-memory initialization now follow explicit behavior.
* Headless tests, bounded dependencies, Windows CI, and repository development instructions are included for ongoing maintenance.

---

### **Obsidian & Pumice: AI Memory Architecture**

**Date:** 2025-10-16
**Version:** Critical Patch 0.95.7

This update addresses a series of critical, cascading failures in the AI's permanent memory system. The iterative process of teaching an AI nuanced rules is a philosophical and technical challenge. Previous attempts resulted in a system that oscillated between over-eagerly saving irrelevant data and being too paralyzed to save critical facts. This patch represents a stable, architectural solution, finally achieving the reliability and intelligence this feature was designed for.

#### **The Overhaul: Achieving Reliable Memory**

*   **Fixed Critical Logic Failure:** The most severe issue, where the AI could respond with a blank message and only a memory tag, has been eliminated. The system prompt was fundamentally re-architected to establish an unbreakable rule: a conversational response is **always** the primary goal, and memory functions are a silent, secondary task.
*   **Intelligent Fact-Checking Heuristic:** The AI is now equipped with a "Litmus Test" (`Does this describe WHO the user is or just WHAT the user asked about?`). This simple, powerful heuristic guides the model to correctly distinguish between a valuable user fact (like a name, profession, or stated interest) and a trivial conversational topic, resolving the root cause of irrelevant memories.
*   **Balanced & Nuanced Instruction:** The prompt has been carefully re-calibrated to be less punitive and more descriptive. This fixes the "prompt paralysis" that prevented the AI from saving legitimate user-stated facts, such as their name or personal interests, and ensures the system is neither over-eager nor over-cautious.
*   **Robust & Consistent Behavior:** By addressing these core architectural flaws in the prompt, the memory system is now significantly more robust, predictable, and useful. It can be trusted to build an accurate user profile over time without polluting the memory bank or failing its primary conversational duty.

---

### **Basalt & Slate: EULA Refinement & Architectural Decoupling**

**Date:** 2025-10-16
**Version:** Feature Release 0.95.7

This update focuses on two distinct but philosophically linked areas: refining the user's first interaction with the application to be more deliberate and responsible, and re-architecting the AI's core identity to be more transparent and customizable.

---

### **Basalt: First-Run User Agreement**

This update introduces a critical onboarding step to ensure user awareness and establish clear terms of use. My philosophy is that a responsible tool must be transparent about its nature. This feature formalizes the user's role and liability when interacting with local AI models.

#### **The Feature: EULA on First Launch**

*   **One-Time Agreement:** On the very first time the application is launched, a User Agreement & Liability dialog is now presented. This is a one-time event; once accepted, it will never appear again.
*   **Clear Terms of Use:** The dialog contains a standard End-User License Agreement (EULA) that outlines the user's responsibilities. It clarifies that the user, not the developer, is liable for the inputs provided to and the content generated by the local AI models they choose to run.
*   **Mandatory Acceptance:** The application will not proceed to the main interface until the user explicitly agrees to the terms by checking a box and clicking "Agree & Continue." This ensures a clear and deliberate acceptance of the terms.
*   **Seamless & Themed Integration:** The dialog is built using the same custom UI components as the rest of the application, ensuring it is fully themed (light/dark) and feels like an integrated part of the onboarding experience, not a generic system pop-up.
*   **Persistent & Unobtrusive:** The user's acceptance is saved permanently in the application's persistent settings (`QSettings`), guaranteeing a smooth, uninterrupted startup experience on all subsequent launches.

#### **Refinement: Scroll-to-Agree & User Guidance**

True agreement is not passive; it is an active and informed decision. The initial implementation of the EULA has been enhanced to ensure the user is genuinely presented with the full scope of the terms before being allowed to consent.

*   **Engineered for Compliance:** The "Agree & Continue" button is now intelligently disabled until the user has scrolled to the absolute bottom of the EULA text. This is a crucial step in due diligence, ensuring the entirety of the agreement has been made available.
*   **Contextual Guidance:** A disabled control without explanation is poor design. A tooltip has been added to the agreement checkbox, clearly instructing the user that they must scroll to the bottom to proceed. This removes ambiguity and friction from the onboarding process.
*   **Robust & Intelligent Logic:** The system is engineered to handle edge cases gracefully. If the EULA text is short enough to not require scrolling, the system recognizes this and enables the agreement option immediately.

---

### **Slate: Externalized AI Persona & Instructions**

An application's logic should be distinct from its personality. This update fundamentally re-architects how the AI's core instructions are managed, moving them from being hardcoded within the application's source to residing in external, user-accessible text files. This is a critical step towards a more open, transparent, and customizable platform.

*   **Decoupled Architecture:** The AI's foundational instructions are no longer entangled with the Python code. They now live in two dedicated files: `system_prompt.txt` for the core identity and safety protocols, and `memory_prompt.txt` for the specific rules governing the permanent memory feature.
*   **Empowering User Customization:** This change transforms the AI's persona from a static element into a dynamic one. Advanced users can now directly edit these text files to tailor the AI's tone, behavior, and even its operational rules without ever touching a line of code.
*   **Modular & Maintainable:** Separating the core prompt from the memory prompt is a deliberate design choice. It makes the system's architecture cleaner and allows for the modular addition of future AI capabilities, each with its own externalized instruction set.
*   **Performance-Aware Implementation:** This externalization was engineered with performance in mind. The application reads these files only once upon first use and then caches them in memory, ensuring there is zero performance penalty on subsequent AI interactions.


---
---
---
### **Basalt: First-Run User Agreement**

**Date:** 2025-10-15
**Version:** Feature Release 0.95.6

This update introduces a critical onboarding step to ensure user awareness and establish clear terms of use. My philosophy is that a responsible tool must be transparent about its nature. This feature formalizes the user's role and liability when interacting with local AI models.

#### **The Feature: EULA on First Launch**

*   **One-Time Agreement:** On the very first time the application is launched, a User Agreement & Liability dialog is now presented. This is a one-time event; once accepted, it will never appear again.
*   **Clear Terms of Use:** The dialog contains a standard End-User License Agreement (EULA) that outlines the user's responsibilities. It clarifies that the user, not the developer, is liable for the inputs provided to and the content generated by the local AI models they choose to run.
*   **Mandatory Acceptance:** The application will not proceed to the main interface until the user explicitly agrees to the terms by checking a box and clicking "Agree & Continue." This ensures a clear and deliberate acceptance of the terms.
*   **Seamless & Themed Integration:** The dialog is built using the same custom UI components as the rest of the application, ensuring it is fully themed (light/dark) and feels like an integrated part of the onboarding experience, not a generic system pop-up.
*   **Persistent & Unobtrusive:** The user's acceptance is saved permanently in the application's persistent settings (`QSettings`), guaranteeing a smooth, uninterrupted startup experience on all subsequent launches.


---
---
---
### **Version Update: 0.95.5 - 10/14/2025: Advanced Conversational Control**

This update is centered on a single, powerful philosophy: a conversation should be a fluid, dynamic process that you, the user, can direct and refine at will. I've engineered two major new features—**Regenerate** and **Fork**—that transform the chat from a linear timeline into a branching tree of possibilities. These tools give you unprecedented control over the AI's output and the direction of your inquiry.

#### **Pumice: AI Response Regeneration**

You are no longer limited to the first answer the AI provides. With the new **Regenerate** feature, you can now prompt the model to rethink its last response, offering a new perspective, a different creative take, or a more refined solution. This is an essential tool for iterative creative work, technical problem-solving, and exploring the full potential of the model.

*   **One-Click Reroll:** A subtle "Regenerate" icon now appears below the most recent AI message. A single click will discard the previous response and generate a new one from your original prompt, keeping your workflow fast and intuitive.
*   **Intelligent State Management:** This feature is engineered with precision. The "Regenerate" button is only ever visible on the *single, most recent* AI response, preventing confusion and ensuring a clean, predictable user experience. The moment you send a new message, the option on the previous response disappears.
*   **Seamless Integration:** The regeneration process uses the same asynchronous, non-blocking architecture as a standard query, providing you with real-time status updates ("Analyzing," "Thinking...") while it formulates the new answer.

#### **Geode: Conversational Forking**

A single question can lead to a dozen interesting avenues of thought. The new **Fork** feature empowers you to explore them all without losing your place. You can now split any point in a conversation into a brand new, independent chat thread, preserving the context up to that moment.

*   **Branch Your Conversation:** A new "Fork" icon now appears below every AI-generated message. Clicking this button instantly creates a new chat, copying the entire history up to that point. This allows you to pursue a tangent or explore an alternative line of questioning in a clean, separate workspace.
*   **Intelligent & Automatic Titling:** Forked chats are named with clarity and precision. The system automatically takes the original chat's title and appends a "Thread" counter (e.g., "Python Scripting" becomes "Python Scripting Thread:2"). If you fork from a thread that is already a fork, it intelligently increments the number ("Python Scripting Thread:2" becomes "Python Scripting Thread:3"), maintaining a clear and logical hierarchy.
*   **Atomic & Instantaneous Creation:** The underlying database logic has been engineered for performance and reliability. The creation of a forked chat is an atomic transaction, meaning the new thread and all its copied messages are saved to the database in a single, instantaneous, and failure-proof operation.


---
---
---
### **Version Update: 0.95.0 - 10/14/2025: Code Rendering & UI Polish**

This update introduces a completely re-architected system for displaying code within conversations. My philosophy is that the tools you use should be as well-crafted as the work you create with them, and this feature elevates code from a simple text element to a rich, interactive, and professional component of the UI.

#### **Onyx: Professional Code Rendering & Syntax Highlighting**

*   **Dedicated Code Container:** Code blocks now live in a dedicated, professionally styled container that is visually distinct from conversational text. This container features a clean header that displays the detected programming language, providing immediate context.
*   **One-Click Copy Functionality:** Each code block features a "Copy" button in its header, allowing you to extract snippets with a single click. The button provides subtle "Copied!" feedback, streamlining your workflow and eliminating the need for manual selection.
*   **Native, Theme-Aware Highlighting:** The rendering pipeline uses a high-performance, Qt-native `QSyntaxHighlighter`. This ensures that syntax highlighting is not only fast and accurate but also seamlessly adapts to both light and dark themes for perfect readability.
*   **Intelligent Scrolling & Flawless Geometry:** The container is independently scrollable for longer code blocks, preserving a clean chat layout. The widget has been meticulously engineered to display flawless, rounded corners that are pixel-perfect in all themes.


---
---
---
### **Granite: Critical UI Interaction Fix**

**Date:** 2025-10-14
**Version:** Hotfix 0.94.4

This hotfix addresses a critical bug that made the "Copy" and "Copy All" actions for chat messages non-functional.

#### **The Issue**

The "Copy" (for selected text) and "Copy All" actions in the context menu were failing, either doing nothing or copying a blank string to the clipboard. This broke a fundamental user interaction.

#### **Root Cause**

The investigation revealed two underlying problems:
1.  **State Loss on Focus Change:** When the context menu appeared, it took focus from the message text. This caused the operating system to clear any active text selection *before* the copy action could read it.
2.  **Incorrect Data Handling:** The widget was not reliably storing the original, plain-text version of the message, causing "Copy All" to fail.

#### **The Solution**

The event-handling logic has been re-engineered for stability:
*   **Proactive Text Capture:** The application now captures any selected text the instant a right-click occurs, *before* the selection is cleared by the menu appearing.
*   **Robust Data Management:** The logic has been corrected to ensure the full, unformatted message is always available for the "Copy All" command.

#### **Impact on Users**

All clipboard functions within the chat view are now fully restored and reliable. You can copy selected text snippets and full messages without issue.


---
---
---
### **Version Update - 10/13/2025: Update Notification System & Stability Fixes**

This update introduces a new, non-intrusive update notification system to keep you informed of the latest features and fixes, alongside a crucial stability enhancement for the update-checking process itself.

#### **Alabaster: Smart Update Notifications**

Staying up-to-date should be effortless. This release introduces a new, intelligent update notification system designed to be informative without being disruptive. My philosophy is that you should be in control of your workspace, and this feature reflects that.

*   **Automatic & Asynchronous Checking:** When the application starts, it now performs a silent, one-time check in the background to see if a new version is available. This process is fully asynchronous, meaning it will never freeze or slow down your startup experience.
*   **Non-Intrusive Notification:** You won't be interrupted by pop-ups. Instead, if a new version is detected, a clean and clear notification will be waiting for you within the Settings dialog. This allows you to check for updates on your own terms.
*   **Clear Status, Always:** The Settings dialog now provides transparent feedback on the update check's status. You will always know if the application is up-to-date, if an update is available, or if the check encountered a network error.
*   **Robust Cache-Busting:** The web request has been engineered to be highly robust. It sends specific headers that instruct servers and proxies to bypass their caches, ensuring the check always fetches the latest, live version information and never gives a false negative due to stale, cached data.
---
---
### **Update Log: Critical Hotfix for AI Reasoning (Chain-of-Thought) Display**

**Date:** 2025-10-13
**Version:** Hotfix 0.94.3

#### **Summary (TL;DR)**

A critical hotfix has been deployed to address a bug where the AI's step-by-step reasoning was not being displayed in the chat interface. The "View Reasoning" button, which reveals the model's thought process, is now fully functional again for all compatible models. 

#### Expected .exe push update soon

---

#### **The Issue: Missing "View Reasoning" Button**

We identified a critical issue reported by our users where the "View Reasoning" button was consistently absent from the AI assistant's chat bubbles. This feature provides transparency into the model's Chain-of-Thought (CoT) process, allowing users to understand how an answer was formulated. Its absence was a significant regression in functionality and user experience.

#### **Root Cause Analysis**

After a thorough investigation, we determined the root cause was an upstream change in the Ollama API's response structure (specifically in versions 0.12.5 and newer).

In a welcome move to improve clarity, the Ollama API now separates the model's reasoning process into a dedicated `thinking` field within the response. Previously, this reasoning block was embedded directly inside the main `content` field.

Our application's data parsing logic was still programmed to look for the reasoning in the old, embedded location. When the new API structure was encountered, our system failed to find the `thinking` data, and as a result, the UI correctly determined there was no reasoning to display.

#### **The Solution: A Robust and Backward-Compatible Fix**

The `SynthesisAgent`, responsible for handling communication with the LLM, has been updated with smarter response-handling logic:

1.  **Primary Parsing Path:** The system now correctly looks for and extracts the reasoning from the new, dedicated `thinking` field provided by modern Ollama versions.
2.  **Fallback Mechanism:** To ensure full compatibility, we have retained the old parsing logic as a fallback. If the `thinking` field is not present in a response, the system will then scan the main content for the inline reasoning block.

This dual approach ensures that the "View Reasoning" feature works seamlessly for users running any version of the Ollama service, providing both forward compatibility with the latest updates and backward compatibility for those on older installations.

#### **Impact on Users**

With this fix deployed, the "View Reasoning" functionality is fully restored. You can once again gain valuable insight into the AI's problem-solving process. No action is required on your part.

We extend our sincere thanks to the community member who provided the detailed logs and API outputs that allowed for a swift diagnosis and resolution of this issue. Your feedback is invaluable in helping us maintain the quality and reliability of the application.

---
---
---
### **Version Update - 10/12/2025: Architectural Overhaul & Major New Features**

This is a landmark update that touches nearly every part of the application. I've focused on rebuilding core systems for performance and reliability, while also introducing powerful new features and quality-of-life improvements based on how I see the app evolving.

#### **Bedrock: Architectural Overhaul - Next-Generation Data Storage**

I've fundamentally rebuilt how conversational data is stored and managed, transitioning from a system of individual text files to a robust, high-performance SQLite database. This architectural shift moves the application to a professional-grade storage solution, delivering massive improvements in speed, reliability, and scalability.

*   **Enhanced Performance & Scalability:** You will experience a dramatic increase in speed, especially when loading your chat history. What once required scanning multiple files on disk is now an instantaneous, indexed database query. The application will feel significantly more responsive, regardless of whether you have ten chats or ten thousand.
*   **Rock-Solid Data Integrity:** The new database system is transactional, which protects your chat history against corruption from unexpected application crashes or power failures. This ensures your conversations are always saved safely.
*   **Seamless, Automatic Migration:** For existing users, this transition is completely effortless. On its first run after the update, the application will automatically detect your old chat files and migrate them into the new database. All of your history will be preserved with no action required from you.
*   **Foundation for Future Features:** This new architecture isn't just about improving what's here; it's about unlocking what's next. It lays the groundwork for powerful future capabilities, such as a full-text search across all of your past conversations.

#### **Flint: Automated Installer & Onboarding**

Getting started previously required manually finding, downloading, and installing Ollama, followed by using command-line tools to pull AI models. This process could be a significant barrier.

The new Corted Startup utility completely transforms this experience into a simple, guided workflow. My goal is to remove technical barriers and empower every user to get up and running in minutes.

*   **Guided Ollama Installation:** The utility now presents direct download links for Windows and macOS and a one-click copy command for Linux. There's no more need to search for installation instructions.
*   **Integrated Model Manager:** Forget the command line. You can now browse a curated list of available AI models directly within the application. Select the model you want, click "Pull," and monitor the download and installation progress in real-time.
*   **A Polished, All-in-One Interface:** This entire process is wrapped in a clean, modern interface featuring a draggable window and a light/dark theme toggle to match your workspace. It provides a professional and centralized starting point for the entire Corted experience.

#### **Quartz: AI Customization - User-Defined System Instructions**

This update introduces a powerful new dimension of control over the AI assistant. You can now define a persistent persona and set global behavioral rules through the new System Instructions feature, allowing you to tailor the AI's core identity to your specific needs.

This feature was engineered with extreme care. The underlying AI prompt has been restructured to create an unmistakable hierarchy, ensuring the model perfectly understands its core function, your custom instructions, and the context of your conversation.

*   **Set a Persistent Persona:** Accessed via the Settings menu, the new System Instructions dialog allows you to provide high-level directives that apply to every conversation.
*   **Precision Control Over AI Behavior:** Your custom instructions are given the highest priority, giving you unprecedented influence over the tone, style, and structure of the AI's responses.
*   **Robust & Unambiguous Prompting:** The AI's core prompt has been meticulously re-architected to ensure your instructions are integrated without conflicting with its primary system functions, leading to a more predictable and reliable output.

#### **Obsidian: Advanced Model Controls**

Building upon the foundation of AI customization, this update provides granular control over the core parameters of the language model itself. These advanced settings have been moved to their own dedicated dialog, ensuring a clean, uncluttered interface that gives power users the tools they need to fine-tune the AI's performance.

*   **Dedicated Control Panel:** A new "Advanced Model Settings" dialog provides a focused workspace for adjusting the AI's inner workings without cluttering the main settings panel.
*   **Temperature Control:** An intuitive slider allows you to precisely manage the AI's creativity. Lower the temperature for more deterministic, factual responses, or raise it to encourage more novel and imaginative output.
*   **Context Window Management:** Directly set the size of the model's conversational memory (context window). Increase it for longer-term context retention in complex conversations, or decrease it to optimize performance and memory usage.
*   **Reproducible Outputs with Seeding:** A seed value can now be set to ensure the AI produces the exact same response to the same prompt every time, a crucial feature for testing, development, and content generation. A "Random" button is provided for convenience.

#### **Amethyst: Keyboard Shortcuts - Command at the Speed of Thought**

A truly powerful tool should feel like an extension of your own thoughts, minimizing the friction between intent and action. This update introduces a comprehensive suite of keyboard shortcuts, designed to keep your hands on the keyboard and your mind focused on the conversation. My goal is to elevate the application from a simple point-and-click interface to a high-velocity command center for power users.

*   **New Conversation (Ctrl+N):** Instantly start a fresh chat without reaching for the mouse, keeping your workflow seamless.
*   **Access Settings (Ctrl+,):** Quickly open the settings dialog with a standard, universal shortcut to tweak the AI's model or appearance on the fly.
*   **Focus Input (Ctrl+L):** Immediately jump to the chat input field from anywhere in the application. This is a massive time-saver for rapid-fire questioning.
*   **Close Window (Ctrl+W):** A standard, convenient way to close the application window when your session is complete.
*   **Cross-Platform Native Feel:** These shortcuts are intelligently mapped, automatically translating to `Cmd` on macOS to ensure a native and intuitive experience on any operating system.

#### **Diamond: Hierarchical UI & Blur Overhaul**

I've re-architected the application's dialog system to create a proper sense of depth and focus. The previous implementation could incorrectly blur parent dialogs, leading to a confusing user experience. This has been resolved with a more intelligent, stack-based management system.

*   **Correct Visual Hierarchy:** The application now correctly tracks the layering of all open windows. When a new dialog appears, only the windows *behind* it are blurred, ensuring the active window is always sharp and clearly in focus.
*   **Robust Dialog Stacking:** The new system can flawlessly handle any number of nested dialogs (e.g., opening "Manage Memories" from within the "Settings" dialog) while maintaining the correct visual state. This is a crucial fix for UI professionalism and usability.

#### **Sandstone & Keystone: UX and Logic Enhancements**

These updates focus on improving the core conversational experience and providing greater control over your data.

*   **New Feature: Clear All Chat History (Sandstone):** You now have the ability to permanently delete your entire chat history. This action performs a "clean sweep" of all recorded conversations, resetting your history to a blank slate. This option is accessible by right-clicking the "+ New Chat" button. A confirmation prompt will appear to prevent accidental data loss.
*   **Resolved Repetition Bug (Keystone):** I've fixed a core logical issue where the AI would sometimes perceive the user's first message as a repeated statement, causing odd conversational artifacts (e.g., greeting you "again"). This is now fully resolved, significantly improving the model's contextual understanding from the very first turn.

#### **Shale: UI Polish & Theming Fixes**

A powerful tool should also be a pleasure to use. This update refines the application's user interface by addressing several visual inconsistencies and bugs.

*   **Instantaneous Theme Switching:** All UI elements now update their appearance instantly when switching between light and dark modes.
*   **Improved UI Clarity:** Corrected an issue where the text field in the System Instructions dialog could blend into the background in light mode.
*   **Stylesheet Stability:** Fixed a minor bug that could cause stylesheet parsing errors, leading to more stable and robust rendering of all UI components.
