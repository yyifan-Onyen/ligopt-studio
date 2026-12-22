"""Optional Playwright regression checks against a locally served workspace."""

import json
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
        def check_navigation():
            assert page.locator("nav [data-act]").evaluate_all(
                "(items) => items.map(item => item.dataset.act)"
            ) == ["home", "tools"]
            assert not page.locator('[data-act="data"], [data-act="design"], [data-act="launch-design"], a[href^="#design"]').count()
            assert page.inner_text('nav [data-act="tools"]') in ("Tool library", "工具库")
            assert not any(text in page.inner_text("body") for text in ("Data audit", "数据审查", "Audit data"))

        check_navigation()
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
        assert page.locator(".reference-group").count() == 1
        assert page.locator(".reference-card").count() > 6
        page.select_option("#filter", "all")
        assert page.locator(".reference-group").count() == 5
        page.fill("#query", "测定证据")
        assert page.locator(".reference-group").get_attribute("data-group") == "4"
        page.fill("#query", "")
        page.click('[data-source="nvidia"]')
        assert page.url.endswith("#tools/nvidia")
        page.reload()
        page.wait_for_selector('[data-source="nvidia"][aria-pressed="true"]')
        page.fill("#query", "TMol")
        page.click(".reference-card")
        assert "Available interface" in page.inner_text("dialog")
        assert page.locator("dialog a").get_attribute("href").endswith("#page=3")
        page.keyboard.press("Escape")
        page.check("#study-only")
        assert page.locator(".reference-card").count() == 0
        page.click('[data-act="gallery"]')
        page.click('[data-source="both"]')
        page.fill("#query", "protenix-v2")
        page.click('[data-act="lang"]')
        check_navigation()
        assert page.input_value("#query") == "protenix-v2"
        assert page.locator(".reference-card").count() == 1
        page.click(".reference-card")
        assert "第 20 页" in page.inner_text("dialog") and "第 5 页" in page.inner_text("dialog")
        page.keyboard.press("Escape")
        page.click('[data-act="lang"]')
        page.fill("#query", "")
        for width in (320, 390, 640, 768, 1024):
            page.set_viewport_size({"width": width, "height": 800})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.set_viewport_size({"width": 1280, "height": 800})
        page.click('nav [data-act="home"]')
        page.fill('#ask [name="question"]', "Keep this question")
        page.fill('#ask [name="constraints"]', "Use public evidence")
        page.fill('#ask [name="criteria"]', "Cite sources")
        page.set_input_files("#local-pdb", {
            "name": "structure.pdb", "mimeType": "text/plain", "buffer": sample
        })
        page.wait_for_selector("canvas")
        assert page.inner_text("#preview-title") == "structure"
        assert remote not in requests
        assert not page.locator("#ask").is_visible()
        assert not page.locator("#project-workflow, .project-records, [data-act=launch-design]").count()
        page.select_option("#style", "trace")
        page.click('[data-act="in"]')
        page.click('[data-act="reset"]')
        page.click('[data-act="expand"]')
        page.keyboard.press("Escape")
        assert page.is_visible("#structure-preview canvas")
        assert not page.locator("body.expanded").count()
        page.keyboard.press("Escape")
        page.wait_for_selector("#ask")
        assert page.input_value('#ask [name="question"]') == "Keep this question"
        assert page.input_value('#ask [name="criteria"]') == "Cite sources"
        assert page.input_value('#ask [name="constraints"]') == "Use public evidence"
        page.fill("#pdb", "1iep")
        page.press("#pdb", "Enter")
        page.wait_for_selector("#structure-preview canvas")
        assert remote in requests
        assert page.inner_text("#preview-title") == "PDB 1IEP"
        assert not page.locator(".score, #project-workflow").count()
        assert not any(url.endswith(("assets/example.json", "assets/1iep.pdb")) for url in requests)
        page.click('[data-act="close-preview"]')
        page.route("https://rest.uniprot.org/**", lambda route: route.fulfill(
            json={"primaryAccession": "P00520", "organism": {"scientificName": "Mus musculus"},
                  "uniProtKBCrossReferences": [{"database": "PDB", "id": "1IEP"}]},
            headers={"Access-Control-Allow-Origin": "*"},
        ))
        page.fill("#pdb", "P00520")
        page.press("#pdb", "Enter")
        page.click('#structure-preview [data-act="linked"]')
        page.wait_for_selector("#structure-preview canvas")
        assert page.inner_text("#preview-title") == "PDB 1IEP"
        page.click('[data-act="expand"]')
        page.click('[data-act="change-pdb"]')
        assert not page.locator("body.expanded").count()
        assert page.input_value("#linked") == "1IEP"
        page.click('[data-act="close-preview"]')
        assert page.input_value('#ask [name="target"]') == ""
        page.click('[data-act="demo"]')
        page.wait_for_selector(".score")
        check_navigation()
        assert "Demo replay" in page.inner_text("main")
        page.click('nav [data-act="tools"]')
        page.wait_for_selector(".library-page")
        page.click('nav [data-act="home"]')
        page.click('.stages [data-stage="4"]')
        assert page.locator(".tool").get_attribute("data-key") == "search_assay_evidence"
        assert "Prior assays only" in page.inner_text("main")
        page.select_option("#filter", "all")
        assert page.locator(".tool").last.get_attribute("data-key") == "submit_candidate"
        page.click('[data-act="catalog"]')
        assert page.locator(".tool-group").count() == 5
        assert page.locator(".tool").count() == 17
        page.click('[data-act="gallery"]')
        page.click('[data-source="claude"]')
        page.fill("#query", "RFdiffusion3")
        assert page.locator(".reference-card").count() == 1
        page.click('.library-page [data-act="trace"]')
        page.click('[data-act="catalog"]')
        assert page.locator(".tool").count() == 17
        assert not page.locator(".reference-card").count()
        page.click('[data-act="new"]')
        page.click('[data-act="question"]')
        page.fill("#project-name", "Study")
        page.fill("#start-id", "1IEP")
        page.fill("#start-question", "Is the submitted score reproducible?")
        page.click("#project-form button[type=submit]")
        check_navigation()
        page.click(".project-records summary")
        page.select_option("#objective", "review")
        page.fill("#decision", "Keep this local note")
        page.click(".project-records summary")
        page.fill("#criteria", "Both checks must pass")
        page.click('[data-act="import"]')
        sample_path = Path(__file__).resolve().parents[1] / "assets/example.json"
        raw = json.loads(sample_path.read_text())

        def report_file(name, pdb):
            return {"name": name, "mimeType": "application/json",
                    "buffer": json.dumps({**raw, "pdb": pdb}).encode()}

        page.set_input_files("#json", report_file("other.json", "4HHB"))
        page.wait_for_selector("#import-error:not(:empty)")
        page.set_input_files("#json", [
            report_file("other.json", "4HHB"), report_file("one.json", "1IEP"),
            report_file("two.json", "1IEP"),
        ])
        page.wait_for_selector(".match-option")
        assert page.locator(".match-option").count() == 2
        page.locator(".match-option").first.click()
        page.wait_for_selector(".case-review")
        check_navigation()
        assert "Train / validation / test" not in page.inner_text(".case-review")
        assert "Cross-split overlap" not in page.inner_text(".case-review")
        assert "Both checks must pass" in page.inner_text(".case-review")
        with page.expect_download() as download:
            page.click('[data-act="export"]')
        project = json.loads(download.value.path().read_text())
        assert project["assessment"]["issues"] == ["not_reproduced"]
        page.click('[data-act="new"]')
        page.click('dialog [data-act="start"]')
        page.click('[data-act="import"]')
        page.set_input_files("#json", {"name": "project.json", "mimeType": "application/json",
                                        "buffer": json.dumps(project).encode()})
        page.wait_for_selector(".case-review")
        page.click('nav [data-act="home"]')
        assert page.input_value("#criteria") == "Both checks must pass"
        assert not page.locator("#decision").is_visible()
        assert page.input_value("#decision") == "Keep this local note"
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    check_workspace()
