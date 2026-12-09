#!/usr/bin/env python3
"""兼容性补充：异名键播种 + 旧「确认记录」入口也必须走核对弹窗；生产包/内置 Chromium 均可。"""
import json
import os
import sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("QA_BASE", "http://127.0.0.1:4173")
CHROMIUM = os.environ.get("QA_CHROMIUM", "/usr/bin/chromium") or None

# 故意使用与主夹具不同的键名/台账键，模拟参考实现可能的播种形态。
archive = {
    "patrol": [
        {"id": i, "status": "已确认", "pending": False, "abnormal": False,
         "路线名称": f"历史巡检{i}", "覆盖区段": "X", "巡检频次": "日",
         "登记编号": f"P{i}", "负责人": "x", "生效版本": "v", "附注": "无关"}
        for i in range(1, 9801)
    ],
    "corrosion": [
        {"id": 901, "status": "待确认", "pending": True, "abnormal": False,
         "评估位置": "北侧 3 号点", "腐蚀等级": "C2", "检测方法": "测厚",
         "登记编号": "COR-R051", "负责人": "陈", "生效版本": "v1",
         "附注": "维修单号 WX-C041 的北侧腐蚀复验原单。",
         "关联单号": "WX-C041", "方位": "北侧",
         "复测时间": "09:40", "合格结论": "合格", "检测读数": "7.9mm", "检测员": "林"},
    ],
    "repair": [
        {"id": 911, "status": "已确认", "pending": False, "abnormal": False,
         "维修单号": "WX-C041", "维修内容": "北侧维修", "下达时间": "08:05",
         "方位": "北侧"},
        {"id": 912, "status": "已确认", "pending": False, "abnormal": False,
         "维修单号": "WX-C041", "维修内容": "南侧维修", "下达时间": "08:20", "方位": "南侧"},
    ],
    # 自定义台账键 + 异名字段
    "finishReceipts": [
        {"id": 921, "status": "已确认", "pending": False, "abnormal": False,
         "维修单号": "WX-C041", "方位": "北侧", "凭证号": "VARIANT-RCPT-N",
         "完成时间": "09:30", "补报时间": "10:15"},
        {"id": 922, "status": "已确认", "pending": False, "abnormal": False,
         "维修单号": "WX-C041", "方位": "南侧", "凭证号": "VARIANT-RCPT-S",
         "完成时间": "08:50", "补报时间": "09:05"},
    ],
    "recheckLogs": [
        {"id": 931, "评估单号": "COR-R051", "维修单号": "WX-C041", "方位": "北侧",
         "复测时间": "09:40", "检测结论": "合格", "读数": "7.9mm"},
    ],
}

with sync_playwright() as p:
    kwargs = {"args": ["--no-sandbox", "--disable-dev-shm-usage"]}
    if CHROMIUM:
        kwargs["executable_path"] = CHROMIUM
    browser = p.chromium.launch(**kwargs)
    ctx = browser.new_context(viewport={"width": 1440, "height": 960}, locale="zh-CN")
    page = ctx.new_page()
    cdp = ctx.new_cdp_session(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 6})
    seed = "localStorage.setItem('pipeline-patrol:entries', %s);" % json.dumps(
        json.dumps(archive, ensure_ascii=False), ensure_ascii=False)
    ctx.add_init_script(seed)
    failures = []

    def expect(name, cond, detail=""):
        print(("PASS" if cond else "FAIL"), name, detail, flush=True)
        if not cond:
            failures.append(name)

    page.goto(f"{BASE}/corrosion", wait_until="load")
    page.wait_for_selector("[data-testid='row-901']", timeout=15000)
    # 旧入口：通用「确认记录」按钮也必须打开核对弹窗（而不是直接改状态）
    page.click("[data-testid='action-901-确认记录']")
    page.wait_for_selector("[data-testid='recheck-modal']", timeout=10000)
    code = page.get_attribute("[data-testid='recheck-verdict']", "data-code")
    expect("异名键播种判定 PASS_LATE_REPORT", code == "PASS_LATE_REPORT", code)
    text = page.inner_text("[data-testid='recheck-modal']")
    expect("采用异名北侧凭证", "VARIANT-RCPT-N" in text, text[:400])
    expect("未采用南侧异名凭证", "VARIANT-RCPT-S" not in text)
    expect("时间事实可见", "09:30" in text and "09:40" in text and "10:15" in text)
    page.click("[data-testid='recheck-confirm']")
    page.wait_for_selector("[data-testid='recheck-result']", timeout=10000)
    result = page.inner_text("[data-testid='recheck-result']")
    expect("办成结果落异名回执", "VARIANT-RCPT-N" in result and "09:30" in result and "09:40" in result)
    # 巡检条数
    n = page.evaluate("() => JSON.parse(localStorage.getItem('pipeline-patrol:entries')).patrol.length")
    expect("9800 巡检保持", n == 9800, str(n))
    ctx.close()
    browser.close()

if failures:
    print("VARIANT FAILED:", failures)
    sys.exit(1)
print("VARIANT ALL PASS")
