/* SC Prep — quiz.js : mock-test engine.
   A page defines window.QUIZ = {
     key: "mock-q1-1", minutes: 60,
     questions: [{ type:"mcq"|"msq"|"nat", marks:3, week:1,
                   q:"html...", opts:["a","b"], ans:0 | [0,2] | "7",
                   expl:"html..." }]
   }
   and includes <div id="quiz-root"></div>. Engine renders, times, grades,
   explains every answer, and stores the best score in localStorage. */

(function () {
    "use strict";

    function el(tag, cls, html) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (html !== undefined) e.innerHTML = html;
        return e;
    }

    document.addEventListener("DOMContentLoaded", function () {
        var root = document.getElementById("quiz-root");
        if (!root || !window.QUIZ) return;
        var Q = window.QUIZ;
        var total = Q.questions.reduce(function (s, q) { return s + q.marks; }, 0);
        var graded = false;

        /* meta bar */
        var meta = el("div", "quiz-meta");
        var bestKey = "sc-best-" + Q.key;
        var best = localStorage.getItem(bestKey);
        meta.appendChild(el("span", "", "<strong>" + Q.questions.length + " questions · " +
            total + " marks</strong>"));
        var timerSpan = el("span", "", '⏱ <span id="quiz-timer">--:--</span>');
        meta.appendChild(timerSpan);
        var bestSpan = el("span", "", best ? "🏆 Best: " + best + "/" + total : "🏆 Best: not attempted yet");
        meta.appendChild(bestSpan);
        root.appendChild(meta);

        /* timer */
        var secs = (Q.minutes || 60) * 60;
        var tEl = null, timerId = null;
        function tick() {
            secs--;
            if (secs < 0) { clearInterval(timerId); grade(); return; }
            var m = Math.floor(secs / 60), s = secs % 60;
            tEl.textContent = (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
        }

        /* questions */
        var cards = [];
        Q.questions.forEach(function (q, i) {
            var card = el("div", "quiz-q");
            var head = "Q" + (i + 1) + " · " + q.marks + " mark" + (q.marks > 1 ? "s" : "") +
                " · " + q.type.toUpperCase() + (q.week ? " · Week " + q.week : "");
            card.appendChild(el("div", "qhead", head));
            card.appendChild(el("div", "qtext", q.q));
            if (q.type === "nat") {
                var inp = document.createElement("input");
                inp.type = "text";
                inp.placeholder = "numeric answer";
                inp.autocomplete = "off";
                card.appendChild(inp);
            } else {
                q.opts.forEach(function (opt, j) {
                    var lab = el("label");
                    var inp = document.createElement("input");
                    inp.type = (q.type === "mcq") ? "radio" : "checkbox";
                    inp.name = "q" + i;
                    inp.value = j;
                    lab.appendChild(inp);
                    var span = el("span", "", opt);
                    lab.appendChild(span);
                    card.appendChild(lab);
                });
            }
            card.appendChild(el("div", "verdict", ""));
            card.appendChild(el("div", "expl", "<strong>Explanation:</strong> " + q.expl));
            root.appendChild(card);
            cards.push(card);
        });

        /* result box + submit */
        var result = el("div", "");
        result.id = "quiz-result";
        root.appendChild(result);

        var submit = el("button", "quiz-btn primary", "Submit test");
        submit.type = "button";
        submit.addEventListener("click", grade);
        root.appendChild(submit);

        function arraysEqual(a, b) {
            if (a.length !== b.length) return false;
            a = a.slice().sort(); b = b.slice().sort();
            for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
            return true;
        }

        function grade() {
            if (graded) return;
            graded = true;
            clearInterval(timerId);
            var score = 0, right = 0;
            Q.questions.forEach(function (q, i) {
                var card = cards[i];
                var ok = false;
                if (q.type === "nat") {
                    var v = card.querySelector("input").value.trim();
                    ok = v !== "" && parseFloat(v) === parseFloat(q.ans);
                } else {
                    var chosen = [];
                    card.querySelectorAll("input").forEach(function (inp, j) {
                        if (inp.checked) chosen.push(j);
                        inp.disabled = true;
                    });
                    var ansArr = (q.type === "mcq") ? [q.ans] : q.ans;
                    ok = arraysEqual(chosen, ansArr);
                    /* colour the options */
                    var labs = card.querySelectorAll("label");
                    ansArr.forEach(function (j) { labs[j].classList.add("right-ans"); });
                    chosen.forEach(function (j) {
                        if (ansArr.indexOf(j) === -1) labs[j].classList.add("your-wrong");
                    });
                }
                card.classList.add("graded", ok ? "correct" : "wrong");
                var verdict = card.querySelector(".verdict");
                if (q.type === "nat") {
                    verdict.textContent = ok ? "✔ Correct (+" + q.marks + ")" :
                        "✘ Wrong — correct answer: " + q.ans;
                } else {
                    verdict.textContent = ok ? "✔ Correct (+" + q.marks + ")" : "✘ Wrong";
                }
                if (ok) { score += q.marks; right++; }
            });
            var pct = Math.round((score / total) * 100);
            result.className = "show";
            result.id = "quiz-result";
            result.innerHTML = '<div class="score">' + score + " / " + total + " (" + pct + "%)</div>" +
                right + " of " + Q.questions.length + " questions correct. " +
                (pct >= 80 ? "Excellent — exam ready. 🎉" :
                 pct >= 60 ? "Good — review the wrong ones below, then retry. 💪" :
                 "Read the explanations carefully, revise those weeks, and retake. 📚");
            var prevBest = parseInt(localStorage.getItem(bestKey) || "0", 10);
            if (score > prevBest) {
                localStorage.setItem(bestKey, String(score));
                bestSpan.innerHTML = "🏆 Best: " + score + "/" + total + " (new best!)";
            }
            submit.style.display = "none";
            result.scrollIntoView({ behavior: "smooth", block: "center" });
        }

        tEl = document.getElementById("quiz-timer");
        timerId = setInterval(tick, 1000);
        tick();
    });
})();
