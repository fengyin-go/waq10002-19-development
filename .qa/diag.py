#!/usr/bin/env python3
"""单次诊断：分解 按下→处理器结束→首个计时回调开始 的耗时。"""
import json
from playwright.sync_api import sync_playwright
from acceptance import build_archive, open_corrosion_original

DETAIL_INIT = """
(() => {
  window.__qa = { pressAt: null, firstTimerAt: null, timers: [] };
  const isConfirm = (el) => !!(el && el.closest && el.closest('[data-testid="recheck-confirm"]'));
  document.addEventListener('click', (e) => {
    if (isConfirm(e.target)) { window.__qa.pressAt = performance.now(); window.__qa.firstTimerAt = null; }
  }, true);
  const nativeST = window.setTimeout.bind(window);
  window.setTimeout = function (fn, delay, ...args) {
    const rec = { kind: 'st', delay: delay == null ? 0 : delay, sched: performance.now(), start: null,
      stack: (new Error()).stack.split('\\n').slice(2, 5).join(' <- ') };
    const wrapped = function (...a) {
      rec.start = performance.now();
      window.__qa.timers.push(rec);
      if (window.__qa.pressAt != null && window.__qa.firstTimerAt == null && rec.sched >= window.__qa.pressAt - 1) {
        window.__qa.firstTimerAt = rec.start;
      }
      if (typeof fn === 'function') return fn.apply(this, a);
      return nativeST(fn, delay, ...args);
    };
    return nativeST(wrapped, delay, ...args);
  };
  const nativeSI = window.setInterval.bind(window);
  window.setInterval = function (fn, delay, ...args) {
    const rec = { kind: 'si', delay: delay == null ? 0 : delay, sched: performance.now(), start: null };
    const wrapped = function (...a) { rec.start = performance.now(); window.__qa.timers.push(rec); if (typeof fn === 'function') return fn.apply(this, a); };
    return nativeSI(wrapped, delay, ...args);
  };
})();
"""

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox", "--disable-dev-shm-usage"])
    archive = build_archive("late")
    ctx = browser.new_context(viewport={"width": 1440, "height": 960}, locale="zh-CN")
    page = ctx.new_page()
    cdp = ctx.new_cdp_session(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 6})
    seed_js = "localStorage.setItem('pipeline-patrol:entries', %s);" % json.dumps(
        json.dumps(archive, ensure_ascii=False), ensure_ascii=False)
    ctx.add_init_script(DETAIL_INIT + "\n" + seed_js)

    open_corrosion_original(page)
    page.evaluate("""() => {
      const btn = document.querySelector('[data-testid="recheck-confirm"]');
      btn.addEventListener('click', () => { window.__qa.handlerEnd = performance.now(); }, false);
    }""")
    page.wait_for_timeout(200)
    page.click("[data-testid='recheck-confirm']")
    page.wait_for_selector("[data-testid='recheck-result']", timeout=10000)
    page.wait_for_timeout(600)
    data = page.evaluate("""() => ({
      pressAt: window.__qa.pressAt,
      handlerEnd: window.__qa.handlerEnd,
      firstTimerAt: window.__qa.firstTimerAt,
      timers: (window.__qa.timers||[]).slice(-12).map(t => ({
        kind:t.kind, delay:t.delay,
        schedRelPress: t.sched - window.__qa.pressAt,
        startRelPress: t.start!=null ? t.start - window.__qa.pressAt : null,
        gap: t.start!=null ? t.start - t.sched : null,
        stack: t.stack||'' })),
    })""")
    print(json.dumps(data, ensure_ascii=False, indent=2))
    if data.get("handlerEnd") and data.get("pressAt"):
        print(f"== 同步点击处理(含Vue handler+service+落盘): {data['handlerEnd'] - data['pressAt']:.2f} ms")
    if data.get("firstTimerAt") and data.get("handlerEnd"):
        print(f"== handlerEnd -> 首个计时回调开始: {data['firstTimerAt'] - data['handlerEnd']:.2f} ms")
    ctx.close()
    browser.close()
