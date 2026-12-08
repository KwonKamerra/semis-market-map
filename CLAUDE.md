# CLAUDE.md

Rules for any agent working in this repo:

1. **Use the agent log every session.** Read the latest `AGENT_LOG.md` entries before any non-trivial work. Every session, Cowork or Claude Code, adds an entry at the top when it finishes, even if nothing changed; in that case one line is enough.
2. **Two sessions share this repo.** Cowork (cloud, commits straight to GitHub) and Claude Code (local). Always run `git pull --rebase` before starting and push when done.
3. **`experience-economy-v3` is reference only.** Never push to it or log there.
4. **Stay separate from `kamerra-secondary-codebase`.** Share no code, data or Supabase with it.

## Project conventions

5. **Content lives in `data/` and `notes/`, not in the HTML.** After changing either, run `python3 scripts/build.py`; it must pass before you commit. `data/bundle.js` is generated and gitignored.
6. **Facts need sources; views belong to the user.** Don't add financial figures, deal terms or current events to `data/` without a source. Leave each layer's `view` field and the opinion sections of notes for the user to write; you can challenge them, not write them.
7. **Notes:** filename `notes/YYYY-MM-DD-<company-id>-<doc-slug>.md`, front matter per `notes/_template.md`, `company` must be an id in `data/companies.json`. A note is the only record that something was read.
8. **`scripts/serve.py` writes notes.** When the user clicks Mark read on the site, `serve.py` saves the note to `notes/`, rebuilds, then commits and pushes it. Read notes to see what the user has read and thinks. Don't edit the user's answers in them; fix front matter only if asked.
