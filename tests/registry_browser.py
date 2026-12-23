"""Check the hosted tool dialogs, independently of the question workflow."""
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
URL="https://yyifan-onyen.github.io/ligopt-studio/"
REGISTRY="https://ligopt-studio-reviews.beefypepper14.chatgpt.site/registry"


def check(live):
    with sync_playwright() as pw:
        b=pw.chromium.launch()
        p=b.new_page(locale="en-US",viewport={"width":1300,"height":900})
        p.set_default_timeout(9000)
        errors=[]
        requests=[]
        p.on("pageerror",lambda err:errors.append(str(err)))
        p.on("request",lambda req:requests.append(req))
        if not live:
            def respond(route):
                path=urlparse(route.request.url).path.removeprefix("/ligopt-studio/")
                file=ROOT/(path or "index.html")
                if file.is_file() and ROOT in file.resolve().parents:
                    route.fulfill(path=file)
                else:
                    route.abort()
            p.route(URL+"**",respond)
            p.route(REGISTRY,lambda r:r.fulfill(json={
                "state":"current","checked_at":"2026-12-22T12:00:00.000Z",
                "declarations":{"edit_ligand":True,"evaluate_candidate":True},
                "web_tools":["identity_lookup"]},headers={"Access-Control-Allow-Origin":"*"}))
        p.goto(URL+"#tools")
        for key,labels in [("edit_ligand",["#6","#9"]),("evaluate_candidate",["#7","#10"])]:
            p.click('.reference-card[data-key="'+key+'"]')
            p.wait_for_selector('[data-registry]:has-text("Local definition found")')
            assert "Web execution unavailable" in p.inner_text('[data-registry]')
            with p.expect_response(REGISTRY):
                p.click("[data-refresh]")
            p.click(".local-tool-status summary")
            p.wait_for_selector("[data-archive] li")
            calls=p.inner_text("[data-archive]")
            print(key,p.inner_text("[data-registry]"),calls)
            assert all(label in calls for label in labels)
            for w in [320,390,760,1300]:
                p.set_viewport_size({"width":w,"height":900})
                assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
                assert p.locator("dialog[open]").evaluate("el=>el.scrollWidth<=el.clientWidth+1")
            p.keyboard.press("Escape")
        p.click('nav [data-act="home"]')
        p.click('[data-act="lang"]')
        p.click('.tool[data-key="edit_ligand"]')
        p.wait_for_selector('[data-registry]:has-text("本机已定义")')
        assert "网页不可执行" in p.inner_text("[data-registry]")
        p.keyboard.press("Escape")
        for key in ["edit_ligand","evaluate_candidate"]:
            p.goto(URL+"#tools/ligopt/"+key)
            p.wait_for_selector('[data-registry]:has-text("本机已定义")')
            assert key in p.inner_text("dialog[open]")
            if key=="edit_ligand":
                p.keyboard.press("Escape")
        if not live:
            p.unroute(REGISTRY)
            p.route(REGISTRY,lambda r:r.abort())
            p.click('[data-refresh]')
            p.wait_for_selector('[data-registry]:has-text("暂时无法获取")')
            assert p.inner_text('[data-checked]')==""
        assert all(r.method=="GET" and not r.post_data for r in requests)
        assert not errors,errors
        print("OK",live,"registry GETs",sum(r.url==REGISTRY for r in requests))
        b.close()


if __name__=="__main__":
    check("--live" in sys.argv)
