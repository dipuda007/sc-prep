/* SC Prep — term.js : a small bash simulator for OPPE practice.
   Virtual filesystem + ~25 commands + pipes + redirection + brace expansion.
   Not a real shell — just enough to practise the exam patterns safely. */

(function () {
    "use strict";

    /* ---------------- virtual filesystem ---------------- */
    var inodeCounter = 1;
    function dir() { return { type: "dir", children: {}, mode: 493 /*755*/, inode: inodeCounter++ }; }
    function file(content, mode) {
        return { type: "file", content: content || "", mode: (mode === undefined ? 420 /*644*/ : mode), inode: inodeCounter++ };
    }
    function symlink(target) { return { type: "link", target: target, mode: 511, inode: inodeCounter++ }; }

    var root, cwd, cwdPath, lastStatus = 0;

    function freshFS() {
        inodeCounter = 1;
        root = dir();
        var home = dir();
        root.children["home"] = home;
        var user = dir();
        home.children["user"] = user;
        user.children["notes.txt"] = file("linux is fun\nbash is powerful\npractice daily\n");
        user.children["fruits.txt"] = file("apple\nbanana\napple\ncherry\nbanana\napple\n");
        user.children["marks.txt"] = file("alice 80\nbob 65\ncharlie 90\nalice 70\nbob 95\n");
        user.children["log.txt"] = file("INFO start\nERROR disk full\nINFO ok\nERROR net down\nWARN slow\n");
        cwd = user;
        cwdPath = ["home", "user"];
        lastStatus = 0;
    }

    function resolve(pathStr, followLast) {
        /* returns {node, parent, name, path:[]} or null */
        if (!pathStr) return null;
        var parts, stack;
        if (pathStr[0] === "/") { stack = []; parts = pathStr.split("/"); }
        else if (pathStr[0] === "~") { stack = ["home", "user"]; parts = pathStr.slice(1).split("/"); }
        else { stack = cwdPath.slice(); parts = pathStr.split("/"); }
        var node = root, parent = null, name = "";
        /* walk from root along stack, then parts */
        function nodeAt(st) {
            var n = root;
            for (var i = 0; i < st.length; i++) {
                if (!n || n.type !== "dir") return null;
                n = n.children[st[i]];
            }
            return n;
        }
        for (var i = 0; i < parts.length; i++) {
            var p = parts[i];
            if (p === "" || p === ".") continue;
            if (p === "..") { if (stack.length) stack.pop(); continue; }
            stack.push(p);
        }
        name = stack.length ? stack[stack.length - 1] : "";
        parent = nodeAt(stack.slice(0, -1));
        node = nodeAt(stack);
        if (node && node.type === "link" && followLast !== false) {
            var t = resolve(node.target[0] === "/" ? node.target :
                stack.slice(0, -1).join("/") ? "/" + stack.slice(0, -1).join("/") + "/" + node.target : node.target, true);
            if (t) node = t.node;
            else node = null;
        }
        return { node: node, parent: parent, name: name, path: stack };
    }

    function modeString(n) {
        var m = n.mode, t = n.type === "dir" ? "d" : (n.type === "link" ? "l" : "-");
        var s = t;
        var bits = ["r", "w", "x"];
        for (var g = 2; g >= 0; g--) {
            for (var b = 0; b < 3; b++) {
                s += (m >> (g * 3 + (2 - b))) & 1 ? bits[b] : "-";
            }
        }
        return s;
    }

    /* ---------------- tokenising + expansion ---------------- */
    function braceExpand(word) {
        var m = word.match(/^(.*)\{([^{}]+)\}(.*)$/);
        if (!m) return [word];
        var items;
        var range = m[2].match(/^(-?\d+)\.\.(-?\d+)$/);
        var rangeC = m[2].match(/^([a-zA-Z])\.\.([a-zA-Z])$/);
        if (range) {
            items = [];
            var a = parseInt(range[1], 10), b = parseInt(range[2], 10);
            var step = a <= b ? 1 : -1;
            for (var i = a; step > 0 ? i <= b : i >= b; i += step) items.push(String(i));
        } else if (rangeC) {
            items = [];
            for (var c = rangeC[1].charCodeAt(0); c <= rangeC[2].charCodeAt(0); c++) items.push(String.fromCharCode(c));
        } else if (m[2].indexOf(",") >= 0) {
            items = m[2].split(",");
        } else return [word];
        var out = [];
        items.forEach(function (it) {
            braceExpand(m[1] + it + m[3]).forEach(function (w) { out.push(w); });
        });
        return out;
    }

    function globExpand(word) {
        if (!/[*?\[]/.test(word)) return [word];
        /* only expand within cwd (simple case) */
        var re = "^" + word.replace(/[.+^${}()|\\]/g, "\\$&")
            .replace(/\*/g, ".*").replace(/\?/g, ".")
            .replace(/\\\[([^\]]*)\\\]/g, "[$1]") + "$";
        var rx;
        try { rx = new RegExp(re); } catch (e) { return [word]; }
        var names = Object.keys(cwd.children).filter(function (n) {
            return rx.test(n) && (word[0] === "." || n[0] !== ".");
        }).sort();
        return names.length ? names : [word];
    }

    function tokenize(line) {
        var tokens = [], cur = "", inS = false, inD = false, quoted = false;
        for (var i = 0; i < line.length; i++) {
            var ch = line[i];
            if (inS) { if (ch === "'") { inS = false; } else cur += ch; continue; }
            if (inD) { if (ch === '"') { inD = false; } else cur += ch; continue; }
            if (ch === "'") { inS = true; quoted = true; continue; }
            if (ch === '"') { inD = true; quoted = true; continue; }
            if (" \t".indexOf(ch) >= 0) {
                if (cur !== "" || quoted) { tokens.push({ w: cur, q: quoted }); cur = ""; quoted = false; }
                continue;
            }
            if ("|<>".indexOf(ch) >= 0) {
                if (cur !== "" || quoted) { tokens.push({ w: cur, q: quoted }); cur = ""; quoted = false; }
                if (ch === ">" && line[i + 1] === ">") { tokens.push({ w: ">>", op: true }); i++; }
                else tokens.push({ w: ch, op: true });
                continue;
            }
            cur += ch;
        }
        if (cur !== "" || quoted) tokens.push({ w: cur, q: quoted });
        return tokens;
    }

    /* ---------------- commands ---------------- */
    /* each command: fn(args, stdin) -> {out, err, status} */
    var commands = {};

    function ok(out) { return { out: out || "", err: "", status: 0 }; }
    function fail(err, out) { return { out: out || "", err: err || "", status: 1 }; }

    commands.pwd = function () { return ok("/" + cwdPath.join("/") + "\n"); };

    commands.cd = function (args) {
        var target = args[0] || "~";
        var r = resolve(target);
        if (!r || !r.node) return fail("bash: cd: " + target + ": No such file or directory\n");
        if (r.node.type !== "dir") return fail("bash: cd: " + target + ": Not a directory\n");
        cwd = r.node; cwdPath = r.path;
        if (target === "~" || target === "") { cwdPath = ["home", "user"]; cwd = resolve("/home/user").node; }
        return ok();
    };

    commands.ls = function (args) {
        var flags = "", paths = [];
        args.forEach(function (a) { if (a[0] === "-") flags += a.slice(1); else paths.push(a); });
        var target = cwd;
        if (paths.length > 1 || (paths.length === 1 && (function () {
                var r0 = resolve(paths[0]);
                return r0 && r0.node && (r0.node.type !== "dir" || flags.indexOf("d") >= 0);
            })())) {
            /* one or more non-directory operands: print each, one per line */
            var outLines = [], errLines = "";
            paths.forEach(function (p) {
                var r = resolve(p);
                if (!r || !r.node) { errLines += "ls: cannot access '" + p + "': No such file or directory\n"; return; }
                if (r.node.type === "dir" && flags.indexOf("d") < 0) {
                    Object.keys(r.node.children).sort().forEach(function (n) {
                        if (flags.indexOf("a") >= 0 || n[0] !== ".") outLines.push(flags.indexOf("l") >= 0 ? longLine(r.node.children[n], n) : p.replace(/\/$/, "") + "/" + n);
                    });
                } else {
                    outLines.push(flags.indexOf("l") >= 0 ? longLine(r.node, p) : p);
                }
            });
            return { out: outLines.join("\n") + (outLines.length ? "\n" : ""), err: errLines, status: errLines ? 1 : 0 };
        }
        var tPath = paths[0];
        if (tPath) {
            var r = resolve(tPath);
            if (!r || !r.node) return fail("ls: cannot access '" + tPath + "': No such file or directory\n");
            target = r.node;
        }
        var names = Object.keys(target.children).sort();
        if (flags.indexOf("a") < 0) names = names.filter(function (n) { return n[0] !== "."; });
        if (flags.indexOf("l") >= 0 || flags.indexOf("i") >= 0) {
            var lines = names.map(function (n) {
                var nd = target.children[n];
                var pre = flags.indexOf("i") >= 0 ? String(nd.inode).padStart(4) + " " : "";
                return pre + (flags.indexOf("l") >= 0 ? longLine(nd, n) : n);
            });
            return ok(lines.join("\n") + (lines.length ? "\n" : ""));
        }
        if (flags.indexOf("1") >= 0) return ok(names.join("\n") + (names.length ? "\n" : ""));
        return ok(names.join("  ") + (names.length ? "\n" : ""));
    };
    function longLine(nd, name) {
        var links = 1, size = nd.type === "file" ? nd.content.length : 4096;
        var display = name + (nd.type === "link" ? " -> " + nd.target : "");
        return modeString(nd) + " " + links + " user user " + String(size).padStart(6) + " Jul 12 10:00 " + display;
    }

    commands.mkdir = function (args) {
        var pFlag = false, made = 0, err = "";
        var paths = args.filter(function (a) { if (a === "-p") { pFlag = true; return false; } return true; });
        paths.forEach(function (p) {
            var parts = p.split("/").filter(Boolean);
            var base = p[0] === "/" ? [] : cwdPath.slice();
            var node = p[0] === "/" ? root : cwd;
            for (var i = 0; i < parts.length; i++) {
                var nm = parts[i];
                if (nm === ".") continue;
                if (nm === "..") { base.pop(); node = resolve("/" + base.join("/")).node; continue; }
                if (node.children[nm]) {
                    if (i === parts.length - 1 && !pFlag) err += "mkdir: cannot create directory '" + p + "': File exists\n";
                    node = node.children[nm];
                    if (node.type !== "dir") { err += "mkdir: '" + p + "': Not a directory\n"; return; }
                } else {
                    if (i < parts.length - 1 && !pFlag) { err += "mkdir: cannot create directory '" + p + "': No such file or directory\n"; return; }
                    node.children[nm] = dir();
                    node = node.children[nm];
                    made++;
                }
                base.push(nm);
            }
        });
        return err ? fail(err) : ok();
    };

    commands.touch = function (args) {
        var err = "";
        args.forEach(function (p) {
            var r = resolve(p, false);
            if (r && r.node) return; /* update timestamp: no-op */
            if (!r || !r.parent || r.parent.type !== "dir") { err += "touch: cannot touch '" + p + "': No such file or directory\n"; return; }
            r.parent.children[r.name] = file("");
        });
        return err ? fail(err) : ok();
    };

    commands.cat = function (args, stdin) {
        if (!args.length) return ok(stdin || "");
        var out = "", err = "", st = 0;
        args.forEach(function (p) {
            if (p === "-") { out += (stdin || ""); return; }
            var r = resolve(p);
            if (!r || !r.node) { err += "cat: " + p + ": No such file or directory\n"; st = 1; return; }
            if (r.node.type === "dir") { err += "cat: " + p + ": Is a directory\n"; st = 1; return; }
            out += r.node.content;
        });
        return { out: out, err: err, status: st };
    };

    commands.echo = function (args) {
        var nl = true;
        if (args[0] === "-n") { nl = false; args = args.slice(1); }
        var eFlag = false;
        if (args[0] === "-e") { eFlag = true; args = args.slice(1); }
        var s = args.join(" ");
        if (eFlag) s = s.replace(/\\n/g, "\n").replace(/\\t/g, "\t");
        return ok(s + (nl ? "\n" : ""));
    };

    commands.rm = function (args) {
        var rFlag = false, fFlag = false, err = "";
        var paths = args.filter(function (a) {
            if (a === "-r" || a === "-R" || a === "-rf" || a === "-fr") { rFlag = true; if (a.indexOf("f") >= 0) fFlag = true; return false; }
            if (a === "-f") { fFlag = true; return false; }
            return true;
        });
        paths.forEach(function (p) {
            var r = resolve(p, false);
            if (!r || !r.node) { if (!fFlag) err += "rm: cannot remove '" + p + "': No such file or directory\n"; return; }
            if (r.node.type === "dir" && !rFlag) { err += "rm: cannot remove '" + p + "': Is a directory\n"; return; }
            delete r.parent.children[r.name];
        });
        return err ? fail(err) : ok();
    };

    commands.rmdir = function (args) {
        var err = "";
        args.forEach(function (p) {
            var r = resolve(p, false);
            if (!r || !r.node) { err += "rmdir: failed to remove '" + p + "': No such file or directory\n"; return; }
            if (r.node.type !== "dir") { err += "rmdir: failed to remove '" + p + "': Not a directory\n"; return; }
            if (Object.keys(r.node.children).length) { err += "rmdir: failed to remove '" + p + "': Directory not empty\n"; return; }
            delete r.parent.children[r.name];
        });
        return err ? fail(err) : ok();
    };

    commands.cp = function (args) {
        var rFlag = false;
        var paths = args.filter(function (a) { if (a === "-r" || a === "-R") { rFlag = true; return false; } return true; });
        if (paths.length < 2) return fail("cp: missing file operand\n");
        var src = resolve(paths[0]);
        if (!src || !src.node) return fail("cp: cannot stat '" + paths[0] + "': No such file or directory\n");
        if (src.node.type === "dir" && !rFlag) return fail("cp: -r not specified; omitting directory '" + paths[0] + "'\n");
        var dst = resolve(paths[1], false);
        function clone(n) {
            if (n.type === "file") return file(n.content, n.mode);
            var d2 = dir();
            Object.keys(n.children).forEach(function (k) { d2.children[k] = clone(n.children[k]); });
            return d2;
        }
        if (dst && dst.node && dst.node.type === "dir") {
            dst.node.children[src.name] = clone(src.node);
        } else if (dst && dst.parent) {
            dst.parent.children[dst.name] = clone(src.node);
        } else return fail("cp: cannot create '" + paths[1] + "'\n");
        return ok();
    };

    commands.mv = function (args) {
        if (args.length < 2) return fail("mv: missing file operand\n");
        var src = resolve(args[0], false);
        if (!src || !src.node) return fail("mv: cannot stat '" + args[0] + "': No such file or directory\n");
        var dst = resolve(args[1], false);
        var node = src.node;
        if (dst && dst.node && dst.node.type === "dir") {
            dst.node.children[src.name] = node;
        } else if (dst && dst.parent) {
            dst.parent.children[dst.name] = node;
        } else return fail("mv: cannot move to '" + args[1] + "'\n");
        delete src.parent.children[src.name];
        return ok();
    };

    commands.ln = function (args) {
        var sFlag = false;
        var paths = args.filter(function (a) { if (a === "-s") { sFlag = true; return false; } return true; });
        if (paths.length < 2) return fail("ln: missing file operand\n");
        var dst = resolve(paths[1], false);
        if (!dst || !dst.parent) return fail("ln: cannot create link '" + paths[1] + "'\n");
        if (dst.node) return fail("ln: failed to create link '" + paths[1] + "': File exists\n");
        if (sFlag) {
            dst.parent.children[dst.name] = symlink(paths[0]);
        } else {
            var src = resolve(paths[0]);
            if (!src || !src.node) return fail("ln: failed to access '" + paths[0] + "': No such file or directory\n");
            if (src.node.type === "dir") return fail("ln: '" + paths[0] + "': hard link not allowed for directory\n");
            dst.parent.children[dst.name] = src.node; /* same object = same inode */
        }
        return ok();
    };

    commands.chmod = function (args) {
        if (args.length < 2) return fail("chmod: missing operand\n");
        var mode = args[0], err = "";
        args.slice(1).forEach(function (p) {
            var r = resolve(p);
            if (!r || !r.node) { err += "chmod: cannot access '" + p + "': No such file or directory\n"; return; }
            if (/^[0-7]{3}$/.test(mode)) {
                r.node.mode = parseInt(mode, 8);
            } else {
                var m2 = mode.match(/^([ugoa]*)([+-=])([rwx]+)$/);
                if (!m2) { err += "chmod: invalid mode: '" + mode + "'\n"; return; }
                var who = m2[1] || "a", op = m2[2], what = m2[3];
                var mask = 0;
                if (who.indexOf("u") >= 0 || who === "a") mask |= (what.indexOf("r") >= 0 ? 256 : 0) | (what.indexOf("w") >= 0 ? 128 : 0) | (what.indexOf("x") >= 0 ? 64 : 0);
                if (who.indexOf("g") >= 0 || who === "a") mask |= (what.indexOf("r") >= 0 ? 32 : 0) | (what.indexOf("w") >= 0 ? 16 : 0) | (what.indexOf("x") >= 0 ? 8 : 0);
                if (who.indexOf("o") >= 0 || who === "a") mask |= (what.indexOf("r") >= 0 ? 4 : 0) | (what.indexOf("w") >= 0 ? 2 : 0) | (what.indexOf("x") >= 0 ? 1 : 0);
                if (op === "+") r.node.mode |= mask;
                else if (op === "-") r.node.mode &= ~mask;
                else r.node.mode = mask;
            }
        });
        return err ? fail(err) : ok();
    };

    commands.grep = function (args, stdin) {
        var flags = "", pattern = null, files = [];
        for (var i = 0; i < args.length; i++) {
            var a = args[i];
            if (a[0] === "-" && pattern === null && a !== "-") { flags += a.slice(1); continue; }
            if (pattern === null) { pattern = a; continue; }
            files.push(a);
        }
        if (pattern === null) return fail("Usage: grep [-ivcnwoE] PATTERN [FILE]\n", "");
        var rxFlags = flags.indexOf("i") >= 0 ? "i" : "";
        var src = pattern;
        if (flags.indexOf("E") < 0 && flags.indexOf("F") < 0) {
            /* rough BRE: escape + ? { } | ( ) unless backslashed */
            src = src.replace(/\\([+?{}|()])/g, "\x01$1").replace(/([+?{}|()])/g, "\\$1").replace(/\x01/g, "");
        }
        if (flags.indexOf("w") >= 0) src = "\\b(?:" + src + ")\\b";
        var rx;
        try { rx = new RegExp(src, rxFlags); } catch (e) { return fail("grep: invalid pattern\n"); }
        var text = "";
        if (files.length) {
            var r = resolve(files[0]);
            if (!r || !r.node || r.node.type !== "file") return fail("grep: " + files[0] + ": No such file or directory\n");
            text = r.node.content;
        } else text = stdin || "";
        var lines = text.split("\n");
        if (lines[lines.length - 1] === "") lines.pop();
        var out = [], count = 0;
        lines.forEach(function (ln, idx) {
            var m = rx.test(ln);
            if (flags.indexOf("v") >= 0) m = !m;
            if (m) {
                count++;
                if (flags.indexOf("o") >= 0 && flags.indexOf("v") < 0) {
                    var g = new RegExp(src, rxFlags + "g"), mm;
                    while ((mm = g.exec(ln)) !== null) { out.push(mm[0]); if (mm.index === g.lastIndex) g.lastIndex++; }
                } else {
                    out.push((flags.indexOf("n") >= 0 ? (idx + 1) + ":" : "") + ln);
                }
            }
        });
        if (flags.indexOf("c") >= 0) return { out: count + "\n", err: "", status: count ? 0 : 1 };
        if (flags.indexOf("q") >= 0) return { out: "", err: "", status: count ? 0 : 1 };
        return { out: out.join("\n") + (out.length ? "\n" : ""), err: "", status: count ? 0 : 1 };
    };

    commands.head = function (args, stdin) { return headTail(args, stdin, true); };
    commands.tail = function (args, stdin) { return headTail(args, stdin, false); };
    function headTail(args, stdin, isHead) {
        var n = 10, files = [];
        for (var i = 0; i < args.length; i++) {
            if (args[i] === "-n") { n = parseInt(args[++i], 10); continue; }
            var m = args[i].match(/^-(\d+)$/);
            if (m) { n = parseInt(m[1], 10); continue; }
            files.push(args[i]);
        }
        var text;
        if (files.length) {
            var r = resolve(files[0]);
            if (!r || !r.node || r.node.type !== "file") return fail((isHead ? "head" : "tail") + ": cannot open '" + files[0] + "'\n");
            text = r.node.content;
        } else text = stdin || "";
        var lines = text.split("\n");
        if (lines[lines.length - 1] === "") lines.pop();
        var sel = isHead ? lines.slice(0, n) : lines.slice(-n);
        return ok(sel.join("\n") + (sel.length ? "\n" : ""));
    }

    commands.wc = function (args, stdin) {
        var flags = "", files = [];
        args.forEach(function (a) { if (a[0] === "-") flags += a.slice(1); else files.push(a); });
        var text;
        if (files.length) {
            var r = resolve(files[0]);
            if (!r || !r.node || r.node.type !== "file") return fail("wc: " + files[0] + ": No such file or directory\n");
            text = r.node.content;
        } else text = stdin || "";
        var lines = text.split("\n").length - (text.endsWith("\n") || text === "" ? 1 : 0);
        var words = (text.match(/\S+/g) || []).length;
        var chars = text.length;
        var parts = [];
        if (!flags || flags.indexOf("l") >= 0) parts.push(lines);
        if (!flags) parts.push(words, chars);
        else { if (flags.indexOf("w") >= 0) parts.push(words); if (flags.indexOf("c") >= 0) parts.push(chars); }
        return ok(parts.join(" ") + (files.length ? " " + files[0] : "") + "\n");
    };

    commands.sort = function (args, stdin) {
        var flags = "", files = [];
        args.forEach(function (a) { if (a[0] === "-") flags += a.slice(1); else files.push(a); });
        var text;
        if (files.length) {
            var r = resolve(files[0]);
            if (!r || !r.node) return fail("sort: cannot read: " + files[0] + "\n");
            text = r.node.content;
        } else text = stdin || "";
        var lines = text.split("\n");
        if (lines[lines.length - 1] === "") lines.pop();
        if (flags.indexOf("n") >= 0) lines.sort(function (a, b) { return parseFloat(a) - parseFloat(b); });
        else lines.sort();
        if (flags.indexOf("r") >= 0) lines.reverse();
        if (flags.indexOf("u") >= 0) lines = lines.filter(function (l, i) { return i === 0 || l !== lines[i - 1]; });
        return ok(lines.join("\n") + (lines.length ? "\n" : ""));
    };

    commands.uniq = function (args, stdin) {
        var flags = "";
        args.forEach(function (a) { if (a[0] === "-") flags += a.slice(1); });
        var lines = (stdin || "").split("\n");
        if (lines[lines.length - 1] === "") lines.pop();
        var out = [], counts = [];
        lines.forEach(function (l) {
            if (out.length && out[out.length - 1] === l) counts[counts.length - 1]++;
            else { out.push(l); counts.push(1); }
        });
        var res;
        if (flags.indexOf("c") >= 0) res = out.map(function (l, i) { return String(counts[i]).padStart(7) + " " + l; });
        else if (flags.indexOf("d") >= 0) res = out.filter(function (l, i) { return counts[i] > 1; });
        else res = out;
        return ok(res.join("\n") + (res.length ? "\n" : ""));
    };

    commands.which = function (args) {
        if (commands[args[0]]) return ok("/usr/bin/" + args[0] + "\n");
        return fail("");
    };

    commands.whoami = function () { return ok("user\n"); };
    commands.hostname = function () { return ok("scprep\n"); };
    commands.uname = function (args) { return ok(args[0] === "-a" ? "Linux scprep 5.15 x86_64 GNU/Linux\n" : "Linux\n"); };
    commands.date = function () { return ok(new Date().toString() + "\n"); };
    commands.clear = function () { return { out: "", err: "", status: 0, clear: true }; };
    commands.tree = function () {
        var lines = [];
        (function walk(n, prefix) {
            var names = Object.keys(n.children).sort();
            names.forEach(function (nm, i) {
                var last = i === names.length - 1;
                var nd = n.children[nm];
                lines.push(prefix + (last ? "└── " : "├── ") + nm + (nd.type === "link" ? " -> " + nd.target : ""));
                if (nd.type === "dir") walk(nd, prefix + (last ? "    " : "│   "));
            });
        })(cwd, "");
        return ok(".\n" + lines.join("\n") + (lines.length ? "\n" : ""));
    };
    commands.help = function () {
        return ok("Simulated commands:\n  pwd cd ls mkdir touch cat echo rm rmdir cp mv ln chmod\n  grep head tail wc sort uniq which whoami uname date tree clear\nSupports: | pipes, > >> redirection, brace {1..5} expansion, * ? globs.\nThis is a practice toy - a REAL terminal (WSL) is the final goal!\n");
    };
    commands.man = function (args) {
        return ok(args[0] ? "Use 'man " + args[0] + "' in a real terminal for the full page. Try --help style experimenting here.\n" : "What manual page do you want?\n");
    };

    /* ---------------- executor ---------------- */
    function runPipeline(line) {
        /* split on | outside quotes */
        var tokens = tokenize(line);
        if (!tokens.length) return ok();
        var segments = [[]];
        tokens.forEach(function (t) {
            if (t.op && t.w === "|") segments.push([]);
            else segments[segments.length - 1].push(t);
        });
        var stdin = "", result = ok();
        for (var s = 0; s < segments.length; s++) {
            var seg = segments[s];
            var redirect = null, redirAppend = false, words = [];
            for (var i = 0; i < seg.length; i++) {
                var t = seg[i];
                if (t.op && (t.w === ">" || t.w === ">>")) {
                    redirAppend = t.w === ">>";
                    var fileTok = seg[i + 1];
                    redirect = fileTok ? fileTok.w : null;
                    i++;
                    continue;
                }
                if (t.op && t.w === "<") {
                    var fr = seg[i + 1] ? resolve(seg[i + 1].w) : null;
                    stdin = fr && fr.node && fr.node.type === "file" ? fr.node.content : "";
                    i++;
                    continue;
                }
                if (t.q) { words.push(t.w); }
                else {
                    braceExpand(t.w).forEach(function (b) {
                        globExpand(b).forEach(function (g) { words.push(g); });
                    });
                }
            }
            if (!words.length) continue;
            var cmdName = words[0];
            var fn = commands[cmdName];
            if (!fn) { result = fail("bash: " + cmdName + ": command not found\n"); }
            else {
                try { result = fn(words.slice(1), stdin); }
                catch (e) { result = fail(cmdName + ": internal error\n"); }
            }
            if (redirect) {
                var rr = resolve(redirect, false);
                if (rr && rr.parent) {
                    var existing = rr.node && rr.node.type === "file" ? rr.node : null;
                    if (existing && redirAppend) existing.content += result.out;
                    else if (existing) existing.content = result.out;
                    else rr.parent.children[rr.name] = file(result.out);
                    result = { out: "", err: result.err, status: result.status };
                }
            }
            stdin = result.out;
            if (s < segments.length - 1) result = { out: stdin, err: result.err, status: result.status };
        }
        lastStatus = result.status;
        return result;
    }

    /* ---------------- terminal UI ---------------- */
    document.addEventListener("DOMContentLoaded", function () {
        var body = document.getElementById("term-body");
        var input = document.getElementById("term-input");
        var promptEl = document.getElementById("term-prompt");
        if (!body || !input) return;

        freshFS();
        var history = [], hIdx = -1;

        function promptText() {
            var p = "/" + cwdPath.join("/");
            if (p === "/home/user") p = "~";
            else p = p.replace("/home/user/", "~/");
            return "user@scprep:" + p + "$ ";
        }
        function setPrompt() { if (promptEl) promptEl.textContent = promptText(); }

        function print(text, cls) {
            if (!text) return;
            var span = document.createElement("span");
            if (cls) span.className = cls;
            span.textContent = text;
            body.appendChild(span);
            body.scrollTop = body.scrollHeight;
        }

        window.TERM = {
            reset: function (setup) {
                freshFS();
                if (setup) setup({ root: root, resolve: resolve, mkfile: file, mkdir: dir, run: runPipeline });
                setPrompt();
            },
            run: runPipeline,
            resolve: resolve,
            state: function () { return { root: root, cwd: cwd, cwdPath: cwdPath, lastStatus: lastStatus }; },
            print: print
        };

        print("SC Prep mock terminal — type 'help' for the command list.\n", "hint");
        print("Tasks are on the right/below. Complete a task, then hit its Check button.\n\n", "hint");
        setPrompt();

        input.addEventListener("keydown", function (e) {
            if (e.key === "ArrowUp") { if (hIdx < history.length - 1) { hIdx++; input.value = history[history.length - 1 - hIdx]; } e.preventDefault(); return; }
            if (e.key === "ArrowDown") { if (hIdx > 0) { hIdx--; input.value = history[history.length - 1 - hIdx]; } else { hIdx = -1; input.value = ""; } e.preventDefault(); return; }
            if (e.key !== "Enter") return;
            var line = input.value;
            input.value = "";
            hIdx = -1;
            print(promptText(), "prompt");
            print(line + "\n");
            if (line.trim()) {
                history.push(line);
                var res = runPipeline(line.trim());
                if (res.clear) { body.innerHTML = ""; }
                if (res.err) print(res.err, "err");
                if (res.out) print(res.out);
            }
            setPrompt();
        });

        document.querySelectorAll(".term-wrap").forEach(function (w) {
            w.addEventListener("click", function () { input.focus(); });
        });
    });
})();
