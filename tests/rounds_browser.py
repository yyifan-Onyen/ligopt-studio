"""Reopen archived multi-round designs on a static local server, without running Vina."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


def check(url, archives):
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(locale="en-US")
        errors, outbound = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda r: outbound.append(r.url) if r.url.startswith("https:") else None)
        page.goto(url)
        for i, archive in enumerate(archives):
            data = json.loads(archive.read_text())
            r = data["report"]
            history = r["funnel"]["rounds"]
            assert history
            page.set_viewport_size({"width": 360 if i % 2 else 1280, "height": 900})
            page.set_input_files("#design-open", archive)
            page.wait_for_selector(".round-choice, .design-error")
            assert not page.locator(".design-error").count(), archive
            assert page.locator(".round-step").count() == len(history)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            links = page.locator(".round-choice [data-lineage]").all_inner_texts()
            expected = [r["selected"]]
            parents = {x["id"]: x["parent"] for row in history for x in row["picked"]}
            while expected[0] != r["baseline"]:
                expected.insert(0, parents[expected[0]])
            assert links == expected
            if r["selected"] != r["baseline"]:
                source, docked = next(
                    (item["origin"], row["number"])
                    for row in history
                    for item in row["picked"]
                    if item["id"] == r["selected"]
                )
                text = page.inner_text(".round-choice")
                assert f"Generated in round {source} · Docked in round {docked}" in text
            page.locator(".round-choice [data-lineage]").first.click()
            assert r["baseline"] in page.inner_text(".design-viewer")
            with page.expect_download() as result:
                page.click('[data-act="design-report"]')
            assert json.loads(result.value.path().read_text()) == r
            page.click('[data-act="restart-design"]')
        assert not (errors or outbound), (errors, outbound)
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "archives", nargs="+", type=Path, help="One or more saved design.json files"
    )
    parser.add_argument("--url", default="http://127.0.0.1:8080/#design")
    args = parser.parse_args()
    check(args.url, args.archives)
