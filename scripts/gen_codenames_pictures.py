import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "game" / "assets" / "codenames"


def generate_pictures(output: Path) -> None:
    output.mkdir(parents=True, exist_ok=True)
    catalog = json.loads((ASSETS / "pictures.json").read_text(encoding="utf-8"))
    for entry in catalog:
        left, top, width, height = entry["bounds"]
        scale = 204 / max(width, height)
        horizontal = 120 - (left + width / 2) * scale
        vertical = 120 - (top + height / 2) * scale
        source = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">'
                  '<rect width="240" height="240" fill="white"/>'
                  '<g fill="white" stroke="#111" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">'
                  f'<g transform="translate({horizontal:.4f} {vertical:.4f}) scale({scale:.6f})">'
                  f'{entry["drawing"]}</g></g></svg>\n')
        (output / f'{entry["id"]}.svg').write_text(source, encoding="utf-8")
    print(f"Wrote {len(catalog)} original Codenames picture cards.")


if __name__ == "__main__":
    generate_pictures(ASSETS / "pictures")
