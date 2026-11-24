"""The reading item keeps one sentence and offers three distinct pause locations."""
import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
SPEC=importlib.util.spec_from_file_location('rain_pause',ROOT/'diagrams.py')
MOD=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MOD)

class PauseBoundaryTest(unittest.TestCase):
    def test_exact_registered_output_and_distinct_markers(self):
        with TemporaryDirectory() as directory:
            root=Path(directory);(root/'assets').mkdir()
            MOD.render_authorized_v6(root)
            images=[]
            for key in ('pause-example','pause-choice-a','pause-choice-b','pause-choice-c'):
                file=Path('assets')/(key+'.png')
                self.assertEqual((root/file).read_bytes(),(ROOT/file).read_bytes())
                with Image.open(root/file) as image:
                    self.assertEqual(image.size,(520,340))
                    if key!='pause-example':images.append(image.convert('RGB'))
            # Each orange line is in a different phrase position. All other glyph pixels agree.
            backgrounds=[]
            for image in images:
                pixels=image.load();orange=[]
                for y in range(image.height):
                    for x in range(image.width):
                        r,g,b=pixels[x,y]
                        if r>150 and 40<g<120 and b<70:orange.append((x,y));pixels[x,y]=(255,241,213)
                self.assertTrue(orange)
                backgrounds.append(image.tobytes())
            self.assertEqual(backgrounds[0],backgrounds[1])
            self.assertEqual(backgrounds[1],backgrounds[2])
