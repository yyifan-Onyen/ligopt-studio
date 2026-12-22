"""Run against a local 'ligopt studio'. The supplied structure stays on loopback."""

import argparse
import json
import re
from pathlib import Path

from playwright.sync_api import sync_playwright


def check(url, structure):
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(locale="zh-CN", viewport={"width": 390, "height": 860})
        errors, external = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on(
            "request",
            lambda req: external.append(req.url) if req.url.startswith("https:") else None,
        )
        page.goto(url)
        page.set_input_files("#local-pdb", structure)
        page.click('[data-act="launch-design"]')
        page.wait_for_selector("#design-form")
        assert structure.name in page.inner_text("main")
        assert page.input_value("#design-mode") == "wide"
        page.select_option("#design-mode", "iterative")
        assert page.locator(".design-flow li").count() == 11
        assert "31" in page.inner_text("#design-form")
        page.select_option("#design-mode", "guided")
        assert page.locator(".design-flow li").count() == 7
        page.select_option("#design-mode", "wide")
        assert "31" in page.inner_text("#design-form")
        page.select_option("#design-mode", "funnel")
        assert page.locator(".design-flow li").count() == 10
        with page.expect_response(
            lambda r: r.request.method == "POST" and r.url.endswith("/api/design")
        ) as launch:
            page.click('#design-form button[type="submit"]')
        assert launch.value.status == 202, launch.value.status
        page.wait_for_url(re.compile(r"#design/[a-f0-9]{32}$"))
        page.reload()
        page.wait_for_selector(".design-verdict,.design-error", timeout=240000)
        assert not page.locator(".design-error").count(), page.inner_text("main")
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        assert page.locator(".design-viewer canvas").count() == 1
        assert page.locator("[data-candidate]").count() >= 2
        assert page.locator(".paired-review tbody tr").count() == 4
        assert page.locator(".site-evidence").count() == 1
        with page.expect_download() as result:
            page.click('[data-act="save-design"]')
        data = json.loads(result.value.path().read_text())
        assert data["source"]["site"] == "estimated"
        assert data["report"]["experimentally_validated"] is False
        report = data["report"]
        funnel = report["funnel"]
        assert funnel["shortlist_cap"] == 8 and funnel["eligible"] > 8
        assert page.locator(".candidate-flow li").count() == 6
        assert data["total_dockings"] == (
            len(data["source"]["screen"])
            + report["dockings"]
            + funnel["selection_dockings"]
            + data["review_dockings"]
        )
        assert len(report["review"]["trials"]) == 3
        assert data["review_dockings"] == (3 if report["baseline"] == report["selected"] else 6)
        assert data["source"]["identifier"] is None
        page.locator("[data-candidate]").last.click()
        with page.expect_download() as sdf:
            page.click('[data-act="pose-save"]')
        assert "V2000" in sdf.value.path().read_text()
        page.click('[data-act="restart-design"]')
        page.set_input_files("#design-open", result.value.path())
        page.wait_for_selector(".design-verdict")
        assert page.locator(".paired-review tbody tr").count() == 4
        page.click('[data-act="inspect-report"]')
        page.wait_for_selector(".score")
        assert not external and not errors, (external, errors)
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("structure", type=Path, help="Full-atom 1IEP receptor without the ligand")
    parser.add_argument("--url", default="http://127.0.0.1:8765/")
    args = parser.parse_args()
    check(args.url, args.structure)
