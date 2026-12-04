# Jobs Fairy ✦ a Jev demo

**Live demo:** https://zi-writes.github.io/jobs-fairy/

Jobs Fairy is a personal job-search app that uses **Jev**, TypeSafe's System One model, as its
decision layer. Each morning it reads the job boards of every company on Lenny's Lenny 100 and
Next 50 lists, plus a watchlist. Jev then judges how well each role fits the candidate's background.

The demo is a read-only snapshot, taken Dec 4, 2026, of one real daily pull (Dec 3). Every score comes from real Jev
answers. Aziza chose the 20 roles on Today's 20 from the ones Jev rated highly; the rest are under
"Also checked", and "All picks" ranks every role Jev checked. Live Jev calls are switched off, and
the demo holds no API key.

## How Jev is used

Jev makes the judgments; plain code makes the decisions.

* **Every line of a posting** gets four questions: Is it a requirement or a duty? Is it a must-have?
  Does the candidate clearly have it? If not, could they learn it in weeks (like SQL), months, or
  only with years of experience or a credential (like a CS degree)?
* **The role**: main function, closeness to past work, market familiarity, seniority, how technical
  the day-to-day work is, visa-sponsorship language, the likely hiring manager, and location
  questions.
* **The candidate's proof points**: which ones are strong evidence for this role.
* **How to apply**: Jev rates each tip in a library of 12 prep steps for the role, and picks the
  candidate's best example for each. Code shows the top four. Jev never writes the advice itself.
* **Companies**: market familiarity, partnership, expansion, account-management and operations
  needs, APAC relevance, and whether each open business role matches the candidate's past work.

Code turns the answers into a fit score and labels each role Strong fit, Worth a shot or Weak fit,
after two checks a high score can't fix: whether the role is in the candidate's locations, and
whether it's a long shot. The "How Jev decides" page in the
demo lists every question and weight.

Building and running everything in the snapshot took 816 Jev calls (10.1M input tokens) and cost
$0.42 in total. That includes a daily pull with about 160 roles triaged, about 65 full fit checks, and
scans of 148 companies, several of them run more than once while tuning the questions.

## Code

`source/` holds the app: a small Node server with no dependencies and a plain-JS front end.

* `source/server/questions.js`: every Jev question
* `source/server/decide.js`: weights, thresholds and the verdict rules
* `source/server/fit.js`: builds the state Jev reads

To run it yourself, add a `TYPESAFE_API_KEY` to `.env` and run `npm start` inside `source/`.

---

<sub>Built as a demo.</sub>
