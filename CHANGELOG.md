# Changelog

Keep `Version::VERSION` in `app/src/Version.php` equal to `version` in `package.json`.

## [Unreleased]

## [1.8.0] - 2026-12-20

- The chat column, composer, and header share one width. The composer is a floating card. An empty field stays one row. The idle hint mentions slash commands.
- Assistant replies sit on the page background. User messages use a quieter bubble. Approval, Stop, and error chrome stay loud.
- Sidebar rows are inset, with a clearer selected state. New conversation stays readable at the minimum width. Rename and delete appear on hover, keyboard focus, and touch.
- Desktop views are a segmented control. On a phone they open from a Views menu. Sign out lives in Settings. Tooltips hide after a click.
- Jobs use cards on small screens. Markdown tables are lighter. Fenced code in chat is highlighted and has a copy button.
- The model-unavailable message points at the composer. The README describes the Work view as a file manager. Screenshots show the demo, not a live install.

## [1.7.0] - 2026-12-14

- `/restart` waits until the gateway process has actually restarted, for up to three minutes, while Hermes reconnects MCP servers. The chat says the gateway is back only after the new process is up. Existing installs need `provision.sh` again so the helper records when `systemctl restart` finishes.
- Work folder listings are paginated, so a huge directory cannot flood the page.
- A finished turn says why it stopped. Your own Stop stays "stopped by you". A stop from the agent service, a cut-off answer, and a gateway restart each get their own notice. Guidance that arrives after the answer is put back in the input field even when the live stream has already closed.
- When Hermes reports a lost turn (`unknown`) and advertises `run_unknown_resolution`, the chat offers to discard that turn. The request sends only the admission id and generation Hermes already returned. Older Hermes builds never show the button.
- An approval card is only built from an approval. A clarify prompt is left alone. An MCP tool with no command line shows its tool name. Extra fields on the approval event are not copied into the card.
- `/reload mcp` does the same thing as `/reload-mcp`. If this Hermes has no reload API, the chat still says to use `/restart`.

## [1.6.0] - 2026-11-28

- The Work view is a file manager for the configured work directory: create, rename, move, copy, delete, and upload. Text files open in an editor. Code uses a code editor. Markdown opens on the rendered preview and can switch to split or source. Files above `files.work_edit_max_mb` (default 2) stay a short preview.
- Settings → Debugging can show a header badge with the server IP and the Hermes version. The switch stays in this browser and is off until you turn it on.
- Existing installs need `provision.sh` again with the same `--work-root` before writes succeed. That updates the work-directory permissions, adds `/api/work/upload`, and allows the editor's injected stylesheet (`style-src 'self' 'unsafe-inline'`). A release deploy does not change nginx or those permissions. `script-src` stays `'self'`.

## [1.5.0] - 2026-11-23

- Remove the MCP servers page. Hermes often has no `GET /v1/mcp/servers`, so the list was empty or incomplete. Manage servers with `hermes mcp` and reconnect with `/restart` or `/reload-mcp`.

## [1.4.0] - 2026-11-18

- Settings → Appearance lets each browser pick a UI font from ten self-hosted Google Fonts, or the device system stack. Files live under `public/fonts`; `config.php` `fonts.families` replaces the shipped list so extra fonts can be added without a frontend rebuild. No CDN.
- Fix the public demo build: BrandingView imported `demo/note.js` from the wrong path, so GitHub Pages failed to publish after 1.3.0. Add a branding fixture for the demo Settings → Branding page.

## [1.3.1] - 2026-11-09

- Fix push-watch: restore the missing `Config` import in `RunWatcher` so completion and approval notifications work again.

## [1.3.0] - 2026-11-09

- Settings → Branding: set the app name, upload navbar/PWA/favicon icons, and define install-wide default light and dark color schemes. Theme panel Reset and first visits use those defaults; personal browser colors still override until reset. Assets live under `var/branding/` so they survive releases.
- Slash command `/reload-mcp` (alias `/reload_mcp`) calls Hermes `POST /v1/mcp/reload` when that API exists. On Hermes 0.22.x it usually is missing; the UI says so and points you to `/restart` instead of sending useless chat text.

## [1.2.0] - 2026-11-06

- Work view previews: SVG as images, padded media, syntax-highlighted source, HTML in a sandboxed modal, and a clear download panel for types that cannot be previewed (for example spreadsheets).
- Work view skips inline preview above `files.work_preview_max_mb` (default 50). Download still works. Existing installs without that key keep the default.
- Ask agent about a Work file or folder opens a new chat with that path already in the composer draft.
- A read-only MCP page lists this agent's connected servers (name, state, transport, tools). It uses Hermes `GET /v1/mcp/servers` when that exists, and otherwise the `mcp-*` toolsets. It does not read `config.yaml` or show credentials.
- Approvals send Hermes 0.22's required `request_id` and `execution_generation`, so Allow/Deny works again after that upgrade.
- Navbar view and account controls show icons only; the previous labels are bottom tooltips.
- Outside the app: nginx needs `/_work_html/` (SAMEORIGIN framing plus a sandbox CSP) for HTML previews. A release deploy does not rewrite that snippet; re-run `provision.sh --work-root` or update the snippet and reload nginx.

## [1.1.0] - 2026-11-01

- A search button between New conversation and Reload opens a field that filters the chats already loaded, by title and preview. A second click or Escape closes it. A match in a collapsed section still shows.

## [1.0.0] - 2026-10-22

- A copy button under each finished agent reply copies that reply as Markdown text. Hovering the button shows a tooltip.
- Chats can be pinned to the top of the sidebar. Pins stay in this browser.
- The sidebar width can be dragged from the phone drawer up through the desktop column. The width is remembered in this browser.

## [0.9.0] - 2026-10-19

- Shortly before a session ends from inactivity (or the absolute login cap), the UI shows a modal to stay signed in or sign out.
- `security.session_idle_warn` in `config.php` sets the lead time in seconds (default 120). Set it to `0` to turn the modal off. Documented in the security model, install guide, and troubleshooting notes.

## [0.8.0] - 2026-10-16

- Markdown files in the Work view render as HTML. Other source files stay plain text.
- PDFs in the Work view open in the page. The download link stays.
- Outside the app: nginx's `/_work_pdf/` location must allow this site to frame the file (`X-Frame-Options: SAMEORIGIN` and `frame-ancestors 'self'`). Other responses stay `DENY`. A release deploy does not rewrite nginx snippets. An existing install has to update that snippet and reload nginx. The next `provision.sh --work-root` writes the same snippet.

## [0.7.0] - 2026-10-16

- A Work view lists one directory the agent writes. It is read-only, and it stays hidden until `files.work_root` is set with `provision.sh --work-root`.
- Images, audio, video, and PDF open in the view. Source files preview as text. HTML and SVG download.
- Pass `--work-root` again whenever you re-run provision. Leaving it out turns the viewer off in nginx and PHP. Do not point the directory at `~/.hermes`.

## [0.6.1] - 2026-10-11

- A public demo of the interface is linked from the README. It uses example conversations. Actions that would change data open a note.
- The jobs label is "Jobs". The language control is a globe menu.

## [0.6.0] - 2026-10-08

- Interface sounds stay off until you turn them on in settings. Sending, a finished reply, an approval, and an error each play a cue. The files live in `public/sounds` and can be swapped without a rebuild.
- The settings menu lines up with the right edge of its button.
- On a small screen the header hides the app name and version, and the controls keep the normal button size.
- A few German labels are more informal.

## [0.5.0] - 2026-10-08

- The sidebar splits chats you started from sessions the agent started, such as a cron run. Agent chats stay collapsed until you open them.

## [0.4.0] - 2026-10-05

- The composer is one rounded field. A plus button attaches files. The round button on the right records while the field is empty, and sends once there is text or a file. Stopping a recording sends that clip on its own; text already in the field stays.
- Short audio in the chat plays as a waveform. A caret in the corner of the card downloads the file. Audio larger than 2 MB keeps the browser control.

## [0.3.0] - 2026-10-04

- A record button in the composer captures a voice message and sends it as an audio file. The agent reads that file the same way it reads an uploaded mp3. A long take is stored as short blobs and stops before the upload limit.
- The site header allows the microphone for its own origin (`microphone=(self)`). An install created earlier keeps `microphone=()` until that nginx snippet is updated and nginx is reloaded. A release deploy does not change nginx snippets.
- The header shows the app version next to the name, in the theme accent color.

## [0.2.1] - 2026-10-04

- The Send button submits the draft. A long message stays in the field instead of pushing the button out of the row.

## [0.2.0] - 2026-10-03

- Added an informal Spanish UI locale.
- Documented the security model, and added contributor notes for people and coding agents.

## [0.1.0] - 2026-10-03

- Added the initial public release of the PHP web interface for Hermes Agent.
- Push status polls time out after 10 seconds, and one timer pass stops after 20 seconds, so a silent gateway cannot stall the queue.
- `push:watch --dry-run` lists queued runs without sending or deleting. The security audit uses that.
- Fixed TOTP login so a code from the next 30-second window is rejected and cannot burn the current step.
- Moved Web Push delivery onto a `kocoui-push-watch` timer so a running turn no longer holds a PHP-FPM worker.
- Added a zero-dependency PHP test suite and a GitHub Actions workflow.
- `bin/kocoui check` reports the version and missing PHP extensions. `provision.sh` installs `ext-sodium` when it is absent.
- A failed post-install check rolls `bin/`, `src/`, and `public/` back to the previous release.
- Malformed VAPID keys and an unreadable TOTP secret fail cleanly instead of as a 500.
