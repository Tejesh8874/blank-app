"""Single-depot, synthetic-data prototype. Python standard library only."""
import json
import re
import secrets
import sqlite3
from contextlib import closing
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
SESSIONS = set()
WORDS = {
    "umbrella": "umbrella chhatri chatri chhata छतरी छाता",
    "bag": "bag backpack बैग थैला",
    "bottle": "bottle flask बोतल",
    "black": "black kaala kala kaali kali काला काली ब्लैक",
    "red": "red laal lal लाल रेड",
    "blue": "blue neela nila neeli नीला नीली ब्लू",
    "thread": "thread string dhaga dhaaga धागा धागे",
    "white": "white safed सफेद",
    "star": "star tara taara तारा स्टार",
    "sticker": "sticker स्टीकर स्टिकर",
    "yellow": "yellow peela pila पीला",
    "ribbon": "ribbon riban रिबन",
}
ALIASES = {alias: key for key, values in WORDS.items() for alias in values.split()}
STOP = set("a an the has is with on my meri mera pe par hai handle ka ki ke it its and aur के पर है हैं एक हैंडल".split())
KINDS = {"umbrella", "bag", "bottle"}

def tokens(sentence):
    words = re.sub(r"[^a-z0-9\u0900-\u097f ]", " ", sentence.lower()).split()
    return {ALIASES.get(word, word) for word in words if word not in STOP}

def match(items, description, mark):
    kinds = tokens(description) & KINDS
    evidence = tokens(mark) - KINDS
    if len(kinds) != 1 or len(evidence) < 2:
        return []
    return [row["id"] for row in items
            if row["kind"] in kinds and tokens(row["mark"]) <= evidence]

def connect():
    db = sqlite3.connect(DATA / "desk.sqlite", timeout=4)
    db.row_factory = sqlite3.Row
    return db

def initialize():
    DATA.mkdir(exist_ok=True)
    with closing(connect()) as db, db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS items(
                id INTEGER PRIMARY KEY, kind TEXT, description TEXT,
                mark TEXT, shelf TEXT, returned INTEGER DEFAULT 0);
            CREATE TABLE IF NOT EXISTS claims(
                ref TEXT PRIMARY KEY, description TEXT, mark TEXT,
                item INTEGER, status TEXT);
            CREATE TABLE IF NOT EXISTS recordings(
                ref TEXT PRIMARY KEY, mime TEXT NOT NULL, audio BLOB NOT NULL);
        """)
        if not db.execute("SELECT 1 FROM items LIMIT 1").fetchone():
            for index, mark in enumerate(["red thread", "blue star sticker", "yellow ribbon"], 1):
                db.execute("INSERT INTO items(kind,description,mark,shelf) VALUES(?,?,?,?)",
                           ("umbrella", "Black umbrella", mark, f"A-{index:02}"))

class Desk(BaseHTTPRequestHandler):
    def respond(self, code, body, content_type="application/json", cookie=None):
        if content_type == "application/json":
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def staff(self):
        from http.cookies import SimpleCookie
        cookie = SimpleCookie(self.headers.get("Cookie", ""))
        return "desk" in cookie and cookie["desk"].value in SESSIONS

    def do_GET(self):
        path = urlsplit(self.path).path
        if path.startswith("/recordings/"):
            if not self.staff():
                return self.respond(403, {"error": "Staff access required."})
            with closing(connect()) as db:
                row = db.execute("SELECT mime,audio FROM recordings WHERE ref=?",
                                 (path.rsplit("/", 1)[-1],)).fetchone()
            if not row:
                return self.respond(404, {"error": "Recording unavailable."})
            return self.respond(200, row["audio"], row["mime"])
        if path == "/desk":
            if not self.staff():
                return self.respond(403, {"error": "Open the staff desk first."})
            with closing(connect()) as db:
                items = db.execute("SELECT * FROM items ORDER BY id DESC").fetchall()
                claims = db.execute("""SELECT c.*, i.shelf, i.mark AS found_mark,
                    EXISTS(SELECT 1 FROM recordings r WHERE r.ref=c.ref) AS has_audio
                    FROM claims c LEFT JOIN items i ON i.id=c.item
                    ORDER BY c.rowid DESC""").fetchall()
                return self.respond(200, {"items": list(map(dict, items)), "claims": list(map(dict, claims))})
        assets = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"),
                  "/style.css": ("style.css", "text/css")}
        if path not in assets:
            return self.respond(404, {"error": "Unknown page"})
        name, mime = assets[path]
        self.respond(200, (ROOT / "web" / name).read_bytes(), mime + "; charset=utf-8")

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", 0))
            if self.path == "/voice-claim":
                mime = self.headers.get_content_type()
                if mime not in {"audio/webm", "audio/mp4", "audio/ogg"} or not 100 < size <= 1500000:
                    return self.respond(400, {"error": "Please record a short audio message."})
                audio = self.rfile.read(size)
                if len(audio) != size:
                    raise ValueError
                ref = secrets.token_hex(5).upper()
                with closing(connect()) as db, db:
                    db.execute("INSERT INTO claims VALUES(?,?,?,NULL,'Listen')",
                               (ref, "Passenger voice report", "Listen to identify the item",))
                    db.execute("INSERT INTO recordings VALUES(?,?,?)", (ref, mime, audio))
                return self.respond(201, {"ref": ref})
            if size < 1 or size > 8192 or self.headers.get_content_type() != "application/json":
                return self.respond(400, {"error": "Use a short description."})
            fields = json.loads(self.rfile.read(size))
            if not isinstance(fields, dict) or any(not isinstance(v, str) or len(v)>600 for v in fields.values()):
                raise ValueError
            fields = {k: v.strip() for k, v in fields.items()}
            self.handle_action(fields)
        except (KeyError, ValueError, UnicodeError):
            self.respond(400, {"error": "Please check the entry and try again."})
        except sqlite3.Error:
            self.respond(503, {"error": "The desk is busy. Please retry."})

    def handle_action(self, fields):
        path = self.path
        if path == "/login":
            if fields["pin"] != "2703":
                return self.respond(403, {"error": "Check the demo PIN."})
            key = secrets.token_hex(24)
            SESSIONS.add(key)
            return self.respond(200, {}, cookie=f"desk={key}; Path=/; HttpOnly; SameSite=Strict")
        if path == "/logout":
            from http.cookies import SimpleCookie
            cookie = SimpleCookie(self.headers.get("Cookie",""))
            if "desk" in cookie:
                SESSIONS.discard(cookie["desk"].value)
            return self.respond(200, {}, cookie="desk=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict")
        if path != "/claim" and not self.staff():
            return self.respond(403, {"error": "Open the staff desk first."})
        with closing(connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            if path == "/claim":
                description, mark = fields["description"], fields["mark"]
                if not description or not mark:
                    raise ValueError
                items = db.execute("SELECT * FROM items WHERE returned=0").fetchall()
                hits = match(items, description, mark)
                ref = secrets.token_hex(3).upper()
                status = "Review" if len(hits) == 1 else "Open"
                db.execute("INSERT INTO claims VALUES(?,?,?,?,?)",
                           (ref, description, mark, hits[0] if len(hits)==1 else None, status))
                payload = {"ref": ref, "status": status}
            elif path == "/associate":
                item = db.execute("SELECT id FROM items WHERE id=? AND returned=0", (fields["item"],)).fetchone()
                if not item or not db.execute("UPDATE claims SET status='Review', item=? WHERE ref=? AND status='Listen'",
                                              (item["id"], fields["ref"])).rowcount:
                    return self.respond(409, {"error": "Register changed. Refresh and check the claim."})
                payload = {}
            elif path == "/item":
                description, mark, shelf = (fields[k] for k in ("description","mark","shelf"))
                kinds = tokens(description) & KINDS
                if len(kinds)!=1 or len(tokens(mark)-KINDS)<2 or not shelf:
                    return self.respond(400, {"error":"Name one supported item, a two-word identifying mark and a shelf."})
                db.execute("INSERT INTO items(kind,description,mark,shelf) VALUES(?,?,?,?)",
                           (kinds.pop(), description, mark, shelf))
                payload = {}
            elif path == "/return":
                claim = db.execute("SELECT * FROM claims WHERE ref=? AND status='Review'", (fields["ref"],)).fetchone()
                if not claim:
                    return self.respond(409, {"error":"This claim is no longer awaiting review."})
                db.execute("UPDATE items SET returned=1 WHERE id=?", (claim["item"],))
                db.execute("UPDATE claims SET status='Open', item=NULL WHERE item=? AND ref<>? AND status='Review'",
                           (claim["item"], claim["ref"]))
                db.execute("UPDATE claims SET status='Returned' WHERE ref=?", (claim["ref"],))
                payload = {}
            else:
                return self.respond(404, {"error":"Unknown action"})
            db.commit()
            self.respond(200, payload)

if __name__ == "__main__":
    initialize()
    print("MeraNishaan listening on port 3000", flush=True)
    ThreadingHTTPServer(("0.0.0.0", 3000), Desk).serve_forever()

