/* C4 property walkthroughs. Each view owns its controls, timeline and canvas. */
(() => {
  'use strict';
  if (customElements.get('c4-site-walkthroughs')) return;
  
    // A qualitative feeder trace and each property use the same chapter clock.
  const timing = {dip:.24, recovered:.47, peak:.19, outage:.18, restored:.76};
  // Assumed feeder strength for the illustrative dip. A label, not a measurement: the map suggests a default from the cluster's region and the presenter can change it.
  /* Dip depths come from the C4 feeder voltage-dip study (rev 0): a 10 MW campus step on the same 12.47 kV feeder,
     2-3 miles upstream. Stiff grid ~3%, typical ~7%, weak rural ~13%. The host page may pass an exact dip (setDip). */
  const FEEDER = {
    strong:{name:'stiff', dip:3, note:'a stiff grid here (a strong source, or the campus on its own feeder)'},
    typical:{name:'typical', dip:7, note:'a typical grid here'},
    weak:{name:'weak', dip:13, note:'a weak grid here (a long rural feeder or a weak source)'}
  };
  let feederLevel = 'typical', customDip = null;
  const severityOf = dip => dip >= 10 ? 'trip' : dip >= 5 ? 'dim' : 'flicker';
  function setFeederDip(dip) {
    dip = Math.max(0.5, Math.min(40, Number(dip) || 0));
    const level = dip >= 10 ? 'weak' : dip >= 5 ? 'typical' : 'strong';
    customDip = Math.round(dip*10)/10; feederLevel = level;
    feederWatchers.forEach(fn => fn());
  }
  const feederWatchers = new Set();
  function setFeederLevel(level) {
    if (!FEEDER[level] || (level === feederLevel && customDip === null)) return;
    feederLevel = level; customDip = null;
    feederWatchers.forEach(fn => fn());
  }
  const feeder = () => { const f = FEEDER[feederLevel], dip = customDip ?? f.dip;
    return {name:f.name, note:f.note, dip, pct:Math.round(100-dip), depth:5+dip*0.7, severity:severityOf(dip)}; };
  const sev = () => feeder().severity;
/* Which tenants are affected depends on how deep the dip is (feeder study): weak -> grocery controller and checkout; typical -> checkout and clinic display reset; stiff -> flicker only. */
const DIP_TEXT={
  dim:{'Grocery store':'High bays dim. The case fans keep running.','Clothing store':'The checkout terminal resets during a sale.','Coffee shop':'The espresso pump keeps running.','Restaurant':'The exhaust fan rides through.','Clinic':'The reception display resets; check-in waits a minute.'},
  flicker:{'Grocery store':'The lights flicker; nothing trips.','Clothing store':'The checkout flickers and carries on.','Coffee shop':'The espresso pump keeps running.','Restaurant':'The exhaust fan keeps running.','Clinic':'The reception display stays on.'}};
const DIM_TRIPS={'Clothing store':['clothing checkout resets','clothing checkout rebooting'],'Clinic':['clinic display resets','clinic display restarting']};
function shopTrips(shop){const S=sev();if(S==='trip')return shop.trips;if(S==='dim'){const t=DIM_TRIPS[shop.name];if(t){shop.effect=t[0];shop.recovery=t[1];return true;}return false;}return false;}
function shopDipText(shop,stage){const S=sev();if(stage==='dip'&&S!=='trip')return DIP_TEXT[S][shop.name]||shop.dip;if(stage==='recover'&&S!=='trip')return shopTrips(shop)?shop.recover:shop.running;return shop[stage]||shop.running;}
  function bindFeeder(root, rerender) {
    const byId = id => root.getElementById(id);
    const panel = root.querySelector('.feeder-context');
    // Assumed-feeder control, shared by every scene.
    const header = panel.querySelector('.feeder-header span');
    header.innerHTML = 'Illustrative network · <label>grid here <select id="feederStrength" aria-label="Grid stiffness"><option value="strong">stiff</option><option value="typical">typical</option><option value="weak">weak</option></select></label>';
    const pick = byId('feederStrength');
    pick.value = feederLevel;
    pick.addEventListener('change', () => setFeederLevel(pick.value));
    feederWatchers.add(() => { if (pick.value !== feederLevel) pick.value = feederLevel; rerender(); });
    const createTrace = name => ({
      path:byId('macro'+name+'Path'), dot:byId('macro'+name+'Dot'), label:byId('macro'+name)
    });
    const campus = createTrace('Load'), voltage = createTrace('Volt'), note = byId('macroNote'), homes = byId('macroHomes');
    function plot(trace, points, progress, label) {
      let y = points[0][1];
      let path = 'M3 '+y;
      const x = t => (3 + 238*t).toFixed(1);
      for (const [time, level] of points.slice(1)) {
        if (time > progress) break;
        path += ' H'+x(time)+' V'+level;
        y = level;
      }
      const end = x(progress);
      trace.path.setAttribute('d',path+' H'+end);
      trace.dot.setAttribute('cx',end);
      trace.dot.setAttribute('cy',y);
      if (trace.label.textContent !== label) trace.label.textContent = label;
    }
    return (chapter, progress) => {
      const dip = chapter===0 && progress>=timing.dip && progress<timing.recovered;
      const outage = chapter===2 && progress>=timing.outage && progress<timing.restored;
      const afterOutage = chapter===2 && progress>=timing.restored;
      const mode = outage ? 'out' : dip ? 'dip' : 'normal';
      if(panel.dataset.mode!==mode)panel.dataset.mode=mode;
      let loadPoints = [[0,12]], voltPoints = [[0,5]];
      let caption;
      if(chapter===0) {
        loadPoints = [[0,12],[timing.dip,4],[timing.recovered,12]];
        voltPoints = [[0,5],[timing.dip,feeder().depth],[timing.recovered,5]];
        caption = dip ? 'The campus steps up 10 MW and the shared feeder sags about '+feeder().dip+'%, assuming '+feeder().note+'. A dip like this holds for tens of seconds, until the utility regulator catches up. Depths from the C4 feeder study, not a measurement at this site.'
          : progress<timing.dip ? 'Watch the campus draw and feeder voltage. The factory, shopping strip, restaurant and homes each have their own service connection.'
          : 'Feeder voltage has recovered. Equipment inside a property may still need to restart after the dip.';
      } else if(chapter===1) {
        caption = 'The feeder stays energized and campus draw stays steady. The selected property’s own loads create its billing peak. The battery changes what crosses that meter.';
      } else {
        loadPoints = [[0,12],[timing.outage,19],[timing.restored,12]];
        voltPoints = [[0,5],[timing.outage,19],[timing.restored,5]];
        caption = outage ? 'Utility supply is interrupted on the shared feeder. The supported property draws from its battery while the feeder is off.'
          : afterOutage ? 'Utility service returns across the feeder at minute 30. The selected property still has stored energy.'
          : 'This is a separate utility interruption. Watch the feeder lose supply and recover while the property carries its load from stored energy.';
      }
      plot(campus,loadPoints,progress,outage?'No grid draw':dip?'Stepped up':'Steady');
      plot(voltage,voltPoints,progress,outage?'Offline':dip?'Dip to '+feeder().pct+'%':afterOutage?'Restored':'Normal');
      let service='Grid power available.';
      if(chapter===0 && dip) service=sev()==='flicker'?'Lights flicker for a moment. Homes keep their power.':'Lights dim briefly. Homes keep their power; this is a nuisance, not an outage.';
      else if(chapter===0 && progress>=timing.recovered) service='The dip has passed. Normal voltage has returned in this example.';
      else if(chapter===1) service='Home service stays normal. Any demand-charge savings apply to the business meter.';
      else if(outage) service='Homes lose grid power. Lights go out in homes without their own backup.';
      else if(afterOutage) service='Grid power returns to homes at minute 30.';
      if(homes.textContent!==service)homes.textContent=service;
      if(note.textContent!==caption)note.textContent=caption;
    };
  }


  const billSettings = new WeakMap();
  const dollarAmount = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:0,maximumFractionDigits:2});
  function bindImpact(root,property,model,refresh){
    const owner = root.host.getRootNode().host;
    if(!billSettings.has(owner))billSettings.set(owner,{rate:15,otherPeak:false});
    const options=billSettings.get(owner);
    const el=Object.fromEntries([...root.querySelectorAll('.outcome [id]')].map(node=>[node.id,node]));
    const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
    const meter=(at)=>model(1,at).sides.map(s=>Number.parseFloat(s.value));
    const initial=meter(0),peak=meter(1);
    const reserveStart=Number.parseFloat(model(2,0).sides[1].value);
    const reserveEnd=Number.parseFloat(model(2,1).sides[1].value);
    const supportedKW=(reserveStart-reserveEnd)/0.5;
    const isFactory=property==='factory', isStrip=property==='shopping-strip';
    el.billRate.addEventListener('input',()=>{
      const rate=el.billRate.valueAsNumber;
      if(el.billRate.validity.valid && Number.isFinite(rate)){options.rate=rate;refresh();}
    });
    el.billRate.addEventListener('blur',()=>{el.billRate.value=String(options.rate);});
    el.otherPeak.addEventListener('change',()=>{options.otherPeak=el.otherPeak.checked;refresh();});
    return (chapter,progress,state,shops)=>{
      el.billPanel.hidden=chapter!==1;el.operationsPanel.hidden=chapter===1;
      if(chapter===1){
        if(root.activeElement!==el.billRate && el.billRate.value!==String(options.rate))el.billRate.value=String(options.rate);
        el.otherPeak.checked=options.otherPeak;
        const minutes=60*Math.max(0,(progress-timing.peak)/(1-timing.peak));
        const recorded=minutes+1e-8>=15;
        const measured=recorded?peak:initial;
        const otherKW=options.otherPeak?peak[0]:initial[0];
        const [off,on]=measured.map(kw=>Math.max(kw,otherKW));
        const money=n=>dollarAmount.format(n);
        text(el.billBaseKw,off+' kW');text(el.billWithKw,on+' kW');
        text(el.billBaseCost,money(off*options.rate));text(el.billWithCost,money(on*options.rate));
        text(el.billSaving,money((off-on)*options.rate));
        text(el.billMath,(off-on)+' kW lower billed demand × '+money(options.rate)+'/kW');
        text(el.billStatus,options.otherPeak?'Another interval set the same monthly maximum in both cases.':!recorded?'The bill updates when the first 15-minute peak interval closes.':options.rate===0?'At this sample rate, reducing billed demand produces no demand-charge savings.':'Assumes this interval sets the monthly peak at the example rate.');
        return;
      }
      const off=state.sides[0],on=state.sides[1];
      if(chapter===2){
        const back=progress>=timing.restored,active=progress>=timing.outage;
        const minutes=Math.floor(30*Math.max(0,Math.min(1,(progress-timing.outage)/(timing.restored-timing.outage)))+1e-8);
        text(el.impactKind,'Utility outage');text(el.impactMetric,minutes+' min');
        text(el.impactMeaning,'of battery-backed operation');
        text(el.impactWithout,back?'Grid restored · equipment restarting':active?'Grid supply lost':'Grid available');
        text(el.impactWith,!active?'On grid · '+reserveStart+' kWh available':back?'Back on grid · '+on.value+' remaining':supportedKW+' kW on backup · '+on.value+' remaining');
        text(el.impactNote,(isFactory?'Whole factory':isStrip?'Five tenants behind the master meter':'Restaurant critical loads')+' · utility service returns at minute 30.');
        return;
      }
      const hit=progress>=timing.dip,back=progress>=timing.recovered;
      text(el.impactKind,'Voltage dip');
      text(el.impactMeaning,hit&&back?'Utility voltage restored':hit?'During the example dip':'Before the disturbance');
      if(isStrip){
        const affected=shops.filter(shopTrips);
        text(el.impactMetric,!hit?'Power normal':affected.length?affected.length+(back?' devices restarting':' devices interrupted'):'Flicker only');
        text(el.impactWithout,!hit?'All five tenants operating.':affected.length?affected.map(s=>back?s.recovery:s.effect).join(' and ')+'.':'A brief flicker in every storefront. No one calls.');
        text(el.impactWith,hit?'0 devices interrupted. Both keep running.':'All five tenants operating.');
        text(el.impactNote,sev()==='trip'?'The coffee shop, restaurant and clinic keep operating in both cases.':sev()==='dim'?'The grocery, coffee shop and restaurant keep operating in both cases.':'All five tenants keep operating in both cases.');
        return;
      }
      const S=sev();
      text(el.impactMetric,!hit?'Power normal':isFactory?(S==='trip'?'Drive tripped':S==='dim'?'Lights dim · controller resets':'Flicker only'):(S==='trip'?'Order interrupted':S==='dim'?'Register reboots':'Lights blink'));
      text(el.impactWithout,!hit?(isFactory?'Conveyor running':'Checkout ready'):isFactory?(S==='trip'?(back?'Lights restored · line still stopped':'High bays dim · conveyor stops'):S==='dim'?(back?'Lights back · controller restarting':'High bays dim · drive rides through'):'Brief flicker · line keeps running'):(S==='trip'?'Register reboots · hood and refrigeration interrupted.':S==='dim'?'Dining lights dim · register reboots mid-order.':'Lights blink · service continues.'));
      text(el.impactWith,isFactory?(S==='flicker'?'Steady light · conveyor running':'Conveyor running · high bays on'):'Register, hood and refrigeration stay online.');
      text(el.impactNote,'Example main voltage · utility only '+(hit&&!back?off.value.replace(' of normal',''):'100%')+' / supported 100%.');
    };
  }

  const photos = Object.fromEntries(["factory-scene", "factory-scene-off", "conveyor-carton", "strip-scene", "strip-scene-off", "restaurant-scene", "restaurant-scene-off"].map(name=>[name,new URL(name+'.webp',document.currentScript.src).href]));
  const loadedPhotos = new Map();
  function loadPhoto(name) {
    if (!loadedPhotos.has(name)) {
      const img = new Image();
      img.src = photos[name];
      loadedPhotos.set(name,img.decode().then(()=>img));
    }
    return loadedPhotos.get(name);
  }
  const presenterCues = [
    {trigger:'Trigger voltage dip',hold:'Hold during dip',restore:'Restore voltage',start:timing.dip,middle:.35,end:timing.recovered},
    {trigger:'Start demand peak',hold:'Hold at 30 min',restore:'Finish peak hour',start:timing.peak,middle:timing.peak+(1-timing.peak)/2,end:1},
    {trigger:'Interrupt utility',hold:'Hold at 15 min',restore:'Restore at 30 min',start:timing.outage,middle:(timing.outage+timing.restored)/2,end:timing.restored}
  ];
  const factoryCameras = [
    ['Whole line',.5,.406,1],['LED high bays',.50,.17,.52],['Conveyor drive',.25,.55,.53]
  ];
  const retailCameras = [
    ['All storefronts',.5,.5,1],['Grocery',.17,.54,.47],['Clothing',.426,.55,.34],['Coffee',.581,.55,.34],['Restaurant',.738,.55,.34],['Clinic',.904,.55,.34]
  ];
  const restaurantCameras = [
    ['Whole restaurant',.5,.49,1],['Register',.455,.51,.32],['Hood exhaust',.69,.255,.43],['Coolers',.906,.50,.38],['Dining lights',.13,.26,.41]
  ];
  function bindPresentation(root,property,onCue,onTenant,renderScene,model) {
    const factory=property==='factory',retail=property==='shopping-strip',restaurant=property==='restaurant';
    const byId = id=>root.getElementById(id);
    const updateImpact=bindImpact(root,property,model,renderScene);
    const canvas = byId('film'), ctx = canvas.getContext('2d');
    const frame = canvas.parentElement, wipe = byId('wipe'), choices = byId('cameraChoices');
    const cameras = factory ? factoryCameras : retail ? retailCameras : restaurantCameras;
    const pictures = {};
    let camera=0, saved, previousChapter=-1;
    const full = factory ? 'factory-scene' : retail ? 'strip-scene' : 'restaurant-scene';
    let stripMarkers;
    if(retail){
      stripMarkers=document.createElement('div');stripMarkers.className='strip-markers';stripMarkers.hidden=true;
      stripMarkers.innerHTML='<span>Controller tripped</span><span>Checkout reset</span>';
      frame.append(stripMarkers);
    }
    for (const key of factory ? [full,full+'-off','conveyor-carton'] : [full,full+'-off']) {
      loadPhoto(key).then(img=>{pictures[key]=img;if(saved)paint();}).catch(()=>{
        byId('shotDetail').textContent='The photographic scene could not load. The equipment comparison and readings below are available.';
      });
    }
    const put = (el,value)=>{if(el.textContent!==value)el.textContent=value;};
    const buttons = cameras.map(([label],i)=>{
      const button=document.createElement('button');button.type='button';button.textContent=label;
      button.setAttribute('aria-pressed',String(i===0));choices.append(button);
      button.addEventListener('click',()=>{setCamera(i);if(retail && i>0)onTenant(i-1);renderScene();});
      return button;
    });
    function setCamera(i){
      camera=i;buttons.forEach((btn,n)=>btn.setAttribute('aria-pressed',String(i===n)));
    }
    if(retail)byId('tenant').addEventListener('change',()=>{setCamera(Number(byId('tenant').value)+1);renderScene();});
    for(const key of ['trigger','hold','restore'])byId(key).addEventListener('click',()=>{
      const cue=presenterCues[saved.chapter];
      onCue(key==='trigger'?cue.start:key==='hold'?cue.middle:cue.end,key==='trigger');
    });
    const updateWipe = ()=>{
      const pct=Number(wipe.value);
      frame.style.setProperty('--wipe',pct+'%');
      wipe.setAttribute('aria-valuetext',pct+' percent without a battery, '+(100-pct)+' percent battery at the main');
      if(saved)paint();
    };
    wipe.addEventListener('input',updateWipe);updateWipe();
    function paint() {
      const lit=pictures[full];if(!lit || root.host.hidden)return;
      const box=canvas.getBoundingClientRect(),ratio=Math.min(window.devicePixelRatio||1,2);
      const w=Math.round(box.width*ratio),h=Math.round(box.height*ratio);if(!w||!h)return;
      if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h;}
      const {chapter,state,progress,reduced}=saved, [,cx,cy,fraction]=cameras[camera];
      const sourceAspect=lit.width/lit.height;
      const fw=fraction,fh=Math.min(1,fw*sourceAspect/(w/h));
      const left=Math.max(0,Math.min(1-fw,cx-fw/2)),top=Math.max(0,Math.min(1-fh,cy-fh/2));
      const destW=w/fw,destH=h/fh;
      function expose(img,alpha=1){
        ctx.globalAlpha=alpha;ctx.drawImage(img,left*img.width,top*img.height,fw*img.width,fh*img.height,0,0,w,h);ctx.globalAlpha=1;
      }
      const scaledX=x=>(x-left)*destW,scaledY=y=>(y-top)*destH;
      function side(index){
        const condition=state.sides[index];
        const dark=retail ? condition.mode==='off' : condition.lights==='Off';
        const dip=retail ? condition.mode==='dim' : condition.lights==='Dimmed';
        const shade=dark ? 1 : dip ? .65 : 0;
        expose(lit);
        if(shade && pictures[full+'-off']){
          ctx.save();
          // Only the grocery case lights dim in the strip dip. A checkout reset leaves the shop lit.
          if(retail && dip){ctx.beginPath();ctx.rect(scaledX(.028),scaledY(.526),.29*destW,.17*destH);ctx.clip();}
          expose(pictures[full+'-off'],retail && dip ? .35 : shade);ctx.restore();
        }
        if(restaurant && index===0 && ((chapter===0 && progress>=timing.dip) || (chapter===2 && progress>=timing.restored))){
          // Mask the monitor glass and show the checkout terminal reboot on the shared timeline.
          ctx.save();ctx.beginPath();
          [[.444,.452],[.503,.453],[.485,.568],[.425,.562]].forEach(([x,y],i)=>i?ctx.lineTo(scaledX(x),scaledY(y)):ctx.moveTo(scaledX(x),scaledY(y)));
          ctx.closePath();ctx.clip();ctx.fillStyle='#17252d';ctx.fill();
          const phase=(progress-(chapter===0?timing.dip:timing.restored))*2;
          ctx.fillStyle='#627e86';ctx.fillRect(scaledX(.448),scaledY(.523),.028*destW,.004*destH);
          ctx.fillStyle='#c1d7d6';ctx.fillRect(scaledX(.448),scaledY(.523),.028*destW*Math.min(.96,.1+phase),.004*destH);ctx.restore();
        }
        if(factory && pictures['conveyor-carton']){
          const carton=pictures['conveyor-carton'];
          const cartonW=.091*destW,cartonH=cartonW*carton.height/carton.width;
          const travel=reduced ? 0 : condition.motion*.137;
          const beltY=scaledY(.646);
          for(let i=-1;i<=6;i++){
            const x=scaledX(i*.225+travel%.225);
            if(x+cartonW<0 || x>w)continue;
            ctx.save();ctx.fillStyle='rgba(12,16,15,.46)';ctx.beginPath();
            ctx.ellipse(x+cartonW*.51,beltY-cartonH*.03,cartonW*.45,cartonH*.055,0,0,Math.PI*2);ctx.fill();
            ctx.filter=dark?'brightness(.17) saturate(.47)':dip?'brightness(.50) saturate(.75)':'brightness(.85)';
            ctx.drawImage(carton,x,beltY-cartonH,cartonW,cartonH);ctx.restore();
          }
        }
      }
      const split=w*Number(wipe.value)/100;
      if(split>0){ctx.save();ctx.beginPath();ctx.rect(0,0,split,h);ctx.clip();side(0);ctx.restore();}
      if(split<w){ctx.save();ctx.beginPath();ctx.rect(split,0,w-split,h);ctx.clip();side(1);ctx.restore();}
    }
    return (chapter,progress,state,reduced,shops)=>{
      saved={chapter,progress,state,reduced};
      updateImpact(chapter,progress,state,shops);
      if(stripMarkers){
        const S=sev();
        stripMarkers.hidden=chapter!==0 || camera!==0 || progress<timing.dip || S==='flicker';
        if(!stripMarkers.hidden){
          const after=progress>=timing.recovered;
          put(stripMarkers.children[0],S==='trip'?(after?'Controller restarting':'Controller tripped'):(after?'Display restarting':'Clinic display reset'));
          put(stripMarkers.children[1],after?'Checkout rebooting':'Checkout reset');
          stripMarkers.children[0].style.left=S==='trip'?'':'91%';
        }
      }
      if(chapter!==previousChapter){
        for(const key of ['trigger','hold','restore'])byId(key).textContent=presenterCues[chapter][key];
        previousChapter=chapter;
      }
      state.sides.forEach((side,i)=>{
        const meter = chapter===1 || (chapter===2 && i===1);
        put(byId(i?'readingOn':'readingOff'),meter?side.value:retail?side.status:side.badge);
      });
      let detail;
      if(chapter===1 && progress>=timing.peak){
        detail=factory?'Both lines use 800 kW. With the battery, 600 kW comes through the meter and 200 kW comes from storage.'
          :retail?'The tenants use 900 kW. With the battery, 650 kW comes through the master meter and 250 kW comes from storage.'
          :'The kitchen, HVAC and refrigeration use 120 kW. At the supported meter, 70 kW comes from the grid and 50 kW from storage.';
      }else if(retail && camera>0){
        const shop=shops[camera-1];
        detail=shop.name+' · Utility only: '+shopDipText(shop,state.stage)+' With support: '+shop.running;
      }else if(factory && camera===1){
        detail='LED high bays · Utility only: '+state.sides[0].lights.toLowerCase()+'. With support: '+state.sides[1].lights.toLowerCase()+'.';
      }else if(factory && camera===2){
        detail='Conveyor drive · Utility only: '+state.sides[0].badge.toLowerCase()+'. With support: '+state.sides[1].badge.toLowerCase()+'.';
      }else if(restaurant){
        const dipHit=chapter===0 && progress>=timing.dip;
        const out=chapter===2 && progress>=timing.outage && progress<timing.restored;
        const returned=chapter===2 && progress>=timing.restored;
        const S=sev(), dipTrip=dipHit&&S==='trip', dipReset=dipHit&&S!=='flicker';
        if(camera===1)detail=out?'The utility-only register is offline. The backed register stays available for orders.':dipReset||returned?'The utility-only register reboots. The supported register kept the current order.':dipHit?'Both registers ride through the flicker.':'Both registers are ready to take an order.';
        else if(camera===2)detail=out||dipTrip?'The utility-only hood needs a restart. The supported exhaust drive keeps running.':dipHit?'The hood fan rides through this dip in both kitchens.':'The hood is part of the illustrated critical load.';
        else if(camera===3)detail=out||dipTrip?'Utility-only refrigeration is interrupted. The backed coolers remain powered.':dipHit?'The coolers ride through this dip in both kitchens.':'The walk-in and reach-in coolers are included in the restaurant’s critical load.';
        else if(camera===4)detail='Dining lights · Utility only: '+state.sides[0].lights.toLowerCase()+'. With support: '+state.sides[1].lights.toLowerCase()+'.';
        else detail=chapter===2?'Backup supplies 60 kW of critical loads: refrigeration, the register, dining lights and hood exhaust.':'Drag the divider across the register or choose a close-up to follow the lunch-service interruption.';
      }else{
        detail=chapter===0?'Drag the divider across the same equipment to compare its response to the dip.':
          chapter===1?'Watch the meter readings above the scene as the property load rises.':
          'Drag the divider to compare utility-only and battery-backed operation during the same interruption.';
      }
      put(byId('shotDetail'),detail);
      paint();
    };
  }

  function mountFactory(root) {
 root.innerHTML=`<style>
:host{color-scheme:light;--ink:#173c3c;--pine:#145c51;--muted:#526664;--bg:#f9f8f2;--line:#d5d9cd;--navy:#10393a;--gold:#e3bd76;--red:#9c492f;--soft:#edf0e8;font-family:"Segoe UI",Arial,sans-serif;color:var(--ink);background:var(--bg)}*{box-sizing:border-box}body{margin:0}button,input{font:inherit}button{cursor:pointer}button:focus-visible,input:focus-visible,a:focus-visible{outline:3px solid #a76c22;outline-offset:3px}
.wrap{width:min(1120px,calc(100% - 48px));margin:auto}.mast{background:#123738;color:white;border-bottom:3px solid #bf9c5c}.mast .wrap{height:43px;display:flex;align-items:center;justify-content:space-between}.brand{font:italic bold 26px Georgia;color:#f2d79d}.brand span,.mast small,.eyebrow,.label{font:700 11px/1.3 "Segoe UI",Arial,sans-serif;letter-spacing:.095em;text-transform:uppercase}.brand span{color:white;vertical-align:4px;letter-spacing:.05em}.mast small{color:#d4dfd6;font-size:10px}
.scene-page{padding:20px 0 27px}.intro{display:grid;grid-template-columns:1fr 170px;align-items:center;gap:20px;margin-bottom:16px}.eyebrow{margin:0 0 4px;color:#38675b}.intro h2{margin:0;font:500 clamp(30px,4.1vw,51px)/1.08 Georgia,serif;letter-spacing:-.043em}.intro p:last-child{margin:7px 0 0;color:var(--muted);font-size:15px}.photo{height:89px;width:100%;object-fit:cover;object-position:50% 72%;border-radius:7px}
.board{background:white;border:1px solid #c9d0c7;border-radius:11px;overflow:hidden;box-shadow:0 4px 18px #16372f0a}.tabs{display:flex;background:#edefe6;border-bottom:1px solid var(--line)}.tabs button{flex:1;border:0;border-right:1px solid #d6dace;background:none;min-height:45px;color:#46615b;font-size:15px;font-weight:650}.tabs button:last-child{border-right:0}.tabs [aria-selected=true]{color:#124d40;box-shadow:inset 0 -3px #237362;background:#dfede4}.tabs button:hover{background:#dce7dc}
.head{padding:16px 21px 11px;display:flex;align-items:flex-end;justify-content:space-between;gap:20px}.head h2{font:500 clamp(23px,2.8vw,33px)/1.15 Georgia,serif;letter-spacing:-.035em;margin:3px 0 0}.sub{font-size:12px;color:#586967;margin:0 0 2px;text-align:right}.status{display:flex;align-items:center;gap:8px}.status:before{content:"";width:8px;height:8px;border-radius:50%;background:#ca9e4f;flex:none}.status strong{font-size:12px;color:#594823}
.twins{padding:0 20px;display:grid;grid-template-columns:1fr 1fr;gap:13px}.card{border:1px solid #d5d9cd;border-radius:8px;overflow:hidden;background:#fdfdf8}.card.support{border-color:#a5c7b8;background:#f7fbf5}.cardtop{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;gap:8px}.card h3{font:650 16px/1.18 "Segoe UI",Arial,sans-serif;margin:0}.badge{white-space:nowrap;padding:3px 7px;border-radius:3px;background:#e2ece3;color:#245a46;font-size:11px;font-weight:650}.badge.stop{background:#f9ded2;color:#7f351e}.badge.hold{background:#f9edcb;color:#705521}
.machine{display:block;width:100%;aspect-ratio:3.4;background:#e8ede7}.measure{padding:9px 12px 12px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:5px 10px}.measure span{color:var(--muted);font-size:12px}.measure b{font-feature-settings:"tnum";font-size:17px;font-weight:650;white-space:nowrap}.track{grid-column:1 / -1;background:#dfe5da;height:6px;border-radius:6px;overflow:hidden}.fill{width:100%;height:100%;background:#516c69;transform-origin:left}.support .fill{background:#21765f}.impact{margin:11px 20px 0;padding:10px 13px;border-left:3px solid #c8a565;background:#f5f3e8;line-height:1.4;font-size:14px;min-height:40px}
.controls{display:flex;gap:13px;align-items:center;padding:13px 20px 15px}.action{border:1px solid #0e4841;background:#18564d;border-radius:5px;color:white;padding:8px 12px;font-weight:650;font-size:13px;min-width:82px}.controls label{position:absolute;clip-path:inset(100%);width:1px;height:1px;overflow:hidden}.controls input{flex:1;min-width:35px;accent-color:var(--pine);cursor:pointer}.clock{white-space:nowrap;color:var(--muted);font-size:12px;font-variant-numeric:tabular-nums;min-width:6em;text-align:right}.next{border:0;background:transparent;color:#175949;font-size:13px;font-weight:700;padding:8px 0 8px 10px}.ask{display:flex;gap:12px;align-items:center;background:var(--navy);color:#fff;padding:13px 20px}.ask .label{color:#e8cd93;white-space:nowrap}.ask strong{font-weight:550;font-size:15px}.evidence{padding:13px 0 0;display:grid;grid-template-columns:155px 1fr;gap:15px}.evidence .label{color:#665434}.evidence p{line-height:1.45;font-size:12px;color:#52605c;margin:0}.evidence a{color:#215d4e;text-underline-offset:2px}.note{margin:7px 0 0;font-size:11px;color:var(--muted)}
@media(max-width:820px){.wrap{width:calc(100% - 28px)}.intro{grid-template-columns:1fr 120px}.photo{height:78px}.head{align-items:flex-start;gap:6px}.sub{max-width:150px}.cardtop{align-items:flex-start;flex-direction:column;gap:5px}.card h3{font-size:15px}}
@media(max-width:560px){.scene-page{padding-top:12px}.wrap{width:calc(100% - 18px)}.intro{display:block;margin:0 2px 12px}.photo{display:none}.intro p:last-child{font-size:13px}.tabs button{font-size:12px}.head{display:block;padding:13px 11px 9px}.sub{text-align:left;max-width:none;font-size:11px;margin:4px 0 0}.twins{padding:0 10px;gap:7px}.cardtop{padding:7px}.badge{white-space:normal;font-size:10px}.card h3{font-size:13px}.machine{aspect-ratio:2.5}.measure{display:flex;flex-wrap:wrap;align-items:center;padding:7px;gap:3px}.measure b{font-size:14px}.measure span{width:100%;font-size:10px}.track{width:100%;height:4px}.impact{margin:9px 10px 0;font-size:12px;padding:8px}.controls{padding:9px 10px;gap:6px;flex-wrap:wrap}.next{font-size:12px}.clock{min-width:0}.action{min-width:57px;padding:7px;font-size:12px}.ask{display:block;padding:9px 11px}.ask strong{display:block;font-size:13px}.evidence{display:block;padding:10px 3px}.evidence p{margin-top:4px}.brand span,.mast small{font-size:9px}}
.lights{display:flex;align-items:center;justify-content:space-between;gap:5px;padding:5px 12px;background:#eef1e8;color:#394d48;font-size:12px}.lights b{font-weight:650}.lights b:before{content:"";display:inline-block;margin-right:5px;width:8px;height:8px;border-radius:50%;background:#f1d681;border:1px solid #806b38}.lights b[data-mode="Off"]:before{background:#475752;border-color:#475752}.lights b[data-mode="Dimmed"]:before{background:#a59369}@media(max-width:560px){.lights{font-size:10px;padding:5px 6px}.lights b:before{width:6px;height:6px;margin-right:3px}}

.feeder-context{background:#153b37;color:#f4f6ee;padding:12px 17px 10px;font:14px/1.4 "Segoe UI",Arial,sans-serif}
.feeder-header{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.feeder-header h3{font:500 22px/1.14 Georgia,serif;margin:0;color:#fff}
.feeder-header span{font-size:11px;color:#e7d3a3}.feeder-header select{font:inherit;font-size:11px;color:#173c3c;background:#f4f6ee;border:1px solid #cfae70;border-radius:4px;padding:1px 4px;margin-left:2px}
.feeder-layout{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(160px,1fr);gap:20px;align-items:center;margin-top:3px}
.network{display:block;width:100%;max-height:103px}.wires{stroke:#83c9b4}.server{stroke:#e7be80}.home-window{fill:#efcf78}
.node-labels{fill:#e8eee8;font:600 12px "Segoe UI",Arial,sans-serif}
.factory-view .factory-symbol,.strip-view .strip-symbol,.restaurant-view .restaurant-symbol{stroke:#ffdf83}.factory-view .factory-name,.strip-view .strip-name,.restaurant-view .restaurant-name{fill:#ffdf83}
.feeder-context[data-mode=dip] .wires{stroke:#c7a56b}.feeder-context[data-mode=dip] .home-window{fill:#9e9271}
.feeder-context[data-mode=out] .wires,.feeder-context[data-mode=out] .server{stroke:#81958e}
.feeder-context[data-mode=out] .home-window{fill:#435b53}
.traces{min-width:0;border-left:1px solid #45645c;padding-left:18px}.traces div{display:flex;justify-content:space-between;gap:6px;align-items:baseline;font-size:12px;color:#f1f4eb}
.traces b{font-size:11px;color:#e9d59f}.traces svg{display:block;width:100%;height:16px;margin:1px 0 3px;overflow:visible}
.traces path{fill:none;stroke-width:2;vector-effect:non-scaling-stroke}.traces .guide{stroke:#3e5e55;stroke-width:1}
.load-trace{stroke:#e9bb77}.volt-trace{stroke:#96d6be}.load-dot{fill:#e9bb77}.volt-dot{fill:#96d6be}
.macro-note{margin:6px 0 0;font-size:12px;color:#e4eae2}.conditions{font-size:12px;color:#486056;line-height:1.45;margin:10px 2px 0}
.home-reading{display:flex;gap:7px;align-items:baseline;flex-wrap:wrap;margin:5px 0 0;font-size:12px;color:#c6d9cf}.home-reading b{color:#fff;border-left:2px solid #cfae70;padding-left:7px}
@media(max-width:620px){.feeder-layout{grid-template-columns:1fr;gap:2px}.feeder-context{padding:10px}.network{max-height:85px}.traces{padding:0;border:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:auto 15px;column-gap:20px;grid-auto-flow:column}.traces svg{height:13px}.traces div,.traces b{font-size:10px}.feeder-header h3{font-size:20px}.macro-note{font-size:11px}.node-labels{font-size:14px}}

:host{display:block;background:transparent}.wrap{width:100%;margin:0}.scene-page{padding-bottom:0}.cinema{background:#f4f3e9;border-bottom:1px solid #cdd6c9;color:#193d34;font:14px/1.4 "Segoe UI",Arial,sans-serif}
.scene-readings{display:grid;grid-template-columns:1fr 1fr;background:#243731;color:#fff}
.scene-readings>div{padding:8px 15px;display:flex;align-items:baseline;gap:8px;justify-content:space-between}
.scene-readings>div+div{background:#134638;border-left:1px solid #607c70}
.scene-readings span{font-weight:650;font-size:14px}.scene-readings strong{font-size:13px;color:#ffdfa6;text-align:right;font-variant-numeric:tabular-nums}
.comparison-frame{position:relative;isolation:isolate;background:#18251f;aspect-ratio:2.9;touch-action:pan-y}
.strip-view .comparison-frame{aspect-ratio:3.02}
#film{width:100%;height:100%;display:block}.wipe-line{position:absolute;z-index:1;inset:0 auto 0 var(--wipe,50%);border-left:2px solid white;pointer-events:none;filter:drop-shadow(0 1px 2px #000a)}
.wipe-line span{position:absolute;left:-1px;top:52%;transform:translate(-50%,-50%);border-radius:50%;width:35px;height:35px;background:#fff;color:#184438;display:grid;place-content:center;font:bold 20px/1 Georgia;white-space:pre;box-shadow:0 2px 9px #0005}
#wipe{appearance:none;-webkit-appearance:none;position:absolute;inset:0;z-index:2;margin:0;display:block;width:100%;height:100%;background:transparent;border:0;cursor:ew-resize;outline-offset:-4px}
#wipe::-webkit-slider-runnable-track{height:100%;background:transparent}#wipe::-webkit-slider-thumb{-webkit-appearance:none;width:1px;height:100%;opacity:0}#wipe::-moz-range-track{height:100%;background:transparent}#wipe::-moz-range-thumb{width:1px;height:1px;opacity:0}
#wipe:focus-visible{outline:3px solid #ffc460}
.camera-tools{display:flex;align-items:baseline;gap:12px;padding:10px 15px 2px;flex-wrap:wrap}.camera-tools>span{font-size:12px;font-weight:650;color:#41584e}
#cameraChoices,.cues{display:flex;flex-wrap:wrap;gap:6px}.cinema button{cursor:pointer;font:600 13px/1.2 "Segoe UI",Arial,sans-serif;border-radius:5px;min-height:34px;padding:7px 12px}
#cameraChoices button{border:1px solid #c5cec1;background:#fffef8;color:#385448}#cameraChoices [aria-pressed=true]{background:#e0e9dd;border-color:#5a7d67;color:#163e30}
.shot-detail{padding:0 15px;margin:6px 0;color:#43594f;font-size:13px}
.cues{padding:5px 15px 12px}.cues button{border:1px solid #a5b7a9;background:transparent;color:#264e40}#trigger{border-color:#155840;background:#155840;color:#fff}
.cinema-hint{font-size:12px;line-height:1.4;color:#546259;margin:6px 2px}
.scene-page .photo{display:none}.factory-view .intro{display:block}.scene-page .intro h2{font-size:clamp(26px,3.3vw,39px)}.scene-page .intro{margin-bottom:10px}
.scene-page .controls{border-bottom:1px solid #d2d9ce;padding-top:8px;padding-bottom:8px}
@media(max-width:590px){.scene-readings>div{display:block;padding:5px 9px}.scene-readings span,.scene-readings strong{display:block;font-size:12px;text-align:left}.factory-view .comparison-frame{aspect-ratio:2.15}.strip-view .comparison-frame{aspect-ratio:2.85}.camera-tools{gap:3px 8px;padding:6px 8px 0}.shot-detail{padding:0 8px;font-size:12px}.cues{padding:3px 8px 7px}.cinema button{min-height:35px;font-size:12px;padding:6px 8px}.wipe-line span{width:28px;height:28px}.scene-page .controls{padding:8px}.camera-tools>span{font-size:11px}}
.live-pair{display:grid;grid-template-columns:minmax(0,1.85fr) minmax(285px,1fr);align-items:stretch}
.lens{min-width:0}.outcome{background:#fffdf3;border-left:1px solid #d2d6c7;padding:16px 17px;min-width:0}
.outcome [hidden]{display:none!important}.outcome h3{margin:0;color:#143f33;font:500 clamp(22px,2.3vw,31px)/1.06 Georgia,serif}
.outcome .receipt-sub{font-size:13px;color:#526357;margin:5px 0 12px}
.receipt{width:100%;border-collapse:collapse;font:13px/1.35 "Segoe UI",Arial,sans-serif;font-variant-numeric:tabular-nums;color:#1b3730}
.receipt th,.receipt td{padding:6px 0;border:0;text-align:right}.receipt th:first-child{text-align:left}.receipt tbody th{font-weight:600}
.receipt thead th{color:#50665a;border-block:1px solid #cbd3c4;font-weight:550;font-size:11px}
.receipt td:last-child{font-weight:700}.result-line{border-top:1px dashed #9caa99;margin-top:7px;padding-top:9px;display:flex;flex-direction:column;gap:2px}
.result-line span{font:600 13px/1.25 "Segoe UI",Arial,sans-serif;color:#335744}.result-line strong{font:600 clamp(28px,3.5vw,43px)/1.03 Georgia,serif;color:#12583d;font-variant-numeric:tabular-nums}
.outcome .bill-math{margin:4px 0;color:#304f3b;font-size:12px}.outcome .receipt-note{margin:6px 0 0;color:#4e5f50;font:12px/1.4 "Segoe UI",Arial,sans-serif}
.bill-assumptions{font:12px/1.4 "Segoe UI",Arial,sans-serif;margin-top:9px}.bill-assumptions summary{cursor:pointer;color:#28503b;font-weight:650}
.rate-entry,.peak-entry{display:flex;align-items:center;gap:7px;margin-top:7px}.rate-entry input{width:78px;color:#173c30;padding:3px 7px}.peak-entry{align-items:baseline}.bill-assumptions p{margin:6px 0 0}
.impact-readings{margin:10px 0}.impact-readings div{border-bottom:1px solid #d9dfd0;padding:5px 0}.impact-readings dt{font-size:11px;font-weight:650;color:#556b5a}.impact-readings dd{margin:2px 0;font-size:14px;color:#193d31}
@media(max-width:740px){.live-pair{grid-template-columns:1fr}.outcome{border-left:0;border-block:1px solid #d2d6c7;padding:11px 14px}.outcome .result-line{flex-direction:row;align-items:baseline;justify-content:space-between;gap:8px}.receipt th,.receipt td{padding:4px 0}}
.strip-markers{position:absolute;inset:0;pointer-events:none;clip-path:inset(0 calc(100% - var(--wipe,50%)) 0 0)}
.strip-markers span{position:absolute;top:72%;left:17%;transform:translateX(-50%);padding:2px 5px;background:#382c22ee;border:1px solid #e7c087;border-radius:3px;color:#fff;font:600 clamp(8px,1vw,12px)/1.2 "Segoe UI",Arial,sans-serif;white-space:nowrap}
.strip-markers span+span{left:42%}
.feeder-context .home-reading{align-items:baseline;margin:7px 0 0;padding:6px 9px;background:#234a40;color:#f2f3e5;border-radius:4px;font-size:13px}
.feeder-context[data-mode=dip] .home-reading,.feeder-context[data-mode=out] .home-reading{background:#4d4432}

</style><div class="wrap scene-page factory-view"><div class="intro"><div><h2>A battery at the factory main</h2><p>Watch the same production line face each event with and without battery support.</p></div><img class="photo" alt="Illustrative factory battery beside the main service"></div>
<section class="board" aria-label="Factory comparison"><section class="feeder-context" aria-label="Illustrative shared feeder">
  <div class="feeder-header"><h3>At the shared feeder</h3><span>Illustrative network</span></div>
  <div class="feeder-layout">
    <svg class="network" viewBox="0 0 510 115" role="img" aria-label="A substation feeds a campus, a factory, a shopping strip, a standalone restaurant and homes on separate service connections.">
      <g class="wires" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <path d="M50 51 H470 M50 51 V35 M150 51 V35 M222 51 V68 M305 51 V68 M390 51 V68 M470 51 V68"/>
      </g>
      <g fill="none" stroke="#d1e1d8" stroke-width="2.2" stroke-linejoin="round">
        <g transform="translate(38 7)"><path d="M0 26h25M3 25l5-18h8l6 18M2 12h20M6 7h12M8 3v4m8-4v4M7 17h12"/></g>
        <g transform="translate(135 5)"><rect x="0" y="4" width="32" height="23" rx="2"/><path d="M4 10h23M4 16h23M4 22h23" class="server"/></g>
        <g transform="translate(205 66)" class="factory-symbol"><path d="M1 26V13l10-6v7l10-6v6h4l1-13h6l1 25z"/><path d="M5 20h4m4 0h4m4 0h4"/></g>
        <g transform="translate(288 67)" class="strip-symbol"><path d="M2 11l3-7h26l3 7zM4 12v13h28V12M9 15v6m7-6v6m6-6v10"/></g>
        <g transform="translate(378 68)" class="restaurant-symbol"><path d="M1 9l4-7h16l4 7zM3 9v15h20V9M9 24v-7h8v7M6 12h3m6 0h3"/></g>
        <g transform="translate(452 66)"><path d="M0 14l10-9 10 9m-17-2v14h14V12m3 2 8-7 9 8m-16 0v11h13V13"/><path class="home-window" stroke="none" d="M6 17h5v5H6zm18 1h5v5h-5z"/></g>
      </g>
      <g class="node-labels" text-anchor="middle"><text x="50" y="74">Substation</text><text x="150" y="74">Large-load campus</text><text x="222" y="109" class="factory-name">Factory</text><text x="305" y="109" class="strip-name">Shopping strip</text><text x="390" y="109" class="restaurant-name">Restaurant</text><text x="470" y="109">Homes</text></g>
    </svg>
    <div class="traces">
      <div><span>Campus grid draw</span><b id="macroLoad"></b></div>
      <svg viewBox="0 0 244 22" preserveAspectRatio="none" aria-hidden="true"><path class="guide" d="M0 18H244"/><path id="macroLoadPath" class="load-trace"/><circle id="macroLoadDot" r="2.8" class="load-dot"/></svg>
      <div><span>Shared feeder voltage</span><b id="macroVolt"></b></div>
      <svg viewBox="0 0 244 22" preserveAspectRatio="none" aria-hidden="true"><path class="guide" d="M0 18H244"/><path id="macroVoltPath" class="volt-trace"/><circle id="macroVoltDot" r="2.8" class="volt-dot"/></svg>
    </div>
  </div>
  <p class="home-reading">Homes on this feeder <b id="macroHomes" role="status"></b></p>
  <p class="macro-note" id="macroNote"></p>
</section>
<nav class="tabs" role="tablist" aria-label="Factory events">
<button type="button" role="tab" id="tab-0" aria-controls="event" aria-selected="true">Voltage dip</button><button type="button" role="tab" id="tab-1" aria-controls="event" aria-selected="false" tabindex="-1">Demand peak</button><button type="button" role="tab" id="tab-2" aria-controls="event" aria-selected="false" tabindex="-1">Utility outage</button></nav>
<div id="event" role="tabpanel" aria-labelledby="tab-0"><div class="controls"><button class="action" id="play" type="button">Pause</button><label for="seek">Event timeline</label><input id="seek" type="range" min="0" max="1000" value="0"><span class="clock" id="clock"></span><button class="next" id="next" type="button">Next event →</button></div><section class="cinema" aria-label="Interactive property comparison">
  <div class="live-pair">
  <div class="lens">
  <div class="scene-readings">
    <div><span>Without a battery</span><strong id="readingOff"></strong></div>
    <div><span>Battery at the main</span><strong id="readingOn"></strong></div>
  </div>
  <div class="comparison-frame">
    <canvas id="film" aria-hidden="true"></canvas>
    <div class="wipe-line" aria-hidden="true"><span>‹ ›</span></div>
    <input id="wipe" type="range" min="0" max="100" value="50" aria-label="Compare the same scene. Move the divider to reveal either power condition.">
  </div>
  <div class="camera-tools"><span>Inspect</span><div id="cameraChoices" role="group" aria-label="Choose a camera view"></div></div>
  <p id="shotDetail" class="shot-detail"></p>
  </div>
  <aside class="outcome" aria-label="Illustrative customer impact">
    <section id="billPanel" aria-labelledby="billTitle">
      <h3 id="billTitle">Sample electric bill</h3>
      <p class="receipt-sub">Monthly demand charge</p>
      <table class="receipt"><thead><tr><th scope="col">Service</th><th scope="col">Billed peak</th><th scope="col">Charge</th></tr></thead>
        <tbody><tr><th scope="row">Utility only</th><td id="billBaseKw"></td><td id="billBaseCost"></td></tr>
        <tr><th scope="row">With battery</th><td id="billWithKw"></td><td id="billWithCost"></td></tr></tbody>
      </table>
      <div class="result-line"><span>Illustrative savings this month</span><strong id="billSaving"></strong></div>
      <p id="billMath" class="bill-math"></p>
      <p id="billStatus" class="receipt-note"></p>
      <details class="bill-assumptions"><summary>Bill assumptions</summary>
        <label class="rate-entry">Demand rate ($/kW)<input id="billRate" type="number" min="0" step="0.01" value="15"></label>
        <label class="peak-entry"><input id="otherPeak" type="checkbox"> Another interval reached the utility-only peak in both cases.</label>
        <p>Highest completed 15-minute interval sets the monthly demand charge in this example. Energy charges, recharge costs, taxes and other fees are outside this bill excerpt.</p>
      </details>
    </section>
    <section id="operationsPanel" aria-labelledby="operationsTitle" hidden>
      <h3 id="operationsTitle">Operating impact</h3>
      <p class="receipt-sub" id="impactKind"></p>
      <div class="result-line"><strong id="impactMetric"></strong><span id="impactMeaning"></span></div>
      <dl class="impact-readings"><div><dt>Utility only</dt><dd id="impactWithout"></dd></div><div><dt>With battery</dt><dd id="impactWith"></dd></div></dl>
      <p id="impactNote" class="receipt-note"></p>
    </section>
  </aside></div>
  <div class="cues" role="group" aria-label="Presenter event controls">
    <button type="button" id="trigger"></button><button type="button" id="hold"></button><button type="button" id="restore"></button>
  </div>
</section>
<div class="head"><div><div class="status"><strong id="phase" aria-live="polite"></strong></div><h2 id="title"></h2></div><p class="sub">Illustrative event · time compressed</p></div>
<p class="impact" id="impact"></p>

<div class="ask"><span class="label">At your facility</span><strong id="question"></strong></div></div></section>
<p class="conditions">These photorealistic scenes are generated illustrations. The supported view assumes the battery and its controls can carry the stated load, ride through the dip within equipment tolerances, and supply the site independently during the outage. The traces are illustrative.</p><aside class="evidence"><div class="label">Documented evidence</div><p>ERCOT measured a roughly 50 MW swing at a Texas crypto-mining site’s grid connection. EPRI describes how rapid data-center load changes can cause local flicker. The factory outcomes above use example assumptions. <a href="https://pnnldoc.pnnl.gov/main/publications/external/technical_reports/PNNL-39191.pdf#page=14" target="_blank" rel="noopener">Texas field record</a> · <a href="https://www.epri.com/research/products/3002037176" target="_blank" rel="noopener">EPRI study</a></p></aside>
</div>`;
 root.querySelector('.photo').remove();
 const drawFeeder=bindFeeder(root,()=>render());

const $=id=>root.getElementById(id);
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const chapters=[
  {tab:'Voltage dip',title:'A dip on the shared feeder reaches the production line',question:'If a drive trips, how long does your line take to restart?',duration:11000},
  {tab:'Demand peak',title:'The same machines can set a lower metered peak',question:'What typically sets your highest billed demand?',duration:12500},
  {tab:'Utility outage',title:'Stored energy buys operating time',question:'How much time would the whole factory need to keep operating?',duration:13500}
];
const tabs=[...root.querySelectorAll('[role=tab]')];
let chapter=0,progress=0,playing=false,previous=0,request=0;
const clamp=n=>Math.max(0,Math.min(1,n));
function side(badge,tone,label,value,fraction,motion,battery=false,lights='On'){return {badge,tone,label,value,fraction:clamp(fraction),motion,battery,lights};}
function readEvent(i,x){
  if(i===0){
    const hit=timing.dip,recover=timing.recovered,hitYet=x>=hit,dip=hitYet&&x<recover;
    const S=sev(), trip=S==='trip';
    const baseBadge=!hitYet?'Line running':trip?'Restart required':dip?(S==='dim'?'Running · lights dim':'Running · flicker'):'Line running';
    const baseline=side(baseBadge,trip&&hitYet?'stop':'','Voltage at the line',dip?feeder().pct+'% of normal':'Normal',dip?feeder().pct/100:1,trip?Math.min(x,hit)*4.4:x*4.4,false,dip?(S==='flicker'?'Flicker':'Dimmed'):'On');
    const supported=side(hitYet?'Rides through':'Line running','','Voltage at the line','Normal',1,x*4.4,dip);
    const impactDip={trip:'Voltage sags below the drive’s trip point and stays there. The line stops and needs a restart. Behind the battery, the cartons keep moving.',
      dim:'High bays dim for about a minute and the refrigeration controller resets; the conveyor drive rides through. Behind the battery, nothing changes.',
      flicker:'Lights flicker for a moment. Nothing trips. The battery mainly buys steadier light.'}[S];
    const impactAfter={trip:'The high bays return to full brightness on utility power. The unsupported line still needs a restart. The supported line kept moving.',
      dim:'Utility voltage is back. The controller is restarting; the line never stopped. Behind the battery, nothing happened at all.',
      flicker:'Utility voltage is back. Both lines ran through it.'}[S];
    return {phase:!hitYet?'Utility normal':dip?'Voltage dip · slowed for viewing':'Utility voltage restored',
      time:!hitYet?'Before the dip':dip?'During the dip':'After the dip',
      impact:!hitYet?'Both lines are running under LED high bays. Watch the lights and cartons when the utility voltage dips.':dip?impactDip:impactAfter,
      sides:[baseline,supported]};
  }
  if(i===1){
    const hit=timing.peak,run=clamp((x-hit)/(1-hit)),active=x>=hit,used=200*run;
    return {phase:active?(x===1?'Peak hour complete':'Peak demand · battery discharging'):'Before the peak',time:active?Math.round(run*60)+' / 60 min':'Before the peak',
      impact:active?'The factory uses 800 kW in both cases. The battery supplies 200 kW, holding grid demand to 600 kW. Stored energy used: '+Math.round(used)+' kWh. Bill savings depend on whether this interval sets the billed peak.':'Later, both lines are running again at 400 kW. Several machines are about to run together for an hour. The battery has 600 kWh available to deliver.',
      sides:[side('Line running','','Utility meter',active?'800 kW':'400 kW',active?1:.5,x*5.2),side(active?'Sharing the peak':'Line running','','Utility meter',active?'600 kW':'400 kW',active?.75:.5,x*5.2,active)]};
  }
  const outageStart=timing.outage,gridReturn=timing.restored,outageMinutes=30,siteKW=400,startingKWh=400;
  const elapsedMinutes=outageMinutes*clamp((x-outageStart)/(gridReturn-outageStart));
  const reserve=startingKWh-siteKW*elapsedMinutes/60;
  const before=x<outageStart,restored=x>=gridReturn,onBackup=!before&&!restored;
  return {phase:before?'Utility normal':restored?'Grid restored · battery on standby':'Utility outage · factory on stored energy',
    time:before?'Before outage':restored?'30 min · grid restored':Math.floor(elapsedMinutes+.000001)+' min into outage',
    impact:before?'After peak shaving, 400 kWh remains for backup. The example’s 400 kW whole-factory load includes the production line and its LED high bays.':restored?'The grid returns after 30 minutes. The unsupported lights relight, but the line needs a restart. The supported lights and conveyor stayed on, with 200 kWh still in reserve.':'The unsupported high bays go dark and the line stops. The battery keeps the whole factory lit and running at 400 kW. Stored energy used so far: '+Math.round(startingKWh-reserve)+' kWh.',
    sides:[side(before?'Line running':restored?'Restart required':'Line stopped',before?'':'stop','Utility service',before?'Available':restored?'Restored':'Offline',onBackup?0:1,Math.min(x,outageStart)*5.4,false,onBackup?'Off':'On'),
      side(before?'Line running':restored?'Back on grid':'On backup',onBackup?'hold':'','Battery reserve',Math.round(reserve)+' kWh',reserve/startingKWh,x*5.4,onBackup)]};
}
function render(){
 if(root.host.hidden)return;
 drawFeeder(chapter,progress);
  const state=readEvent(chapter,progress);
 present(chapter,progress,state,reduced.matches,null);
  if($('phase').textContent!==state.phase)$('phase').textContent=state.phase;
  $('clock').textContent=state.time;$('impact').textContent=state.impact;
  $('seek').value=Math.round(progress*1000);$('seek').setAttribute('aria-valuetext',state.time);
  $('play').textContent=playing?'Pause':progress>=1?'Replay':'Play';
}
function tick(now){
  if(!playing)return;
  progress=clamp(progress+(now-previous)/chapters[chapter].duration);previous=now;
  if(progress>=1)playing=false;render();
  if(playing)request=requestAnimationFrame(tick);
}
function stop(){playing=false;cancelAnimationFrame(request);}
function start(){stop();if(progress>=1)progress=0;playing=true;previous=performance.now();render();request=requestAnimationFrame(tick);}
function select(index, autoplay=true){
  stop();chapter=index;progress=0;
  tabs.forEach((t,i)=>{t.tabIndex=i===index?0:-1;t.setAttribute('aria-selected',String(i===index));});
  $('event').setAttribute('aria-labelledby',tabs[index].id);
  $('title').textContent=chapters[index].title;$('question').textContent=chapters[index].question;
  $('next').textContent=index===2?'First event ↺':'Next: '+chapters[index+1].tab+' →';render();
  if(autoplay && !reduced.matches)start();
}
$('play').addEventListener('click',()=>{if(playing){stop();render();}else start();});
$('seek').addEventListener('input',()=>{stop();progress=Number($('seek').value)/1000;render();});
$('next').addEventListener('click',()=>{select((chapter+1)%3);tabs[chapter].focus();});
tabs.forEach((tab,i)=>{tab.addEventListener('click',()=>select(i));tab.addEventListener('keydown',e=>{const positions={ArrowLeft:(i+2)%3,ArrowRight:(i+1)%3,Home:0,End:2};if(e.key in positions){e.preventDefault();select(positions[e.key]);tabs[chapter].focus();}});});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();render();}});
reduced.addEventListener('change',()=>{if(reduced.matches)stop();render();});
const present=bindPresentation(root,"factory",(point,autoplay)=>{
    stop();progress=point;
    if(autoplay && !reduced.matches)start();else render();
  },null,render,readEvent);
window.addEventListener('resize',render);

 return {
   pause(){stop();render();},
   select,
   snapshot(){return {chapter,progress,playing};},
   restore(state){
     select(state.chapter,false);
     progress=state.progress;
     if(state.playing && !reduced.matches)start();
     else render();
   }
 };
}

  function mountRestaurant(root) {
 root.innerHTML=`<style>
:host{color-scheme:light;--ink:#173c3c;--pine:#145c51;--muted:#526664;--bg:#f9f8f2;--line:#d5d9cd;--navy:#10393a;--gold:#e3bd76;--red:#9c492f;--soft:#edf0e8;font-family:"Segoe UI",Arial,sans-serif;color:var(--ink);background:var(--bg)}*{box-sizing:border-box}body{margin:0}button,input{font:inherit}button{cursor:pointer}button:focus-visible,input:focus-visible,a:focus-visible{outline:3px solid #a76c22;outline-offset:3px}
.wrap{width:min(1120px,calc(100% - 48px));margin:auto}.mast{background:#123738;color:white;border-bottom:3px solid #bf9c5c}.mast .wrap{height:43px;display:flex;align-items:center;justify-content:space-between}.brand{font:italic bold 26px Georgia;color:#f2d79d}.brand span,.mast small,.eyebrow,.label{font:700 11px/1.3 "Segoe UI",Arial,sans-serif;letter-spacing:.095em;text-transform:uppercase}.brand span{color:white;vertical-align:4px;letter-spacing:.05em}.mast small{color:#d4dfd6;font-size:10px}
.scene-page{padding:20px 0 27px}.intro{display:grid;grid-template-columns:1fr 170px;align-items:center;gap:20px;margin-bottom:16px}.eyebrow{margin:0 0 4px;color:#38675b}.intro h2{margin:0;font:500 clamp(30px,4.1vw,51px)/1.08 Georgia,serif;letter-spacing:-.043em}.intro p:last-child{margin:7px 0 0;color:var(--muted);font-size:15px}.photo{height:89px;width:100%;object-fit:cover;object-position:50% 72%;border-radius:7px}
.board{background:white;border:1px solid #c9d0c7;border-radius:11px;overflow:hidden;box-shadow:0 4px 18px #16372f0a}.tabs{display:flex;background:#edefe6;border-bottom:1px solid var(--line)}.tabs button{flex:1;border:0;border-right:1px solid #d6dace;background:none;min-height:45px;color:#46615b;font-size:15px;font-weight:650}.tabs button:last-child{border-right:0}.tabs [aria-selected=true]{color:#124d40;box-shadow:inset 0 -3px #237362;background:#dfede4}.tabs button:hover{background:#dce7dc}
.head{padding:16px 21px 11px;display:flex;align-items:flex-end;justify-content:space-between;gap:20px}.head h2{font:500 clamp(23px,2.8vw,33px)/1.15 Georgia,serif;letter-spacing:-.035em;margin:3px 0 0}.sub{font-size:12px;color:#586967;margin:0 0 2px;text-align:right}.status{display:flex;align-items:center;gap:8px}.status:before{content:"";width:8px;height:8px;border-radius:50%;background:#ca9e4f;flex:none}.status strong{font-size:12px;color:#594823}
.twins{padding:0 20px;display:grid;grid-template-columns:1fr 1fr;gap:13px}.card{border:1px solid #d5d9cd;border-radius:8px;overflow:hidden;background:#fdfdf8}.card.support{border-color:#a5c7b8;background:#f7fbf5}.cardtop{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;gap:8px}.card h3{font:650 16px/1.18 "Segoe UI",Arial,sans-serif;margin:0}.badge{white-space:nowrap;padding:3px 7px;border-radius:3px;background:#e2ece3;color:#245a46;font-size:11px;font-weight:650}.badge.stop{background:#f9ded2;color:#7f351e}.badge.hold{background:#f9edcb;color:#705521}
.machine{display:block;width:100%;aspect-ratio:3.4;background:#e8ede7}.measure{padding:9px 12px 12px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:5px 10px}.measure span{color:var(--muted);font-size:12px}.measure b{font-feature-settings:"tnum";font-size:17px;font-weight:650;white-space:nowrap}.track{grid-column:1 / -1;background:#dfe5da;height:6px;border-radius:6px;overflow:hidden}.fill{width:100%;height:100%;background:#516c69;transform-origin:left}.support .fill{background:#21765f}.impact{margin:11px 20px 0;padding:10px 13px;border-left:3px solid #c8a565;background:#f5f3e8;line-height:1.4;font-size:14px;min-height:40px}
.controls{display:flex;gap:13px;align-items:center;padding:13px 20px 15px}.action{border:1px solid #0e4841;background:#18564d;border-radius:5px;color:white;padding:8px 12px;font-weight:650;font-size:13px;min-width:82px}.controls label{position:absolute;clip-path:inset(100%);width:1px;height:1px;overflow:hidden}.controls input{flex:1;min-width:35px;accent-color:var(--pine);cursor:pointer}.clock{white-space:nowrap;color:var(--muted);font-size:12px;font-variant-numeric:tabular-nums;min-width:6em;text-align:right}.next{border:0;background:transparent;color:#175949;font-size:13px;font-weight:700;padding:8px 0 8px 10px}.ask{display:flex;gap:12px;align-items:center;background:var(--navy);color:#fff;padding:13px 20px}.ask .label{color:#e8cd93;white-space:nowrap}.ask strong{font-weight:550;font-size:15px}.evidence{padding:13px 0 0;display:grid;grid-template-columns:155px 1fr;gap:15px}.evidence .label{color:#665434}.evidence p{line-height:1.45;font-size:12px;color:#52605c;margin:0}.evidence a{color:#215d4e;text-underline-offset:2px}.note{margin:7px 0 0;font-size:11px;color:var(--muted)}
@media(max-width:820px){.wrap{width:calc(100% - 28px)}.intro{grid-template-columns:1fr 120px}.photo{height:78px}.head{align-items:flex-start;gap:6px}.sub{max-width:150px}.cardtop{align-items:flex-start;flex-direction:column;gap:5px}.card h3{font-size:15px}}
@media(max-width:560px){.scene-page{padding-top:12px}.wrap{width:calc(100% - 18px)}.intro{display:block;margin:0 2px 12px}.photo{display:none}.intro p:last-child{font-size:13px}.tabs button{font-size:12px}.head{display:block;padding:13px 11px 9px}.sub{text-align:left;max-width:none;font-size:11px;margin:4px 0 0}.twins{padding:0 10px;gap:7px}.cardtop{padding:7px}.badge{white-space:normal;font-size:10px}.card h3{font-size:13px}.machine{aspect-ratio:2.5}.measure{display:flex;flex-wrap:wrap;align-items:center;padding:7px;gap:3px}.measure b{font-size:14px}.measure span{width:100%;font-size:10px}.track{width:100%;height:4px}.impact{margin:9px 10px 0;font-size:12px;padding:8px}.controls{padding:9px 10px;gap:6px;flex-wrap:wrap}.next{font-size:12px}.clock{min-width:0}.action{min-width:57px;padding:7px;font-size:12px}.ask{display:block;padding:9px 11px}.ask strong{display:block;font-size:13px}.evidence{display:block;padding:10px 3px}.evidence p{margin-top:4px}.brand span,.mast small{font-size:9px}}
.lights{display:flex;align-items:center;justify-content:space-between;gap:5px;padding:5px 12px;background:#eef1e8;color:#394d48;font-size:12px}.lights b{font-weight:650}.lights b:before{content:"";display:inline-block;margin-right:5px;width:8px;height:8px;border-radius:50%;background:#f1d681;border:1px solid #806b38}.lights b[data-mode="Off"]:before{background:#475752;border-color:#475752}.lights b[data-mode="Dimmed"]:before{background:#a59369}@media(max-width:560px){.lights{font-size:10px;padding:5px 6px}.lights b:before{width:6px;height:6px;margin-right:3px}}

.feeder-context{background:#153b37;color:#f4f6ee;padding:12px 17px 10px;font:14px/1.4 "Segoe UI",Arial,sans-serif}
.feeder-header{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.feeder-header h3{font:500 22px/1.14 Georgia,serif;margin:0;color:#fff}
.feeder-header span{font-size:11px;color:#e7d3a3}.feeder-header select{font:inherit;font-size:11px;color:#173c3c;background:#f4f6ee;border:1px solid #cfae70;border-radius:4px;padding:1px 4px;margin-left:2px}
.feeder-layout{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(160px,1fr);gap:20px;align-items:center;margin-top:3px}
.network{display:block;width:100%;max-height:103px}.wires{stroke:#83c9b4}.server{stroke:#e7be80}.home-window{fill:#efcf78}
.node-labels{fill:#e8eee8;font:600 12px "Segoe UI",Arial,sans-serif}
.factory-view .factory-symbol,.strip-view .strip-symbol,.restaurant-view .restaurant-symbol{stroke:#ffdf83}.factory-view .factory-name,.strip-view .strip-name,.restaurant-view .restaurant-name{fill:#ffdf83}
.feeder-context[data-mode=dip] .wires{stroke:#c7a56b}.feeder-context[data-mode=dip] .home-window{fill:#9e9271}
.feeder-context[data-mode=out] .wires,.feeder-context[data-mode=out] .server{stroke:#81958e}
.feeder-context[data-mode=out] .home-window{fill:#435b53}
.traces{min-width:0;border-left:1px solid #45645c;padding-left:18px}.traces div{display:flex;justify-content:space-between;gap:6px;align-items:baseline;font-size:12px;color:#f1f4eb}
.traces b{font-size:11px;color:#e9d59f}.traces svg{display:block;width:100%;height:16px;margin:1px 0 3px;overflow:visible}
.traces path{fill:none;stroke-width:2;vector-effect:non-scaling-stroke}.traces .guide{stroke:#3e5e55;stroke-width:1}
.load-trace{stroke:#e9bb77}.volt-trace{stroke:#96d6be}.load-dot{fill:#e9bb77}.volt-dot{fill:#96d6be}
.macro-note{margin:6px 0 0;font-size:12px;color:#e4eae2}.conditions{font-size:12px;color:#486056;line-height:1.45;margin:10px 2px 0}
.home-reading{display:flex;gap:7px;align-items:baseline;flex-wrap:wrap;margin:5px 0 0;font-size:12px;color:#c6d9cf}.home-reading b{color:#fff;border-left:2px solid #cfae70;padding-left:7px}
@media(max-width:620px){.feeder-layout{grid-template-columns:1fr;gap:2px}.feeder-context{padding:10px}.network{max-height:85px}.traces{padding:0;border:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:auto 15px;column-gap:20px;grid-auto-flow:column}.traces svg{height:13px}.traces div,.traces b{font-size:10px}.feeder-header h3{font-size:20px}.macro-note{font-size:11px}.node-labels{font-size:14px}}

:host{display:block;background:transparent}.wrap{width:100%;margin:0}.scene-page{padding-bottom:0}.cinema{background:#f4f3e9;border-bottom:1px solid #cdd6c9;color:#193d34;font:14px/1.4 "Segoe UI",Arial,sans-serif}
.scene-readings{display:grid;grid-template-columns:1fr 1fr;background:#243731;color:#fff}
.scene-readings>div{padding:8px 15px;display:flex;align-items:baseline;gap:8px;justify-content:space-between}
.scene-readings>div+div{background:#134638;border-left:1px solid #607c70}
.scene-readings span{font-weight:650;font-size:14px}.scene-readings strong{font-size:13px;color:#ffdfa6;text-align:right;font-variant-numeric:tabular-nums}
.comparison-frame{position:relative;isolation:isolate;background:#18251f;aspect-ratio:2.9;touch-action:pan-y}
.strip-view .comparison-frame{aspect-ratio:3.02}
#film{width:100%;height:100%;display:block}.wipe-line{position:absolute;z-index:1;inset:0 auto 0 var(--wipe,50%);border-left:2px solid white;pointer-events:none;filter:drop-shadow(0 1px 2px #000a)}
.wipe-line span{position:absolute;left:-1px;top:52%;transform:translate(-50%,-50%);border-radius:50%;width:35px;height:35px;background:#fff;color:#184438;display:grid;place-content:center;font:bold 20px/1 Georgia;white-space:pre;box-shadow:0 2px 9px #0005}
#wipe{appearance:none;-webkit-appearance:none;position:absolute;inset:0;z-index:2;margin:0;display:block;width:100%;height:100%;background:transparent;border:0;cursor:ew-resize;outline-offset:-4px}
#wipe::-webkit-slider-runnable-track{height:100%;background:transparent}#wipe::-webkit-slider-thumb{-webkit-appearance:none;width:1px;height:100%;opacity:0}#wipe::-moz-range-track{height:100%;background:transparent}#wipe::-moz-range-thumb{width:1px;height:1px;opacity:0}
#wipe:focus-visible{outline:3px solid #ffc460}
.camera-tools{display:flex;align-items:baseline;gap:12px;padding:10px 15px 2px;flex-wrap:wrap}.camera-tools>span{font-size:12px;font-weight:650;color:#41584e}
#cameraChoices,.cues{display:flex;flex-wrap:wrap;gap:6px}.cinema button{cursor:pointer;font:600 13px/1.2 "Segoe UI",Arial,sans-serif;border-radius:5px;min-height:34px;padding:7px 12px}
#cameraChoices button{border:1px solid #c5cec1;background:#fffef8;color:#385448}#cameraChoices [aria-pressed=true]{background:#e0e9dd;border-color:#5a7d67;color:#163e30}
.shot-detail{padding:0 15px;margin:6px 0;color:#43594f;font-size:13px}
.cues{padding:5px 15px 12px}.cues button{border:1px solid #a5b7a9;background:transparent;color:#264e40}#trigger{border-color:#155840;background:#155840;color:#fff}
.cinema-hint{font-size:12px;line-height:1.4;color:#546259;margin:6px 2px}
.scene-page .photo{display:none}.factory-view .intro{display:block}.scene-page .intro h2{font-size:clamp(26px,3.3vw,39px)}.scene-page .intro{margin-bottom:10px}
.scene-page .controls{border-bottom:1px solid #d2d9ce;padding-top:8px;padding-bottom:8px}
@media(max-width:590px){.scene-readings>div{display:block;padding:5px 9px}.scene-readings span,.scene-readings strong{display:block;font-size:12px;text-align:left}.factory-view .comparison-frame{aspect-ratio:2.15}.strip-view .comparison-frame{aspect-ratio:2.85}.camera-tools{gap:3px 8px;padding:6px 8px 0}.shot-detail{padding:0 8px;font-size:12px}.cues{padding:3px 8px 7px}.cinema button{min-height:35px;font-size:12px;padding:6px 8px}.wipe-line span{width:28px;height:28px}.scene-page .controls{padding:8px}.camera-tools>span{font-size:11px}}
.live-pair{display:grid;grid-template-columns:minmax(0,1.85fr) minmax(285px,1fr);align-items:stretch}
.lens{min-width:0}.outcome{background:#fffdf3;border-left:1px solid #d2d6c7;padding:16px 17px;min-width:0}
.outcome [hidden]{display:none!important}.outcome h3{margin:0;color:#143f33;font:500 clamp(22px,2.3vw,31px)/1.06 Georgia,serif}
.outcome .receipt-sub{font-size:13px;color:#526357;margin:5px 0 12px}
.receipt{width:100%;border-collapse:collapse;font:13px/1.35 "Segoe UI",Arial,sans-serif;font-variant-numeric:tabular-nums;color:#1b3730}
.receipt th,.receipt td{padding:6px 0;border:0;text-align:right}.receipt th:first-child{text-align:left}.receipt tbody th{font-weight:600}
.receipt thead th{color:#50665a;border-block:1px solid #cbd3c4;font-weight:550;font-size:11px}
.receipt td:last-child{font-weight:700}.result-line{border-top:1px dashed #9caa99;margin-top:7px;padding-top:9px;display:flex;flex-direction:column;gap:2px}
.result-line span{font:600 13px/1.25 "Segoe UI",Arial,sans-serif;color:#335744}.result-line strong{font:600 clamp(28px,3.5vw,43px)/1.03 Georgia,serif;color:#12583d;font-variant-numeric:tabular-nums}
.outcome .bill-math{margin:4px 0;color:#304f3b;font-size:12px}.outcome .receipt-note{margin:6px 0 0;color:#4e5f50;font:12px/1.4 "Segoe UI",Arial,sans-serif}
.bill-assumptions{font:12px/1.4 "Segoe UI",Arial,sans-serif;margin-top:9px}.bill-assumptions summary{cursor:pointer;color:#28503b;font-weight:650}
.rate-entry,.peak-entry{display:flex;align-items:center;gap:7px;margin-top:7px}.rate-entry input{width:78px;color:#173c30;padding:3px 7px}.peak-entry{align-items:baseline}.bill-assumptions p{margin:6px 0 0}
.impact-readings{margin:10px 0}.impact-readings div{border-bottom:1px solid #d9dfd0;padding:5px 0}.impact-readings dt{font-size:11px;font-weight:650;color:#556b5a}.impact-readings dd{margin:2px 0;font-size:14px;color:#193d31}
@media(max-width:740px){.live-pair{grid-template-columns:1fr}.outcome{border-left:0;border-block:1px solid #d2d6c7;padding:11px 14px}.outcome .result-line{flex-direction:row;align-items:baseline;justify-content:space-between;gap:8px}.receipt th,.receipt td{padding:4px 0}}
.strip-markers{position:absolute;inset:0;pointer-events:none;clip-path:inset(0 calc(100% - var(--wipe,50%)) 0 0)}
.strip-markers span{position:absolute;top:72%;left:17%;transform:translateX(-50%);padding:2px 5px;background:#382c22ee;border:1px solid #e7c087;border-radius:3px;color:#fff;font:600 clamp(8px,1vw,12px)/1.2 "Segoe UI",Arial,sans-serif;white-space:nowrap}
.strip-markers span+span{left:42%}
.feeder-context .home-reading{align-items:baseline;margin:7px 0 0;padding:6px 9px;background:#234a40;color:#f2f3e5;border-radius:4px;font-size:13px}
.feeder-context[data-mode=dip] .home-reading,.feeder-context[data-mode=out] .home-reading{background:#4d4432}

</style><div class="wrap scene-page restaurant-view"><div class="intro"><div><h2>A battery at a standalone restaurant's main</h2><p>One building on its own lot, one meter, one battery. Watch the same lunch service face each event with and without battery support.</p></div><img class="photo" alt="" hidden></div>
<section class="board" aria-label="Restaurant comparison"><section class="feeder-context" aria-label="Illustrative shared feeder">
  <div class="feeder-header"><h3>At the shared feeder</h3><span>Illustrative network</span></div>
  <div class="feeder-layout">
    <svg class="network" viewBox="0 0 510 115" role="img" aria-label="A substation feeds a campus, a factory, a shopping strip, a standalone restaurant and homes on separate service connections.">
      <g class="wires" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <path d="M50 51 H470 M50 51 V35 M150 51 V35 M222 51 V68 M305 51 V68 M390 51 V68 M470 51 V68"/>
      </g>
      <g fill="none" stroke="#d1e1d8" stroke-width="2.2" stroke-linejoin="round">
        <g transform="translate(38 7)"><path d="M0 26h25M3 25l5-18h8l6 18M2 12h20M6 7h12M8 3v4m8-4v4M7 17h12"/></g>
        <g transform="translate(135 5)"><rect x="0" y="4" width="32" height="23" rx="2"/><path d="M4 10h23M4 16h23M4 22h23" class="server"/></g>
        <g transform="translate(205 66)" class="factory-symbol"><path d="M1 26V13l10-6v7l10-6v6h4l1-13h6l1 25z"/><path d="M5 20h4m4 0h4m4 0h4"/></g>
        <g transform="translate(288 67)" class="strip-symbol"><path d="M2 11l3-7h26l3 7zM4 12v13h28V12M9 15v6m7-6v6m6-6v10"/></g>
        <g transform="translate(378 68)" class="restaurant-symbol"><path d="M1 9l4-7h16l4 7zM3 9v15h20V9M9 24v-7h8v7M6 12h3m6 0h3"/></g>
        <g transform="translate(452 66)"><path d="M0 14l10-9 10 9m-17-2v14h14V12m3 2 8-7 9 8m-16 0v11h13V13"/><path class="home-window" stroke="none" d="M6 17h5v5H6zm18 1h5v5h-5z"/></g>
      </g>
      <g class="node-labels" text-anchor="middle"><text x="50" y="74">Substation</text><text x="150" y="74">Large-load campus</text><text x="222" y="109" class="factory-name">Factory</text><text x="305" y="109" class="strip-name">Shopping strip</text><text x="390" y="109" class="restaurant-name">Restaurant</text><text x="470" y="109">Homes</text></g>
    </svg>
    <div class="traces">
      <div><span>Campus grid draw</span><b id="macroLoad"></b></div>
      <svg viewBox="0 0 244 22" preserveAspectRatio="none" aria-hidden="true"><path class="guide" d="M0 18H244"/><path id="macroLoadPath" class="load-trace"/><circle id="macroLoadDot" r="2.8" class="load-dot"/></svg>
      <div><span>Shared feeder voltage</span><b id="macroVolt"></b></div>
      <svg viewBox="0 0 244 22" preserveAspectRatio="none" aria-hidden="true"><path class="guide" d="M0 18H244"/><path id="macroVoltPath" class="volt-trace"/><circle id="macroVoltDot" r="2.8" class="volt-dot"/></svg>
    </div>
  </div>
  <p class="home-reading">Homes on this feeder <b id="macroHomes" role="status"></b></p>
  <p class="macro-note" id="macroNote"></p>
</section>
<nav class="tabs" role="tablist" aria-label="Restaurant events">
<button type="button" role="tab" id="tab-0" aria-controls="event" aria-selected="true">Voltage dip</button><button type="button" role="tab" id="tab-1" aria-controls="event" aria-selected="false" tabindex="-1">Demand peak</button><button type="button" role="tab" id="tab-2" aria-controls="event" aria-selected="false" tabindex="-1">Utility outage</button></nav>
<div id="event" role="tabpanel" aria-labelledby="tab-0"><div class="controls"><button class="action" id="play" type="button">Pause</button><label for="seek">Event timeline</label><input id="seek" type="range" min="0" max="1000" value="0"><span class="clock" id="clock"></span><button class="next" id="next" type="button">Next event →</button></div><section class="cinema" aria-label="Interactive property comparison">
  <div class="live-pair">
  <div class="lens">
  <div class="scene-readings">
    <div><span>Without a battery</span><strong id="readingOff"></strong></div>
    <div><span>Battery at the main</span><strong id="readingOn"></strong></div>
  </div>
  <div class="comparison-frame">
    <canvas id="film" aria-hidden="true"></canvas>
    <div class="wipe-line" aria-hidden="true"><span>‹ ›</span></div>
    <input id="wipe" type="range" min="0" max="100" value="50" aria-label="Compare the same scene. Move the divider to reveal either power condition.">
  </div>
  <div class="camera-tools"><span>Inspect</span><div id="cameraChoices" role="group" aria-label="Choose a camera view"></div></div>
  <p id="shotDetail" class="shot-detail"></p>
  </div>
  <aside class="outcome" aria-label="Illustrative customer impact">
    <section id="billPanel" aria-labelledby="billTitle">
      <h3 id="billTitle">Sample electric bill</h3>
      <p class="receipt-sub">Monthly demand charge</p>
      <table class="receipt"><thead><tr><th scope="col">Service</th><th scope="col">Billed peak</th><th scope="col">Charge</th></tr></thead>
        <tbody><tr><th scope="row">Utility only</th><td id="billBaseKw"></td><td id="billBaseCost"></td></tr>
        <tr><th scope="row">With battery</th><td id="billWithKw"></td><td id="billWithCost"></td></tr></tbody>
      </table>
      <div class="result-line"><span>Illustrative savings this month</span><strong id="billSaving"></strong></div>
      <p id="billMath" class="bill-math"></p>
      <p id="billStatus" class="receipt-note"></p>
      <details class="bill-assumptions"><summary>Bill assumptions</summary>
        <label class="rate-entry">Demand rate ($/kW)<input id="billRate" type="number" min="0" step="0.01" value="15"></label>
        <label class="peak-entry"><input id="otherPeak" type="checkbox"> Another interval reached the utility-only peak in both cases.</label>
        <p>Highest completed 15-minute interval sets the monthly demand charge in this example. Energy charges, recharge costs, taxes and other fees are outside this bill excerpt.</p>
      </details>
    </section>
    <section id="operationsPanel" aria-labelledby="operationsTitle" hidden>
      <h3 id="operationsTitle">Operating impact</h3>
      <p class="receipt-sub" id="impactKind"></p>
      <div class="result-line"><strong id="impactMetric"></strong><span id="impactMeaning"></span></div>
      <dl class="impact-readings"><div><dt>Utility only</dt><dd id="impactWithout"></dd></div><div><dt>With battery</dt><dd id="impactWith"></dd></div></dl>
      <p id="impactNote" class="receipt-note"></p>
    </section>
  </aside></div>
  <div class="cues" role="group" aria-label="Presenter event controls">
    <button type="button" id="trigger"></button><button type="button" id="hold"></button><button type="button" id="restore"></button>
  </div>
</section>
<div class="head"><div><div class="status"><strong id="phase" aria-live="polite"></strong></div><h2 id="title"></h2></div><p class="sub">Illustrative event · time compressed</p></div>
<p class="impact" id="impact"></p>

<div class="ask"><span class="label">At your restaurant</span><strong id="question"></strong></div></div></section>
<p class="conditions">These photorealistic scenes are generated illustrations. The supported view assumes the battery and its controls can carry the stated load, ride through the dip within equipment tolerances, and supply the site independently during the outage. The traces are illustrative.</p><aside class="evidence"><div class="label">Documented evidence</div><p>ERCOT measured a roughly 50 MW swing at a Texas crypto-mining site’s grid connection. EPRI describes how rapid data-center load changes can cause local flicker. The restaurant outcomes above use example assumptions. <a href="https://pnnldoc.pnnl.gov/main/publications/external/technical_reports/PNNL-39191.pdf#page=14" target="_blank" rel="noopener">Texas field record</a> · <a href="https://www.epri.com/research/products/3002037176" target="_blank" rel="noopener">EPRI study</a></p></aside>
</div>`;
 const drawFeeder=bindFeeder(root,()=>render());

const $=id=>root.getElementById(id);
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const chapters=[
  {tab:'Voltage dip',title:'A dip on the shared feeder reaches the kitchen',question:'If the hood fan trips and the register reboots mid-rush, how long before you are serving again?',duration:11000},
  {tab:'Demand peak',title:'The dinner rush can set a lower metered peak',question:'What time of day sets your highest billed demand?',duration:12500},
  {tab:'Utility outage',title:'Stored energy keeps the coolers and the register on',question:'How long must refrigeration and the register stay on if the power goes out?',duration:13500}
];
const tabs=[...root.querySelectorAll('[role=tab]')];
let chapter=0,progress=0,playing=false,previous=0,request=0;
const clamp=n=>Math.max(0,Math.min(1,n));
function side(badge,tone,label,value,fraction,motion,battery=false,lights='On'){return {badge,tone,label,value,fraction:clamp(fraction),motion,battery,lights};}
function readEvent(i,x){
  if(i===0){
    const hit=timing.dip,recover=timing.recovered,hitYet=x>=hit,dip=hitYet&&x<recover;
    const S=sev(), trip=S==='trip';
    const baseBadge=!hitYet?'Serving lunch':trip?'Service interrupted':S==='dim'?(dip?'Register rebooting':'Re-entering the order'):'Serving lunch';
    const baseline=side(baseBadge,trip&&hitYet?'stop':'','Voltage at the main',dip?feeder().pct+'% of normal':'Normal',dip?feeder().pct/100:1,trip?Math.min(x,hit)*4.4:x*4.4,false,dip?(S==='flicker'?'Flicker':'Dimmed'):'On');
    const supported=side(hitYet?'Rides through':'Serving lunch','','Voltage at the main','Normal',1,x*4.4,dip);
    const impactDip={trip:'The hood fan trips and the register reboots. Cooking stops until both come back. At the battery-supported main, everything keeps running.',
      dim:'Dining lights dim and the register reboots mid-order. The hood fan rides through. At the battery-supported main, the order is still on the screen.',
      flicker:'The lights blink. Service continues in both kitchens.'}[S];
    const impactAfter={trip:'Utility voltage is back. The unsupported kitchen has to restart the hood and re-enter orders; the supported kitchen never stopped.',
      dim:'Utility voltage is back. The unsupported register is re-entering the order; the supported kitchen never paused.',
      flicker:'Utility voltage is back. Nobody in either kitchen noticed more than a blink.'}[S];
    return {phase:!hitYet?'Utility normal':dip?'Voltage dip · slowed for viewing':'Utility voltage restored',
      time:!hitYet?'Before the dip':dip?'During the dip':'After the dip',
      impact:!hitYet?'Lunch service is under way in both kitchens: dining room lights, the hood exhaust fan, the walk-in cooler and the register. Watch them when the utility voltage dips.':dip?impactDip:impactAfter ,sides:[baseline,supported]};
  }
  if(i===1){
    const hit=timing.peak,run=clamp((x-hit)/(1-hit)),active=x>=hit,used=50*run;
    return {phase:active?(x===1?'Peak hour complete':'Peak demand · battery discharging'):'Before the peak',time:active?Math.round(run*60)+' / 60 min':'Before the peak',
      impact:active?'The restaurant uses 120 kW in both cases: kitchen, HVAC and refrigeration together. The battery supplies 50 kW, holding grid demand to 70 kW. Stored energy used: '+Math.round(used)+' kWh. Bill savings depend on whether this interval sets the billed peak.':'Mid-afternoon the kitchen idles at 45 kW. The dinner rush is about to put the ovens, the HVAC and the coolers on together.' ,sides:[side('Kitchen running','','Utility meter',active?'120 kW':'45 kW',active?1:.375,x*5.2),side(active?'Sharing the peak':'Kitchen running','','Utility meter',active?'70 kW':'45 kW',active?.58:.375,x*5.2,active)]};
  }
  const outageStart=timing.outage,gridReturn=timing.restored,outageMinutes=30,siteKW=60,startingKWh=100;
  const elapsedMinutes=outageMinutes*clamp((x-outageStart)/(gridReturn-outageStart));
  const reserve=startingKWh-siteKW*elapsedMinutes/60;
  const before=x<outageStart,restored=x>=gridReturn,onBackup=!before&&!restored;
  return {phase:before?'Utility normal':restored?'Grid restored · battery on standby':'Utility outage · restaurant on stored energy',
    time:before?'Before outage':restored?'30 min · grid restored':Math.floor(elapsedMinutes+.000001)+' min into outage',
    impact:before?'After the peak dispatch, 100 kWh remains for backup. The example keeps 60 kW of critical load on the battery: the walk-in and reach-in coolers, the register, the dining lights and the hood.':restored?'The grid returns after 30 minutes. The unsupported kitchen relights but has lost half an hour of service and must check the coolers. The supported kitchen kept refrigeration, the register and the lights on, with 70 kWh still in reserve.':'With the utility out, the unsupported kitchen is dark: no register, no hood, coolers warming. The battery-supported kitchen keeps its 60 kW of critical load running.' ,sides:[side(before?'Kitchen running':restored?'Service resuming':'Kitchen dark',before?'':'stop','Utility service',before?'Available':restored?'Restored':'Offline',onBackup?0:1,Math.min(x,outageStart)*5.4,false,onBackup?'Off':'On'),
      side(before?'Kitchen running':restored?'Back on grid':'On backup',onBackup?'hold':'','Battery reserve',Math.round(reserve)+' kWh',reserve/startingKWh,x*5.4,onBackup)]};
}
function render(){
 if(root.host.hidden)return;
 drawFeeder(chapter,progress);
  const state=readEvent(chapter,progress);
 present(chapter,progress,state,reduced.matches,null);
  if($('phase').textContent!==state.phase)$('phase').textContent=state.phase;
  $('clock').textContent=state.time;$('impact').textContent=state.impact;
  $('seek').value=Math.round(progress*1000);$('seek').setAttribute('aria-valuetext',state.time);
  $('play').textContent=playing?'Pause':progress>=1?'Replay':'Play';
}
function tick(now){
  if(!playing)return;
  progress=clamp(progress+(now-previous)/chapters[chapter].duration);previous=now;
  if(progress>=1)playing=false;render();
  if(playing)request=requestAnimationFrame(tick);
}
function stop(){playing=false;cancelAnimationFrame(request);}
function start(){stop();if(progress>=1)progress=0;playing=true;previous=performance.now();render();request=requestAnimationFrame(tick);}
function select(index, autoplay=true){
  stop();chapter=index;progress=0;
  tabs.forEach((t,i)=>{t.tabIndex=i===index?0:-1;t.setAttribute('aria-selected',String(i===index));});
  $('event').setAttribute('aria-labelledby',tabs[index].id);
  $('title').textContent=chapters[index].title;$('question').textContent=chapters[index].question;
  $('next').textContent=index===2?'First event ↺':'Next: '+chapters[index+1].tab+' →';render();
  if(autoplay && !reduced.matches)start();
}
$('play').addEventListener('click',()=>{if(playing){stop();render();}else start();});
$('seek').addEventListener('input',()=>{stop();progress=Number($('seek').value)/1000;render();});
$('next').addEventListener('click',()=>{select((chapter+1)%3);tabs[chapter].focus();});
tabs.forEach((tab,i)=>{tab.addEventListener('click',()=>select(i));tab.addEventListener('keydown',e=>{const positions={ArrowLeft:(i+2)%3,ArrowRight:(i+1)%3,Home:0,End:2};if(e.key in positions){e.preventDefault();select(positions[e.key]);tabs[chapter].focus();}});});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();render();}});
reduced.addEventListener('change',()=>{if(reduced.matches)stop();render();});
const present=bindPresentation(root,"restaurant",(point,autoplay)=>{
    stop();progress=point;
    if(autoplay && !reduced.matches)start();else render();
  },null,render,readEvent);
window.addEventListener('resize',render);

 return {
   pause(){stop();render();},
   select,
   snapshot(){return {chapter,progress,playing};},
   restore(state){
     select(state.chapter,false);
     progress=state.progress;
     if(state.playing && !reduced.matches)start();
     else render();
   }
 };
}

function mountShoppingStrip(root) {
 root.innerHTML=`<style>
:host{color-scheme:light;--dark:#193a35;--ink:#162f2c;--muted:#4e655c;--olive:#60715a;--gold:#e5bc7a;--paper:#f6f5ed;--rule:#d8dccc;--green:#145e4c;font-family:"Segoe UI",Arial,sans-serif;color:var(--ink);background:var(--paper)}*{box-sizing:border-box}body{margin:0}button,select,input{font:inherit}button,select{cursor:pointer}a{color:var(--green);text-underline-offset:2px}button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #bb7d2b;outline-offset:2px}
.wrap{width:min(1190px,calc(100% - 48px));margin:auto}.mast{background:var(--dark);color:#fff;border-bottom:3px solid #c7a366}.mast .wrap{height:42px;display:flex;align-items:center;justify-content:space-between}.brand{font:italic 700 26px Georgia,serif;color:#f0d499}.brand span,.mast small,.eyebrow,.micro{font:700 10px/1.4 "Segoe UI",Arial,sans-serif;text-transform:uppercase;letter-spacing:.1em}.brand span{vertical-align:4px;color:white}.mast small{color:#d8dfd1}
.scene-page{padding:18px 0 24px}.intro{margin:0 0 14px}.eyebrow{color:#4c6657;margin:0 0 3px}.intro h2{font:500 clamp(32px,4.2vw,52px)/1.04 Georgia,serif;letter-spacing:-.045em;margin:0}.intro p:last-child{color:var(--muted);margin:7px 0 0;line-height:1.45;font-size:15px}
.board{background:#fff;border:1px solid #c3cbbd;border-radius:11px;overflow:hidden;box-shadow:0 3px 16px #233d310a}.tabs{display:flex;border-bottom:1px solid var(--rule);background:#edf0e6}.tabs button{flex:1;border:0;border-right:1px solid #d2d8c9;color:#466155;background:none;font-weight:650;padding:11px 3px}.tabs button:last-child{border-right:0}.tabs button[aria-selected=true]{color:#164e3e;box-shadow:inset 0 -3px #2e765c;background:#dfeadd}.tabs button:hover{background:#dbe7d8}
.heading{display:flex;align-items:end;justify-content:space-between;gap:12px;padding:11px 17px 9px}.heading h2{font:500 clamp(23px,2.7vw,32px)/1.1 Georgia,serif;letter-spacing:-.03em;margin:2px 0 0}.phase{font-size:12px;color:#705429;font-weight:650}.phase:before{content:"";display:inline-block;background:#c59a53;width:7px;height:7px;border-radius:50%;margin-right:6px}.hint,.sources p{font-size:12px;color:var(--muted);line-height:1.4}.hint{margin:0;text-align:right}
.pair{margin:0 16px;display:grid;gap:7px}.row{display:grid;grid-template-columns:165px minmax(0,1fr);border:1px solid #d4d9cd;border-radius:6px;overflow:hidden;background:#f9f9f3}.row.support{background:#edf6ef;border-color:#afc8ae}.rail{display:flex;flex-direction:column;justify-content:center;padding:8px 12px;min-width:0;gap:3px}.rail h3{font:700 14px/1.15 "Segoe UI",Arial,sans-serif;margin:0}.state{font-size:11px;color:#466954;font-weight:600}.state.alert{color:#913e27}.metric{margin-top:5px;font-variant-numeric:tabular-nums;font-size:17px;line-height:1;font-weight:700}.metriclabel{font-size:10px;color:#536356}.bar{height:4px;background:#dbe2d6;overflow:hidden;border-radius:4px}.bar i{display:block;width:100%;height:100%;background:#778b7a;transform-origin:left}.support .bar i{background:#298363}.scene{position:relative;min-width:0;align-self:stretch;background:#e3e6d9}.scene canvas{display:block;width:100%;height:clamp(114px,12.1vw,148px)}
.detail{margin:9px 16px 0;border-left:3px solid #c5a060;padding:6px 10px;background:#f4f2e7;font-size:13px;line-height:1.35;min-height:32px;display:flex;align-items:center}.controls{display:flex;gap:10px;align-items:center;padding:9px 16px}.action{background:#1d584a;color:#fff;border:0;border-radius:4px;padding:7px 13px;font-weight:650;min-width:66px}.clock,.action,.next{font-size:12px}.clock{white-space:nowrap;color:var(--muted);font-variant-numeric:tabular-nums}.next{font-weight:700;color:#215b48;border:0;background:none;padding:6px 0 6px 8px}.controls input{flex:1;min-width:30px;accent-color:var(--green)}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.tenant{display:grid;grid-template-columns:165px 1fr 1fr;gap:14px;align-items:start;background:#f1f3e9;border-top:1px solid var(--rule);padding:10px 16px}.tenant label,.tenant .micro{display:block;font-weight:700;color:#526450;font-size:10px;text-transform:uppercase;letter-spacing:.075em;margin-bottom:3px}.tenant select{max-width:100%;color:var(--ink);border:1px solid #b5c3b0;background:#fff;border-radius:4px;padding:3px 6px;font-size:13px;font-weight:600}.tenant p{margin:0;font-size:13px;line-height:1.32}.ask{background:var(--dark);color:white;padding:9px 16px;display:flex;gap:12px;align-items:center}.ask .micro{color:#f0cd89}.ask strong{font-size:14px;font-weight:550}.sources{display:flex;align-items:baseline;gap:13px;margin-top:10px}.sources .micro{color:#69502e;flex-shrink:0}.sources p{margin:0}
@media(max-width:790px){.wrap{width:calc(100% - 24px)}.row{grid-template-columns:137px minmax(0,1fr)}.rail{padding:7px 8px}.scene canvas{height:110px}.tenant{grid-template-columns:135px 1fr 1fr}.heading .hint{max-width:135px}.rail h3{font-size:13px}}
@media(max-width:590px){.scene-page{padding-top:12px}.wrap{width:calc(100% - 16px)}.intro{margin:0 2px 9px}.intro p:last-child{font-size:13px}.tabs button{font-size:12px;padding:10px 3px}.heading{padding:8px 10px;display:block}.hint{font-size:10px;text-align:left;max-width:none!important;margin:3px 0 0}.pair{margin:0 8px;gap:6px}.row{display:block}.rail{display:grid;grid-template-columns:1fr auto;gap:1px 8px;padding:5px 8px}.rail h3{grid-column:1;grid-row:1}.state{grid-column:1;grid-row:2;font-size:10px}.metric{grid-column:2;grid-row:1;text-align:right;font-size:14px;margin:0}.metriclabel{grid-column:2;grid-row:2;text-align:right}.bar{display:none}.scene canvas{height:88px}.detail{margin:7px 8px 0;padding:6px 8px;font-size:12px}.controls{padding:7px 8px;gap:5px;flex-wrap:wrap}.action{min-width:50px;padding:6px}.next{padding-left:0}.tenant{grid-template-columns:1fr 1fr;gap:6px 10px;padding:8px 10px}.tenant>div:first-child{grid-column:1/-1;display:flex;align-items:center;gap:8px}.tenant label{margin:0}.tenant p{font-size:12px}.ask{padding:8px 10px;display:block}.ask strong{display:block;font-size:13px}.sources{display:block;margin:8px 2px}.sources p{font-size:11px}.mast small{font-size:9px}}
.mobilepan{display:none}@media(max-width:590px){.scene{overflow-x:auto;overscroll-behavior-x:contain}.scene canvas{width:650px;height:107px}.mobilepan{display:inline}}

.feeder-context{background:#153b37;color:#f4f6ee;padding:12px 17px 10px;font:14px/1.4 "Segoe UI",Arial,sans-serif}
.feeder-header{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.feeder-header h3{font:500 22px/1.14 Georgia,serif;margin:0;color:#fff}
.feeder-header span{font-size:11px;color:#e7d3a3}.feeder-header select{font:inherit;font-size:11px;color:#173c3c;background:#f4f6ee;border:1px solid #cfae70;border-radius:4px;padding:1px 4px;margin-left:2px}
.feeder-layout{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(160px,1fr);gap:20px;align-items:center;margin-top:3px}
.network{display:block;width:100%;max-height:103px}.wires{stroke:#83c9b4}.server{stroke:#e7be80}.home-window{fill:#efcf78}
.node-labels{fill:#e8eee8;font:600 12px "Segoe UI",Arial,sans-serif}
.factory-view .factory-symbol,.strip-view .strip-symbol,.restaurant-view .restaurant-symbol{stroke:#ffdf83}.factory-view .factory-name,.strip-view .strip-name,.restaurant-view .restaurant-name{fill:#ffdf83}
.feeder-context[data-mode=dip] .wires{stroke:#c7a56b}.feeder-context[data-mode=dip] .home-window{fill:#9e9271}
.feeder-context[data-mode=out] .wires,.feeder-context[data-mode=out] .server{stroke:#81958e}
.feeder-context[data-mode=out] .home-window{fill:#435b53}
.traces{min-width:0;border-left:1px solid #45645c;padding-left:18px}.traces div{display:flex;justify-content:space-between;gap:6px;align-items:baseline;font-size:12px;color:#f1f4eb}
.traces b{font-size:11px;color:#e9d59f}.traces svg{display:block;width:100%;height:16px;margin:1px 0 3px;overflow:visible}
.traces path{fill:none;stroke-width:2;vector-effect:non-scaling-stroke}.traces .guide{stroke:#3e5e55;stroke-width:1}
.load-trace{stroke:#e9bb77}.volt-trace{stroke:#96d6be}.load-dot{fill:#e9bb77}.volt-dot{fill:#96d6be}
.macro-note{margin:6px 0 0;font-size:12px;color:#e4eae2}.conditions{font-size:12px;color:#486056;line-height:1.45;margin:10px 2px 0}
.home-reading{display:flex;gap:7px;align-items:baseline;flex-wrap:wrap;margin:5px 0 0;font-size:12px;color:#c6d9cf}.home-reading b{color:#fff;border-left:2px solid #cfae70;padding-left:7px}
@media(max-width:620px){.feeder-layout{grid-template-columns:1fr;gap:2px}.feeder-context{padding:10px}.network{max-height:85px}.traces{padding:0;border:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:auto 15px;column-gap:20px;grid-auto-flow:column}.traces svg{height:13px}.traces div,.traces b{font-size:10px}.feeder-header h3{font-size:20px}.macro-note{font-size:11px}.node-labels{font-size:14px}}

:host{display:block;background:transparent}.wrap{width:100%;margin:0}.scene-page{padding-bottom:0}.cinema{background:#f4f3e9;border-bottom:1px solid #cdd6c9;color:#193d34;font:14px/1.4 "Segoe UI",Arial,sans-serif}
.scene-readings{display:grid;grid-template-columns:1fr 1fr;background:#243731;color:#fff}
.scene-readings>div{padding:8px 15px;display:flex;align-items:baseline;gap:8px;justify-content:space-between}
.scene-readings>div+div{background:#134638;border-left:1px solid #607c70}
.scene-readings span{font-weight:650;font-size:14px}.scene-readings strong{font-size:13px;color:#ffdfa6;text-align:right;font-variant-numeric:tabular-nums}
.comparison-frame{position:relative;isolation:isolate;background:#18251f;aspect-ratio:2.9;touch-action:pan-y}
.strip-view .comparison-frame{aspect-ratio:3.02}
#film{width:100%;height:100%;display:block}.wipe-line{position:absolute;z-index:1;inset:0 auto 0 var(--wipe,50%);border-left:2px solid white;pointer-events:none;filter:drop-shadow(0 1px 2px #000a)}
.wipe-line span{position:absolute;left:-1px;top:52%;transform:translate(-50%,-50%);border-radius:50%;width:35px;height:35px;background:#fff;color:#184438;display:grid;place-content:center;font:bold 20px/1 Georgia;white-space:pre;box-shadow:0 2px 9px #0005}
#wipe{appearance:none;-webkit-appearance:none;position:absolute;inset:0;z-index:2;margin:0;display:block;width:100%;height:100%;background:transparent;border:0;cursor:ew-resize;outline-offset:-4px}
#wipe::-webkit-slider-runnable-track{height:100%;background:transparent}#wipe::-webkit-slider-thumb{-webkit-appearance:none;width:1px;height:100%;opacity:0}#wipe::-moz-range-track{height:100%;background:transparent}#wipe::-moz-range-thumb{width:1px;height:1px;opacity:0}
#wipe:focus-visible{outline:3px solid #ffc460}
.camera-tools{display:flex;align-items:baseline;gap:12px;padding:10px 15px 2px;flex-wrap:wrap}.camera-tools>span{font-size:12px;font-weight:650;color:#41584e}
#cameraChoices,.cues{display:flex;flex-wrap:wrap;gap:6px}.cinema button{cursor:pointer;font:600 13px/1.2 "Segoe UI",Arial,sans-serif;border-radius:5px;min-height:34px;padding:7px 12px}
#cameraChoices button{border:1px solid #c5cec1;background:#fffef8;color:#385448}#cameraChoices [aria-pressed=true]{background:#e0e9dd;border-color:#5a7d67;color:#163e30}
.shot-detail{padding:0 15px;margin:6px 0;color:#43594f;font-size:13px}
.cues{padding:5px 15px 12px}.cues button{border:1px solid #a5b7a9;background:transparent;color:#264e40}#trigger{border-color:#155840;background:#155840;color:#fff}
.cinema-hint{font-size:12px;line-height:1.4;color:#546259;margin:6px 2px}
.scene-page .photo{display:none}.factory-view .intro{display:block}.scene-page .intro h2{font-size:clamp(26px,3.3vw,39px)}.scene-page .intro{margin-bottom:10px}
.scene-page .controls{border-bottom:1px solid #d2d9ce;padding-top:8px;padding-bottom:8px}
@media(max-width:590px){.scene-readings>div{display:block;padding:5px 9px}.scene-readings span,.scene-readings strong{display:block;font-size:12px;text-align:left}.factory-view .comparison-frame{aspect-ratio:2.15}.strip-view .comparison-frame{aspect-ratio:2.85}.camera-tools{gap:3px 8px;padding:6px 8px 0}.shot-detail{padding:0 8px;font-size:12px}.cues{padding:3px 8px 7px}.cinema button{min-height:35px;font-size:12px;padding:6px 8px}.wipe-line span{width:28px;height:28px}.scene-page .controls{padding:8px}.camera-tools>span{font-size:11px}}
.live-pair{display:grid;grid-template-columns:minmax(0,1.85fr) minmax(285px,1fr);align-items:stretch}
.lens{min-width:0}.outcome{background:#fffdf3;border-left:1px solid #d2d6c7;padding:16px 17px;min-width:0}
.outcome [hidden]{display:none!important}.outcome h3{margin:0;color:#143f33;font:500 clamp(22px,2.3vw,31px)/1.06 Georgia,serif}
.outcome .receipt-sub{font-size:13px;color:#526357;margin:5px 0 12px}
.receipt{width:100%;border-collapse:collapse;font:13px/1.35 "Segoe UI",Arial,sans-serif;font-variant-numeric:tabular-nums;color:#1b3730}
.receipt th,.receipt td{padding:6px 0;border:0;text-align:right}.receipt th:first-child{text-align:left}.receipt tbody th{font-weight:600}
.receipt thead th{color:#50665a;border-block:1px solid #cbd3c4;font-weight:550;font-size:11px}
.receipt td:last-child{font-weight:700}.result-line{border-top:1px dashed #9caa99;margin-top:7px;padding-top:9px;display:flex;flex-direction:column;gap:2px}
.result-line span{font:600 13px/1.25 "Segoe UI",Arial,sans-serif;color:#335744}.result-line strong{font:600 clamp(28px,3.5vw,43px)/1.03 Georgia,serif;color:#12583d;font-variant-numeric:tabular-nums}
.outcome .bill-math{margin:4px 0;color:#304f3b;font-size:12px}.outcome .receipt-note{margin:6px 0 0;color:#4e5f50;font:12px/1.4 "Segoe UI",Arial,sans-serif}
.bill-assumptions{font:12px/1.4 "Segoe UI",Arial,sans-serif;margin-top:9px}.bill-assumptions summary{cursor:pointer;color:#28503b;font-weight:650}
.rate-entry,.peak-entry{display:flex;align-items:center;gap:7px;margin-top:7px}.rate-entry input{width:78px;color:#173c30;padding:3px 7px}.peak-entry{align-items:baseline}.bill-assumptions p{margin:6px 0 0}
.impact-readings{margin:10px 0}.impact-readings div{border-bottom:1px solid #d9dfd0;padding:5px 0}.impact-readings dt{font-size:11px;font-weight:650;color:#556b5a}.impact-readings dd{margin:2px 0;font-size:14px;color:#193d31}
@media(max-width:740px){.live-pair{grid-template-columns:1fr}.outcome{border-left:0;border-block:1px solid #d2d6c7;padding:11px 14px}.outcome .result-line{flex-direction:row;align-items:baseline;justify-content:space-between;gap:8px}.receipt th,.receipt td{padding:4px 0}}
.strip-markers{position:absolute;inset:0;pointer-events:none;clip-path:inset(0 calc(100% - var(--wipe,50%)) 0 0)}
.strip-markers span{position:absolute;top:72%;left:17%;transform:translateX(-50%);padding:2px 5px;background:#382c22ee;border:1px solid #e7c087;border-radius:3px;color:#fff;font:600 clamp(8px,1vw,12px)/1.2 "Segoe UI",Arial,sans-serif;white-space:nowrap}
.strip-markers span+span{left:42%}
.feeder-context .home-reading{align-items:baseline;margin:7px 0 0;padding:6px 9px;background:#234a40;color:#f2f3e5;border-radius:4px;font-size:13px}
.feeder-context[data-mode=dip] .home-reading,.feeder-context[data-mode=out] .home-reading{background:#4d4432}

</style><div class="wrap scene-page strip-view"><div class="intro"><h2>Market Row shopping center</h2><p>One grocery anchor, four smaller tenants, and a battery at the property main. This example assumes all five storefronts share one utility meter.</p></div>
<section class="board" aria-label="Shopping center comparison"><section class="feeder-context" aria-label="Illustrative shared feeder">
  <div class="feeder-header"><h3>At the shared feeder</h3><span>Illustrative network</span></div>
  <div class="feeder-layout">
    <svg class="network" viewBox="0 0 510 115" role="img" aria-label="A substation feeds a campus, a factory, a shopping strip, a standalone restaurant and homes on separate service connections.">
      <g class="wires" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <path d="M50 51 H470 M50 51 V35 M150 51 V35 M222 51 V68 M305 51 V68 M390 51 V68 M470 51 V68"/>
      </g>
      <g fill="none" stroke="#d1e1d8" stroke-width="2.2" stroke-linejoin="round">
        <g transform="translate(38 7)"><path d="M0 26h25M3 25l5-18h8l6 18M2 12h20M6 7h12M8 3v4m8-4v4M7 17h12"/></g>
        <g transform="translate(135 5)"><rect x="0" y="4" width="32" height="23" rx="2"/><path d="M4 10h23M4 16h23M4 22h23" class="server"/></g>
        <g transform="translate(205 66)" class="factory-symbol"><path d="M1 26V13l10-6v7l10-6v6h4l1-13h6l1 25z"/><path d="M5 20h4m4 0h4m4 0h4"/></g>
        <g transform="translate(288 67)" class="strip-symbol"><path d="M2 11l3-7h26l3 7zM4 12v13h28V12M9 15v6m7-6v6m6-6v10"/></g>
        <g transform="translate(378 68)" class="restaurant-symbol"><path d="M1 9l4-7h16l4 7zM3 9v15h20V9M9 24v-7h8v7M6 12h3m6 0h3"/></g>
        <g transform="translate(452 66)"><path d="M0 14l10-9 10 9m-17-2v14h14V12m3 2 8-7 9 8m-16 0v11h13V13"/><path class="home-window" stroke="none" d="M6 17h5v5H6zm18 1h5v5h-5z"/></g>
      </g>
      <g class="node-labels" text-anchor="middle"><text x="50" y="74">Substation</text><text x="150" y="74">Large-load campus</text><text x="222" y="109" class="factory-name">Factory</text><text x="305" y="109" class="strip-name">Shopping strip</text><text x="390" y="109" class="restaurant-name">Restaurant</text><text x="470" y="109">Homes</text></g>
    </svg>
    <div class="traces">
      <div><span>Campus grid draw</span><b id="macroLoad"></b></div>
      <svg viewBox="0 0 244 22" preserveAspectRatio="none" aria-hidden="true"><path class="guide" d="M0 18H244"/><path id="macroLoadPath" class="load-trace"/><circle id="macroLoadDot" r="2.8" class="load-dot"/></svg>
      <div><span>Shared feeder voltage</span><b id="macroVolt"></b></div>
      <svg viewBox="0 0 244 22" preserveAspectRatio="none" aria-hidden="true"><path class="guide" d="M0 18H244"/><path id="macroVoltPath" class="volt-trace"/><circle id="macroVoltDot" r="2.8" class="volt-dot"/></svg>
    </div>
  </div>
  <p class="home-reading">Homes on this feeder <b id="macroHomes" role="status"></b></p>
  <p class="macro-note" id="macroNote"></p>
</section>
<nav class="tabs" role="tablist" aria-label="Shopping center events"><button role="tab" id="tab-0" aria-controls="event" aria-selected="true">Voltage dip</button><button role="tab" id="tab-1" aria-controls="event" aria-selected="false" tabindex="-1">Demand peak</button><button role="tab" id="tab-2" aria-controls="event" aria-selected="false" tabindex="-1">Utility outage</button></nav>
<section id="event" role="tabpanel" aria-labelledby="tab-0"><div class="controls"><button class="action" id="play" type="button">Pause</button><label class="sr" for="seek">Event timeline</label><input id="seek" type="range" min="0" max="1000" value="0"><span id="clock" class="clock"></span><button class="next" id="next" type="button">Next event →</button></div><section class="cinema" aria-label="Interactive property comparison">
  <div class="live-pair">
  <div class="lens">
  <div class="scene-readings">
    <div><span>Without a battery</span><strong id="readingOff"></strong></div>
    <div><span>Battery at the main</span><strong id="readingOn"></strong></div>
  </div>
  <div class="comparison-frame">
    <canvas id="film" aria-hidden="true"></canvas>
    <div class="wipe-line" aria-hidden="true"><span>‹ ›</span></div>
    <input id="wipe" type="range" min="0" max="100" value="50" aria-label="Compare the same scene. Move the divider to reveal either power condition.">
  </div>
  <div class="camera-tools"><span>Inspect</span><div id="cameraChoices" role="group" aria-label="Choose a camera view"></div></div>
  <p id="shotDetail" class="shot-detail"></p>
  </div>
  <aside class="outcome" aria-label="Illustrative customer impact">
    <section id="billPanel" aria-labelledby="billTitle">
      <h3 id="billTitle">Sample electric bill</h3>
      <p class="receipt-sub">Monthly demand charge</p>
      <table class="receipt"><thead><tr><th scope="col">Service</th><th scope="col">Billed peak</th><th scope="col">Charge</th></tr></thead>
        <tbody><tr><th scope="row">Utility only</th><td id="billBaseKw"></td><td id="billBaseCost"></td></tr>
        <tr><th scope="row">With battery</th><td id="billWithKw"></td><td id="billWithCost"></td></tr></tbody>
      </table>
      <div class="result-line"><span>Illustrative savings this month</span><strong id="billSaving"></strong></div>
      <p id="billMath" class="bill-math"></p>
      <p id="billStatus" class="receipt-note"></p>
      <details class="bill-assumptions"><summary>Bill assumptions</summary>
        <label class="rate-entry">Demand rate ($/kW)<input id="billRate" type="number" min="0" step="0.01" value="15"></label>
        <label class="peak-entry"><input id="otherPeak" type="checkbox"> Another interval reached the utility-only peak in both cases.</label>
        <p>Highest completed 15-minute interval sets the monthly demand charge in this example. Energy charges, recharge costs, taxes and other fees are outside this bill excerpt.</p>
      </details>
    </section>
    <section id="operationsPanel" aria-labelledby="operationsTitle" hidden>
      <h3 id="operationsTitle">Operating impact</h3>
      <p class="receipt-sub" id="impactKind"></p>
      <div class="result-line"><strong id="impactMetric"></strong><span id="impactMeaning"></span></div>
      <dl class="impact-readings"><div><dt>Utility only</dt><dd id="impactWithout"></dd></div><div><dt>With battery</dt><dd id="impactWith"></dd></div></dl>
      <p id="impactNote" class="receipt-note"></p>
    </section>
  </aside></div>
  <div class="cues" role="group" aria-label="Presenter event controls">
    <button type="button" id="trigger"></button><button type="button" id="hold"></button><button type="button" id="restore"></button>
  </div>
</section>
<div class="heading"><div><span class="phase" id="phase" aria-live="polite"></span><h2 id="title"></h2></div><p class="hint">Illustrative center · time compressed</p></div>
<p class="detail" id="impact"></p>

<div class="tenant"><div><label for="tenant">Tenant focus</label><select id="tenant" aria-label="Select a tenant"></select></div><div><span class="micro">Without a battery</span><p id="tenantOff"></p></div><div><span class="micro">Battery at the main</span><p id="tenantOn"></p></div></div>
<div class="ask"><span class="micro">At your property</span><strong id="question"></strong></div></section></section>
<p class="conditions">These photorealistic scenes are generated illustrations. The supported view assumes the battery and its controls can carry the stated load, ride through the dip within equipment tolerances, and supply the site independently during the outage. The traces are illustrative.</p><aside class="sources"><span class="micro">Documented evidence</span><p>A Texas field record documents large power swings at a crypto-mining site. EPRI describes how rapidly changing loads can cause local voltage flicker. Tenant responses and meter readings here are illustrative. <a href="https://pnnldoc.pnnl.gov/main/publications/external/technical_reports/PNNL-39191.pdf#page=14" target="_blank" rel="noopener">Texas field record</a> · <a href="https://www.epri.com/research/products/3002037176" target="_blank" rel="noopener">EPRI study</a></p></aside></div>`;
 
 const drawFeeder=bindFeeder(root,()=>render());

const $=id=>root.getElementById(id);
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const shops=[
  {name:'Grocery store',effect:'Grocery refrigeration controller trips',recovery:'Grocery controller restarting',sign:'GROCERY',width:226,color:'#325747',wall:'#b8b5a0',running:'LED high bays and refrigerated-case fans are on.',dip:'High bays dim. A refrigeration controller trips.',recover:'High bays relight while the case controller restarts.',out:'High bays go dark and the case fans stop.',back:'High bays relight. The refrigeration controller is restarting.',trips:true},
  {name:'Clothing store',effect:'clothing checkout resets',recovery:'clothing checkout rebooting',sign:'CLOTHING',width:126,color:'#754f58',wall:'#c5ada8',running:'The checkout terminal is ready for sales.',dip:'The checkout terminal resets during a sale.',recover:'Lighting is back while checkout reboots.',out:'Checkout is unavailable on utility power alone.',back:'Lighting returns. The checkout terminal reboots.',trips:true},
  {name:'Coffee shop',sign:'COFFEE',width:116,color:'#755039',wall:'#cfb490',running:'The espresso pump is running through a brew cycle.',dip:'The espresso pump keeps running.',recover:'The brew cycle continues.',out:'The espresso pump stops and the current brew is interrupted.',back:'Power returns. The barista can restart the brew.',trips:false},
  {name:'Restaurant',sign:'RESTAURANT',width:130,color:'#825e32',wall:'#ceb99e',running:'The kitchen exhaust fan is running.',dip:'The exhaust fan rides through the example dip.',recover:'The exhaust fan continues running.',out:'The kitchen exhaust fan stops.',back:'The fan resumes in this example.',trips:false},
  {name:'Clinic',sign:'CLINIC',width:118,color:'#43657a',wall:'#b6c3c4',running:'The reception desk can check patients in.',dip:'The reception display stays on through the example dip.',recover:'Reception check-in continues.',out:'The unbacked reception workstation goes offline.',back:'The front-desk workstation starts up again.',trips:false}
];
const events=[
  {tab:'Voltage dip',title:'A dip on the shared feeder reaches every storefront',question:'Which tenant takes longest to recover after a brief dip?',duration:11500},
  {tab:'Demand peak',title:'Five tenants create one peak at the meter',question:'When do grocery cooling, kitchens, and air conditioning peak together?',duration:12500},
  {tab:'Utility outage',title:'Backup keeps the tenants powered until the grid returns',question:'Which tenant operations matter most during a short outage?',duration:14500}
];
const tabs=[...root.querySelectorAll('[role=tab]')];
for(const [index,shop] of shops.entries())$('tenant').add(new Option(shop.name,index));
const clamp=x=>Math.max(0,Math.min(1,x));
let chapter=0,progress=0,playing=false,previous=0,request=0;
function reading(status,value,label,fraction,mode='normal'){return {status,value,label,fraction,mode};}
function scenario(i,x){
 if(i===0){
   const during=x>=timing.dip&&x<timing.recovered,after=x>=timing.recovered;
   return {stage:during?'dip':after?'recover':'normal',phase:during?'Voltage dips · slowed for viewing':after?'Utility voltage restored':'Utility normal',
    clock:during?'During dip':after?'After dip':'Before dip',
    note:during?({trip:'Grocery coolers and the register drop out; the clinic reboots. Battery-backed tenants stay open.',dim:'Lights dim across the strip; the clinic display and the register reset. Battery-backed tenants don’t notice.',flicker:'A brief flicker in every storefront. No one calls.'}[sev()]):after?({trip:'Utility voltage has recovered. The grocery controller is restarting and the clothing checkout is rebooting.',dim:'Utility voltage has recovered. The checkout and the clinic display are restarting.',flicker:'Utility voltage has recovered. Every storefront ran through it.'}[sev()]):'Watch the grocery case fans, checkout displays, espresso pump, kitchen exhaust and clinic reception. The two views represent the same five tenants.',
    sides:[reading(during?({trip:'Selected devices trip',dim:'Displays reset',flicker:'Flicker only'}[sev()]):after?(sev()==='flicker'?'All tenants operating':'Equipment restarting'):'All tenants operating',during?feeder().pct+'%':'100%','Example main voltage',during?feeder().pct/100:1,during?'dim':after?'restart':'normal'),reading(during?'Rides through':'All tenants operating','100%','Example main voltage',1,during?'support':'normal')]};
 }
 if(i===1){
   const active=x>=timing.peak,minutes=60*clamp((x-timing.peak)/(1-timing.peak)),energy=250*minutes/60;
   return {stage:'normal',phase:active?(x===1?'Peak hour complete':'Refrigeration, cooking and cooling overlap'):'Before the afternoon peak',clock:active?Math.round(minutes)+' / 60 min':'Before peak',
    note:active?'Both centers use 900 kW. The battery supplies 250 kW and the utility meter sees 650 kW. The battery has used '+Math.round(energy)+' kWh; a bill saving depends on whether this sets the billed peak.':'Later, all tenants are operating. The utility meter reads 500 kW and the battery has 650 kWh available to deliver before the one-hour peak.',
    sides:[reading('All tenants operating',active?'900 kW':'500 kW','Property meter',active?1:500/900),reading(active?'Battery shares peak':'All tenants operating',active?'650 kW':'500 kW','Property meter',(active?650:500)/900,active?'support':'normal')]};
 }
 const begin=timing.outage,restore=timing.restored,onBattery=x>=begin&&x<restore,back=x>=restore,before=x<begin;
 const mins=30*clamp((x-begin)/(restore-begin)),remaining=400-500*mins/60;
 return {stage:before?'normal':back?'back':'out',phase:before?'Utility normal':back?'Grid restored · battery on standby':'Grid outage · battery serving all five tenants',clock:before?'Before outage':back?'30 min · restored':Math.floor(mins+.00001)+' min into outage',
  note:before?'After the peak hour, 400 kWh remains. The backup system in this example can carry the entire 500 kW center, including the grocery high bays and tenant loads shown.':back?'Grid power returns after 30 minutes, with 150 kWh left. The supported tenants stay on as the battery returns to standby. In the other view, lights return while some equipment restarts.':'The grocery cases and storefront lighting lose utility power. In the supported view the case fans, tenant equipment and lights keep running from the same battery.',
  sides:[reading(before?'All tenants operating':back?'Power back · restarting':'Tenant loads offline',before?'Available':back?'Restored':'Offline','Utility service',onBattery?0:1,before?'normal':back?'restart':'off'),
    reading(before?'All tenants operating':back?'Back on grid':'On backup',Math.round(remaining)+' kWh','Remaining battery energy',remaining/400,onBattery?'support':'normal')]};
}


function render(){
 if(root.host.hidden)return;
 drawFeeder(chapter,progress);
 const state=scenario(chapter,progress),shop=shops[Number($('tenant').value)];
 present(chapter,progress,state,reduced.matches,shops);
 if($('phase').textContent!==state.phase)$('phase').textContent=state.phase;
 $('clock').textContent=state.clock;$('impact').textContent=state.note;
 $('tenantOff').textContent=shop[state.stage]||shop.running;$('tenantOn').textContent=shop.running;
 $('seek').value=Math.round(progress*1000);$('seek').setAttribute('aria-valuetext',state.clock);
 $('play').textContent=playing?'Pause':progress>=1?'Replay':'Play';
}
function tick(now){
 if(!playing)return;progress=clamp(progress+(now-previous)/events[chapter].duration);previous=now;
 if(progress>=1)playing=false;render();if(playing)request=requestAnimationFrame(tick);
}
function stop(){playing=false;cancelAnimationFrame(request);}
function start(){stop();if(progress>=1)progress=0;playing=true;previous=performance.now();render();request=requestAnimationFrame(tick);}
function select(i, autoplay=true){
 stop();chapter=i;progress=0;tabs.forEach((tab,j)=>{tab.tabIndex=j===i?0:-1;tab.setAttribute('aria-selected',String(j===i));});
 $('event').setAttribute('aria-labelledby',tabs[i].id);$('title').textContent=events[i].title;$('question').textContent=events[i].question;
 $('next').textContent=i===2?'First event ↺':'Next: '+events[i+1].tab+' →';render();if(autoplay && !reduced.matches)start();
}
$('play').addEventListener('click',()=>{if(playing){stop();render();}else start();});
$('seek').addEventListener('input',()=>{stop();progress=Number($('seek').value)/1000;render();});
$('next').addEventListener('click',()=>{select((chapter+1)%3);tabs[chapter].focus();});
tabs.forEach((tab,i)=>{tab.addEventListener('click',()=>select(i));tab.addEventListener('keydown',e=>{const pos={ArrowLeft:(i+2)%3,ArrowRight:(i+1)%3,Home:0,End:2};if(e.key in pos){e.preventDefault();select(pos[e.key]);tabs[chapter].focus();}});});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();render();}});
reduced.addEventListener('change',()=>{if(reduced.matches)stop();render();});
const present=bindPresentation(root,"shopping-strip",(point,autoplay)=>{
    stop();progress=point;
    if(autoplay && !reduced.matches)start();else render();
  },index=>{const pick=$('tenant');pick.value=String(index);pick.dispatchEvent(new Event('change'));},render,scenario);
window.addEventListener('resize',render);

 return {
   pause(){stop();render();},
   select,
   snapshot(){return {chapter,progress,playing};},
   restore(state){
     select(state.chapter,false);
     progress=state.progress;
     if(state.playing && !reduced.matches)start();
     else render();
   }
 };
}


  const shell = `<style>
    :host{display:block;color:#173c3c;font:16px/1.4 "Segoe UI",Arial,sans-serif;min-width:0}
    *{box-sizing:border-box}
    .choose{display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:0 0 12px;border-bottom:1px solid #cfd7ce}
    .choose span{font-size:14px;font-weight:650;color:#36564e}
    .switch{display:inline-flex;padding:3px;background:#e8ece5;border:1px solid #cad3c8;border-radius:9px}
    button{font:600 14px/1.3 "Segoe UI",Arial,sans-serif;background:transparent;color:#36564e;border:0;border-radius:6px;padding:10px 19px;min-height:40px;cursor:pointer}
    button[aria-selected=true]{background:#173f37;color:#fff}
    button:focus-visible{outline:3px solid #b77929;outline-offset:2px}
    [hidden]{display:none!important}.pane{display:block}
    @media(max-width:540px){.choose{gap:3px;width:100%}.choose>span{font-size:12px}.switch{width:100%}.switch button{flex:1;min-width:0;white-space:normal;padding:6px 4px;font-size:13px}}
  </style>
  <div class="choose"><span id="property-label">Choose a property</span>
    <div class="switch" role="tablist" aria-labelledby="property-label">
      <button type="button" role="tab" id="choose-factory" aria-controls="factory" aria-selected="true">Factory</button>
      <button type="button" role="tab" id="choose-shopping-strip" aria-controls="shopping-strip" aria-selected="false" tabindex="-1">Shopping strip</button>
      <button type="button" role="tab" id="choose-restaurant" aria-controls="restaurant" aria-selected="false" tabindex="-1">Standalone restaurant</button>
    </div>
  </div>
  <section class="pane" role="tabpanel" id="factory" aria-labelledby="choose-factory"></section>
  <section class="pane" role="tabpanel" id="shopping-strip" aria-labelledby="choose-shopping-strip" hidden></section>
  <section class="pane" role="tabpanel" id="restaurant" aria-labelledby="choose-restaurant" hidden></section>`;
  const views = new Map([['factory', mountFactory], ['shopping-strip', mountShoppingStrip], ['restaurant', mountRestaurant]]);

  class SiteWalkthroughs extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({mode:'open'}).innerHTML = shell;
      this.scenes = new Map();
      this.property = 'factory';
      this.firstView = true;
      const buttons = [...this.shadowRoot.querySelectorAll('[role=tab]')];
      buttons.forEach((button, index) => {
        button.addEventListener('click', () => this.show(button.getAttribute('aria-controls')));
        button.addEventListener('keydown', event => {
          const next = {ArrowLeft: (index+buttons.length-1)%buttons.length, ArrowRight: (index+1)%buttons.length, Home: 0, End: buttons.length-1}[event.key];
          if (next === undefined) return;
          event.preventDefault();
          event.stopPropagation();
          buttons[next].click();
          buttons[next].focus();
        });
      });
      this.observer = new IntersectionObserver(entries => {
        if (!entries[entries.length-1].isIntersecting) {
          this.pause();
          return;
        }
        if (this.firstView) this.show(this.property);
      });
    }
    connectedCallback() { this.observer.observe(this); }
    disconnectedCallback() { this.pause(); this.observer.disconnect(); }
    pause() { this.scenes.get(this.property)?.pause(); }
    setFeeder(level) { setFeederLevel(level); }
    setDip(pct) { setFeederDip(pct); }
    get feeder() { return feederLevel; }
    get dip() { return feeder().dip; }
    get severity() { return feeder().severity; }
    show(property = this.property, eventIndex) {
      if (!views.has(property)) return;
      this.firstView = false;
      const changed = property !== this.property;
      const previousState = this.scenes.get(this.property)?.snapshot();
      if (changed) this.pause();
      this.property = property;
      for (const key of views.keys()) {
        const active = key === property;
        const tab = this.shadowRoot.getElementById('choose-' + key);
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        this.shadowRoot.getElementById(key).hidden = !active;
      }
      let scene = this.scenes.get(property);
      if (!scene) {
        const pane = this.shadowRoot.getElementById(property);
        scene = views.get(property)(pane.attachShadow({mode:'open'}));
        this.scenes.set(property, scene);
      }
      if (Number.isInteger(eventIndex) && eventIndex >= 0 && eventIndex <= 2) {
        scene.select(eventIndex);
      } else if (changed && previousState) {
        scene.restore(previousState);
      } else if (!previousState) {
        scene.restore({chapter:0,progress:0,playing:true});
      }
    }
  }
  customElements.define('c4-site-walkthroughs', SiteWalkthroughs);
})();
