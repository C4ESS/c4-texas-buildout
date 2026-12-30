"""Representative 12.47 kV feeder with a large-load campus step — quasi-static voltage-dip study (OpenDSS).

Quasi-static means: solve the power flow before the step and immediately after it, with voltage regulators,
LTCs and capacitor controls frozen (they act in 30-90 s; the dip we care about is the first seconds).
Loads are constant-power (power-electronic campus, VFDs, LED drivers) — the conservative choice for dips.
Motor inrush, inverter ride-through dynamics and protection are NOT modelled (that needs a dynamic study).
"""
import opendssdirect as dss, json, itertools, math

def build(ssc_mva=600, xr=10, tx_mva=20, tx_x=8.0, campus_bus="N2", campus_kw=2000, trunk="ACSR795", step_kw=0,
          campus_path="shared", other_loads=True):
    """campus_path: 'shared'   = campus on the same feeder (bus campus_bus)
                    'own-feeder' = campus on its own 12.47 kV feeder from the same substation bus (1 mi of 795)
                    'own-sub'   = campus on its own 138 kV transformer (shares only the 138 kV source)"""
    dss.Text.Command("clear")
    dss.Text.Command(f"new circuit.rep basekv=138 pu=1.02 phases=3 mvasc3={ssc_mva} mvasc1={ssc_mva*0.9} x1r1={xr} x0r0={xr}")
    # line codes: positive-sequence ohms per mile (typical overhead values)
    dss.Text.Command("new linecode.ACSR795 nphases=3 r1=0.117 x1=0.42 r0=0.39 x0=1.4 units=mi c1=0 c0=0")
    dss.Text.Command("new linecode.ACSR336 nphases=3 r1=0.306 x1=0.46 r0=0.58 x0=1.5 units=mi c1=0 c0=0")
    dss.Text.Command("new linecode.ACSR1_0 nphases=3 r1=1.12 x1=0.56 r0=1.4 x0=1.7 units=mi c1=0 c0=0")
    dss.Text.Command(f"new transformer.sub phases=3 windings=2 buses=(sourcebus,SUB) conns=(delta,wye) kvs=(138,12.47) kvas=({tx_mva*1000},{tx_mva*1000}) xhl={tx_x} %r=0.4")
    seg=[("SUB","N1",1.0,trunk),("N1","N2",1.0,trunk),("N2","N3",1.0,trunk),("N3","N4",0.5,trunk),("N4","N5",0.5,"ACSR336"),("N5","N6",0.5,"ACSR336"),("N6","N7",1.0,"ACSR1_0")]
    for a,b,L,code in seg:
        dss.Text.Command(f"new line.{a}_{b} bus1={a} bus2={b} linecode={code} length={L} units=mi")
    loads=[("factory","N4",1500,0.90),("strip","N5",600,0.92),("restaurant","N6",150,0.92),("homes","N7",2000,0.95),("other1","N1",1500,0.92),("other2","N3",1500,0.92)]
    if other_loads:
        for n,b,kw,pf in loads:
            dss.Text.Command(f"new load.{n} bus1={b} phases=3 kv=12.47 kw={kw} pf={pf} model=1 vminpu=0.5 vmaxpu=1.5")
    # campus
    kw=campus_kw
    if campus_path=="hv-bus":
        # large campus on the 138 kV substation bus itself (its own transformer); step is a swing of that campus
        dss.Text.Command(f"new load.campus bus1=sourcebus phases=3 kv=138 kw={kw} pf=0.98 model=1 vminpu=0.3 vmaxpu=1.5")
        cb=None
    elif campus_path=="shared":
        cb=campus_bus
    elif campus_path=="own-feeder":
        dss.Text.Command(f"new line.SUB_CAMP bus1=SUB bus2=CAMP linecode={trunk} length=1.0 units=mi"); cb="CAMP"
    else:
        dss.Text.Command(f"new transformer.camp phases=3 windings=2 buses=(sourcebus,CAMP) conns=(delta,wye) kvs=(138,12.47) kvas=({tx_mva*1000},{tx_mva*1000}) xhl={tx_x} %r=0.4"); cb="CAMP"
    if cb: dss.Text.Command(f"new load.campus bus1={cb} phases=3 kv=12.47 kw={kw} pf=0.98 model=1 vminpu=0.3 vmaxpu=1.5")
    # substation LTC holds the 12.47 kV bus near 1.03 pu before the step; frozen during the step (LTCs act in 30-90 s)
    dss.Text.Command("new regcontrol.ltc transformer=sub winding=2 vreg=123.5 band=2 ptratio=60 delay=30 tapdelay=5")
    dss.Text.Command("set voltagebases=[138,12.47]"); dss.Text.Command("calcvoltagebases")
    dss.Text.Command("set controlmode=static"); dss.Text.Command("set maxiterations=100"); dss.Text.Command("set maxcontroliter=50")
    dss.Text.Command("solve")
    ok=dss.Solution.Converged()
    # freeze controls, apply the step by editing the campus load, re-solve
    dss.Text.Command("set controlmode=off")
    dss.Text.Command(f"edit load.campus kw={campus_kw+step_kw}")
    dss.Text.Command("solve")
    return "ok" if ok and dss.Solution.Converged() else "NOT CONVERGED"

def vpu(bus):
    dss.Circuit.SetActiveBus(bus); v=dss.Bus.puVmagAngle(); return sum(v[0::2])/len(v[0::2])

BUSES=["SUB","N2","N4","N5","N6","N7"]
LABEL={"SUB":"substation 12.47 kV bus","N2":"campus tap","N4":"factory","N5":"shopping strip","N6":"restaurant","N7":"homes"}

def run(step_kw=0,**kw):
    st=build(step_kw=0,**kw); pre={b:vpu(b) for b in BUSES}
    st2=build(step_kw=step_kw,**kw); post={b:vpu(b) for b in BUSES}
    conv=(st=="ok" and st2=="ok")  # the no-step build gives the regulated pre-step state
    return {"pre":pre,"post":post,"dip_pct":{b:round((pre[b]-post[b])*100,2) for b in BUSES},"converged":conv}

if __name__=="__main__":
    out={}
    # 1. Source strength sweep, campus on the shared feeder, 10 MW step (2 -> 12 MW), 20 MVA transformer
    out["ssc_sweep"]=[]
    for ssc in [150,300,600,1000,2000,4000]:
        r=run(ssc_mva=ssc,step_kw=10000); r["ssc_mva"]=ssc; out["ssc_sweep"].append(r)
    # 2. Step-size sweep at a typical source (600 MVA)
    out["step_sweep"]=[]
    for step in [1000,2000,4000,6000,8000,10000,15000]:
        r=run(ssc_mva=600,step_kw=step); r["step_kw"]=step; out["step_sweep"].append(r)
    # 3. Where the campus connects
    out["path"]=[]
    for path in ["shared","own-feeder","own-sub"]:
        for ssc in [300,600,1500]:
            r=run(ssc_mva=ssc,step_kw=10000,campus_path=path); r["path"]=path; r["ssc_mva"]=ssc; out["path"].append(r)
    # 4. Substation transformer size (shared feeder, 600 MVA, 10 MW step)
    out["tx"]=[]
    for mva in [10,20,30,50]:
        r=run(ssc_mva=600,step_kw=10000,tx_mva=mva); r["tx_mva"]=mva; out["tx"].append(r)
    # 5. Large campus on the 138 kV bus (PNNL-type swing): 100 MW campus, swings of 20/50 MW, across source strength
    out["hv"]=[]
    for ssc,campus in [(300,30000),(600,60000),(1000,100000),(2000,100000),(4000,100000)]:
        for frac in [0.2,0.5]:
            swing=int(campus*frac)
            r=run(ssc_mva=ssc,step_kw=swing,campus_path="hv-bus",campus_kw=campus); r["ssc_mva"]=ssc; r["campus_kw"]=campus; r["swing_kw"]=swing; out["hv"].append(r)
    json.dump(out,open("rep_results.json","w"),indent=1)
    print("Campus on the 138 kV bus (100 MW campus):")
    for r in out["hv"]: print(f"  {r['ssc_mva']:5d} MVA  campus {r['campus_kw']/1000:3.0f} MW swing {r['swing_kw']/1000:3.0f} MW  138kV-side sub bus {r['dip_pct']['SUB']:5.1f}%  factory {r['dip_pct']['N4']:5.1f}%  homes {r['dip_pct']['N7']:5.1f}%  {'' if r['converged'] else 'NOT CONVERGED'}")
    print("SSC sweep (10 MW step, shared feeder): dip at factory / homes")
    for r in out["ssc_sweep"]: print(f"  {r['ssc_mva']:5d} MVA  factory {r['dip_pct']['N4']:5.1f}%  homes {r['dip_pct']['N7']:5.1f}%  sub bus {r['dip_pct']['SUB']:5.1f}%  {'' if r['converged'] else 'NOT CONVERGED'}")
    print("Step sweep (600 MVA):")
    for r in out["step_sweep"]: print(f"  {r['step_kw']/1000:5.1f} MW  factory {r['dip_pct']['N4']:5.1f}%  homes {r['dip_pct']['N7']:5.1f}%")
    print("Connection path (10 MW step):")
    for r in out["path"]: print(f"  {r['path']:10s} {r['ssc_mva']:5d} MVA  factory {r['dip_pct']['N4']:5.1f}%  homes {r['dip_pct']['N7']:5.1f}%")
    print("Transformer size (600 MVA, 10 MW step):")
    for r in out["tx"]: print(f"  {r['tx_mva']:3d} MVA  factory {r['dip_pct']['N4']:5.1f}%  pre-step factory V {r['pre']['N4']:.3f} pu")
