# Brain OS: packs the app icons and Simple Icons used by data.json into one JSON (webp data URIs + svg paths) for the encrypted payload.
import base64, io, json, os, re, sys
from PIL import Image

root = sys.argv[1]
private = os.path.join(root, "Niepotrzebne")
data = json.load(open(os.path.join(private, "private", "data.json"), encoding="utf-8"))

SI_COLORS = {
    "gmail": ("#EA4335", "#fff"), "instagram": ("#FF0069", "#fff"), "github": ("#24292F", "#fff"),
    "githubactions": ("#2088FF", "#fff"), "kaggle": ("#20BEFF", "#fff"), "homeassistant": ("#18BCF2", "#fff"),
    "cloudflare": ("#F38020", "#fff"), "windows": ("#0078D4", "#fff"), "openai": ("#0D0D0D", "#fff"),
    "allegro": ("#FF5A00", "#fff"), "glovo": ("#FFC244", "#00A082"),
}

def webp(path):
    im = Image.open(path).convert("RGBA").resize((128, 128), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "WEBP", quality=88, method=6)
    return "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode()

out = {"app": {}, "mono": {}, "si": {}}
for node in data["nodes"]:
    kind, name = node["icon"].split(":", 1)
    if kind == "app" and name not in out["app"]:
        out["app"][name] = webp(os.path.join(private, "icons", "color", name + ".png"))
        mono = os.path.join(private, "icons", "mono", name + ".png")
        if os.path.exists(mono):
            out["mono"][name] = webp(mono)
    elif kind == "si" and name not in out["si"]:
        svg = open(os.path.join(private, "si", name + ".svg"), encoding="utf-8").read()
        d = re.search(r'\sd="([^"]+)"', svg).group(1)
        bg, fg = SI_COLORS[name]
        out["si"][name] = {"d": d, "bg": bg, "fg": fg}

json.dump(out, sys.stdout, separators=(",", ":"))
