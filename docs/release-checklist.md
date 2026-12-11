# ToolCrate Release Checklist

The steps for cutting a release, in order. Releases are cut from
`main` only, with one version bump at release time, and the notes cover
everything merged since the last tag (merge/release strategy, decided
Dec 6, 2026: one feature branch at a time from current `main`, merged
only when the full test battery is green).

## 1. Before the release

- [ ] Every feature branch merged to `main` is green on the full test
      battery (`tests/conformance.js`, `tests/parity.js`,
      `tests/e2e.js`, `tests/cli-e2e.js`, `tests/mcp.js`, plus the
      per-tool suites). `tests/e2e-webkit.js` needs Playwright
      installed; on this VM it cannot run — record that instead of
      claiming it passed.
- [ ] No work in progress left on `main` that was not meant to ship.

## 2. User Guide — keep it current with the release

This is the step that keeps the docs honest. The per-tool reference in
`docs/user-guide.md` is generated from the tool registry, so a shipped
tool cannot be missing from the guide — but only if the generator is
run and committed as part of the release.

- [ ] Run the generator and review the diff:
      ```sh
      node scripts/generate-user-guide.mjs
      git diff docs/user-guide.md
      ```
      A new tool should appear in the reference with its description,
      options and examples. A removed or renamed tool should disappear.
      If the generator reports tools with no entry in
      `docs/guide-source/tool-notes.json`, add the missing "when to use
      it" notes and re-run — do not ship with the fallback standing.
- [ ] Check the guide is not stale (the same check CI can run):
      ```sh
      node scripts/generate-user-guide.mjs --check
      ```
      It exits non-zero if the committed guide differs from what the
      registry generates.
- [ ] Read the new/changed tool sections once, as a user: do the
      examples run? Do the options match `--help`?
- [ ] Update the hand-written prose only where the release changes it:
      the tool count in the README's "What's inside" list, the
      Quick Start if a first-run flow changed, the MCP guide if the
      server changed. Do not hand-edit the generated reference section
      — fix the registry or `tool-notes.json` instead.
- [ ] Commit the guide changes with the release.

## 3. Version bump

- [ ] Bump the version consistently in `package.json`,
      `src-tauri/tauri.conf.json` and `config.js` (and anywhere else
      the version lives — search for the old version string).
- [ ] Write `docs/release-notes-v<version>.md`, following the v0.5.0
      pattern: what is new, the licence note if the licence changed,
      upgrading instructions, and the download list (desktop
      installers, Android APK, CLI zip, updater artifacts).
- [ ] Commit, push `main`, push tag `v<version>`.

## 4. Build and ship

- [ ] The tag triggers `.github/workflows/release.yml` (Build
      installers): verify the run is green and the draft GitHub release
      has the Windows/macOS/Linux installers.
- [ ] Android APK, CLI zip, `latest.json` plus signed `.sig` files for
      the desktop auto-updater — verify each artifact exists on the
      release.
- [ ] Publish the release (not draft) and verify the download links
      work.
- [ ] Appcules Store: update the version and tool count (33 tools at
      v0.5.0) so the Store matches the release.
- [ ] Announce: WhatsApp user community post (paste-ready draft from
      the release agent) and, where relevant, a GitHub Discussions
      announcement.

## 5. After the release

- [ ] Check the updater path once: a machine on the previous version
      should be offered the new one.
- [ ] File any follow-ups found during the release as issues; do not
      silently fold them into the next release's notes.
