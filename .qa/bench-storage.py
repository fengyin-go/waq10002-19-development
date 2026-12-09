import json
from playwright.sync_api import sync_playwright


def patrol_row(i):
    return {
        "id": i, "status": "已确认" if i % 3 else "待确认", "pending": i % 3 == 0,
        "abnormal": False,
        "路线名称": f"历史巡检路线{i:05d}号", "覆盖区段": f"北坡段-{i % 17}",
        "巡检频次": "每日一次", "登记编号": f"PATR-H{i:05d}",
        "负责人": f"巡检员{i % 40}", "生效版本": "v1.0",
        "附注": f"历史巡检记录无关数据第{i}条，用于性能压测填充",
    }


patrol = [patrol_row(i) for i in range(1, 9801)]
store = {
    "patrol": patrol,
    "corrosion": [{"id": 51, "登记编号": "COR-R051", "status": "待确认"}],
    "repair": [],
}
blob = json.dumps(store, ensure_ascii=False)
print("blob MB:", round(len(blob.encode("utf-8")) / 1e6, 2))

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    ctx = b.new_context()
    page = ctx.new_page()
    cdp = ctx.new_cdp_session(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 6})
    page.goto("file:///workspace/.qa/bench.html")
    page.evaluate("window.__bench", blob)
    res = page.evaluate("window.__bench", blob)
    for r in res:
        print({k: round(v, 2) for k, v in r.items()})
    b.close()
