# Writes page/web_prelude.blood from page/prelude.js. Run after every change to the prelude.
import pathlib
here = pathlib.Path(__file__).parent
js = (here / "prelude.js").read_text(encoding="utf-8")
assert '"##' not in js, "the prelude may not contain the text \"## (it ends the raw string)"
out = "namespace page\n\n// Made by page/web_prelude.py from page/prelude.js. Do not edit.\n\n/// The prelude, put into the program.\npub const PRELUDE: str = r##\"" + js + "\"##\n"
(here / "web_prelude.blood").write_text(out, encoding="utf-8", newline="\n")
