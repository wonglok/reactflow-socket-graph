import os, re, posixpath, sys

BASE = "/data/make-video/workspace/video/noah-ark"
ROOT = os.getcwd()

SKIP = ("/", "http://", "https://", "//", "#", "data:", "mailto:", "tel:", "javascript:", "about:", "{", "%7B")

ATTR = re.compile(r'(?P<pre>\b(?:href|src|poster)\s*=\s*)(?P<q>["\'])(?P<val>[^"\']*)(?P=q)', re.I)

def is_relative(v):
    v = v.strip()
    if v == "":
        return False
    low = v.lower()
    for s in SKIP:
        if low.startswith(s):
            return False
    return True

def resolve(filedir, v):
    # split off query / fragment
    suffix = ""
    path = v
    for sep in ("#", "?"):
        i = path.find(sep)
        if i != -1:
            suffix = path[i:] + suffix
            path = path[:i]
    joined = posixpath.join(filedir, path) if filedir else path
    norm = posixpath.normpath(joined)
    if norm.startswith(".."):
        return None  # escapes base; leave alone
    return BASE + "/" + norm + suffix

def process(path):
    with open(path, "r", encoding="utf-8") as fh:
        src = fh.read()
    filedir = os.path.dirname(os.path.relpath(path, ROOT))
    changes = []
    def sub(m):
        val = m.group("val")
        if not is_relative(val):
            return m.group(0)
        new = resolve(filedir, val)
        if new is None or new == val:
            return m.group(0)
        changes.append((val, new))
        return m.group("pre") + m.group("q") + new + m.group("q")
    out = ATTR.sub(sub, src)
    if out != src:
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(out)
    return changes

total = 0
for dirpath, dirnames, filenames in os.walk(ROOT):
    if "_temp_shared" in dirpath or "index-fix-backup" in dirpath:
        continue
    for fn in filenames:
        if fn == "index.html":
            p = os.path.join(dirpath, fn)
            ch = process(p)
            if ch:
                total += len(ch)
                print("FIXED", os.path.relpath(p, ROOT), "->", len(ch), "refs")
print("TOTAL refs rewritten:", total)
