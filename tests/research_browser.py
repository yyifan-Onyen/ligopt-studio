"""Check the GPT-5.5 UI and offline fixtures without metered requests or design jobs."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


def check(url):
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(locale="zh-CN")
        errors = []
        external = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on(
            "request",
            lambda req: external.append(req.url) if req.url.startswith("https:") else None,
        )
        page.set_default_timeout(12000)
        sent = []

        def check_submission(route):
            req = route.request
            if req.method != "POST":
                return route.continue_()
            body = req.post_data_json
            sent.append(body.get("engine"))
            # The first request exercises the actual offline guard. For deterministic
            # archive and CSV fixtures, use the server's unmetered test path.
            if body.get("constraints") == "离线":
                return route.continue_()
            route.continue_(post_data=json.dumps({**body, "engine": "rules"}))

        page.route("**/api/research", check_submission)
        page.goto(url)
        page.wait_for_selector("#ask button[type=submit]:enabled")
        assert page.inner_text("#ask-model strong") == "GPT-5.5"
        assert page.locator("#ask [name=engine], #check-model, #ask-engine").count() == 0
        page.click("#ask-identity")
        page.click("#materials summary")
        page.fill("#ask [name=constraints]", "离线")
        page.click("#ask button[type=submit]")
        page.wait_for_selector("#review-outcome:visible")
        assert "离线" in page.inner_text("#review-outcome")
        assert "gpt-5.5" in page.inner_text("#run-meta")
        page.goto(url + "?check=archive")
        page.wait_for_selector("#ask button[type=submit]:enabled")
        page.click("#ask-example")
        assert page.input_value("#ask [name=target]") == "P53779"
        page.click("#ask button[type=submit]")
        page.wait_for_selector("#review-outcome:visible", timeout=80000)
        assert "P53779" in page.inner_text("#review-outcome")
        assert not page.locator("#inspect-event").count()
        assert "MK10_HUMAN" in page.text_content("#event-log")
        page.wait_for_selector("#structure-panel canvas")
        assert page.locator("#structure-panel canvas").evaluate(
            "(c) => c.getBoundingClientRect().top > document.querySelector('#run-meta').getBoundingClientRect().bottom"
        )
        page.select_option("#structure-panel select", "c0000")
        with page.expect_download() as saved:
            page.click("#get-log")
        archive = json.loads(saved.value.path().read_text())
        assert archive["format"] == "ligopt-events-1" and not archive["training_approved"]
        assert archive["run"]["status"] == "completed"
        assert all(e["seq"] == i + 1 for i, e in enumerate(archive["events"]))
        assert any(e["origin"] == "replay" for e in archive["events"])
        page.reload()
        page.wait_for_selector("#review-outcome:visible")
        assert "历史回放" in page.inner_text("#stream-state")
        page.locator("#review-outcome button").first.click()
        assert page.is_visible("#event-log .selected")
        page.locator("#event-log details").first.locator("summary").click()
        assert page.locator("#event-log details[open]").count() == 1
        for width in [320, 390, 768, 1120]:
            page.set_viewport_size({"width": width, "height": 860})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.click("#ask-again")
        assert page.input_value("#ask textarea")
        page.goto(url + "?check=csv")
        page.wait_for_selector("#ask button[type=submit]:enabled")
        page.fill("#ask textarea", "审查数据划分")
        page.click("#materials summary")
        page.set_input_files(
            "#ask [name=table]",
            {
                "name": "data.csv",
                "mimeType": "text/csv",
                "buffer": b"id,split,note\n1,train,PRIVATE\n1,test,x\n",
            },
        )
        page.set_input_files(
            "#ask [name=structure]", Path(__file__).resolve().parents[1] / "assets/1iep.pdb"
        )
        assert page.locator("#ask [name=model]").count() == 0
        assert page.inner_text("#ask-model strong") == "GPT-5.5"
        page.click("#ask button[type=submit]")
        page.wait_for_selector("#review-outcome:visible")
        assert "1 个跨组编号" in page.inner_text("#review-outcome")
        assert "PRIVATE" not in page.inner_text("body")
        page.wait_for_selector("#structure-panel canvas")
        assert not errors and not external, (errors, external)
        assert sent == ["codex_api"] * 3
        print("Evidence review, history, export, 3D preview and table checks passed.")
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8765/")
    check(parser.parse_args().url)
