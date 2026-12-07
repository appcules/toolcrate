#!/usr/bin/env python3
"""Build the license-clean training set for the ToolCrate Wildlife & Bird
Finder (GitHub issue #15) — the train-our-own path approved Dec 6, 2026.

Data source: iNaturalist Open Data (AWS Open Data Registry,
registry.opendata.aws/inaturalist-open-data), public S3 bucket
``inaturalist-open-data`` (us-east-1). **No AWS account and no credentials
are needed**: the bucket is public, so metadata and photos are fetched
over plain HTTPS (the ``aws s3 ... --no-sign-request`` equivalent).
No Athena is needed — the metadata ships as flat ``.csv.gz`` files and
the join is done locally in SQLite (Python stdlib).

License gate (binding, from docs/design-wildlife-finder.md §3): a photo
is usable ONLY if its license is CC0 or CC BY. iNaturalist's default
photo license is CC BY-NC, so the filter below is the whole legal
defense — it is a hard constant, not a tunable. Photos whose license
is anything else (CC BY-NC, CC BY-SA, CC BY-ND, all-rights-reserved,
unknown) are never downloaded.

Filters (all applied before any photo is downloaded):
  * photo license in {cc0, cc-by} (exact, after normalisation)
  * observation quality_grade == research ("research" / "research_grade")
  * taxon is a species in class Aves (rank == species, ancestry contains
    taxon 3 = Aves)
  * observation inside the North-America bounding box
    (lat 14..72, lon -170..-52 — Alaska/Canada/US incl. Hawaii, Mexico,
    Central America, Caribbean)
  * species with < --min-per-species usable photos are dropped;
    common species are capped at --max-per-species photos
  * target ~300 species (same scope as the Ornimetrics 302)

Outputs (all under --data-dir, default ``training/data``):
  * ``images/<species-slug>/<photo_id>.jpg`` — the photos (medium, 500 px)
  * ``manifest.csv`` — one row per downloaded photo: photo id, file,
    species, license, photographer, source. **This manifest IS the
    provenance document the §3 gate demands**, and it doubles as the
    CC BY attribution/credits file the app must ship.
  * ``species_list.csv`` — selected species + counts
  * ``ATTRIBUTION.md`` — human-readable credits generated from the manifest
  * ``observations.sqlite`` — intermediate join tables (not shipped)

Wikimedia Commons supplement: --commons-file takes a TSV of
``species-slug <TAB> Commons file title`` lines; those photos are
fetched through the Commons API and accepted only if their
extmetadata license is CC0 / CC BY / public domain. This is a hook
for topping up thin species — the iNaturalist pool should suffice
for v1, a full automated Commons sweep is out of scope.

Only the Python standard library is used, so this script runs on any
machine with Python 3.10+. No download happens under --dry-run or
--self-test.

Resume: --resume reuses an existing observations.sqlite candidates
table + species_list.csv instead of re-streaming the metadata files,
and photo downloads already skip files listed in manifest.csv — so a
run interrupted by a Colab disconnect picks up where it left off
instead of starting over. (If the interruption happened before the
candidate scan finished, there is no resumable state yet and the
metadata pass runs again.)
"""

import argparse
import csv
import gzip
import hashlib
import html
import json
import os
import random
import re
import sqlite3
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

# ---------------------------------------------------------------------------
# Constants — the license gate. Do not widen this set without a deliberate,
# documented decision (see docs/design-wildlife-finder.md §3).
# ---------------------------------------------------------------------------

# Normalised license codes accepted. Versioned CC BY forms (cc-by-4.0 etc.)
# are the same licence; anything containing nc / nd / sa is rejected.
ALLOWED_LICENSES = {"cc0", "cc0-1.0", "cc-by", "cc-by-4.0", "cc-by-3.0",
                    "cc-by-2.5", "cc-by-2.0", "cc-by-1.0"}
LICENSE_DISPLAY = {"cc0": "CC0", "cc0-1.0": "CC0", "cc-by": "CC BY",
                   "cc-by-4.0": "CC BY 4.0", "cc-by-3.0": "CC BY 3.0",
                   "cc-by-2.5": "CC BY 2.5", "cc-by-2.0": "CC BY 2.0",
                   "cc-by-1.0": "CC BY 1.0"}

S3_BASE = "https://inaturalist-open-data.s3.amazonaws.com"
METADATA_FILES = ("taxa.csv.gz", "observations.csv.gz",
                  "observers.csv.gz", "photos.csv.gz")
# iNaturalist taxon ids: 1 = Animalia, 2 = Chordata, 3 = Aves.
AVES_TAXON_ID = "3"
# North-America bounding box (degrees).
NA_LAT = (14.0, 72.0)
NA_LON = (-170.0, -52.0)

COMMONS_API = "https://commons.wikimedia.org/w/api.php"
USER_AGENT = ("ToolCrateWildlifeTrain/1.0 (train-our-own dataset builder; "
              "contact: anand@appcules.com)")

MANIFEST_COLUMNS = ["photo_id", "file", "species", "scientific_name",
                    "common_name", "license", "photographer", "source",
                    "source_url"]


# ---------------------------------------------------------------------------
# Pure helpers (covered by --self-test, no I/O)
# ---------------------------------------------------------------------------

def normalize_license(value):
    """Normalise a license string to a comparable short code.

    Accepts iNaturalist short codes (``cc-by``) and Commons-style forms
    (``CC BY 4.0``). Returns "" for missing/unknown values.
    """
    if not value:
        return ""
    v = value.strip().lower()
    v = v.replace("cc by-nc", "cc-by-nc").replace("cc by-sa", "cc-by-sa")
    v = v.replace("cc by-nd", "cc-by-nd").replace("cc by", "cc-by")
    v = re.sub(r"\s+", "-", v)
    v = v.replace("cc-zero", "cc0").replace("cc0-1-0", "cc0-1.0")
    return v


def is_allowed_license(value):
    """True only for CC0 / CC BY. Everything else — NC, SA, ND,
    all-rights-reserved, unknown — is rejected."""
    return normalize_license(value) in ALLOWED_LICENSES


def license_display(value):
    return LICENSE_DISPLAY.get(normalize_license(value), value or "unknown")


def is_research_grade(value):
    return (value or "").strip().lower() in {"research", "research_grade"}


def slugify_name(name):
    """'Scarlet Tanager' -> 'scarlet_tanager'. Falls back to the
    scientific name when there is no common name."""
    if not name:
        return ""
    s = name.strip().lower()
    s = re.sub(r"[^a-z0-9]+", "_", s).strip("_")
    return s


def in_north_america(lat, lon):
    try:
        la, lo = float(lat), float(lon)
    except (TypeError, ValueError):
        return False
    return NA_LAT[0] <= la <= NA_LAT[1] and NA_LON[0] <= lo <= NA_LON[1]


def is_aves_species(taxon):
    """taxon is a dict-like row from taxa.csv. A species is Aves when
    rank == species and its ancestry chain contains taxon 3 (Aves).
    Falls back to a literal class column if the file ever gains one."""
    rank = (taxon.get("rank") or "").strip().lower()
    if taxon.get("class"):
        return rank == "species" and taxon["class"].strip().lower() in {
            "aves", "birds"}
    if rank == "species":
        ancestry = (taxon.get("ancestry") or "")
        return AVES_TAXON_ID in ancestry.split("/")
    # Rank column missing/renamed: rank_level 10 == species in iNaturalist.
    try:
        return int(taxon.get("rank_level") or 0) == 10 and \
            AVES_TAXON_ID in (taxon.get("ancestry") or "").split("/")
    except ValueError:
        return False


def species_label(common_name, scientific_name):
    """Label slug for a species. Common-name slug first — that is what
    the golden test set uses (scarlet_tanager, northern_cardinal, ...) —
    so evaluation labels line up without a mapping table."""
    return slugify_name(common_name) or slugify_name(scientific_name)


def detect_delimiter(header_line):
    """The iNaturalist metadata files are tab-separated; sniff so a
    future comma-separated export still parses instead of failing
    silently with one giant column."""
    return "\t" if "\t" in header_line else ","


def require_columns(header, required, filename):
    missing = [c for c in required if c not in header]
    if missing:
        raise SystemExit(
            "ERROR: %s is missing required column(s) %s.\n"
            "  Actual header: %s\n"
            "  iNaturalist renamed a column — update the REQUIRED list in "
            "build_dataset.py (and this message) instead of guessing."
            % (filename, missing, header))


def pick_column(header, *names):
    """First of `names` present in header, else None. The photos file's
    license column is `license` in the published SQL schema even though
    the Phase 0 report (§6) called it `license_code` — accept either."""
    for n in names:
        if n in header:
            return n
    return None


# ---------------------------------------------------------------------------
# HTTP helpers (stdlib urllib, public bucket — no credentials)
# ---------------------------------------------------------------------------

def http_get(url, dest_path=None, timeout=60, retries=3):
    """GET a URL, optionally streaming it to dest_path. Returns bytes when
    no dest_path is given. Retries transient failures with backoff."""
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    last_err = None
    for attempt in range(1, retries + 1):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                if dest_path:
                    total = int(resp.headers.get("Content-Length") or 0)
                    done = 0
                    with open(dest_path, "wb") as fh:
                        while True:
                            chunk = resp.read(1024 * 256)
                            if not chunk:
                                break
                            fh.write(chunk)
                            done += len(chunk)
                    if total and done != total:
                        raise IOError("short download: %d of %d bytes"
                                      % (done, total))
                    return dest_path
                return resp.read()
        except (urllib.error.URLError, IOError, TimeoutError) as e:
            last_err = e
            if attempt < retries:
                time.sleep(2 ** attempt)
    raise IOError("GET %s failed after %d attempts: %s"
                  % (url, retries, last_err))


def ensure_metadata(data_dir):
    """Download the four metadata .csv.gz files if not already present.
    ~4.5 GB total (photos 2.9 GB, observations 1.6 GB, taxa 26 MB,
    observers 4 MB). Skips files already on disk."""
    meta_dir = os.path.join(data_dir, "metadata")
    os.makedirs(meta_dir, exist_ok=True)
    paths = {}
    for name in METADATA_FILES:
        dest = os.path.join(meta_dir, name)
        if os.path.exists(dest) and os.path.getsize(dest) > 0:
            print("metadata: %s already present, skipping download" % name)
        else:
            url = "%s/%s" % (S3_BASE, name)
            print("metadata: downloading %s ..." % url)
            http_get(url, dest)
            print("metadata: %s -> %s (%.1f GB)"
                  % (name, dest, os.path.getsize(dest) / 1e9))
        paths[name] = dest
    return paths


def open_csv_gz(path):
    """Yield dict rows from a (possibly gzipped) delimited metadata file,
    validating the header first. Streams — the photos file is ~7.6 GB
    extracted and is never loaded into memory."""
    opener = gzip.open if path.endswith(".gz") else open
    fh = opener(path, "rt", encoding="utf-8", errors="replace", newline="")
    first = fh.readline()
    if not first:
        raise SystemExit("ERROR: %s is empty" % path)
    delim = detect_delimiter(first)
    fh.seek(0)
    reader = csv.DictReader(fh, delimiter=delim)
    return fh, reader


# ---------------------------------------------------------------------------
# Pipeline stages
# ---------------------------------------------------------------------------

def load_taxa(path):
    """Return {taxon_id: {scientific, common, rank, ancestry}} for Aves
    species only, plus the count of taxa rows seen."""
    print("taxa: reading %s ..." % path)
    fh, reader = open_csv_gz(path)
    header = reader.fieldnames or []
    require_columns(header, ["taxon_id", "rank", "name"], path)
    name_col = pick_column(header, "common_name")
    aves = {}
    seen = 0
    with fh:
        for row in reader:
            seen += 1
            taxon = {
                "rank": row.get("rank") or "",
                "rank_level": row.get("rank_level") or "",
                "ancestry": row.get("ancestry") or "",
                "class": row.get("class") or "",
            }
            if not is_aves_species(taxon):
                continue
            tid = (row.get("taxon_id") or "").strip()
            if not tid:
                continue
            aves[tid] = {
                "scientific": (row.get("name") or "").strip(),
                "common": (row.get(name_col) or "").strip()
                          if name_col else "",
            }
    print("taxa: %d rows, %d Aves species" % (seen, len(aves)))
    return aves


def load_observers(path):
    """Return {observer_id: display name} — name if present, else login.
    Used for the CC BY attribution strings."""
    print("observers: reading %s ..." % path)
    fh, reader = open_csv_gz(path)
    header = reader.fieldnames or []
    require_columns(header, ["observer_id"], path)
    login_col = pick_column(header, "login")
    name_col = pick_column(header, "name")
    observers = {}
    with fh:
        for row in reader:
            oid = (row.get("observer_id") or "").strip()
            if not oid:
                continue
            display = ""
            if name_col:
                display = (row.get(name_col) or "").strip()
            if not display and login_col:
                display = (row.get(login_col) or "").strip()
            observers[oid] = display or ("observer %s" % oid)
    print("observers: %d observers" % len(observers))
    return observers


def stage_observations(path, aves_taxa, db_path):
    """Stream observations.csv.gz into SQLite: keep research-grade
    observations of Aves species inside the North-America box.
    Returns the number of staged observations."""
    print("observations: staging research-grade Aves in North America ...")
    if os.path.exists(db_path):
        os.remove(db_path)
    conn = sqlite3.connect(db_path)
    conn.execute("CREATE TABLE obs (observation_uuid TEXT PRIMARY KEY, "
                 "taxon_id TEXT, observer_id TEXT)")
    fh, reader = open_csv_gz(path)
    header = reader.fieldnames or []
    require_columns(header, ["observation_uuid", "taxon_id",
                             "quality_grade", "latitude", "longitude"], path)
    kept = 0
    batch = []
    with fh:
        for i, row in enumerate(reader, 1):
            if not is_research_grade(row.get("quality_grade")):
                continue
            tid = (row.get("taxon_id") or "").strip()
            if tid not in aves_taxa:
                continue
            if not in_north_america(row.get("latitude"),
                                    row.get("longitude")):
                continue
            uuid = (row.get("observation_uuid") or "").strip()
            if not uuid:
                continue
            batch.append((uuid, tid, (row.get("observer_id") or "").strip()))
            if len(batch) >= 10000:
                conn.executemany("INSERT OR IGNORE INTO obs VALUES (?,?,?)",
                                 batch)
                kept += len(batch)
                batch = []
            if i % 5000000 == 0:
                print("  observations: %d rows scanned, %d kept" % (i, kept))
    if batch:
        conn.executemany("INSERT OR IGNORE INTO obs VALUES (?,?,?)", batch)
        kept += len(batch)
    conn.execute("CREATE INDEX idx_obs_taxon ON obs(taxon_id)")
    conn.commit()
    conn.close()
    print("observations: staged %d qualifying observations" % kept)
    return kept


def count_candidates(path, aves_taxa, db_path):
    """Stream photos.csv.gz; for each photo whose license passes the gate
    and whose observation was staged, record it as a candidate.
    Returns {species_slug: count} and the total candidate count."""
    print("photos: scanning for license-clean candidates ...")
    conn = sqlite3.connect(db_path)
    conn.execute("CREATE TABLE IF NOT EXISTS candidates ("
                 "photo_id INTEGER PRIMARY KEY, extension TEXT, "
                 "observation_uuid TEXT, species_slug TEXT, license TEXT, "
                 "observer_id TEXT)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_cand_species "
                 "ON candidates(species_slug)")
    fh, reader = open_csv_gz(path)
    header = reader.fieldnames or []
    license_col = pick_column(header, "license", "license_code")
    if license_col is None:
        raise SystemExit("ERROR: %s has no license/license_code column.\n"
                         "  Actual header: %s" % (path, header))
    require_columns(header, ["photo_id", "observation_uuid"], path)
    ext_col = pick_column(header, "extension")
    obs_id_col = pick_column(header, "observer_id")
    counts = {}
    batch = []
    seen = 0
    with fh:
        for row in reader:
            seen += 1
            if not is_allowed_license(row.get(license_col)):
                continue
            uuid = (row.get("observation_uuid") or "").strip()
            if not uuid:
                continue
            hit = conn.execute(
                "SELECT taxon_id, observer_id FROM obs WHERE "
                "observation_uuid = ?", (uuid,)).fetchone()
            if hit is None:
                continue
            taxon = aves_taxa[hit[0]]
            slug = species_label(taxon["common"], taxon["scientific"])
            if not slug:
                continue
            pid = (row.get("photo_id") or "").strip()
            if not pid:
                continue
            observer_id = (row.get(obs_id_col) or "").strip() \
                if obs_id_col else (hit[1] or "")
            batch.append((int(pid),
                          (row.get(ext_col) or "jpg").strip().lower(),
                          uuid, slug, normalize_license(row.get(license_col)),
                          observer_id))
            counts[slug] = counts.get(slug, 0) + 1
            if len(batch) >= 10000:
                conn.executemany(
                    "INSERT OR IGNORE INTO candidates VALUES (?,?,?,?,?,?)",
                    batch)
                batch = []
            if seen % 10000000 == 0:
                print("  photos: %d rows scanned, %d candidates"
                      % (seen, sum(counts.values())))
    if batch:
        conn.executemany(
            "INSERT OR IGNORE INTO candidates VALUES (?,?,?,?,?,?)", batch)
    conn.commit()
    conn.close()
    print("photos: %d rows scanned, %d license-clean candidates across "
          "%d species" % (seen, sum(counts.values()), len(counts)))
    return counts


def select_species(counts, max_species, min_per_species, species_file=None):
    """Pick the target species list: top `max_species` by usable-photo
    count, dropping species under `min_per_species`. An explicit
    --species-file (one slug per line) overrides the ranking."""
    if species_file:
        wanted = [ln.strip() for ln in open(species_file)
                  if ln.strip() and not ln.startswith("#")]
        selected = [(s, counts.get(s, 0)) for s in wanted]
        missing = [s for s, c in selected if c == 0]
        if missing:
            print("WARNING: %d species from --species-file have no usable "
                  "photos and will be skipped: %s"
                  % (len(missing), missing[:10]))
        return [(s, c) for s, c in selected if c >= min_per_species]
    ranked = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    eligible = [(s, c) for s, c in ranked if c >= min_per_species]
    print("species: %d species have >= %d usable photos; selecting top %d"
          % (len(eligible), min_per_species, max_species))
    return eligible[:max_species]


# ---------------------------------------------------------------------------
# Download pass + manifest / attribution
# ---------------------------------------------------------------------------

def photo_url(photo_id, extension, size="medium"):
    return "%s/photos/%s/%s.%s" % (S3_BASE, photo_id, size, extension)


def download_one(url, dest):
    """Download one photo with retries. Returns True on success.
    Verifies the response looks like an image and is non-trivial."""
    tmp = dest + ".part"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=60) as resp:
            ctype = (resp.headers.get("Content-Type") or "")
            if not ctype.startswith("image/"):
                return False
            with open(tmp, "wb") as fh:
                while True:
                    chunk = resp.read(1024 * 256)
                    if not chunk:
                        break
                    fh.write(chunk)
        if os.path.getsize(tmp) < 1024:
            os.remove(tmp)
            return False
        os.replace(tmp, dest)
        return True
    except Exception:
        try:
            if os.path.exists(tmp):
                os.remove(tmp)
        except OSError:
            pass
        return False


def load_manifest(manifest_path):
    """Existing manifest rows (for resume) as {photo_id: row}."""
    rows = {}
    if os.path.exists(manifest_path):
        with open(manifest_path, newline="", encoding="utf-8") as fh:
            for row in csv.DictReader(fh):
                rows[row["photo_id"]] = row
    return rows


def candidates_ready(db_path):
    """True when the DB already holds a populated candidates table —
    i.e. a previous run got through the metadata scan, so --resume can
    skip re-streaming observations.csv.gz + photos.csv.gz."""
    if not os.path.exists(db_path):
        return False
    try:
        conn = sqlite3.connect(db_path)
        n = conn.execute("SELECT COUNT(*) FROM candidates").fetchone()[0]
        conn.close()
        return n > 0
    except sqlite3.Error:
        return False


def load_species_list(path):
    """[(slug, usable_count)] from a species_list.csv written by an
    earlier run."""
    selected = []
    with open(path, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            selected.append((row["species"], int(row["usable_photos"])))
    return selected


def write_species_list(path, selected, aves_taxa):
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["species", "scientific_name", "common_name",
                    "usable_photos"])
        by_slug = {}
        for tid, t in aves_taxa.items():
            by_slug.setdefault(species_label(t["common"], t["scientific"]),
                               t)
        for slug, count in selected:
            t = by_slug.get(slug, {})
            w.writerow([slug, t.get("scientific", ""),
                        t.get("common", ""), count])


def write_attribution(path, manifest_rows):
    """ATTRIBUTION.md — the CC BY credits file, generated from the
    manifest. Format follows iNaturalist's own guidance: CC0 photos are
    'Name, no rights reserved (CC0)'; CC BY photos are
    '© Name, some rights reserved (CC BY …)'."""
    by_license = {}
    for row in manifest_rows:
        by_license.setdefault(row["license"], []).append(row)
    lines = ["# Photo credits — ToolCrate Wildlife & Bird Finder training set",
             "",
             "Training photos are used under their Creative Commons licences. "
             "Every photo below is CC0 or CC BY — no BY-NC, BY-SA, or "
             "all-rights-reserved photo is in this set.",
             ""]
    for lic in sorted(by_license):
        rows = by_license[lic]
        lines.append("## %s (%d photos)" % (license_display(lic), len(rows)))
        lines.append("")
        seen = {}
        for row in rows:
            key = (row["photographer"], row["source_url"])
            seen[key] = seen.get(key, 0) + 1
        for (photographer, url), n in sorted(seen.items()):
            if lic.startswith("cc0"):
                credit = "%s, no rights reserved (CC0)" % photographer
            else:
                credit = "© %s, some rights reserved (%s)" % (
                    photographer, license_display(lic))
            lines.append("- %s — %s (%d photo%s)"
                         % (credit, url, n, "s" if n != 1 else ""))
        lines.append("")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))


def download_selected(db_path, selected, aves_taxa, observers, data_dir,
                      size="medium", cap=200, workers=8, limit=None):
    """Download up to `cap` photos per selected species (deterministic
    order by photo_id, so re-runs pick the same set). Writes manifest.csv
    incrementally and returns the manifest rows."""
    images_dir = os.path.join(data_dir, "images")
    manifest_path = os.path.join(data_dir, "manifest.csv")
    os.makedirs(images_dir, exist_ok=True)
    existing = load_manifest(manifest_path)
    by_slug = {}
    for tid, t in aves_taxa.items():
        by_slug.setdefault(species_label(t["common"], t["scientific"]), t)
    conn = sqlite3.connect(db_path)
    jobs = []  # (photo_id, ext, slug, license, observer_id)
    for slug, _count in selected:
        rows = conn.execute(
            "SELECT photo_id, extension, license, observer_id FROM "
            "candidates WHERE species_slug = ? ORDER BY photo_id LIMIT ?",
            (slug, cap)).fetchall()
        for pid, ext, lic, oid in rows:
            if str(pid) in existing:
                continue
            jobs.append((pid, ext, slug, lic, oid))
    conn.close()
    if limit:
        jobs = jobs[:limit]
    print("download: %d photos to fetch (%d species, cap %d/species, "
          "skipping %d already in manifest)"
          % (len(jobs), len(selected), cap, len(existing)))
    manifest_rows = list(existing.values())
    lock = threading.Lock()
    done = [0]
    failed = [0]

    def fetch(job):
        pid, ext, slug, lic, oid = job
        dest_dir = os.path.join(images_dir, slug)
        os.makedirs(dest_dir, exist_ok=True)
        dest = os.path.join(dest_dir, "%s.jpg" % pid)
        if os.path.exists(dest) and os.path.getsize(dest) > 1024:
            ok = True
        else:
            ok = download_one(photo_url(pid, ext, size), dest)
        with lock:
            if ok:
                t = by_slug.get(slug, {})
                photographer = observers.get(oid or "", "") or \
                    ("observer %s" % oid if oid else "unknown")
                manifest_rows.append({
                    "photo_id": str(pid),
                    "file": os.path.join("images", slug,
                                         "%s.jpg" % pid),
                    "species": slug,
                    "scientific_name": t.get("scientific", ""),
                    "common_name": t.get("common", ""),
                    "license": lic,
                    "photographer": photographer,
                    "source": "inaturalist",
                    "source_url": "https://www.inaturalist.org/photos/%s"
                                  % pid,
                })
                done[0] += 1
            else:
                failed[0] += 1
            n = done[0] + failed[0]
            if n % 500 == 0:
                print("  download: %d/%d (%d failed)"
                      % (n, len(jobs), failed[0]))

    with ThreadPoolExecutor(max_workers=workers) as pool:
        list(pool.map(fetch, jobs))
    # Rewrite the manifest whole (dedupe by photo_id, sorted for stability).
    deduped = {}
    for row in manifest_rows:
        deduped[row["photo_id"]] = row
    rows = [deduped[k] for k in sorted(deduped, key=lambda x: int(x))]
    with open(manifest_path, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=MANIFEST_COLUMNS)
        w.writeheader()
        w.writerows(rows)
    print("download: %d succeeded, %d failed; manifest has %d rows"
          % (done[0], failed[0], len(rows)))
    return rows


# ---------------------------------------------------------------------------
# Wikimedia Commons supplement (documented hook — see module docstring)
# ---------------------------------------------------------------------------

def commons_license_ok(extmetadata):
    """True only for CC0 / CC BY / public-domain Commons files."""
    lic = (extmetadata.get("LicenseShortName", {}).get("value") or "")
    v = lic.strip().lower()
    if v in {"cc0", "public domain"}:
        return True
    return v.startswith("cc by") and not any(
        bad in v for bad in ("nc", "sa", "nd"))


def commons_artist(extmetadata):
    raw = (extmetadata.get("Artist", {}).get("value") or "").strip()
    text = re.sub(r"<[^>]+>", "", html.unescape(raw)).strip()
    return text or "unknown"


def fetch_commons(commons_file, data_dir, manifest_rows):
    """Append Commons photos listed in `commons_file` (TSV:
    species-slug <TAB> File title). Returns the new manifest rows."""
    with open(commons_file, encoding="utf-8") as fh:
        wanted = []
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            slug, _, title = line.partition("\t")
            if not slug or not title:
                print("commons: skipping malformed line: %r" % line)
                continue
            wanted.append((slug.strip(), title.strip()))
    if not wanted:
        print("commons: no entries in %s" % commons_file)
        return []
    titles = "|".join("File:%s" % t if not t.lower().startswith("file:")
                      else t for _, t in wanted)
    params = {
        "action": "query", "format": "json", "formatversion": "2",
        "prop": "imageinfo", "iiprop": "url|extmetadata",
        "iiurlwidth": "800", "titles": titles,
    }
    url = COMMONS_API + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = json.load(resp)
    new_rows = []
    images_dir = os.path.join(data_dir, "images")
    for (slug, _title), page in zip(
            wanted, data.get("query", {}).get("pages", [])):
        info = (page.get("imageinfo") or [{}])[0]
        meta = info.get("extmetadata") or {}
        if "missing" in page or not info.get("thumburl"):
            print("commons: %s not found, skipping" % _title)
            continue
        if not commons_license_ok(meta):
            lic = (meta.get("LicenseShortName", {}).get("value")
                   or "unknown")
            print("commons: %s rejected — license %r is not CC0/CC BY"
                  % (_title, lic))
            continue
        dest_dir = os.path.join(images_dir, slug)
        os.makedirs(dest_dir, exist_ok=True)
        fname = re.sub(r"[^A-Za-z0-9_.-]", "_",
                       os.path.basename(page.get("title", _title)))
        dest = os.path.join(dest_dir, "commons_" + fname)
        if not (os.path.exists(dest) and os.path.getsize(dest) > 1024):
            if not download_one(info["thumburl"], dest):
                print("commons: download failed for %s" % _title)
                continue
        lic = normalize_license(
            meta.get("LicenseShortName", {}).get("value") or "")
        new_rows.append({
            "photo_id": "commons:%s" % page.get("pageid", fname),
            "file": os.path.relpath(dest, data_dir),
            "species": slug,
            "scientific_name": "",
            "common_name": "",
            "license": lic,
            "photographer": commons_artist(meta),
            "source": "commons",
            "source_url": info.get("descriptionurl", ""),
        })
    if new_rows:
        manifest_path = os.path.join(data_dir, "manifest.csv")
        all_rows = manifest_rows + new_rows
        deduped = {r["photo_id"]: r for r in all_rows}
        rows = sorted(deduped.values(), key=lambda r: r["photo_id"])
        with open(manifest_path, "w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=MANIFEST_COLUMNS)
            w.writeheader()
            w.writerows(rows)
        print("commons: added %d photos" % len(new_rows))
    return new_rows


# ---------------------------------------------------------------------------
# Self-test (no network, no GPU) and CLI
# ---------------------------------------------------------------------------

def self_test():
    """Exercise the pure filter/selection logic on synthetic rows.
    Run: python3 build_dataset.py --self-test"""
    failures = []

    def check(name, cond):
        print(("PASS  " if cond else "FAIL  ") + name)
        if not cond:
            failures.append(name)

    check("cc-by allowed", is_allowed_license("cc-by"))
    check("CC0 allowed", is_allowed_license("CC0"))
    check("CC BY 4.0 allowed", is_allowed_license("CC BY 4.0"))
    check("cc-by-nc rejected", not is_allowed_license("cc-by-nc"))
    check("cc-by-sa rejected", not is_allowed_license("cc-by-sa"))
    check("cc-by-nd rejected", not is_allowed_license("cc-by-nd"))
    check("all rights reserved rejected",
          not is_allowed_license("all rights reserved"))
    check("empty license rejected", not is_allowed_license(""))
    check("license column alias: license_code picked",
          pick_column(["photo_id", "license_code"], "license",
                      "license_code") == "license_code")
    check("research grade (research)", is_research_grade("research"))
    check("research grade (research_grade)",
          is_research_grade("research_grade"))
    check("needs_id not research", not is_research_grade("needs_id"))
    check("slugify common name",
          slugify_name("Scarlet Tanager") == "scarlet_tanager")
    check("species label prefers common name",
          species_label("Scarlet Tanager", "Piranga olivacea")
          == "scarlet_tanager")
    check("species label falls back to scientific name",
          species_label("", "Piranga olivacea") == "piranga_olivacea")
    check("NA bbox accepts Texas", in_north_america(31.0, -100.0))
    check("NA bbox accepts Alaska", in_north_america(64.0, -152.0))
    check("NA bbox accepts Hawaii", in_north_america(20.0, -155.0))
    check("NA bbox rejects Sydney", not in_north_america(-33.9, 151.2))
    check("NA bbox rejects London", not in_north_america(51.5, -0.1))
    check("Aves species detected",
          is_aves_species({"rank": "species", "rank_level": "10",
                           "ancestry": "48460/1/2/3/573/574/712/713",
                           "class": ""}))
    check("mammal species not Aves",
          not is_aves_species({"rank": "species", "rank_level": "10",
                               "ancestry": "48460/1/2/166/200/300",
                               "class": ""}))
    check("genus rank not a species",
          not is_aves_species({"rank": "genus", "rank_level": "20",
                               "ancestry": "48460/1/2/3/573",
                               "class": ""}))
    counts = {"scarlet_tanager": 120, "rare_warbler": 8,
              "american_robin": 400, "house_finch": 15}
    sel = select_species(counts, max_species=2, min_per_species=15)
    check("selection caps species and drops thin ones",
          sel == [("american_robin", 400), ("scarlet_tanager", 120)])
    sel = select_species(counts, max_species=300, min_per_species=15)
    check("selection keeps >= min species",
          [s for s, _ in sel] == ["american_robin", "scarlet_tanager",
                                  "house_finch"])
    if failures:
        print("SELF-TEST: %d failure(s)" % len(failures))
        return 1
    print("SELF-TEST: all checks passed")
    return 0


def build_parser():
    p = argparse.ArgumentParser(
        description="Build the license-clean (CC0/CC BY only) training "
                    "set for the ToolCrate Wildlife & Bird Finder.")
    p.add_argument("--data-dir", default="training/data",
                   help="working/output directory (default: training/data)")
    p.add_argument("--max-species", type=int, default=300,
                   help="target species count (default: 300)")
    p.add_argument("--min-per-species", type=int, default=15,
                   help="drop species with fewer usable photos "
                        "(default: 15)")
    p.add_argument("--max-per-species", type=int, default=200,
                   help="cap photos per species (default: 200)")
    p.add_argument("--size", default="medium", choices=["medium", "large"],
                   help="iNaturalist photo size: medium 500px (default) "
                        "or large 1024px")
    p.add_argument("--workers", type=int, default=8,
                   help="parallel photo downloads (default: 8)")
    p.add_argument("--limit", type=int, default=0,
                   help="download at most N photos (smoke runs)")
    p.add_argument("--species-file",
                   help="one species slug per line; overrides the "
                        "top-N ranking")
    p.add_argument("--commons-file",
                   help="TSV of species-slug <TAB> Commons file title "
                        "for the optional supplement")
    p.add_argument("--metadata-only", action="store_true",
                   help="download metadata + build candidate counts only, "
                        "no photo downloads")
    p.add_argument("--skip-download", action="store_true",
                   help="alias for --metadata-only")
    p.add_argument("--resume", action="store_true",
                   help="resume an interrupted run: reuse the existing "
                        "observations.sqlite candidates table + "
                        "species_list.csv instead of re-streaming the "
                        "metadata; photo downloads already skip files "
                        "listed in manifest.csv")
    p.add_argument("--dry-run", action="store_true",
                   help="print the plan and exit; downloads nothing")
    p.add_argument("--self-test", action="store_true",
                   help="run the built-in logic checks and exit")
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    if args.self_test:
        return self_test()
    data_dir = args.data_dir
    if args.dry_run:
        print("DRY RUN — no downloads, no writes.")
        print("  source:   %s (public bucket, no AWS account needed)"
              % S3_BASE)
        print("  metadata: %s (%.1f GB compressed)"
              % (", ".join(METADATA_FILES), 4.5))
        print("  filters:  license in {cc0, cc-by} ONLY; research-grade; "
              "Aves species; North-America box lat %.0f..%.0f lon %.0f..%.0f"
              % (NA_LAT[0], NA_LAT[1], NA_LON[0], NA_LON[1]))
        print("  species:  top %d with >= %d photos, cap %d photos/species"
              % (args.max_species, args.min_per_species,
                 args.max_per_species))
        print("  photos:   %s size via %s" % (args.size, S3_BASE))
        print("  outputs:  %s/{images, manifest.csv, species_list.csv, "
              "ATTRIBUTION.md}" % data_dir)
        print("  expected yield (planning): 25k-60k images")
        return 0
    os.makedirs(data_dir, exist_ok=True)
    paths = ensure_metadata(data_dir)
    aves_taxa = load_taxa(paths["taxa.csv.gz"])
    observers = load_observers(paths["observers.csv.gz"])
    db_path = os.path.join(data_dir, "observations.sqlite")
    species_list_path = os.path.join(data_dir, "species_list.csv")
    if args.resume and candidates_ready(db_path) and \
            os.path.exists(species_list_path):
        print("resume: reusing staged candidates + species list "
              "(skipping the metadata re-scan)")
        selected = load_species_list(species_list_path)
    else:
        if args.resume:
            print("resume: no resumable state found (need a populated "
                  "candidates table + species_list.csv) — running the "
                  "full metadata pass")
        stage_observations(paths["observations.csv.gz"], aves_taxa, db_path)
        counts = count_candidates(paths["photos.csv.gz"], aves_taxa, db_path)
        selected = select_species(counts, args.max_species,
                                  args.min_per_species, args.species_file)
    if not selected:
        print("ERROR: no species selected — check the filters/counts above")
        return 1
    write_species_list(os.path.join(data_dir, "species_list.csv"),
                       selected, aves_taxa)
    if args.metadata_only or args.skip_download:
        print("metadata-only run: stopping before photo downloads. "
              "Re-run without --metadata-only to download.")
        return 0
    rows = download_selected(db_path, selected, aves_taxa, observers,
                             data_dir, size=args.size,
                             cap=args.max_per_species,
                             workers=args.workers,
                             limit=args.limit or None)
    if args.commons_file:
        new_rows = fetch_commons(args.commons_file, data_dir, rows)
        rows = rows + new_rows
    write_attribution(os.path.join(data_dir, "ATTRIBUTION.md"), rows)
    print("DONE: %d photos, %d species -> %s"
          % (len(rows), len(selected), data_dir))
    print("Next: python3 training/train.py --manifest %s/manifest.csv "
          "--data-root %s" % (data_dir, data_dir))
    return 0


if __name__ == "__main__":
    sys.exit(main())
