#!/usr/bin/env python3
"""Offline candidate dictionary compiler. Never reads or writes learner data."""
import argparse
import collections
import csv
import gzip
import hashlib
import json
import pathlib
import unicodedata

LEVELS = ("A1", "A2", "B1", "B2", "C1", "C2")
POS = {"adjective": "adj", "adverb": "adv", "determiner": "det", "pronoun": "pron", "preposition": "prep", "conjunction": "conj", "interjection": "intj", "numeral": "num"}
LANGS = ("ru", "pl")
SOURCES = {
    "dictionary": "https://kaikki.org/dictionary/rawdata.html",
    "license": "https://en.wiktionary.org/wiki/Wiktionary:Copyrights",
    "cefr": "https://github.com/openlanguageprofiles/olp-en-cefrj",
    "attribution": "English Wiktionary contributors; extracted with Wiktextract (Tatu Ylonen); CEFR-J Wordlist 1.5 (Yukio Tono, TUFS); Octanove Vocabulary Profile C1/C2 1.0 (Octanove Labs).",
    "dictionary_license": "CC BY-SA 4.0 (subject to third-party content exceptions)",
    "cefrj_terms": "Free research and commercial use with citation",
    "octanove_license": "CC BY-SA 4.0",
}

def norm(value):
    return " ".join(unicodedata.normalize("NFC", value).casefold().split())

def clean(value, limit=500):
    return " ".join(value.split()) if isinstance(value, str) and len(value) <= limit else ""

def glosses(sense):
    return [g for g in (clean(x) for x in sense.get("glosses", [])) if g]

def profiles(paths):
    result = collections.defaultdict(set)
    for path in paths:
        with open(path, encoding="utf-8-sig", newline="") as stream:
            for row in csv.DictReader(stream):
                word, pos, level = norm(row["headword"]), norm(row["pos"]), row["CEFR"].strip()
                if word and pos and level in LEVELS:
                    result[(word, POS.get(pos, pos))].add(level)
    return result

def british_ipa(entry):
    # No IPA inferred from audio names or from US-only / unlabelled pronunciations.
    for sound in entry.get("sounds", []):
        tags = {norm(str(t)) for t in sound.get("tags", [])}
        if tags & {"uk", "british", "received-pronunciation", "rp", "standard-southern-british"}:
            ipa = clean(sound.get("ipa", ""))
            if ipa:
                return ipa
    return ""

def translations(items):
    result = {lang: set() for lang in LANGS}
    for item in items:
        lang = item.get("lang_code") or item.get("code")
        word = clean(item.get("word", ""))
        if lang in result and word:
            result[lang].add(word)
    return result

def compile_entry(entry, levels):
    word = clean(entry.get("word", ""), 300)
    pos = clean(entry.get("pos", ""), 40)
    if entry.get("lang_code") != "en" or not word or not pos:
        return [], 0
    all_senses = entry.get("senses", [])
    selected = [i for i, s in enumerate(all_senses) if glosses(s) and not set(s.get("tags", [])) & {"form-of", "alt-of", "no-gloss"}]
    senses = [all_senses[i] for i in selected]
    positions = {original: filtered for filtered, original in enumerate(selected)}
    gloss_index = collections.defaultdict(set)
    for i, sense in enumerate(all_senses):
        for gloss in glosses(sense):
            gloss_index[norm(gloss)].add(i)
    linked = [list(s.get("translations", [])) for s in senses]
    unmatched = 0
    # English Wiktionary often attaches translations to a free-text translation
    # heading, not a particular dictionary sense. Preserve that source heading
    # verbatim as context, never infer which definition belongs to it.
    contexts = collections.defaultdict(list)
    for item in entry.get("translations", []):
        if (item.get("lang_code") or item.get("code")) not in LANGS:
            continue
        label = clean(item.get("sense", ""))
        matches = gloss_index.get(norm(label), set())
        if len(matches) == 1 and next(iter(matches)) in positions:
            linked[positions[next(iter(matches))]].append(item)
        elif not label and len(all_senses) == 1 and len(senses) == 1:
            linked[0].append(item)
        else:
            unmatched += 1
            if clean(item.get("word", "")):
                contexts[label].append(item)
    rows = []
    for sense, links in zip(senses, linked):
        gs = glosses(sense)
        # Deterministic identity for this source version; not a permanent personal-card ID.
        identity = json.dumps([norm(word), pos, entry.get("etymology_number"), gs], ensure_ascii=False, separators=(",", ":"))
        tid = "wkt:" + hashlib.sha256(identity.encode()).hexdigest()[:32]
        tx = translations(links)
        rows.append({"id": tid, "word": word, "pos": pos, "kind": "definition",
                     "definition": gs[-1], "context": "",
                     "ipa": british_ipa(entry), "translations": {k: sorted(v) for k,v in tx.items()},
                     "levels": sorted(levels, key=LEVELS.index)})
    for label, items in sorted(contexts.items()):
        tx = translations(items)
        if not any(tx.values()):
            continue
        identity = json.dumps([norm(word), pos, entry.get("etymology_number"), "translation-context", label], ensure_ascii=False, separators=(",", ":"))
        tid = "wkt-context:" + hashlib.sha256(identity.encode()).hexdigest()[:32]
        rows.append({"id": tid, "word": word, "pos": pos,
                     "kind": "translation_context" if label else "translation_only",
                     "definition": "", "context": label, "ipa": british_ipa(entry),
                     "translations": {k: sorted(v) for k,v in tx.items()},
                     "levels": sorted(levels, key=LEVELS.index)})
    return rows, unmatched

def compile_dictionary(source, profile_paths, out, extras=()):
    profile = profiles(profile_paths)
    if not profile:
        raise ValueError("Empty CEFR profiles")
    wanted = {w for w, _ in profile} | {norm(w) for w in extras if norm(w)}
    rows = collections.defaultdict(dict)
    unmatched = 0
    opener = gzip.open if str(source).endswith(".gz") else open
    with opener(source, "rt", encoding="utf-8") as stream:
        for line in stream:
            entry = json.loads(line)
            if entry.get("lang_code") != "en":
                continue
            word = norm(entry.get("word", ""))
            if word not in wanted:
                continue
            compiled, missed = compile_entry(entry, profile.get((word, entry.get("pos")), set()))
            unmatched += missed
            for row in compiled:
                prev = rows[word].get(row["id"])
                if prev:
                    for lang in LANGS:
                        prev["translations"][lang] = sorted(set(prev["translations"][lang]) | set(row["translations"][lang]))
                    prev["ipa"] = prev["ipa"] or row["ipa"]
                else:
                    rows[word][row["id"]] = row
    if not rows:
        raise ValueError("No matching English entries; refusing to build empty candidate")
    out = pathlib.Path(out)
    out.mkdir(parents=True, exist_ok=False)
    shards = collections.defaultdict(dict)
    for word, items in sorted(rows.items()):
        bucket = hashlib.sha256(word.encode()).hexdigest()[:3]
        shards[bucket][word] = sorted(items.values(), key=lambda row: ({"definition": 0, "translation_context": 1, "translation_only": 2}[row["kind"]], row["id"]))
    sizes = []
    for bucket, words in sorted(shards.items()):
        data = json.dumps(words, ensure_ascii=False, separators=(",", ":")).encode()
        (out / (bucket + ".json")).write_bytes(data)
        sizes.append(len(data))
    level_stats = {}
    for level in LEVELS:
        keys = {(w, p) for (w, p), ls in profile.items() if level in ls}
        found = [(w,p) for w,p in keys if any(r["pos"] == p and r["kind"] == "definition" for r in rows.get(w, {}).values())]
        counts = {"profile_word_pos": len(keys), "matched": len(found)}
        for lang in LANGS:
            counts[lang] = sum(any(r["pos"] == p and r["translations"][lang] and r["kind"] == "definition" for r in rows[w].values()) for w,p in found)
            counts[lang + "_with_context"] = sum(any(r["pos"] == p and r["translations"][lang] and r["kind"] != "translation_only" for r in rows.get(w, {}).values()) for w,p in keys)
            counts[lang + "_any"] = sum(any(r["pos"] == p and r["translations"][lang] for r in rows.get(w, {}).values()) for w,p in keys)
        counts["british_ipa"] = sum(any(r["pos"] == p and r["ipa"] for r in rows[w].values()) for w,p in found)
        level_stats[level] = counts
    stats = {"format": 2, "sources": SOURCES, "words": len(rows),
             "senses": sum(r["kind"] == "definition" for items in rows.values() for r in items.values()),
             "translation_context_groups": sum(r["kind"] == "translation_context" for items in rows.values() for r in items.values()),
             "translation_only_groups": sum(r["kind"] == "translation_only" for items in rows.values() for r in items.values()),
             "unlinked_ru_pl_translations": unmatched,
             "shards": len(sizes), "bytes": sum(sizes), "largest_shard_bytes": max(sizes),
             "coverage_by_level": level_stats, "extra_words_found": {w: norm(w) in rows for w in extras}}
    (out / "manifest.json").write_text(json.dumps(stats, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    (out / "ATTRIBUTION.txt").write_text("Audit candidate only. Do not serve in production before license and quality review.\n"+SOURCES["attribution"]+"\nDictionary source: "+SOURCES["dictionary"]+"\nWiktionary article source: https://en.wiktionary.org/wiki/<headword> (authors and history on each article).\nTerms: "+SOURCES["license"]+"\nCC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/\nCEFR sources and terms: "+SOURCES["cefr"]+"\nModifications: filtered headwords, normalized keys, selected definitions, UK IPA, explicitly aligned translations and separately labelled translation contexts; level metadata joined by headword/POS; hashed/sharded output. No examples/audio.\n", encoding="utf-8")
    return stats

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=pathlib.Path)
    parser.add_argument("--profile", required=True, type=pathlib.Path, action="append")
    parser.add_argument("--out", required=True, type=pathlib.Path)
    parser.add_argument("--extra", action="append", default=[])
    args = parser.parse_args()
    print(json.dumps(compile_dictionary(args.source, args.profile, args.out, args.extra), ensure_ascii=False, indent=2))
