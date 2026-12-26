"""Run against the production preview with the simulator running. No account needed."""
from playwright.sync_api import sync_playwright
import os
url=os.getenv("PREVIEW_URL","http://127.0.0.1:4181")
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROME"))
    for width in [360,1280]:
        ctx=browser.new_context(viewport={"width":width,"height":820})
        p=ctx.new_page()
        p.set_default_timeout(15000)
        errors=[]
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.goto(url)
        p.get_by_text("Scorecard saved offline",exact=False).wait_for()
        p.wait_for_function("navigator.serviceWorker.controller!==null")
        ctx.set_offline(True)
        p.locator(".offline20").wait_for()
        before=p.locator(".score").inner_text()
        seq=p.evaluate("JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('krikbuzz:score:')))).match.lastSeq")
        p.reload(wait_until="domcontentloaded")
        p.locator(".offline20").wait_for()
        assert before==p.locator(".score").inner_text()
        assert p.locator("table").count()>=2
        assert p.get_by_role("button",name="Chat").count()==0
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        cached=p.evaluate("async()=> (await Promise.all((await caches.keys()).map(async key=>(await (await caches.open(key)).keys()).map(r=>r.url)))).flat()")
        assert cached and not any("/api/" in path for path in cached)
        ctx.set_offline(False)
        p.get_by_text("● Live",exact=True).wait_for()
        p.wait_for_function("n=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('krikbuzz:score:')))).match.lastSeq>n",arg=seq)
        assert not errors,errors
        print("PASS",width,"offline reload, scorecard, shell-only cache, online recovery")
        ctx.close()
    browser.close()
