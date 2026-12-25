"""Stage only the public application files for local preview and GitHub Pages."""
from pathlib import Path
from shutil import copyfile

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
SITE = ROOT / "build" / "site"


def build():
    (SITE / "report").mkdir(parents=True, exist_ok=True)
    for path in [WEB / "index.html", WEB / "style.css", *WEB.glob("*.mjs"),
                 ROOT / "results" / "results.json"]:
        copyfile(path, SITE / path.name)
    copyfile(WEB / "redirect.html", SITE / "report" / "index.html")


if __name__ == "__main__":
    build()
