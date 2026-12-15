"""Validate repository-owned hosting paths before either host builds."""
from pathlib import Path
import json
import subprocess
import tomllib

root = Path(__file__).resolve().parents[2]
app = root / "CE3"
with (root / "netlify.toml").open("rb") as file:
    netlify = tomllib.load(file)
build = netlify["build"]
assert build["base"] == "CE3"
assert build["publish"] == "dist"
assert build["command"] == "npm ci --include=dev && npm run build"
assert build["environment"]["NODE_VERSION"] == "24"
assert netlify["redirects"] == [
    {"from": "/api/*", "to": "https://studn-t.onrender.com/api/:splat", "status": 200, "force": True},
    {"from": "/uploads/*", "to": "https://studn-t.onrender.com/uploads/:splat", "status": 200, "force": True},
    {"from": "/*", "to": "/index.html", "status": 200},
], "Proxy rules must precede the SPA fallback."
# Use Ruby's standard-library YAML parser, already available on the pinned CI image.
render = json.loads(subprocess.check_output(
    ["ruby", "-ryaml", "-rjson", "-e", "puts JSON.generate(YAML.safe_load_file(ARGV[0]))", str(root / "render.yaml")],
    text=True,
))
service, = render["services"]
assert service["name"] == "studnt-api"
assert service["rootDir"] == "CE3/server"
assert service["buildCommand"] == "npm ci --omit=dev"
assert service["startCommand"] == "npm start"
assert service["healthCheckPath"] == "/api/health"
assert service["autoDeployTrigger"] == "checksPass"
env = {entry["key"]: entry for entry in service["envVars"]}
assert env["JWT_SECRET"] == {"key": "JWT_SECRET", "sync": False}
assert env["MONGODB_URI"] == {"key": "MONGODB_URI", "sync": False}
assert env["NODE_VERSION"]["value"] == "24.x"
assert env["STORAGE_DRIVER"]["value"] == "gridfs"
for folder in (app, app / "server"):
    assert (folder / "package-lock.json").is_file()
    assert (folder / "package.json").is_file()
    assert (folder / ".node-version").read_text().strip() == "24"
for name in ("netlify.toml", "render.yaml"):
    assert not (app / name).exists(), f"Conflicting nested {name}"
assert (app / "server" / "server.js").is_file()
assert (app / "index.html").is_file()
print("Netlify and Render repository configuration contract passed.")
