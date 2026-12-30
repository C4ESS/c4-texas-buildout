"""IEEE 8500-node test feeder (12.47 kV, ~11 MW) as a cross-check: campus step load at a mid-feeder primary bus,
voltages read at primary buses by distance from the substation. Quasi-static, controls frozen for the step.
The published case uses an infinitely stiff 115 kV source; we replace it with a finite source (MVAsc) so the
substation itself can dip."""
import opendssdirect as dss, json, math, os, sys
D=os.path.abspath("tst/Version8/Distrib/IEEETestCases/8500-Node")

def load_case(ssc_mva):
    dss.Text.Command("clear"); dss.Text.Command("set DefaultBaseFrequency=60")
    dss.Text.Command(f"new circuit.IEEE8500 pu=1.05 mvasc3={ssc_mva} mvasc1={ssc_mva*0.9} x1r1=10 x0r0=10")
    for f in ["LineCodes2.DSS","Triplex_Linecodes.dss","Lines.dss","Transformers.dss","LoadXfmrCodes.dss","Triplex_Lines.DSS","Loads.dss","Capacitors.dss","CapControls.DSS","Regulators.dss"]:
        dss.Text.Command(f"redirect {D}/{f}")
    dss.Text.Command("set voltagebases=[115,12.47,0.48,0.208]"); dss.Text.Command("calcvoltagebases")
    dss.Text.Command(f"buscoords {D}/Buscoords.dss")
    dss.Text.Command("new energymeter.m1 element=line.ln5815900-1 terminal=1")
    dss.Text.Command("set controlmode=static"); dss.Text.Command("set maxiterations=100"); dss.Text.Command("set maxcontroliter=100")
    dss.Text.Command("solve")
    return dss.Solution.Converged()

def primary_buses():
    out=[]
    for b in dss.Circuit.AllBusNames():
        dss.Circuit.SetActiveBus(b)
        if abs(dss.Bus.kVBase()*math.sqrt(3)-12.47)<0.3 and dss.Bus.NumNodes()>=3:
            out.append((b,dss.Bus.Distance()))
    return out

def vpu(b):
    dss.Circuit.SetActiveBus(b); v=dss.Bus.puVmagAngle()[0::2]; return sum(v)/len(v)

def run(ssc_mva, step_kw, campus_frac=0.4):
    assert load_case(ssc_mva)
    pb=primary_buses(); pb.sort(key=lambda x:x[1]); far=pb[-1][1]
    # campus bus: the 3-phase primary bus nearest campus_frac of the way out the feeder
    cb=min(pb,key=lambda x:abs(x[1]-campus_frac*far))[0]
    # sample buses at 10%,25%,50%,75%,100% of feeder length
    samples={f"{int(f*100)}%":min(pb,key=lambda x:abs(x[1]-f*far))[0] for f in [0.05,0.25,0.5,0.75,1.0]}
    pre={k:vpu(b) for k,b in samples.items()}; pre_cb=vpu(cb)
    dss.Text.Command("set controlmode=off")
    dss.Text.Command(f"new load.campus bus1={cb} phases=3 kv=12.47 kw={step_kw} pf=0.98 model=1 vminpu=0.3 vmaxpu=1.5")
    dss.Text.Command("solve"); ok=dss.Solution.Converged()
    post={k:vpu(b) for k,b in samples.items()}
    return {"ssc_mva":ssc_mva,"step_kw":step_kw,"campus_bus":cb,"campus_km":round(dict(pb)[cb],2),"feeder_len_km":round(far,2),
            "samples":samples,"pre":pre,"post":post,"dip_pct":{k:round((pre[k]-post[k])*100,2) for k in samples},"pre_campus":pre_cb,"post_campus":vpu(cb),"converged":ok}

if __name__=="__main__":
    out=[]
    for ssc in [300,600,1500]:
        for step in [2000,5000,10000]:
            r=run(ssc,step); out.append(r)
            print(f"SSC {ssc:5d} MVA  step {step/1000:4.1f} MW at {r['campus_bus']} ({r['campus_km']} km of {r['feeder_len_km']} km):  dips "+"  ".join(f"{k} {v:5.1f}%" for k,v in r["dip_pct"].items())+f"  campus bus {(r['pre_campus']-r['post_campus'])*100:5.1f}%  {'' if r['converged'] else 'NOT CONVERGED'}")
    json.dump(out,open("ieee8500_results.json","w"),indent=1)
