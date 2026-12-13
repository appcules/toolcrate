# Design: AI Clipping (long video → vertical captioned clips)

Status: **Design only — requested by Anand, Dec 13, 2026. No code
authorized yet.** Trigger: a Short about PeakCut, a free MIT-licensed
AI clipping tool by 17-year-old Haziq Qasmi that turns long videos and
live streams into captioned vertical clips, running locally with the
user's own AI key. Anand asked: can ToolCrate add this feature, and
are there legal issues? This doc answers both and proposes a v1 shape.

## 1. What the tool would do

Working name: **Clip Maker** (never "PeakCut" — that is someone
else's name/brand; see §6).

1. The user picks a **local video file they own** — a podcast
   recording, a talk, a stream VOD they saved, a long phone video.
2. On first use, the tool offers a one-time **model pack download**
   (explicit opt-in, pinned URL + SHA-256 check — same pattern as
   Wildlife Finder and Passport Photo background fixing). Nothing is
   downloaded silently, ever. Users who never open this tool pay
   zero bytes.
3. The tool transcribes the audio locally with word-level timings.
4. It proposes the strongest moments (target: 3–7 clips, 20–60 s
   each), each with a suggested hook/title and a one-line reason.
   Moment-picking is either:
   - **BYOK** — the user's own Gemini / OpenAI / Claude key. Only
     the transcript (text) leaves the machine, never the footage.
     PeakCut reports ~4 AI requests per hour of video; our design
     should be in that ballpark and must show the user exactly what
     will be sent before sending it.
   - **Local model via Ollama** — fully offline, slower/weaker picks.
   - **No-AI fallback** — loudness/energy peaks + silence boundaries
     only. Crude, but honest, free, and always available.
5. The user reviews the proposed clips (preview, trim in/out, edit
   caption text), picks caption style, and exports vertical 9:16
   MP4s with word-by-word burned-in captions and face/speaker-aware
   cropping. Exports are plain files — posting them anywhere is the
   user's own step (see §6.3).

Honest scope statement the UI must carry: picks are suggestions, not
a virality guarantee; transcription quality depends on audio quality
and language; long videos take real time on modest hardware.

## 2. Why it fits ToolCrate

- **Local-first, literally.** The paid incumbents (OpusClip ~$29/mo
  and peers) require uploading your footage to their servers.
  Ours: footage never leaves the machine; at most, transcript text
  goes to an AI provider the user chose and pays directly. This is
  the "Take your data back from Big Tech" spine applied to video.
- **Token-saving / agent angle.** A CLI + MCP surface
  (`toolcrate clip talk.mp4 --clips 5`) lets an agent produce clips
  locally instead of the user pasting transcripts into a chat.
- **Additive premium candidate.** Per Anand's Dec 12 principle —
  what has been released free stays free forever — a heavy new
  capability like this is exactly what a future premium tier could
  add without paywalling anything existing. Decision deferred;
  design must not assume either way.

## 3. Engine — the hard parts

This is the heaviest tool ToolCrate would ship. Four subsystems,
each needing a Phase 0 spike before any commitment:

### 3.1 Transcription (word timings)
- Candidate: Whisper-family model (e.g. whisper.cpp / faster-whisper
  class, or a WASM/WebGPU port) in the opt-in model pack.
  Model sizes: tiny/base ~40–150 MB, small ~500 MB — pack size and
  phone viability are open questions. English-first v1; multilingual
  models are larger.
- Alternative: use captions already embedded in the file (SRT/VTT
  sidecar or embedded track) when present — zero model needed.
- License check required on both code and weights (Whisper weights
  are MIT from OpenAI; ports vary).

### 3.2 Moment-picking
- Transcript → LLM (BYOK or Ollama) with a structured prompt:
  return clip start/end, hook, reason, score. Validate timestamps
  against the transcript; never trust model-invented times.
- No-AI fallback: audio energy + pause structure. Also the
  always-available path when the user has no key and no Ollama.
- Privacy: BYOK sends transcript text only. UI must say so plainly
  and show the payload on request. API keys stored locally only,
  never in synced/exported config.

### 3.3 Video processing (cut, crop, captions, encode)
- The crux. Options, in order of preference to investigate:
  1. **WebCodecs** (browser/Tauri webview native decode/encode) +
     canvas compositing for captions/crop. No bundled binary,
     hardware-accelerated where available; codec/container support
     varies by platform — MP4/H.264 output is the target.
  2. **ffmpeg.wasm** — full FFmpeg in WASM. Heavy (~30 MB+ core),
     slow without threads, and licensing needs care (§6.2).
  3. **Bundled native FFmpeg sidecar** (Tauri) — fastest, but adds
     a large per-platform binary and the sharpest license questions.
- Face/speaker-aware crop: a small face detector (same model-pack
  pattern) or center-crop with manual reframing in v1. Manual
  reframe slider is the honest v1; auto-tracking is v2.
- Caption burn-in: render word-by-word highlight captions during
  encode; also export SRT sidecar per clip for platforms that
  prefer uploadable captions.

### 3.4 Performance expectations (to measure in Phase 0)
- Transcription is the bottleneck: roughly real-time to 4× faster
  than real-time on a modern laptop for small models; much slower
  on phones. A 1-hour video is a "start it and make coffee" job —
  progress UI, cancel, and resumability (cache transcript by file
  fingerprint) are required, not nice-to-haves.
- Encode of 5 × 45 s vertical clips: minutes, hardware-dependent.

## 4. Model pack pattern (reuse, don't reinvent)

Same contract as Wildlife Finder / Passport Photo:
- Explicit opt-in download, pinned URL, SHA-256 verified.
- Pack lives outside the app bundle; other tools unaffected.
- Works fully offline after download (BYOK path excepted, by
  definition).
- Bring-your-own-model side-loading is a possible later amendment,
  not v1.

## 5. Surfaces

- **GUI:** new tool in a "Video" category (first video tool —
  category naming is an open decision, §8). File picker (local
  files only), transcript progress, clip proposal list with
  previews, trim/caption editing, export.
- **CLI:** `toolcrate clip <file> [--clips N] [--out-dir dir]
  [--provider gemini|openai|claude|ollama|none] [--captions srt|burn|both]`.
  Shared flags (`--out-dir`, `--force`, `--json`, `--quiet`) follow
  existing conventions. BYOK key via environment variable, never a
  CLI argument (shell history).
- **MCP:** same operation exposed like other tools, respecting
  allowed-folders config. Note: an MCP call that triggers a BYOK
  request spends the user's API money — the call log must record
  provider + clip count, and the tool description must say a key
  may be used.
- **Android:** likely view/export-light or deferred; transcription
  on-phone is the constraint. Decide after Phase 0 numbers.

## 6. Legal — the three watch-outs

### 6.1 Reference implementations and their licenses
- **PeakCut is MIT** — code may be reused/adapted with attribution
  and license notice. Still: write our own where practical, credit
  where we borrow, never use the PeakCut name, logo, or marketing
  copy.
- **Avoid copyleft clippers**: SupoClip (AGPL-3.0 / later
  noncommercial source license) and ViralCutter (GPL-3.0) are
  off-limits for code reuse — same rule as no LGPL in DocCrate,
  applied here because ToolCrate's BSL licensing must stay clean.
  Ideas and UX patterns are fine; code is not.
- AutoClip is MIT and much larger; same treatment as PeakCut if
  consulted.

### 6.2 Dependency licenses (Phase 0 audit list)
Every component gets the Wildlife-style provenance check before
bundling:
- FFmpeg: LGPL-2.1+ by default, **GPL if built with GPL components**
  (e.g. libx264). A GPL build cannot ship in ToolCrate. If FFmpeg
  is used at all, it must be an LGPL-clean configuration with
  dynamic-linking/relinking obligations honored — or avoided via
  WebCodecs (§3.3 option 1, preferred for this reason too).
- Transcription code + model weights (per-port licenses vary).
- Face-detection model (training-data provenance, per §3 gate in
  the Wildlife design).
- Fonts for captions: bundle only OFL/permissive fonts.
- Any yt-dlp-like component: **excluded by design** (§6.3), which
  also removes its license/maintenance surface.

### 6.3 Content and platform terms — the real risk, designed out
- **No URL downloading in v1.** PeakCut's headline flow is pasting
  a YouTube/Twitch/Kick link. Downloading other people's videos
  breaches those platforms' terms, and clipping/reposting them is a
  copyright problem we would be facilitating. Local files the user
  owns keeps us clean and still delivers most of the value
  (creators clipping their own content is the main use case).
  If URL import is ever revisited, it needs its own legal review
  and, at minimum, an own-content attestation — not a v1 feature.
- **No auto-posting.** Posting to TikTok/Instagram/YouTube means
  platform API terms, app review, token storage, and ban risk for
  users. We export files; users post them. Revisit only with a
  separate design.
- **User-content responsibility:** UI copy states clips are made
  from the user's own material and they are responsible for rights
  in what they publish. No watermark, no claim on output.
- **BYOK terms:** the user's contract is with their AI provider;
  we must not route keys through any Appcules server (there is
  none in this design) and must not log keys or transcripts.

## 7. Phase 0 (spikes before any build decision)

1. WebCodecs feasibility: decode a 1-hour MP4, cut/crop/caption/
   encode 5 vertical clips in the Tauri webview on Windows + macOS;
   measure time/memory. Fallback comparison: ffmpeg.wasm.
2. Transcription bake-off: 2 candidate Whisper ports/models on a
   golden set (clean podcast, noisy stream, accented English);
   word-timing accuracy, speed, pack size.
3. License audit of every candidate component (§6.2) — written
   verdict per component, like the Wildlife Phase 0 report.
4. Moment-picking prompt test: BYOK (one provider) + Ollama +
   no-AI fallback on the same golden videos; are the picks usable?
5. Report back with numbers; Anand decides go/no-go and free vs
   premium placement.

## 8. Open decisions for Anand

1. **Name/category:** "Clip Maker" in a new Video category, or
   another name? (Avoids PeakCut/OpusClip trademark territory.)
2. **Free vs premium:** ship free as an install hook, or hold as
   the first additive premium capability?
3. **BYOK providers in v1:** Gemini + OpenAI + Claude + Ollama, or
   start with one?
4. **Android:** defer entirely, or export-only?
5. **Phase 0 go-ahead:** run the §7 spikes now, or park until
   after PDFQuay launch / Wildlife training?

## 9. Explicit non-goals (v1)

- Downloading from YouTube/Twitch/Kick or any URL.
- Live-stream clipping in real time.
- Auto-posting/scheduling to social platforms.
- B-roll generation, AI voiceover, background music licensing.
- Virality scoring presented as prediction (a relative ranking of
  proposed clips is fine; promising performance is not).
