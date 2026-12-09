"""
把生成好的卡圖放進遊戲。

用法：
    pip install pillow
    python tools/import_art.py <放圖片的資料夾>

資料夾內的檔名要用卡牌 id，例如 bifang.png、lushu.jpg、zhange.png
（id 對照見 docs/art-prompts.md）。程式會自動判斷是大型異獸、小型異獸還是場地，
裁切成固定比例、縮小並轉成 WebP，輸出到 packages/client/public/cards/ 底下。
"""

import json
import sys
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "packages" / "shared" / "src" / "data"
OUT = ROOT / "packages" / "client" / "public" / "cards"

beasts = json.loads((DATA / "beasts.json").read_text(encoding="utf-8"))
items = json.loads((DATA / "items.json").read_text(encoding="utf-8"))

# 種類 → (尺寸, 資料夾)
KINDS = {}
for b in beasts:
    KINDS[b["id"]] = ((640, 800), "beasts")
    KINDS[b["field"]["id"]] = ((1280, 720), "fields")
for i in items:
    KINDS[i["id"]] = ((512, 512), "items")


def main(src: Path) -> None:
    done, skipped = [], []
    for f in sorted(src.iterdir()):
        if f.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp"}:
            continue
        key = f.stem.lower()
        if key not in KINDS:
            skipped.append(f.name)
            continue
        size, kind = KINDS[key]
        im = ImageOps.exif_transpose(Image.open(f)).convert("RGB")
        im = ImageOps.fit(im, size, Image.LANCZOS, centering=(0.5, 0.45))
        dest = OUT / kind / f"{key}.webp"
        dest.parent.mkdir(parents=True, exist_ok=True)
        im.save(dest, "WEBP", quality=82, method=6)
        done.append(f"{kind}/{key}.webp")
    print(f"已匯入 {len(done)} 張：")
    for d in done:
        print("  ", d)
    if skipped:
        print("找不到對應卡牌 id，略過：", ", ".join(skipped))
    missing = [k for k, (_, kind) in KINDS.items() if not (OUT / kind / f"{k}.webp").exists()]
    print(f"尚缺 {len(missing)} 張：", ", ".join(sorted(missing)) or "無")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(1)
    main(Path(sys.argv[1]))
