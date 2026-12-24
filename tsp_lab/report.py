"""Render a self-contained browser report and a GitHub preview from saved results."""
import json
import sys
from pathlib import Path

COLORS = {"SA": "#1464ad", "GA": "#ba5019", "ACO": "#007668", "PSO": "#7846aa"}


def preview(data):
    city = data["instances"][0]
    names = list(data["settings"])
    width = 280 * len(names)
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} 338" '
             'font-family="Arial,sans-serif" fill="#173143">',
             '<rect width="100%" height="100%" fill="#f6f8f8"/>']
    for i, name in enumerate(names):
        r = min((r for r in city["runs"] if r["algorithm"] == name), key=lambda r: r["length"])
        parts.append(f'<g transform="translate({i*280},0)">')
        parts.append(f'<text x="22" y="35" fill="{COLORS[name]}" font-size="20" font-weight="700">'
                     f'{name}</text><text x="255" y="35" text-anchor="end" font-size="18">'
                     f'{r["length"]:.2f}</text>')
        coords = [(20+x*0.24, 292-y*0.24) for x, y in city["points"]]
        path = " ".join("%.2f,%.2f" % coords[v] for v in r["route"])
        parts.append(f'<polygon points="{path}" stroke="{COLORS[name]}" fill="none" stroke-width="2"/>')
        parts.extend(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="2.8"/>' for x, y in coords)
        parts.append(f'<text x="22" y="320" fill="#567" font-size="14">Best run / seed {r["seed"]}</text></g>')
    return "\n".join(parts + ["</svg>"])


def render(data, out):
    template = Path(__file__).with_name("template.html").read_text(encoding="utf-8")
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    page = template.replace("__COLORS__", json.dumps(COLORS)).replace("__RESULTS__", payload)
    (out / "index.html").write_text(page, encoding="utf-8")
    (out / "routes.svg").write_text(preview(data) + "\n", encoding="utf-8")


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    render(json.loads((folder / "results.json").read_text(encoding="utf-8")), folder)
