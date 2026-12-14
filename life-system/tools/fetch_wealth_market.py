# -*- coding: utf-8 -*-
"""理财行情抓取管道（纯标准库，多源降级，无第三方依赖）
数据源（按优先级）：
  红利 ETF K线 → 腾讯 ifzq  →  东财 push2his
  NDX K线     → 腾讯 usfqkline  →  东财 push2his（100.NDX）
  创业板指 K线 → 东财 push2his（0.399006） → 腾讯 ifzq（sz399006）
  10Y美债    → 不再自动抓取（FRED 国内超时，实测不可达）→ 设置页手填
  创业板 PE   → 无免费接口（东财/腾讯字段不可靠）→ 设置页手填（预填 27.10）
输出：js/data/wealth-market.js（window.MARKET_DATA = {...}）
"""
import json
import sys
import urllib.request
from datetime import date
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "js" / "data" / "wealth-market.js"   # 项目内行情文件（index.html 引用的位置）
DIVIDEND_ETF = "512890"
CHINEXT_CODE = "399006"   # 创业板指（深市指数，东财 secid=0.399006）
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}


def http_get(url, timeout=15, decode="utf-8", retries=2):
    last = None
    for i in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode(decode, errors="replace")
        except Exception as e:
            last = e
            if i < retries:
                continue
            raise last
    raise last


def parse_klines(kline_lines, source):
    """统一 K线 → [(date, close, high)]。腾讯=列表嵌套，东财=逗号字符串"""
    out = []
    for line in kline_lines:
        try:
            if source == "tx":
                d, _, c, h = line[0], line[1], line[2], line[3]
            else:  # dongcai
                parts = line.split(",")
                if len(parts) < 5:
                    continue
                d, _, c, h = parts[0], parts[1], parts[2], parts[3]
            out.append((d, float(c), float(h)))
        except (ValueError, IndexError, TypeError):
            continue
    return out


# ---------- 红利 ETF ----------
def fetch_dividend_tx(etf=DIVIDEND_ETF):
    url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh{etf},day,,,400,qfq"
    data = json.loads(http_get(url))
    days = data["data"][f"sh{etf}"].get("qfqday") or data["data"][f"sh{etf}"].get("day")
    rows = parse_klines(days, "tx")
    closes = [c for _, c, _ in rows]
    if len(closes) < 250:
        raise ValueError(f"仅 {len(closes)} 根K线")
    return {"price": closes[-1], "ma250": round(sum(closes[-250:]) / 250, 4), "date": rows[-1][0]}


def fetch_dividend_dongcai(etf=DIVIDEND_ETF):
    """东财 K线：沪市 ETF market=1.5xxxxx（推不出则 market=1 也可）"""
    market = "1"  # 沪市 ETF
    url = f"https://push2his.eastmoney.com/api/qt/stock/kline/get?secid={market}.{etf}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=1&beg=20240101&end=20991231&lmt=400"
    data = json.loads(http_get(url))
    if not data.get("data") or not data["data"].get("klines"):
        raise ValueError("东财无klines")
    rows = parse_klines(data["data"]["klines"], "dc")
    closes = [c for _, c, _ in rows]
    if len(closes) < 250:
        raise ValueError(f"仅 {len(closes)} 根K线")
    return {"price": closes[-1], "ma250": round(sum(closes[-250:]) / 250, 4), "date": rows[-1][0]}


def fetch_dividend():
    for name, fn in [("腾讯", fetch_dividend_tx), ("东财", fetch_dividend_dongcai)]:
        try:
            r = fn()
            print(f"[ok] 红利ETF-{name}: 价格{r['price']} ma250={r['ma250']} ({r['date']})")
            return r
        except Exception as e:
            print(f"[warn] 红利ETF-{name} 失败: {type(e).__name__}: {str(e)[:80]}")
    print("[fail] 红利ETF 全部失败")
    return None


# ---------- NDX ----------
def fetch_nasdaq_tx():
    url = "https://web.ifzq.gtimg.cn/appstock/app/usfqkline/get?param=usNDX,day,,,400,qfq"
    data = json.loads(http_get(url))
    node = data["data"]["usNDX"]
    days = node.get("qfqday") or node.get("day")
    rows = parse_klines(days, "tx")
    closes = [c for _, c, _ in rows]
    if not closes:
        raise ValueError("空")
    last = closes[-1]
    high1y = max(h for _, _, h in rows[-252:]) if len(rows) >= 252 else max(h for _, _, h in rows)
    return {"index": round(last, 2), "high1y": round(high1y, 2),
            "drawdownPct": round((last - high1y) / high1y * 100, 2), "date": rows[-1][0]}


def fetch_nasdaq_dongcai():
    url = "https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=100.NDX&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=1&beg=20240101&end=20991231&lmt=400"
    data = json.loads(http_get(url))
    if not data.get("data") or not data["data"].get("klines"):
        raise ValueError("东财NDX空")
    rows = parse_klines(data["data"]["klines"], "dc")
    closes = [c for _, c, _ in rows]
    if not closes:
        raise ValueError("空")
    last = closes[-1]
    high1y = max(h for _, _, h in rows[-252:]) if len(rows) >= 252 else max(h for _, _, h in rows)
    return {"index": round(last, 2), "high1y": round(high1y, 2),
            "drawdownPct": round((last - high1y) / high1y * 100, 2), "date": rows[-1][0]}


def fetch_nasdaq():
    for name, fn in [("腾讯", fetch_nasdaq_tx), ("东财", fetch_nasdaq_dongcai)]:
        try:
            r = fn()
            print(f"[ok] NDX-{name}: 点位{r['index']} 一年高{r['high1y']} 回撤{r['drawdownPct']}% ({r['date']})")
            return r
        except Exception as e:
            print(f"[warn] NDX-{name} 失败: {type(e).__name__}: {str(e)[:80]}")
    print("[fail] NDX 全部失败")
    return None


# ---------- 创业板指（PE 锚定板块；点位/回撤自动，PE-TTM 手填） ----------
def fetch_chinext_dongcai(code=CHINEXT_CODE):
    """东财 K线：深市指数 secid=0.xxxxxx"""
    url = f"https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=0.{code}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=1&beg=20240101&end=20991231&lmt=400"
    data = json.loads(http_get(url))
    if not data.get("data") or not data["data"].get("klines"):
        raise ValueError("东财创业板指无klines")
    rows = parse_klines(data["data"]["klines"], "dc")
    closes = [c for _, c, _ in rows]
    if not closes:
        raise ValueError("创业板指空")
    last = closes[-1]
    high1y = max(h for _, _, h in rows[-252:]) if len(rows) >= 252 else max(h for _, _, h in rows)
    return {"index": round(last, 2), "high1y": round(high1y, 2),
            "drawdownPct": round((last - high1y) / high1y * 100, 2), "date": rows[-1][0]}


def fetch_chinext_tx(code=CHINEXT_CODE):
    """腾讯 K线：深市指数 sz399006"""
    url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sz{code},day,,,400,qfq"
    data = json.loads(http_get(url))
    node = data["data"][f"sz{code}"]
    days = node.get("qfqday") or node.get("day")
    rows = parse_klines(days, "tx")
    closes = [c for _, c, _ in rows]
    if not closes:
        raise ValueError("创业板指空")
    last = closes[-1]
    high1y = max(h for _, _, h in rows[-252:]) if len(rows) >= 252 else max(h for _, _, h in rows)
    return {"index": round(last, 2), "high1y": round(high1y, 2),
            "drawdownPct": round((last - high1y) / high1y * 100, 2), "date": rows[-1][0]}


def fetch_chinext():
    for name, fn in [("东财", fetch_chinext_dongcai), ("腾讯", fetch_chinext_tx)]:
        try:
            r = fn()
            print(f"[ok] 创业板指-{name}: 点位{r['index']} 一年高{r['high1y']} 回撤{r['drawdownPct']}% ({r['date']})")
            return r
        except Exception as e:
            print(f"[warn] 创业板指-{name} 失败: {type(e).__name__}: {str(e)[:80]}")
    print("[fail] 创业板指 全部失败")
    return None


# ---------- FRED 美债（10Y） ----------
def fetch_fred():
    """（已停用）FRED 10Y DGS10 序列 CSV。FRED 国内访问超时（2026-09 实测），
    美债改为在设置页手填，不再自动抓取。保留函数以便网络恢复时复用。"""
    url = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10"
    try:
        text = http_get(url, timeout=30)
        lines = text.strip().splitlines()
        for line in reversed(lines[1:]):
            parts = line.split(",")
            if len(parts) < 2:
                continue
            val = parts[1]
            if val not in ("", "."):
                return round(float(val) / 100, 4)
        return None
    except Exception:
        return None


def _write(data):
    OUT.write_text("window.MARKET_DATA = " + json.dumps(data, ensure_ascii=False, indent=2) + ";\n", "utf-8")
    print(f"[done] 写出 {OUT}")


def _load_old():
    """读取上一次 data.js，保留手填字段（PE/美债/数据日期），避免每次抓取清空手填值"""
    try:
        import re
        text = OUT.read_text(encoding="utf-8")
        m = re.search(r"window\.MARKET_DATA\s*=\s*(\{.*?\})\s*;", text, re.S)
        if m:
            return json.loads(m.group(1))
    except Exception:
        pass
    return {}


def main():
    old = _load_old()
    data = {
        "fetchedAt": date.today().isoformat(),
        "dividend": None,
        "nasdaq": {"index": None, "high1y": None, "drawdownPct": None,
                   "peNtm": None, "peNtm10yAvg": None, "peUpdated": None, "treasury10y": None},
        "chinext": {"index": None, "high1y": None, "drawdownPct": None,
                    "peNtm": None, "peUpdated": None},
        "navs": []
    }

    # 保留上次手填的估值字段（PE/10年均值/数据日期/美债），抓取只更新 K线类数据
    nd_old = old.get("nasdaq") or {}
    for k in ("peNtm", "peNtm10yAvg", "peUpdated", "treasury10y"):
        if nd_old.get(k) is not None:
            data["nasdaq"][k] = nd_old[k]
    cd_old = old.get("chinext") or {}
    for k in ("peNtm", "peUpdated"):
        if cd_old.get(k) is not None:
            data["chinext"][k] = cd_old[k]

    data["dividend"] = fetch_dividend()

    n = fetch_nasdaq()
    if n:
        data["nasdaq"].update(n)

    c = fetch_chinext()
    if c:
        data["chinext"].update(c)

    # 先写盘（红利+NDX+创业板指）
    _write(data)

    # 10Y 美债：不再自动抓取（FRED 国内超时），请到「设置」手动填写 treasury10y
    print("[info] 美债10Y 改为手填（设置页），跳过自动抓取")
    # 创业板指 PE-TTM：无免费接口，请到「设置」手动填写 peNtm（默认 27.10，2026-11-03 华夏基金口径）
    print("[info] 创业板指 PE-TTM 改为手填（设置页），自动抓取仅点位/回撤")


if __name__ == "__main__":
    main()
