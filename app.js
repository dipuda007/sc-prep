/* SC Prep — app.js
   Dark mode toggle, study progress tracking, collapsible Q&A cards,
   reading progress bar, arrow-key page navigation, back-to-top.
   Everything stores in localStorage — no server, works offline. */

(function () {
    "use strict";
    document.documentElement.classList.add("js");

    var THEME_KEY = "sc-theme";
    var PROGRESS_KEY = "sc-progress";

    function pageId() {
        var base = location.pathname.split("/").pop() || "index.html";
        return base.replace(/\.html$/, "") || "index";
    }

    function getProgress() {
        try { return JSON.parse(localStorage.getItem(PROGRESS_KEY)) || {}; }
        catch (e) { return {}; }
    }
    function saveProgress(p) { localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)); }

    document.addEventListener("DOMContentLoaded", function () {
        var nav = document.querySelector(".topnav");
        var wrap = document.querySelector(".wrap");

        /* ---- theme toggle ---- */
        if (nav) {
            var btn = document.createElement("button");
            btn.className = "theme-btn";
            btn.type = "button";
            var setLabel = function () {
                var dark = document.documentElement.getAttribute("data-theme") === "dark";
                btn.textContent = dark ? "☀️ Light" : "🌙 Dark";
            };
            btn.addEventListener("click", function () {
                var dark = document.documentElement.getAttribute("data-theme") === "dark";
                var next = dark ? "light" : "dark";
                document.documentElement.setAttribute("data-theme", next);
                localStorage.setItem(THEME_KEY, next);
                setLabel();
            });
            setLabel();
            nav.appendChild(btn);
        }

        /* ---- reading progress bar ---- */
        var bar = document.createElement("div");
        bar.id = "reading-bar";
        document.body.appendChild(bar);
        var onScroll = function () {
            var h = document.documentElement;
            var max = h.scrollHeight - h.clientHeight;
            bar.style.width = (max > 0 ? (h.scrollTop / max) * 100 : 0) + "%";
        };
        window.addEventListener("scroll", onScroll, { passive: true });
        onScroll();

        /* ---- collapsible Q&A ---- */
        var qas = document.querySelectorAll(".qa");
        if (qas.length) {
            qas.forEach(function (qa) {
                var q = qa.querySelector(".q");
                if (!q) { qa.classList.add("open"); return; }
                q.addEventListener("click", function () { qa.classList.toggle("open"); });
            });
            if (qas.length >= 3 && wrap) {
                var reveal = document.createElement("button");
                reveal.className = "reveal-btn";
                reveal.type = "button";
                var allOpen = false;
                var setRevealLabel = function () {
                    reveal.textContent = allOpen ? "Hide all answers (quiz me)" : "Show all answers";
                };
                reveal.addEventListener("click", function () {
                    allOpen = !allOpen;
                    qas.forEach(function (qa) { qa.classList.toggle("open", allOpen); });
                    setRevealLabel();
                });
                setRevealLabel();
                var firstQa = document.querySelector(".qa");
                firstQa.parentNode.insertBefore(reveal, firstQa);
            }
        }

        /* ---- mark-lesson-done button (on lesson pages with .pager) ---- */
        var pager = document.querySelector(".pager");
        var id = pageId();
        var trackable = document.body.hasAttribute("data-track");
        if (trackable && wrap) {
            var done = document.createElement("button");
            done.className = "done-btn";
            done.type = "button";
            var refresh = function () {
                var p = getProgress();
                var isDone = !!p[id];
                done.textContent = isDone ? "✔ Done — tap to un-mark" : "Mark this page as done";
                done.classList.toggle("undone", isDone);
            };
            done.addEventListener("click", function () {
                var p = getProgress();
                if (p[id]) delete p[id]; else p[id] = Date.now();
                saveProgress(p);
                refresh();
            });
            refresh();
            if (pager) wrap.insertBefore(done, pager);
            else wrap.appendChild(done);
        }

        /* ---- index: tick done lessons + progress summary ---- */
        var list = document.querySelectorAll(".lesson-list li");
        if (list.length) {
            var p = getProgress();
            var total = 0, doneCount = 0;
            list.forEach(function (li) {
                var a = li.querySelector("a");
                if (!a) return;
                var lid = (a.getAttribute("href") || "").replace(/\.html$/, "");
                total++;
                if (p[lid]) { li.classList.add("done"); doneCount++; }
            });
            var summary = document.getElementById("progress-summary");
            if (summary && total) {
                var pct = Math.round((doneCount / total) * 100);
                summary.innerHTML = "<strong>Progress:</strong> " + doneCount + " / " + total +
                    " pages done (" + pct + "%)" +
                    '<div class="bar-outer"><div class="bar-inner"></div></div>';
                summary.querySelector(".bar-inner").style.width = pct + "%";
            }
        }

        /* ---- keyboard navigation ---- */
        document.addEventListener("keydown", function (e) {
            if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
            if (!pager) return;
            var links = pager.querySelectorAll("a");
            if (e.key === "ArrowLeft" && links[0] && links[0].dataset.dir === "prev") location.href = links[0].href;
            if (e.key === "ArrowRight") {
                var last = links[links.length - 1];
                if (last && last.dataset.dir === "next") location.href = last.href;
            }
        });

        /* ---- back to top ---- */
        var top = document.createElement("button");
        top.id = "to-top";
        top.textContent = "↑";
        top.addEventListener("click", function () { window.scrollTo({ top: 0, behavior: "smooth" }); });
        document.body.appendChild(top);
        window.addEventListener("scroll", function () {
            top.classList.toggle("show", document.documentElement.scrollTop > 500);
        }, { passive: true });
    });
})();
