"""Check that old Design bookmarks open Workspace without starting a job."""

import argparse
from playwright.sync_api import sync_playwright


def check(url):
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for locale, width, labels in (
            ("en-US", 1280, ["Workspace", "Tool library"]),
            ("zh-CN", 375, ["工作台", "工具库"]),
        ):
            page = browser.new_page(locale=locale, viewport={"width": width, "height": 820})
            errors, jobs = [], []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("request", lambda r: jobs.append(r.url) if "/api/design" in r.url else None)
            page.set_default_timeout(6000)
            page.goto(url + "#design/" + "a" * 32)
            page.wait_for_selector("#ask")
            assert "#" not in page.url
            assert page.locator("nav button").all_inner_texts() == labels
            assert not page.locator('[data-act="design"], [data-act="launch-design"], a[href^="#design"]').count()
            page.click('nav [data-act="tools"]')
            page.wait_for_selector(".library-page")
            assert page.url.endswith("#tools")
            page.evaluate("location.hash = 'design'")
            page.wait_for_selector("#ask")
            assert "#" not in page.url
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert not jobs and not errors, (jobs, errors)
            page.close()
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8080/")
    check(parser.parse_args().url)
