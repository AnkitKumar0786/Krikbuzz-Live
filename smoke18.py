"""Run against npm run preview. No real accounts, database or API key required."""
from playwright.sync_api import sync_playwright
import json, os
from datetime import datetime, timezone
player=dict(playerId="A",name="Rohit Sharma",runs=0,balls=0,fours=0,sixes=0,hasBatted=True)
score=dict(runs=0,wickets=0,legalBalls=0,overs="0.0",runRate=0)
match=dict(matchId="demo",teamA=dict(name="India",id="IND"),teamB=dict(name="Australia",id="AUS"),
    cycle=1,maxOvers=20,currentInnings=1,battingTeam="IND",bowlingTeam="AUS",score=score,
    lastSeq=0,extras=0,completedInnings=[],currentOverDeliveries=0,status="LIVE",battingStats=[player],
    bowlingStats=[dict(playerId="B",name="Starc",legalBalls=0,runsConceded=0,wickets=0)],**{k:score[k] for k in ('runs','wickets','legalBalls')})
ball=dict(type="ball",cycle=1,innings=1,over=1,deliveryInOver=1,seq=1,batsman="Rohit Sharma",bowler="Starc",
    batsmanId="A",bowlerId="B",event="WIDE",totalRuns=1,runs=0,extras=1,isLegal=False,isWicket=False,
    battingTeam="IND",bowlingTeam="AUS",score=dict(score,runs=1))
def handle(r):
    path=r.request.url.split('?')[0].split('/')[-1]
    if path=="predictions":
        assert r.request.headers["authorization"]=="Bearer test"
        assert r.request.post_data_json==dict(innings=1,over=2,cycle=1,bucket="6-10")
    r.fulfill(json={"push":dict(publicKey="AQID"),"subscribe":dict(subscribed=True),"unsubscribe":dict(subscribed=False),"recaps":dict(recaps=[]),"demo":dict(match=match),"balls":dict(balls=[]),"chat":dict(messages=[]),
        "leaderboard":dict(cycle=1,leaderboard=[]),"login":dict(user=dict(id="1",name="Fan"),token="test"),
        "ask":dict(answer="Starc is bowling over 1." if path=="ask" and r.request.post_data_json["question"]=="Who is bowling right now?" else "India have five runs."),"predictions":dict(prediction={})}[path])
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROME"))
    for width in (320,390,1280):
        sockets=[]; errors=[]
        p=browser.new_page(viewport=dict(width=width,height=820))
        p.set_default_timeout(9000)
        p.add_init_script("""
        window.fakeSub = null;
        Object.defineProperty(window,'Notification',{value:{permission:"granted",requestPermission:async()=>"granted"}});
        Object.defineProperty(navigator,"serviceWorker",{value:{
            addEventListener(){}, removeEventListener(){}, register:async()=>{},
            ready:Promise.resolve({pushManager:{
                getSubscription:async()=>window.fakeSub,
                subscribe:async()=>window.fakeSub={toJSON(){return {endpoint:"mock"}},unsubscribe:async()=>{window.fakeSub=null;return true}}
            }})
        }});
        """)
        p.on('pageerror',lambda e: errors.append(str(e)))
        p.route("**/api/**",handle)
        p.route_web_socket("**/ws?*",lambda ws:sockets.append(ws))
        p.goto("http://127.0.0.1:4181")
        p.get_by_text("● Live").wait_for()
        def click(name):p.get_by_role("button",name=name,exact=True).last.click()
        def send(e):sockets[-1].send(json.dumps(e))
        send(ball)
        p.get_by_text("1/0",exact=True).first.wait_for()
        assert "Runs in over 2" in p.inner_text("body")
        def mock_wicket():
            p.evaluate("""window.dispatchEvent(new CustomEvent("krikbuzz-wicket", {detail:{
                seq:999,battingTeam:"IND",score:{runs:9,wickets:1},batsman:"Rohit",bowler:"Starc"}}))""")
            p.evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
            assert not p.locator(".wicket-banner").count()
        mock_wicket()
        click("Sign in")
        p.get_by_label("Email").fill("fan@example.com")
        p.get_by_label("Password").fill("test1234")
        click("Sign in")
        click("6-10")
        p.get_by_text("Prediction saved",exact=False).wait_for()
        send(dict(type="commentary",cycle=1,seq=1,commentary="Wide from Starc."))
        p.get_by_text("Wide from Starc.").wait_for()
        click("Recaps")
        p.get_by_text("The first recap",exact=False).wait_for()
        send(dict(type="recap",cycle=1,innings=1,team="IND",source="LOCAL",asOfSeq=1,
            summary="India finished on 1/0.",highlights=["First highlight","Second highlight","Third highlight"]))
        p.get_by_text("Third highlight").wait_for()
        assert p.locator(".reports li").count()==3
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        click("Feed")
        sockets[-1].close()
        p.wait_for_timeout(1400)
        assert len(sockets)==2 and sockets[-1].url.endswith("since=1")
        send(ball)
        send(dict(ball,seq=2,deliveryInOver=2,event="FOUR",isLegal=True,runs=4,totalRuns=4,extras=0,
                  score=dict(score,runs=5,legalBalls=1,overs="0.1",runRate=30)))
        p.get_by_text("5/0",exact=True).first.wait_for()
        assert p.locator(".delivery").count()==2
        click("Scorecard")
        assert "Rohit Sharma" in p.inner_text("table >> nth=0")
        click("Chat")
        send(dict(type="chat",cycle=1,id="1",name="Fan",text="Great shot",createdAt="2026-01-01"))
        p.get_by_text("Great shot",exact=False).wait_for()
        click("Ask AI")
        click("Who is bowling right now?")
        p.get_by_text("Starc is bowling over 1.").wait_for()
        p.get_by_label("Question").fill("Score?")
        click("Ask")
        p.get_by_text("India have five runs.").wait_for()
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        mock_wicket()
        click("Get browser alerts")
        p.get_by_text("Wicket alerts enabled on this device.").wait_for()
        wicket=dict(ball,seq=3,deliveryInOver=3,event="WICKET",isWicket=True,isLegal=True,runs=0,totalRuns=0,extras=0,
                    score=dict(score,runs=5,wickets=1,legalBalls=2,overs="0.2",runRate=15),
                    createdAt=datetime.now(timezone.utc).isoformat(timespec="milliseconds"))
        send(wicket)
        p.get_by_text("Wicket! IND 5/1").wait_for()
        assert p.locator(".wicket-banner").bounding_box()["width"]<=width
        click("Dismiss wicket")
        send(wicket)
        send(dict(wicket,seq=4,createdAt="2001-01-01T00:00:00Z",score=dict(score,runs=5,wickets=2,legalBalls=3,overs="0.3",runRate=10)))
        p.get_by_text("5/2",exact=True).first.wait_for()
        assert not p.locator(".wicket-banner").count()
        click("Turn off wicket alerts")
        p.get_by_text("Wicket alerts turned off.").wait_for()
        mock_wicket()
        click("Get browser alerts")
        p.get_by_text("Wicket alerts enabled on this device.").wait_for()
        click("Sign out")
        p.get_by_text("Sign in and choose Get browser alerts",exact=False).wait_for()
        mock_wicket()
        assert p.evaluate("window.fakeSub===null")
        assert not errors, errors
        p.close()
        print("PASS",width)
    browser.close()
