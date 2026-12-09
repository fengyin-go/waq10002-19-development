#!/usr/bin/env python3
"""端到端验收：维修完工补报 → 腐蚀复验续办。

模拟题面验收协议：
- Chromium + CDP CPU 降速 6 倍；
- 每个上下文是一份相同的独立试验档，预置 9800 条无关历史巡检；
- 三份独立档各实办一次 COR-R051，测量「按下确认按钮 → 随后第一项计时回调开始」，
  取三次中位数，要求 <= 70ms；
- 覆盖迟报可办 / 无完工 / 复验早于完工 / 南侧顶替 / 待办补报后续办 / 重复确认幂等 / 重开可查。
"""
import json
import os
import statistics
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = os.environ.get("QA_BASE", "http://127.0.0.1:5173")
CHROMIUM = os.environ.get("QA_CHROMIUM", "/usr/bin/chromium") or None
PATROL_COUNT = 9800
MEDIAN_LIMIT_MS = 70.0

RESULTS = []


def log(msg):
    print(f"[qa] {msg}", flush=True)


def check(name, cond, detail=""):
    RESULTS.append((name, bool(cond), detail))
    mark = "PASS" if cond else "FAIL"
    print(f"[qa] {mark} {name}" + (f" :: {detail}" if detail else ""), flush=True)
    if not cond:
        raise AssertionError(f"{name} {detail}")


def patrol_rows(n=PATROL_COUNT):
    rows = []
    for i in range(1, n + 1):
        rows.append({
            "id": i,
            "status": "已确认" if i % 3 else "待确认",
            "pending": i % 3 == 0,
            "abnormal": False,
            "路线名称": f"历史巡检路线{i:05d}号",
            "覆盖区段": f"北坡至东谷区段-{i % 23}",
            "巡检频次": "每日巡检",
            "登记编号": f"PATR-H{i:05d}",
            "负责人": f"历史巡检员{i % 60:02d}",
            "生效版本": "v1.0-历史",
            "附注": f"无关历史巡检记录第{i}条，仅用于大规模数据性能与条数保持核对。",
        })
    return rows


def build_archive(mode="late"):
    """mode: late(主场景) / none(无完工) / early(复验早于完工) / south(仅南侧凭据)"""
    corr = {
        "id": 51, "status": "待确认", "pending": True, "abnormal": False,
        "评估位置": "北岭管段北侧 WX-C041 补口处",
        "腐蚀等级": "中度（C3）", "检测方法": "超声波测厚与腐蚀评估",
        "登记编号": "COR-R051", "负责人": "腐蚀评估员 陈岚", "生效版本": "v2.1",
        "附注": "对应北侧维修 WX-C041；从本原单发起复验确认。",
        "关联维修编号": "WX-C041", "位置方位": "北侧",
        "复验时间": "2026-12-09 09:40", "复验结论": "合格",
        "复测读数": "剩余壁厚 7.8mm（公称 8.0mm）", "复验员": "复验员 林澈",
    }
    north_repair = {
        "id": 41, "status": "已确认", "pending": False, "abnormal": False,
        "维修编号": "WX-C041", "维修内容": "北岭管段北侧腐蚀管段更换补口",
        "下达时刻": "2026-12-09 08:05", "登记编号": "WX-C041-N",
        "负责人": "维修员 周建国", "生效版本": "v1.2",
        "附注": "北侧作业点；维修登记已下达。", "位置方位": "北侧",
    }
    south_repair = {
        "id": 42, "status": "已确认", "pending": False, "abnormal": False,
        "维修编号": "WX-C041", "维修内容": "南坡同编号管段防腐补口",
        "下达时刻": "2026-12-09 08:20", "登记编号": "WX-C041-S",
        "负责人": "维修员 吴启航", "生效版本": "v1.2",
        "附注": "南侧同编号记录。", "位置方位": "南侧",
    }

    completions = []
    rechecks = [{
        "id": 71, "status": "已确认", "pending": False, "abnormal": False,
        "复验编号": "RC-COR-R051-01", "评估编号": "COR-R051", "维修编号": "WX-C041",
        "位置方位": "北侧", "复验时间": "2026-12-09 09:40",
        "复测读数": "剩余壁厚 7.8mm", "复验结论": "合格", "复验员": "复验员 林澈",
        "附注": "09:40 复测合格。",
    }]

    if mode == "late":
        north_repair.update({
            "完工回执编号": "QA-RCPT-NORTH-001",
            "实际完工时间": "2026-12-09 09:30",
            "完工补报时间": "2026-12-09 10:15",
        })
        south_repair.update({
            "完工回执编号": "QA-RCPT-SOUTH-002",
            "实际完工时间": "2026-12-09 08:50",
            "完工补报时间": "2026-12-09 09:05",
        })
        completions = [
            {"id": 81, "status": "已确认", "pending": False, "abnormal": False,
             "补报编号": "WB-QA-N", "维修编号": "WX-C041", "位置方位": "北侧",
             "完工回执编号": "QA-RCPT-NORTH-001", "实际完工时间": "2026-12-09 09:30",
             "补报时间": "2026-12-09 10:15", "补报人": "周建国", "附注": "现场09:30完工，10:15补报。"},
            {"id": 82, "status": "已确认", "pending": False, "abnormal": False,
             "补报编号": "WB-QA-S", "维修编号": "WX-C041", "位置方位": "南侧",
             "完工回执编号": "QA-RCPT-SOUTH-002", "实际完工时间": "2026-12-09 08:50",
             "补报时间": "2026-12-09 09:05", "补报人": "吴启航", "附注": "南侧凭据。"},
        ]
    elif mode == "none":
        pass  # 维修只有下达，全档没有任何完工凭据
    elif mode == "early":
        north_repair.update({
            "完工回执编号": "QA-RCPT-EARLY",
            "实际完工时间": "2026-12-09 09:30",
            "完工补报时间": "2026-12-09 09:35",
        })
        corr["复验时间"] = "2026-12-09 09:20"
        rechecks[0]["复验时间"] = "2026-12-09 09:20"
        completions = [{
            "id": 81, "status": "已确认", "pending": False, "abnormal": False,
            "维修编号": "WX-C041", "位置方位": "北侧", "完工回执编号": "QA-RCPT-EARLY",
            "实际完工时间": "2026-12-09 09:30", "补报时间": "2026-12-09 09:35",
        }]
    elif mode == "south":
        # 北侧维修已下达但无完工；唯一凭据是南侧同编号回执
        completions = [{
            "id": 82, "status": "已确认", "pending": False, "abnormal": False,
            "维修编号": "WX-C041", "位置方位": "南侧", "完工回执编号": "QA-RCPT-SOUTH-ONLY",
            "实际完工时间": "2026-12-09 08:50", "补报时间": "2026-12-09 09:05",
        }]

    return {
        "patrol": patrol_rows(),
        "corrosion": [corr],
        "repair": [north_repair, south_repair],
        "repairCompletion": completions,
        "corrosionRecheck": rechecks,
    }


PROBE_JS = """
(() => {
  window.__qa = { pressAt: null, firstTimerAt: null, scheduledAfterPress: 0 };
  const isConfirm = (el) => !!(el && el.closest && el.closest('[data-testid="recheck-confirm"]'));
  document.addEventListener('click', (e) => {
    if (isConfirm(e.target)) {
      window.__qa.pressAt = performance.now();
      window.__qa.firstTimerAt = null;
    }
  }, true);
  const wrap = (orig, name) => function (fn, delay, ...args) {
    const scheduledAfter = window.__qa.pressAt != null;
    const wrapped = function (...a) {
      if (window.__qa.pressAt != null && window.__qa.firstTimerAt == null && scheduledAfter) {
        window.__qa.firstTimerAt = performance.now();
        window.__qa.timerName = name;
      }
      if (typeof fn === 'function') return fn.apply(this, a);
      return orig.call(this, fn, delay, ...args);
    };
    return orig.call(this, wrapped, delay, ...args);
  };
  window.setTimeout = wrap(window.setTimeout.bind(window), 'setTimeout');
  window.setInterval = wrap(window.setInterval.bind(window), 'setInterval');
})();
"""


def make_context(browser, archive, throttle=True):
    ctx = browser.new_context(viewport={"width": 1440, "height": 960}, locale="zh-CN")
    page = ctx.new_page()
    cdp = ctx.new_cdp_session(page)
    if throttle:
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 6})
    seed_js = "localStorage.setItem('pipeline-patrol:entries', %s);" % json.dumps(
        json.dumps(archive, ensure_ascii=False), ensure_ascii=False
    )
    ctx.add_init_script(PROBE_JS + "\n" + seed_js)
    return ctx, page


def open_corrosion_original(page, testid_id=51):
    page.goto(f"{BASE}/corrosion", wait_until="load")
    page.wait_for_selector(f"[data-testid='row-{testid_id}']", timeout=15000)
    page.wait_for_selector("text=COR-R051", timeout=15000)
    page.click(f"[data-testid='action-{testid_id}-复验确认']")
    page.wait_for_selector("[data-testid='recheck-modal']", timeout=10000)
    page.wait_for_selector("[data-testid='recheck-verdict']", timeout=10000)


def read_qa(page):
    return page.evaluate("() => window.__qa")


def count_patrol_storage(page):
    return page.evaluate(
        "() => { try { return JSON.parse(localStorage.getItem('pipeline-patrol:entries')).patrol.length; } catch (e) { return -1; } }"
    )


def run_main_archive(browser, index):
    archive = build_archive("late")
    ctx, page = make_context(browser, archive)
    try:
        open_corrosion_original(page)
        # 对话框事实核对
        modal_text = page.inner_text("[data-testid='recheck-modal']")
        for needle in ["09:30", "09:40", "10:15", "QA-RCPT-NORTH-001", "合格", "北侧", "迟报"]:
            check(f"档{index} 对话框含 {needle}", needle in modal_text, modal_text[:200])
        verdict_code = page.get_attribute("[data-testid='recheck-verdict']", "data-code")
        check(f"档{index} 判定为迟报通过", verdict_code == "PASS_LATE_REPORT", verdict_code)

        # 计时测量：按下确认 → 随后第一项计时回调开始
        page.wait_for_timeout(120)  # 让探针状态稳定
        t_py0 = time.perf_counter()
        page.click("[data-testid='recheck-confirm']")
        page.wait_for_function(
            "() => window.__qa && window.__qa.firstTimerAt != null", timeout=5000
        )
        page.wait_for_selector("[data-testid='recheck-result']", timeout=10000)
        t_py1 = time.perf_counter()
        qa = read_qa(page)
        latency = qa["firstTimerAt"] - qa["pressAt"]
        log(f"档{index} 计时回调 {qa.get('timerName')} 延迟={latency:.2f}ms；Python点击到结果面板={ (t_py1-t_py0)*1000:.1f}ms")

        result_text = page.inner_text("[data-testid='recheck-result']")
        for needle in ["QA-RCPT-NORTH-001", "09:30", "09:40", "COR-R051"]:
            check(f"档{index} 办成结果含 {needle}", needle in result_text)
        result_no = page.inner_text("[data-testid='recheck-result-no']")
        check(f"档{index} 结果单号生成", result_no.startswith("FY-COR-R051-"), result_no)

        # 重复确认：幂等，不新增结果
        page.click("[data-testid='recheck-confirm']")
        page.wait_for_timeout(300)
        counts = page.evaluate(
            """() => {
              const raw = JSON.parse(localStorage.getItem('pipeline-patrol:entries'));
              const shard = localStorage.getItem('pipeline-patrol:shard:corrosionRecheckResults');
              let results = raw.corrosionRecheckResults || [];
              if (shard) results = JSON.parse(shard);
              return { results: results.length, corStatus: (raw.corrosion||[]).find(r=>r['登记编号']==='COR-R051')?.status };
            }"""
        )
        check(f"档{index} 重复确认后仍只有1笔结果", counts["results"] == 1, json.dumps(counts, ensure_ascii=False))
        msg = page.inner_text("[data-testid='recheck-message']")
        check(f"档{index} 重复确认提示沿用凭据", "未新增成功结果" in msg, msg)

        # 关闭 → 列表角标重开（SPA）
        page.click("[data-testid='recheck-close']")
        page.wait_for_selector("[data-testid='recheck-open-51']", timeout=5000)
        badge = page.inner_text("[data-testid='recheck-open-51']")
        check(f"档{index} 列表角标显示已办成", "复验已办成" in badge, badge)
        page.click("[data-testid='recheck-open-51']")
        page.wait_for_selector("[data-testid='recheck-result']", timeout=5000)
        reopened = page.inner_text("[data-testid='recheck-result']")
        check(f"档{index} SPA重开仍可查凭据", "QA-RCPT-NORTH-001" in reopened and "09:30" in reopened and "09:40" in reopened)
        page.click("[data-testid='recheck-close']")

        # 整页刷新（独立试验档重开）后仍可查
        page.reload(wait_until="load")
        page.wait_for_selector("[data-testid='row-51']", timeout=15000)
        page.click("[data-testid='recheck-open-51']")
        page.wait_for_selector("[data-testid='recheck-result']", timeout=10000)
        reloaded = page.inner_text("[data-testid='recheck-result']")
        check(f"档{index} 刷新重开仍可查实际完工依据",
              "QA-RCPT-NORTH-001" in reloaded and "09:30" in reloaded and "09:40" in reloaded)

        # 历史巡检条数保持 9800（主键 + 巡检页脚）
        n_storage = count_patrol_storage(page)
        check(f"档{index} 主键巡检条数=9800", n_storage == PATROL_COUNT, f"got {n_storage}")
        page.goto(f"{BASE}/patrol", wait_until="load")
        page.wait_for_selector("text=共 9800 条巡检路线记录", timeout=60000)
        foot = page.inner_text(".page-foot")
        check(f"档{index} 巡检页脚总数=9800", "共 9800 条" in foot, foot.replace("\n", " "))
        return latency
    finally:
        ctx.close()


def run_negative(browser, mode, expect_code, expect_phrase):
    archive = build_archive(mode)
    ctx, page = make_context(browser, archive)
    try:
        open_corrosion_original(page)
        code = page.get_attribute("[data-testid='recheck-verdict']", "data-code")
        check(f"[{mode}] 判定码 {expect_code}", code == expect_code, code)
        banner = page.inner_text("[data-testid='recheck-verdict']")
        check(f"[{mode}] 文案含「{expect_phrase}」", expect_phrase in banner, banner[:300])
        page.click("[data-testid='recheck-confirm']")
        page.wait_for_timeout(300)
        msg = page.inner_text("[data-testid='recheck-message']")
        check(f"[{mode}] 确认被阻止", "不能" in msg or "没有" in msg or "早于" in msg, msg[:200])
        has_result = page.query_selector("[data-testid='recheck-result']")
        check(f"[{mode}] 未产生成功结果", has_result is None)
        results = page.evaluate(
            "() => { const s = localStorage.getItem('pipeline-patrol:shard:corrosionRecheckResults');"
            " return s ? JSON.parse(s).length : 0; }"
        )
        check(f"[{mode}] 结果台账为空", results == 0, f"results={results}")
        return page
    finally:
        ctx.close()


def run_ui_continuation(browser):
    """首次无完工被拦 → 维修员在 UI 补报 → 同一原单再确认成功。"""
    archive = build_archive("none")
    ctx, page = make_context(browser, archive)
    try:
        open_corrosion_original(page)
        code = page.get_attribute("[data-testid='recheck-verdict']", "data-code")
        check("[续办] 初始 NO_COMPLETION", code == "NO_COMPLETION", code)
        page.click("[data-testid='recheck-confirm']")
        page.wait_for_selector("[data-testid='recheck-todo']", timeout=5000)
        check("[续办] 生成待办原因", page.query_selector_all("[data-testid='recheck-todo-reason']") != [])
        page.click("[data-testid='recheck-close']")

        # 维修登记页：对 WX-C041（id 41）发起完工补报
        page.goto(f"{BASE}/repair", wait_until="load")
        page.wait_for_selector("[data-testid='row-41']", timeout=15000)
        page.click("[data-testid='action-41-完工补报']")
        page.wait_for_selector("[data-testid='completion-modal']", timeout=5000)
        check("[续办] 补报表单预填维修编号", page.input_value("[data-testid='completion-code']") == "WX-C041")
        page.fill("[data-testid='completion-side']", "北侧")
        page.fill("[data-testid='completion-receipt']", "UI-RCPT-REOPEN-007")
        page.fill("[data-testid='completion-time']", "2026-12-09 09:30")
        page.fill("[data-testid='completion-report-time']", "2026-12-09 10:15")
        page.fill("[data-testid='completion-reporter']", "周建国")
        page.click("[data-testid='submit-completion']")
        page.wait_for_selector("[data-testid='completion-modal']", state="detached", timeout=10000)

        # 回到腐蚀原单（整页导航，验证分片持久化）
        page.goto(f"{BASE}/corrosion", wait_until="load")
        page.wait_for_selector("[data-testid='row-51']", timeout=15000)
        page.click("[data-testid='action-51-复验确认']")
        page.wait_for_selector("[data-testid='recheck-verdict']", timeout=10000)
        code2 = page.get_attribute("[data-testid='recheck-verdict']", "data-code")
        check("[续办] 补报后判定 PASS_LATE_REPORT", code2 == "PASS_LATE_REPORT", code2)
        page.click("[data-testid='recheck-confirm']")
        page.wait_for_selector("[data-testid='recheck-result']", timeout=10000)
        result = page.inner_text("[data-testid='recheck-result']")
        check("[续办] 采用 UI 补报回执", "UI-RCPT-REOPEN-007" in result and "09:30" in result and "09:40" in result)
    finally:
        ctx.close()


def main():
    with sync_playwright() as p:
        launch_kwargs = {"args": ["--no-sandbox", "--disable-dev-shm-usage"]}
        if CHROMIUM:
            launch_kwargs["executable_path"] = CHROMIUM
        browser = p.chromium.launch(**launch_kwargs)
        latencies = []
        for i in range(1, 4):
            lat = run_main_archive(browser, i)
            latencies.append(lat)
        median = statistics.median(latencies)
        log(f"三次读数: {[round(x, 2) for x in latencies]} ms，中位数 {median:.2f} ms（限 {MEDIAN_LIMIT_MS}）")
        check("三次居中延迟 <= 70ms", median <= MEDIAN_LIMIT_MS, f"median={median:.2f}")

        run_negative(browser, "none", "NO_COMPLETION", "还没有完工记录")
        run_negative(browser, "early", "RECHECK_BEFORE_COMPLETION", "早于实际完工")
        run_negative(browser, "south", "SIDE_MISMATCH", "南侧")
        run_ui_continuation(browser)
        browser.close()

    failed = [r for r in RESULTS if not r[1]]
    print(f"\n[qa] 共 {len(RESULTS)} 项检查，失败 {len(failed)} 项")
    if failed:
        for name, _, detail in failed:
            print(f"  FAIL {name} :: {detail}")
        sys.exit(1)
    print("[qa] 全部验收通过")


if __name__ == "__main__":
    main()
