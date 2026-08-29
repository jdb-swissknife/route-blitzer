#!/usr/bin/env python3
import base64
import json
import time
import urllib.parse
from pathlib import Path

import requests
import websocket

CDP = "http://127.0.0.1:9225"
TARGET = "http://127.0.0.1:3016/field-sales-preview/"
REPORT = Path("/tmp/s50-browser-qa.json")

source = {
    "source_state": "verified", "source_reason": "Complete authenticated synthetic source normalized.", "completeness": "complete",
    "data_as_of": "2026-08-17T22:00:00Z", "generated_at": "2026-08-17T23:59:00Z", "requested_from": "2026-08-10T00:00:00Z", "requested_to": "2026-08-17T23:59:59Z",
    "duplicate_count": 0, "correction_count": 7, "stale_correction_count": 0,
    "connector": {"state": "verified", "detail": "complete read-only snapshot validated", "last_successful_read": "2026-08-17T23:59:01Z", "data_as_of": "2026-08-17T22:00:00Z", "source_version": {"id": "s50-synthetic", "label": "S50 disposable Route Blitzer", "version": "synthetic-route-blitzer.s50.v1", "base_url": "http://127.0.0.1:18099"}},
    "manager_summary": {},
}

def brief(family, title, summary, state="ready", options=True):
    return {
        "brief_id": f"brief:{family}:s50", "family": family, "title": title, "summary": summary,
        "what_changed": summary, "why_system_believes_it": "Deterministic verified synthetic Route Blitzer observations and stable S50 rules support this state.",
        "likely_outcome_if_unchanged": "The observed operational condition is likely to persist if comparable conditions continue.",
        "assumptions": ["Comparable source definitions remain stable."], "conflicts": [], "missing_data": [] if state == "ready" else ["Historical mature comparable cohorts"],
        "confidence": {"level": "moderate" if state == "ready" else "insufficient", "reason": "Source state and deterministic evidence policy are shown explicitly."},
        "status": "ready_for_owner_review" if state == "ready" else "deferred", "owner_approval_required": options,
        "no_automatic_execution": True, "proposed_next_action": "Owner reviews the source-linked evidence." if options else "",
        "links": [{"label": "Open Route Blitzer source", "url": "http://127.0.0.1:18099/manager", "source_record_id": f"report:{family}"}],
        "signals": [{"state": state, "formula_rule_id": f"{family}.s50.v1"}],
        "options": [{"option_id": f"option:{family}:bounded", "label": "Review a bounded intervention", "description": "Review one reversible option without automatic execution.", "executes_automatically": False}] if options else [],
    }

decisions = {
    "state": "ready", "source_reason": "Complete authenticated synthetic source normalized.",
    "context": {"observation_window": {"from": "2026-08-10T00:00:00Z", "to": "2026-08-17T23:59:59Z"}, "comparison_window": {"from": "2026-08-02T00:00:01Z", "to": "2026-08-10T00:00:00Z"}, "selected_source_version": source["connector"]["source_version"], "connector": {"state": "verified"}},
    "briefs": [
        brief("funnel_leakage", "Funnel pressure", "Appointment outcome to closed-won is the largest verified drop-off."),
        brief("campaign_pace_capacity", "Campaign pace and capacity", "Required remaining pace is compared with verified selected daily capacity."),
        brief("callback_handoff_risk", "Setter-to-closer handoff risk", "Three verified assignment or preparation exceptions require review."),
        brief("source_assignment_quality", "Source and assignment quality", "Snapshot is complete with accepted correction replay and no rejected facts.", options=False),
        brief("revenue_growth_opportunity", "Revenue growth evidence incomplete", "Growth probability remains unavailable because cohort maturity gates are absent.", state="insufficient_data", options=False),
    ],
}

mode = {"decision_status": 200}
errors = []
events = []
next_id = 0
responses = {}

target = requests.put(f"{CDP}/json/new?{urllib.parse.quote(TARGET, safe=':/?=&')}").json()
ws = websocket.create_connection(target["webSocketDebuggerUrl"], timeout=5)

def fulfill(params):
    url = params["request"]["url"]
    request_id = params["requestId"]
    if url.endswith("/api/sales/route-blitzer/read-model"):
        status, payload = 200, source
    elif url.endswith("/api/sales/chief-of-staff/decision-briefs"):
        status = mode["decision_status"]
        payload = decisions if status == 200 else {"error": "owner decision briefs require owner, admin, or manager access"}
    else:
        send("Fetch.continueRequest", {"requestId": request_id})
        return
    send("Fetch.fulfillRequest", {"requestId": request_id, "responseCode": status, "responseHeaders": [{"name": "Content-Type", "value": "application/json"}], "body": base64.b64encode(json.dumps(payload).encode()).decode()})

def handle(message):
    method = message.get("method", "")
    if method == "Fetch.requestPaused": fulfill(message["params"])
    elif method == "Runtime.exceptionThrown":
        errors.append(message)
    elif method == "Log.entryAdded" and message.get("params", {}).get("entry", {}).get("level") == "error":
        errors.append(message)
    elif method == "Runtime.consoleAPICalled" and message.get("params", {}).get("type") == "error":
        errors.append(message)
    events.append(method)

def send(method, params=None):
    global next_id
    next_id += 1
    command_id = next_id
    ws.send(json.dumps({"id": command_id, "method": method, "params": params or {}}))
    while True:
        if command_id in responses:
            message = responses.pop(command_id)
            if "error" in message: raise RuntimeError(message["error"])
            return message.get("result", {})
        message = json.loads(ws.recv())
        if message.get("id") == command_id:
            if "error" in message: raise RuntimeError(message["error"])
            return message.get("result", {})
        if "id" in message:
            responses[message["id"]] = message
            continue
        handle(message)

def pump(seconds=1.0):
    end = time.time() + seconds
    ws.settimeout(0.1)
    while time.time() < end:
        try: handle(json.loads(ws.recv()))
        except websocket.WebSocketTimeoutException: pass
    ws.settimeout(5)

def evaluate(expression):
    return send("Runtime.evaluate", {"expression": expression, "returnByValue": True, "awaitPromise": True})["result"].get("value")

def screenshot(path):
    metrics = send("Page.getLayoutMetrics")
    size = metrics["cssContentSize"]
    shot = send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": True, "clip": {"x": 0, "y": 0, "width": size["width"], "height": size["height"], "scale": 1}})
    Path(path).write_bytes(base64.b64decode(shot["data"]))

send("Page.enable")
send("Runtime.enable")
send("Log.enable")
send("Fetch.enable", {"patterns": [{"urlPattern": "*api/sales/*", "requestStage": "Request"}]})
send("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
send("Page.navigate", {"url": TARGET})
pump(2)

opened_cos = evaluate("""(() => { const button=document.querySelector('button[data-nav="chief-of-staff"]'); if (!button) return false; button.click(); return true; })()""")
pump(1)
clicked = evaluate("""(() => { const button=[...document.querySelectorAll('button')].find((node)=>node.textContent.includes('Authenticated normalized source')); if (!button) return false; button.click(); return true; })()""")
pump(2)
ready = evaluate("""(() => ({
  sourceMode: !!document.querySelector('[data-source-mode="authenticated"]'),
  fixtureMarkers: document.querySelectorAll('[data-preview-marker], .fs-preview-ribbon').length,
  briefs: document.querySelectorAll('[data-auth-brief]').length,
  text: document.body.innerText,
  overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  links: [...document.querySelectorAll('a')].filter(a=>a.textContent.includes('Open in Route Blitzer')).map(a=>a.href),
}))()""")
assert opened_cos and clicked and ready["sourceMode"] and ready["fixtureMarkers"] == 0 and ready["briefs"] == 5
assert not ready["overflow"] and "data as of" in ready["text"].lower() and "growth probability remains unavailable" in ready["text"].lower()
assert all(link.startswith("http://127.0.0.1:18099/") for link in ready["links"])
screenshot("/tmp/s50-authenticated-desktop.png")

send("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 1, "mobile": True})
pump(0.5)
mobile_overflow = evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
assert mobile_overflow is False
screenshot("/tmp/s50-authenticated-mobile.png")
ready_errors = list(errors)
assert not ready_errors

mode["decision_status"] = 403
evaluate("[...document.querySelectorAll('button')].find((node)=>node.textContent.includes('Refresh authenticated reads')).click()")
pump(2)
denied = evaluate("""(() => ({briefs:document.querySelectorAll('[data-auth-brief]').length,text:document.body.innerText,status:document.querySelector('[data-auth-status]')?.getAttribute('data-auth-status'),fixtureMarkers:document.querySelectorAll('[data-preview-marker], .fs-preview-ribbon').length,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth}))()""")
assert denied["status"] == "403" and denied["briefs"] == 0 and denied["fixtureMarkers"] == 0 and not denied["overflow"]
assert "No owner brief, option, impact estimate, or representative fixture fallback was rendered" in denied["text"]
screenshot("/tmp/s50-representative-denial-mobile.png")

expected_denial_errors = [entry for entry in errors if entry.get("params", {}).get("entry", {}).get("level") == "error" and "403 (Forbidden)" in entry.get("params", {}).get("entry", {}).get("text", "") and entry.get("params", {}).get("entry", {}).get("url", "").endswith("/api/sales/chief-of-staff/decision-briefs")]
unexpected_errors = [entry for entry in errors if entry not in expected_denial_errors]
assert not unexpected_errors

result = {
    "status": "PASS", "desktop": {"briefs": ready["briefs"], "overflow": ready["overflow"]},
    "mobile": {"overflow": mobile_overflow}, "representative_denial": {"status": denied["status"], "briefs": denied["briefs"], "fixture_markers": denied["fixtureMarkers"]},
    "console_or_page_errors": len(ready_errors) + len(unexpected_errors), "expected_403_network_events": len(expected_denial_errors), "source_links_allowlisted": True,
    "transport": "CDP-intercepted synthetic authenticated GET responses; real handler/client HTTP acceptance is separately exercised by scripts/s50/run-e2e.sh",
    "screenshots": ["/tmp/s50-authenticated-desktop.png", "/tmp/s50-authenticated-mobile.png", "/tmp/s50-representative-denial-mobile.png"],
}
REPORT.write_text(json.dumps(result, indent=2) + "\n")
print(json.dumps(result, sort_keys=True))
ws.close()
