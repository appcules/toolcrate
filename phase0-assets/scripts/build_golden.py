#!/usr/bin/env python3
"""Build the Phase-0 golden test set from Wikimedia Commons.

Only images whose Commons extmetadata license is CC0, CC BY (any version),
or Public domain are accepted (per task spec — no BY-SA, no NC, no ND).
Writes images to ../golden/ and a manifest.csv with file, label,
source page URL, and license for every image.
"""
import csv, json, os, re, sys, time, urllib.parse, urllib.request

API = "https://commons.wikimedia.org/w/api.php"
UA = {"User-Agent": "ToolCratePhase0/1.0 (golden-set builder; contact: anand@appcules.com)"}
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "golden")
os.makedirs(OUT, exist_ok=True)

# (label, commons search query, wanted count)
TARGETS = [
    # Tanagers
    ("scarlet_tanager",      "Piranga olivacea",      3),
    ("summer_tanager",       "Piranga rubra",         3),
    ("western_tanager",      "Piranga ludoviciana",   3),
    ("hepatic_tanager",      "Piranga flava",         3),
    # Classic confusables
    ("northern_cardinal",    "Cardinalis cardinalis", 3),
    ("baltimore_oriole",     "Icterus galbula",       3),
    ("american_robin",       "Turdus migratorius",    3),
    ("purple_finch",         "Haemorhous purpureus",  2),
    ("house_finch",          "Haemorhous mexicanus",  2),
    ("vermilion_flycatcher", "Pyrocephalus rubinus",  3),
    # Other common NA birds
    ("blue_jay",             "Cyanocitta cristata",   2),
    ("american_goldfinch",   "Spinus tristis",        2),
    ("mallard",              "Anas platyrhynchos",    2),
    ("canada_goose",         "Branta canadensis",     2),
    ("bald_eagle",           "Haliaeetus leucocephalus", 2),
    ("ruby_throated_hummingbird", "Archilochus colubris", 2),
    # Non-bird negatives
    ("neg_person",    "portrait of a person face", 2),
    ("neg_landscape", "mountain landscape valley", 2),
    ("neg_dog",       "Labrador retriever dog",    2),
    ("neg_cat",       "domestic cat sitting",      1),
    ("neg_squirrel",  "Sciurus carolinensis",      1),
    ("neg_car",       "automobile street parked",  1),
    ("neg_flower",    "sunflower bloom close-up",  1),
]

def license_ok(short):
    if not short:
        return False
    s = short.strip()
    return s == "CC0" or s.startswith("CC0 ") or s.startswith("CC BY ") \
        or s == "CC BY" or s == "Public domain" or s.startswith("PD-")

def api(params):
    params = dict(params, format="json")
    url = API + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)

def clean_html(s):
    return re.sub(r"<[^>]+>", "", s or "").strip()

def main():
    manifest_path = os.path.join(OUT, "manifest.csv")
    rows, seen_titles = [], set()
    for label, query, want in TARGETS:
        got, cont, tried = 0, None, 0
        while got < want and tried < 40:
            params = {
                "action": "query", "generator": "search",
                "gsrsearch": f"{query} filetype:bitmap",
                "gsrnamespace": 6, "gsrlimit": 20,
                "prop": "imageinfo",
                "iiprop": "url|size|extmetadata", "iiurlwidth": 800,
            }
            if cont:
                params["gsroffset"] = cont
            data = api(params)
            pages = (data.get("query") or {}).get("pages") or {}
            for p in pages.values():
                if got >= want:
                    break
                tried += 1
                title = p.get("title", "")
                if title in seen_titles:
                    continue
                ii = (p.get("imageinfo") or [{}])[0]
                em = ii.get("extmetadata") or {}
                lic = (em.get("LicenseShortName") or {}).get("value", "")
                if not license_ok(lic):
                    continue
                if ii.get("width", 0) < 400:  # skip tiny images
                    continue
                thumb = ii.get("thumburl") or ii.get("url")
                ext = os.path.splitext(urllib.parse.urlparse(ii["url"]).path)[1].lower()
                if ext not in (".jpg", ".jpeg", ".png"):
                    ext = ".jpg"
                fname = f"{label}_{got+1:02d}{ext}"
                req = urllib.request.Request(thumb, headers=UA)
                with urllib.request.urlopen(req, timeout=60) as r:
                    blob = r.read()
                with open(os.path.join(OUT, fname), "wb") as f:
                    f.write(blob)
                seen_titles.add(title)
                rows.append({
                    "file": fname, "label": label,
                    "source_page": ii.get("descriptionurl", ""),
                    "license": lic,
                    "artist": clean_html((em.get("Artist") or {}).get("value", ""))[:120],
                    "bytes": len(blob),
                })
                got += 1
            cont = ((data.get("continue") or {}).get("gsroffset"))
            if not cont:
                break
            time.sleep(0.3)
        print(f"{label}: {got}/{want}")
        time.sleep(0.3)
    with open(manifest_path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["file", "label", "source_page", "license", "artist", "bytes"])
        w.writeheader()
        w.writerows(rows)
    print(f"TOTAL: {len(rows)} images, manifest at {manifest_path}")

if __name__ == "__main__":
    main()
