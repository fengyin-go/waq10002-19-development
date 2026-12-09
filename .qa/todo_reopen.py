#!/usr/bin/env python3
"""待办 → 返回列表 → 重开原单：复验结论与完工凭据仍可分别核对（状态持久）。"""
import json
import os
from playwright.sync_api import sync_playwright
from acceptance import build_archive, make_context, open_corrosion_original, BASE

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("QA_CHROMIUM", "/usr/bin/chromium"),
                                args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx, page = make_context(browser, build_archive("none"))
    try:
        open_corrosion_original(page)
        # 首次确认：无完工 → 被拦，落待办
        page.click("[data-testid='recheck-confirm']")
        page.wait_for_selector("[data-testid='recheck-todo']", timeout=5000)
        first_todo = page.inner_text("[data-testid='recheck-todo']")
        assert "还没有完工记录" in first_todo, first_todo
        # 两项分别核对：复验记录本身合格；完工凭据缺失
        recheck_item = page.get_attribute("[data-testid='recheck-check-recheck']", "data-state")
        completion_item = page.get_attribute("[data-testid='recheck-check-completion']", "data-state")
        print("首次：recheck state =", recheck_item, "| completion state =", completion_item)
        assert recheck_item == "ok", recheck_item
        assert completion_item == "missing", completion_item
        assert "09:40" in page.inner_text("[data-testid='recheck-check-recheck']") and "合格" in page.inner_text("[data-testid='recheck-check-recheck']")

        # 返回列表
        page.click("[data-testid='recheck-close']")
        page.wait_for_selector("[data-testid='recheck-open-51']", timeout=5000)
        badge = page.inner_text("[data-testid='recheck-open-51']")
        assert "复验待核对" in badge, badge
        # 从列表重开同一原单
        page.click("[data-testid='recheck-open-51']")
        page.wait_for_selector("[data-testid='recheck-modal']", timeout=5000)
        page.wait_for_selector("[data-testid='recheck-todo']", timeout=5000)
        reopened_todo = page.inner_text("[data-testid='recheck-todo']")
        assert "还没有完工记录" in reopened_todo, reopened_todo
        recheck_item2 = page.get_attribute("[data-testid='recheck-check-recheck']", "data-state")
        completion_item2 = page.get_attribute("[data-testid='recheck-check-completion']", "data-state")
        print("重开：recheck state =", recheck_item2, "| completion state =", completion_item2)
        assert recheck_item2 == "ok" and completion_item2 == "missing"
        # 待办已持久化到存储
        todo_store = page.evaluate("() => { const s = localStorage.getItem('pipeline-patrol:shard:corrosionRecheckTodos'); return s ? JSON.parse(s).map(t=>t.originCode) : []; }")
        print("todo shard:", todo_store)
        assert "COR-R051" in todo_store
        print("TODO-REOPEN ALL PASS")
    finally:
        ctx.close()
        browser.close()
