import hashlib
import json
from pathlib import Path
import unittest


SOURCE = Path(__file__).resolve().parents[1]
ROOT = SOURCE.parents[2]
WORK = ROOT / "output/courseware-lessons/pep-54-chinese-g1-lower-cotton-girl"


def read(path):
    return json.loads(path.read_text())


class TargetAdaptationTests(unittest.TestCase):
    def test_new_target_identity_is_distinct_from_the_preserved_source(self):
        identity = read(SOURCE / "identity.json")
        original = read(SOURCE / "authoring-evidence/original-release-identity.json")
        self.assertEqual(identity["nodeId"], "89bf691b-2e9a-4605-a2ec-8698e84df577")
        self.assertEqual(identity["editionId"], "pep-54-chinese-g1-lower-2022-standard")
        self.assertNotEqual(identity["editionId"], original["editionId"])
        self.assertNotEqual(identity["nodeId"], original["nodeId"])
        self.assertEqual(original["authorModels"], ["gpt-6.2-sol"])
        proof = read(SOURCE / "author-provenance.json")
        self.assertEqual(proof["targetAdapter"]["model"], "gpt-6.1-sol")
        self.assertTrue(proof["originalAuthorNotReplaced"])

    def test_target_book_and_both_complete_companion_indexes_are_bound(self):
        notes = read(SOURCE / "official-notes.json")
        self.assertEqual(notes["officialTextbook"]["resourceId"], "7f4f199b-aab1-49b4-90e5-e36cfe975f02")
        self.assertEqual(notes["officialTextbook"]["printedPages"], [98, 99, 100, 101])
        self.assertEqual(notes["officialTextbook"]["assetPages"], [103, 104, 105, 106])
        for key in ("nationalFullPart", "prepareFullPart"):
            ref = notes["sourceEvidence"][key]
            raw = Path(ref["path"]).read_bytes()
            self.assertEqual(hashlib.sha256(raw).hexdigest(), ref["sha256"])
            self.assertEqual(json.loads(raw), [])
        for kind in ("courseware", "teachingDesign", "learningTaskSheet", "afterClassExercise"):
            self.assertEqual(notes["resources"][kind]["status"], "not_provided")

    def test_registered_original_imagegen_sources_and_target_page_bytes_remain_exact(self):
        assets = read(SOURCE / "asset-sources.json")
        for row in assets["assets"]:
            self.assertEqual(hashlib.sha256((SOURCE / row["path"]).read_bytes()).hexdigest(), row["sha256"])
        for row in assets["atlases"]:
            for path_key, hash_key in (("generatedSource", "generatedSourceSha256"),
                                       ("promptPath", "promptSha256"), ("receiptPath", "receiptSha256")):
                self.assertEqual(hashlib.sha256((SOURCE / row[path_key]).read_bytes()).hexdigest(), row[hash_key])
        manifest = read(WORK / "official/textbook-pages.json")
        for row in manifest["pages"]:
            self.assertEqual(hashlib.sha256((ROOT / row["path"]).read_bytes()).hexdigest(), row["sha256"])

    def test_both_authored_teacher_sequences_wait_for_their_own_result_then_reset(self):
        lesson = read(SOURCE / "lesson.json")
        games = [scene for scene in lesson["scenes"] if scene["type"] == "interactive"]
        self.assertEqual(len(games), 2)
        for scene in games:
            actions = scene["script"]
            prepare = [i for i, action in enumerate(actions)
                       if action.get("setState") == {"demo": True, "level": 1, "pause": True}]
            run = [i for i, action in enumerate(actions)
                   if action.get("waitForDemoResult") is True and action.get("setState") == {"pause": False}]
            handoff = [i for i, action in enumerate(actions)
                       if action.get("setState") == {"demo": False, "level": 1, "pause": False}]
            self.assertEqual(tuple(map(len, (prepare, run, handoff))), (1, 1, 1))
            self.assertLess(prepare[0], run[0])
            self.assertLess(run[0], handoff[0])
            self.assertTrue(actions[run[0] + 1].get("say"))
            self.assertEqual(scene["gameAudioVersion"], 2)
            for speech_id in scene["gameAudio"].values():
                owner_key, index = speech_id.rsplit("-", 1)
                owner = next(x for x in lesson["scenes"] if x["key"] == owner_key)
                self.assertTrue(owner["script"][int(index) - 1].get("say"))


if __name__ == "__main__":
    unittest.main()
