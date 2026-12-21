"""Optional Playwright regression checks against a locally served workspace."""

from pathlib import Path

from playwright.sync_api import sync_playwright


def check_workspace():
    sample = (Path(__file__).resolve().parents[1] / "assets/1iep.pdb").read_bytes()
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(locale="en-US")
        requests = []
        errors = []
        page.on("request", lambda request: requests.append(request.url))
        page.on("pageerror", lambda error: errors.append(str(error)))
        # Use a local fixture for RCSB. Manual entry must still request the public URL.
        remote = "https://files.rcsb.org/download/1IEP.pdb"
        page.route(remote, lambda route: route.fulfill(
            body=sample, content_type="text/plain", headers={"Access-Control-Allow-Origin": "*"}
        ))
        page.goto("http://127.0.0.1:8080/")
        assert page.input_value("#pdb") == ""
        assert not page.locator("canvas, .score").count()
        groups = page.locator(".overview-groups .tool-group")
        assert [g.locator(".tool").count() for g in groups.all()] == [6, 1, 3, 6, 1]
        tools = page.locator(".overview-groups .tool")
        assert tools.count() == 17
        for tool in tools.all():
            assert tool.get_attribute("aria-label") and not tool.inner_text().strip()
        tools.first.hover()
        assert page.inner_text("#tool-tip") == tools.first.get_attribute("aria-label")
        tools.first.click()
        page.click('dialog [data-act="close"]')
        page.click('.stage-link[data-stage="3"]')
        assert page.input_value("#filter") == "3"
        assert page.locator(".tool-group").count() == 1
        assert page.locator(".tool").count() == 6
        page.select_option("#filter", "all")
        assert page.locator(".tool-group").count() == 5
        page.fill("#query", "测定证据")
        assert page.locator(".tool-group").get_attribute("data-group") == "4"
        page.click('nav [data-act="home"]')
        page.set_input_files("#local-pdb", {
            "name": "structure.pdb", "mimeType": "text/plain", "buffer": sample
        })
        page.wait_for_selector("canvas")
        assert page.inner_text("h1") == "structure"
        assert remote not in requests
        page.fill("#notes", "Keep this question")
        page.click('[data-act="new"]')
        page.click('dialog [data-act="start"]')
        page.fill("#pdb", "1iep")
        page.press("#pdb", "Enter")
        page.wait_for_selector("canvas")
        assert remote in requests
        assert page.input_value("#notes") == ""
        assert not page.locator(".score").count()
        assert not any(url.endswith(("assets/example.json", "assets/1iep.pdb")) for url in requests)
        page.click('[data-act="new"]')
        page.click('[data-act="demo"]')
        page.wait_for_selector(".score")
        assert "Demo replay" in page.inner_text("main")
        page.click('.stages [data-stage="4"]')
        assert page.locator(".tool").get_attribute("data-key") == "search_assay_evidence"
        assert "Prior assays only" in page.inner_text("main")
        page.select_option("#filter", "all")
        assert page.locator(".tool").last.get_attribute("data-key") == "submit_candidate"
        page.click('[data-act="catalog"]')
        assert page.locator(".tool-group").count() == 5
        assert page.locator(".tool").count() == 17
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    check_workspace()
