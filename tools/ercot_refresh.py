#!/usr/bin/env python3
"""Refresh the "ercot" block of data.json from ERCOT's public dashboard feeds.

Run from the repository root:  python3 tools/ercot_refresh.py
Reads the five dashboard JSON feeds, builds the same snapshot shape the desk task writes
(SCRIPT S2), replaces data.json["ercot"] and data.json["built"], and leaves every other key alone.
Exit code 0 = data.json updated; 2 = feeds unreachable (data.json untouched)."""
import json, sys, datetime, urllib.request, statistics

BASE = "https://www.ercot.com/api/1/services/read/dashboards/%s.json"
FEEDS = ["energy-storage-resources", "fuel-mix", "system-wide-prices", "supply-demand", "combine-wind-solar"]

def get(name):
    req = urllib.request.Request(BASE % name, headers={"User-Agent": "Mozilla/5.0 (c4-texas-buildout refresh)"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.load(r)

def r0(x):
    try: return None if x is None else int(round(float(x)))
    except Exception: return None
def r2(x):
    try: return None if x is None else round(float(x), 2)
    except Exception: return None

def hourly(rows):
    b = {}
    for x in rows or []:
        try: h = int(str(x.get("timestamp", ""))[11:13])
        except ValueError: continue
        if x.get("netOutput") is None: continue
        b.setdefault(h, []).append(x["netOutput"])
    return [[h, r0(statistics.fmean(b[h]))] for h in sorted(b)]

def mx(rows, k):
    v = [x[k] for x in rows if x.get(k) is not None]; return r0(max(v)) if v else None
def mn(rows, k):
    v = [x[k] for x in rows if x.get(k) is not None]; return r0(min(v)) if v else None

def snapshot():
    es, fm, sp, sd, ws = (get(n) for n in FEEDS)
    out = {"at": es.get("lastUpdated")}
    # Energy storage resources
    cd = (es.get("currentDay") or {}).get("data") or []
    pd = (es.get("previousDay") or {}).get("data") or []
    last = cd[-1] if cd else {}
    out["es"] = {"t": last.get("timestamp"), "chg": r0(last.get("totalCharging")), "dis": r0(last.get("totalDischarging")),
                 "net": r0(last.get("netOutput")), "maxDis": mx(cd, "totalDischarging"), "maxChg": mn(cd, "totalCharging"),
                 "ydMaxDis": mx(pd, "totalDischarging"), "ydMaxChg": mn(pd, "totalCharging"), "today": hourly(cd), "yday": hourly(pd)}
    # Real-time and day-ahead prices
    rt = sp.get("rtSppData") or []
    rl = rt[-1] if rt else {}
    dam = [r2(x.get("hbHubAvg")) for x in (sp.get("damSppData") or [])]
    ds = sorted(v for v in dam if v is not None)
    def tb(k): return r2(sum(ds[-k:]) / k - sum(ds[:k]) / k) if len(ds) >= 2 * k else None
    hubs = [x.get("hbHubAvg") for x in rt if x.get("hbHubAvg") is not None]
    out["rt"] = {"t": rl.get("intervalEnding"), "hub": r2(rl.get("hbHubAvg")), "houston": r2(rl.get("hbHouston")), "north": r2(rl.get("hbNorth")),
                 "south": r2(rl.get("hbSouth")), "west": r2(rl.get("hbWest")), "pan": r2(rl.get("hbPan")), "lzHouston": r2(rl.get("lzHouston")),
                 "lzNorth": r2(rl.get("lzNorth")), "lzSouth": r2(rl.get("lzSouth")), "lzWest": r2(rl.get("lzWest")), "lzAen": r2(rl.get("lzAen")),
                 "lzCps": r2(rl.get("lzCps")), "lzLcra": r2(rl.get("lzLcra")), "min": r2(min(hubs)) if hubs else None, "max": r2(max(hubs)) if hubs else None}
    out["dam"] = dam; out["tb1"] = tb(1); out["tb2"] = tb(2); out["tb4"] = tb(4)
    # Supply and demand
    sdA = [x for x in (sd.get("data") or []) if x.get("forecast") in (0, None)]
    sdL = sdA[-1] if sdA else {}
    fc = sd.get("forecast") or []
    pk = max(fc, key=lambda x: x.get("forecastedDemand") or 0) if fc else {}
    out["sd"] = {"t": sdL.get("timestamp"), "demand": r0(sdL.get("demand")), "capacity": r0(sdL.get("capacity")),
                 "peakFcst": r0(pk.get("forecastedDemand")), "peakHour": pk.get("hourEnding"), "peakDate": pk.get("deliveryDate")}
    # Fuel mix
    data = fm.get("data") or {}
    days = sorted(data); lastDay = data[days[-1]] if days else {}
    tk = sorted(lastDay); lt = tk[-1] if tk else None
    mixRaw = lastDay.get(lt) or {} if lt else {}
    mix = {k: r0(v.get("gen") if isinstance(v, dict) and v.get("gen") is not None else v) for k, v in mixRaw.items()}
    out["mix"] = {"t": lt, "gen": mix}; out["cap"] = fm.get("monthlyCapacity")
    # Wind and solar
    wd = [x for x in ((ws.get("currentDay") or {}).get("data") or {}).values() if x.get("actualWind") is not None or x.get("actualSolar") is not None]
    wl = wd[-1] if wd else {}
    out["ws"] = {"he": wl.get("hourEnding"), "wind": r0(wl.get("actualWind")), "solar": r0(wl.get("actualSolar"))}
    return out

def main():
    path = sys.argv[1] if len(sys.argv) > 1 else "data.json"
    try:
        snap = snapshot()
    except Exception as e:
        print("ERCOT feeds unreachable:", e); sys.exit(2)
    if not snap.get("at") or snap["rt"].get("hub") is None:
        print("ERCOT snapshot incomplete; data.json left as is"); sys.exit(2)
    try:
        d = json.load(open(path))
    except Exception:
        d = {}
    old = (d.get("ercot") or {}).get("at")
    d["ercot"] = snap
    d["built"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    json.dump(d, open(path, "w"), ensure_ascii=False, separators=(",", ":"))
    print("data.json ercot: %s -> %s | hub $%s/MWh | demand %s MW | batteries chg %s / dis %s MW" % (old, snap["at"], snap["rt"]["hub"], snap["sd"]["demand"], snap["es"]["chg"], snap["es"]["dis"]))

if __name__ == "__main__":
    main()
