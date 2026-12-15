import gzip
import importlib.util
import json
import pathlib
import tempfile
import unittest

path = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "compile-vocabulary-reference.py"
spec = importlib.util.spec_from_file_location("compiler", path)
compiler = importlib.util.module_from_spec(spec)
spec.loader.exec_module(compiler)

class VocabularyReferenceTests(unittest.TestCase):
    def entry(self):
        return {"word": "take off", "lang_code": "en", "pos": "verb",
                "sounds": [{"ipa": "/us/", "tags": ["US"]}, {"ipa": "/uk/", "tags": ["UK"]}],
                "senses": [{"glosses": ["remove clothing"], "translations": [{"code": "ru", "word": "снимать"}]},
                           {"glosses": ["begin flight"]}],
                "translations": [{"code": "pl", "word": "startować", "sense": "begin flight"},
                                 {"code": "ru", "word": "непривязанный", "sense": "some other sense"},
                                 {"code": "ru", "word": "неизвестно"}]}
    def test_strict_translation_alignment(self):
        rows, missed = compiler.compile_entry(self.entry(), {"B1"})
        self.assertEqual(missed, 2)
        self.assertEqual(rows[0]["translations"], {"ru": ["снимать"], "pl": []})
        self.assertEqual(rows[1]["translations"], {"ru": [], "pl": ["startować"]})
        self.assertEqual(rows[0]["ipa"], "/uk/")
        self.assertNotEqual(rows[0]["id"], rows[1]["id"])
        self.assertEqual(rows[0]["levels"], ["B1"])
        context = next(r for r in rows if r["kind"] == "translation_context")
        self.assertEqual(context["context"], "some other sense")
        self.assertEqual(context["definition"], "")
        self.assertEqual(context["translations"]["ru"], ["непривязанный"])
        unlabelled = next(r for r in rows if r["kind"] == "translation_only")
        self.assertEqual(unlabelled["context"], "")
        self.assertEqual(unlabelled["definition"], "")
        self.assertEqual(unlabelled["translations"]["ru"], ["неизвестно"])
    def test_ambiguous_gloss_not_linked(self):
        entry = self.entry()
        entry["senses"].append({"glosses": ["begin flight"]})
        rows, missed = compiler.compile_entry(entry, set())
        self.assertEqual(missed, 3)
        self.assertTrue(all(not r["translations"]["pl"] for r in rows if r["kind"] == "definition"))
        context = next(r for r in rows if r["kind"] == "translation_context" and r["context"] == "begin flight")
        self.assertEqual(context["definition"], "")
        self.assertEqual(context["translations"]["pl"], ["startować"])
    def test_filtered_sense_does_not_make_ambiguous_translation_unique(self):
        entry = self.entry()
        entry["senses"] = [{"glosses": ["begin flight"]}, {"glosses": ["begin flight"], "tags": ["alt-of"]}]
        rows, missed = compiler.compile_entry(entry, set())
        self.assertEqual(len([r for r in rows if r["kind"] == "definition"]), 1)
        self.assertEqual(missed, 3)
        self.assertEqual(rows[0]["translations"], {"ru": [], "pl": []})
    def test_context_does_not_inflate_exact_definition_coverage(self):
        entry = self.entry()
        entry["senses"][0].pop("translations")
        entry["translations"] = [{"code": "ru", "word": "взлетать", "sense": "aircraft becoming airborne"}]
        rows, missed = compiler.compile_entry(entry, set())
        self.assertEqual(missed, 1)
        self.assertTrue(all(not r["translations"]["ru"] for r in rows if r["kind"] == "definition"))
        row = next(r for r in rows if r["kind"] == "translation_context")
        self.assertEqual(row["definition"], "")
        self.assertEqual(row["context"], "aircraft becoming airborne")
        self.assertEqual(row["translations"]["ru"], ["взлетать"])
    def test_no_us_as_british(self):
        entry = self.entry()
        entry["sounds"] = [{"ipa": "/us/", "tags": ["US"]}]
        self.assertEqual(compiler.compile_entry(entry, set())[0][0]["ipa"], "")
    def test_end_to_end_gzip_profiles_and_shard(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            profile = root / "profile.csv"
            profile.write_text("headword,pos,CEFR\ntake off,verb,B1\nmissing,noun,C2\n", encoding="utf-8")
            source = root / "source.jsonl.gz"
            with gzip.open(source, "wt", encoding="utf-8") as f:
                for entry in [self.entry(), {**self.entry(), "lang_code": "de"}, {**self.entry(), "word": "not selected"}]:
                    f.write(json.dumps(entry)+"\n")
            out = root / "out"
            stats = compiler.compile_dictionary(source, [profile], out)
            self.assertEqual(stats["words"], 1)
            self.assertEqual(stats["senses"], 2)
            self.assertEqual(stats["coverage_by_level"]["B1"]["matched"], 1)
            self.assertEqual(stats["coverage_by_level"]["C2"]["matched"], 0)
            shard = next(p for p in out.glob("*.json") if p.name != "manifest.json")
            self.assertEqual(stats["format"], 2)
            self.assertEqual(stats["translation_context_groups"], 1)
            self.assertEqual(stats["translation_only_groups"], 1)
            self.assertEqual(stats["coverage_by_level"]["B1"]["ru_with_context"], 1)
            self.assertEqual(stats["coverage_by_level"]["B1"]["ru_any"], 1)
            self.assertEqual(len(json.loads(shard.read_text())["take off"]), 4)
            self.assertEqual(stats["bytes"], shard.stat().st_size)
            with self.assertRaises(FileExistsError):
                compiler.compile_dictionary(source, [profile], out)

if __name__ == "__main__":
    unittest.main()
