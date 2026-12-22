"""Exercise both workflow entry points with all network requests intercepted."""

import json
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PAGES = "https://yyifan-onyen.github.io/ligopt-studio/"
LOCAL = "http://127.0.0.1:8080/"
SAMPLE = ROOT / "assets/1iep.pdb"


def check_workflow(browser, hosted):
    base = PAGES if hosted else LOCAL
    page = browser.new_page(locale="en-US" if hosted else "zh-CN")
    page.set_default_timeout(6000)
    errors, sent = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    fixture = json.loads((ROOT / "assets/public-review.json").read_text())
    run_id = "b" * 32
    for row in fixture["events"]:
        row["run_id"] = run_id

    def handle(route):
        req = route.request
        path = urlparse(req.url).path
        if req.method == "POST":
            assert path == ("/review" if hosted else "/api/research")
            body = req.post_data_json
            sent.append(body)
            fixture["events"][0]["data"]["question"] = body["question"]
            if hosted:
                return route.fulfill(
                    body="".join(json.dumps(e) + "\n" for e in fixture["events"]),
                    content_type="application/x-ndjson",
                    headers={"Access-Control-Allow-Origin": "*"},
                )
            return route.fulfill(json={"id": run_id})
        if path == "/api/research":
            return route.fulfill(json={
                "format": "ligopt-research-1", "archives": [], "history": [],
                "harness": {"model": "gpt-5.5", "authentication": ["api_key"]},
            })
        if path == "/api/research/" + run_id:
            return route.fulfill(json=fixture)
        if req.url == "https://files.rcsb.org/download/1IEP.pdb":
            return route.fulfill(body=SAMPLE.read_bytes(), content_type="text/plain",
                                 headers={"Access-Control-Allow-Origin": "*"})
        if req.url.startswith(base):
            file = ROOT / (path[len(urlparse(base).path):] or "index.html")
            if file.is_file() and ROOT in file.resolve().parents:
                return route.fulfill(path=file)
        return route.abort()

    page.route("**/*", handle)
    page.goto(base)
    launch = "#ask button[type=submit]"
    page.wait_for_selector(launch + ":enabled")
    assert page.inner_text(launch) == ("Run workflow" if hosted else "运行工作流")
    page.fill("#ask [name=question]", "What does the record show?")
    if hosted:
        page.click("#materials summary")
        page.set_input_files("#ask [name=structure]", SAMPLE)
        page.set_input_files("#local-pdb", SAMPLE)
        page.click('[data-act="close-preview"]')
        assert page.evaluate("document.querySelector('#ask [name=structure]').files.length") == 1
    page.click(launch)
    page.wait_for_selector("#review-outcome:visible")
    assert len(sent) == 1 and sent[0]["question"] == "What does the record show?"
    assert sent[0]["question"] not in page.inner_text(".run-heading")
    assert page.is_visible("#run-meta") and page.is_visible("#get-log")
    assert not page.locator("#inspect-event").count()
    assert page.locator(".review-grid > .card").count() == 2
    evidence = page.locator("#review-outcome [data-jump]").first
    seq = evidence.get_attribute("data-jump")
    evidence.click()
    assert page.is_visible(f'#event-log .selected[data-seq="{seq}"]')
    assert "criteria" not in sent[0]
    if hosted:
        assert set(sent[0]["structure"]) == {"atom_records", "chain_count"}
        assert sent[0]["structure"]["atom_records"] > 0 and "ATOM " not in json.dumps(sent[0])
    page.goto(base + "?structure")
    page.fill("#ask [name=question]", "Check the reference")
    page.fill("#ask [name=constraints]", "Public evidence")
    page.fill("#ask [name=criteria]", "Cite sources")
    if hosted:
        page.set_input_files("#local-pdb", SAMPLE)
    else:
        page.fill("#pdb", "1iep")
        page.press("#pdb", "Enter")
    page.wait_for_selector("#structure-preview canvas")
    assert not page.locator("#project-workflow, .project-records").count()
    assert not page.is_visible("#ask")
    for width in (320, 390, 768, 1280):
        page.set_viewport_size({"width": width, "height": 840})
        assert page.locator("#structure-preview").evaluate("el => el.scrollWidth <= el.clientWidth")
    page.click('[data-act="close-preview"]')
    assert len(sent) == 1
    page.click('[data-act="question"]')
    assert page.input_value("#start-id") == ""
    if not hosted:
        page.fill("#start-id", "1IEP")
    page.click("#project-form button[type=submit]")
    assert page.input_value("#notes") == "Check the reference"
    assert page.input_value("#criteria") == "Cite sources"
    assert not page.locator("#decision").is_visible()
    page.click(".project-records summary")
    page.fill("#sources", "PRIVATE SOURCE")
    page.fill("#decision", "PRIVATE NOTE")
    page.click(".project-records summary")
    launch = "#project-workflow button[type=submit]"
    for width in (320, 390, 768, 1280):
        page.set_viewport_size({"width": width, "height": 840})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
    page.fill("#notes", " ")
    page.click(launch)
    page.wait_for_selector("#project-error:not(:empty)")
    assert len(sent) == 1
    page.fill("#notes", "Check the reference")
    page.click(launch)
    page.wait_for_selector("#review-outcome:visible")
    assert len(sent) == 2
    body = sent[-1]
    assert "PRIVATE" not in json.dumps(body) and "criteria" not in body
    assert body["question"].startswith("Check the reference\n\n")
    assert body["question"].endswith("\nCite sources")
    assert body["constraints"] == "Public evidence"
    if hosted:
        assert "structure" not in body and not body["target"]
    else:
        assert body["target"] == "1IEP" and body["engine"] == "codex_api"
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for hosted in (True, False):
            check_workflow(browser, hosted)
        browser.close()
