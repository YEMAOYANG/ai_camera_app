"""Bind the two reviewed action crops. The ordered steps are drawn in code."""
from pathlib import Path
from PIL import Image, ImageDraw
import argparse

parser = argparse.ArgumentParser()
parser.add_argument("original", type=Path)
source = parser.parse_args().original
assets = Path(__file__).resolve().parent.parent / "assets"
with Image.open(source) as board:
    if board.size != (2172, 724):
        raise ValueError(f"Unexpected illustration sheet size: {board.size}")
    for step, crop in enumerate(((0, 0, 1037, 724), (1130, 0, 2172, 724)), 1):
        panel = board.crop(crop).convert("RGB")
        panel.thumbnail((540, 350))
        draw = ImageDraw.Draw(panel)
        draw.ellipse((12, 12, 84, 84), fill="#fff4da", outline="#183938", width=3)
        path = [(47, 29), (47, 66)] if step == 1 else [(32, 32), (62, 32), (62, 46), (32, 46), (32, 66), (62, 66)]
        draw.line(path, fill="#183938", width=6, joint="curve")
        panel.save(assets / f"cleanup-{step}.png", optimize=True)
