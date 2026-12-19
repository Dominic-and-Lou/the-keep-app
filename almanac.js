(() => {
  const SKEY='keep_cloudbrain_session', BASE='https://iwaovvkmrphczsrsugmj.supabase.co', KEY='sb_publishable_fGQCbZeORxrET5V6oSwIMg_HJNflUDw';
  const stage=document.getElementById('almanac-stage'); if(!stage)return;
  let view='week', anchor=new Date(), blocks=[], inbox=[], attendance=[], markers=[], busy=false, inboxView=null, blockStartMemory=null, editingSeriesId=null, seriesRowsCache=[];
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const ymd=d=>{d=new Date(d);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
  const day0=d=>{d=new Date(d);d.setHours(0,0,0,0);return d};
  const add=(d,n)=>{d=new Date(d);d.setDate(d.getDate()+n);return d};
  const mon=d=>{d=day0(d);const n=d.getDay()||7;return add(d,1-n)};
  const month0=d=>{d=day0(d);d.setDate(1);return d};
  const same=(a,b)=>ymd(a)===ymd(b);
  const fmtDay=(d,short=false)=>new Intl.DateTimeFormat('en-GB',{weekday:short?'short':'long',day:'numeric',month:'short'}).format(d);
  const fmtTime=x=>new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(x));
  const read=()=>{try{return JSON.parse(localStorage.getItem(SKEY)||'null')}catch{return null}};
  const save=s=>{if(s)localStorage.setItem(SKEY,JSON.stringify(s));else localStorage.removeItem(SKEY);window.dispatchEvent(new CustomEvent('keep:session-updated',{detail:s}))};
  async function refresh(){const s=read();if(!s?.refresh_token)return false;const r=await fetch(BASE+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:KEY,'content-type':'application/json'},body:JSON.stringify({refresh_token:s.refresh_token})});const d=await r.json().catch(()=>({}));if(!r.ok||!d.access_token){save(null);return false}save(d);return true}
  async function rest(table,opt={},retry=true){const s=read();if(!s?.access_token)throw Error('Sign into Cloudbrain to open the Almanac.');const u=new URL(BASE+'/rest/v1/'+table);Object.entries(opt.q||{}).forEach(([k,v])=>{if(v!==undefined&&v!==null&&v!=='')u.searchParams.set(k,v)});const r=await fetch(u,{method:opt.method||'GET',headers:{apikey:KEY,Authorization:'Bearer '+s.access_token,'content-type':'application/json',...(opt.prefer?{Prefer:opt.prefer}:{})},body:opt.body===undefined?undefined:JSON.stringify(opt.body)});if(r.status===401&&retry&&await refresh())return rest(table,opt,false);const raw=await r.text();let d=null;if(raw){try{d=JSON.parse(raw)}catch{d=raw}}if(!r.ok)throw Error(d?.message||d?.error||('Almanac request failed ('+r.status+').'));return d}
  function range(){if(view==='day'){const s=day0(anchor);return[s,add(s,1)]}if(view==='month'){const s=mon(month0(anchor)),n=month0(anchor);n.setMonth(n.getMonth()+1);return[s,add(mon(n),7)]}const s=mon(anchor);return[s,add(s,7)]}
  function signedOut(){stage.innerHTML='<div class="almanac-empty"><p><strong>The Almanac uses the Cloudbrain sign-in.</strong></p><p>Open Cloudbrain once, sign in, then come back here.</p><button class="crimson-button" data-open-cb>Open Cloudbrain</button></div>';stage.querySelector('[data-open-cb]')?.addEventListener('click',()=>document.querySelector('[data-room-target="cloudbrain"]')?.click())}
  async function load(){if(busy)return;busy=true;stage.innerHTML='<div class="almanac-empty">Opening the week…</div>';try{const s=read();if(!s?.access_token){signedOut();return}const uid=s.user?.id;if(!uid)throw Error('Cloudbrain session is missing its user id. Sign out and back in.');const [a,b]=range();[blocks,inbox,attendance,markers]=await Promise.all([
      rest('almanac_blocks',{q:{select:'*',user_id:'eq.'+uid,and:'(starts_at.lt.'+b.toISOString()+',ends_at.gt.'+a.toISOString()+')',order:'starts_at.asc'}}),
      rest('almanac_inbox',{q:{select:'*',user_id:'eq.'+uid,status:'in.(active,planned)',order:'bucket.asc,sort_order.asc,updated_at.desc'}}),
      rest('home_ed_attendance',{q:{select:'*',user_id:'eq.'+uid,and:'(attendance_date.gte.'+ymd(a)+',attendance_date.lt.'+ymd(b)+')',order:'attendance_date.asc'}}).catch(()=>[]),
      rest('almanac_markers',{q:{select:'*',user_id:'eq.'+uid,status:'eq.active',and:'(marker_date.gte.'+ymd(a)+',marker_date.lt.'+ymd(b)+')',order:'marker_date.asc,marker_time.asc.nullsfirst,created_at.asc'}}).catch(()=>[])
    ]);render()}catch(e){stage.innerHTML='<div class="almanac-empty"><p class="owner">The page caught</p><h2>The Almanac did not open.</h2><p>'+esc(e.message||e)+'</p><button class="crimson-button" data-retry>Try again</button></div>';stage.querySelector('[data-retry]')?.addEventListener('click',load)}finally{busy=false}}
  function label(){if(view==='day')return fmtDay(anchor);if(view==='month')return new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric'}).format(anchor);const s=mon(anchor),e=add(s,6);return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short'}).format(s)+' – '+new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'}).format(e)}
  function attended(d){const k=ymd(d);return attendance.some(x=>x.attendance_date===k)||blocks.some(x=>x.category==='home_ed'&&x.status==='done'&&ymd(x.starts_at)===k)}
  function days(){if(view==='day')return[day0(anchor)];const s=mon(anchor);return Array.from({length:7},(_,i)=>add(s,i))}
  function mark(a){return a==='protected'?'◆':a==='interruptible'?'↔':a==='light'?'◇':''}
  function markerIcon(type){return type==='deadline'?'!':type==='birthday'?'✦':type==='anniversary'?'∞':type==='milestone'?'◆':type==='reminder'?'•':'○'}
  function markerTimeLabel(marker){return marker.marker_time?String(marker.marker_time).slice(0,5):''}
  function markersForDay(d){const key=ymd(d);return markers.filter(m=>m.marker_date===key&&m.status==='active')}
  function markerChip(marker,compact=false){const time=markerTimeLabel(marker);return '<button type="button" class="almanac-marker owner-'+esc(marker.owner)+' type-'+esc(marker.marker_type)+(compact?' compact':'')+'" data-marker="'+esc(marker.id)+'"><b>'+esc(markerIcon(marker.marker_type))+'</b><span>'+(time?esc(time)+' ':'')+esc(marker.title)+'</span></button>'}
  function markerStrip(d){const rows=markersForDay(d);return rows.length?'<div class="almanac-marker-strip">'+rows.map(m=>markerChip(m,true)).join('')+'</div>':''}
  function dayBounds(d){const start=day0(d);return[start,add(start,1)]}
  function intersectsDay(b,d){const [start,end]=dayBounds(d);return new Date(b.ends_at)>start&&new Date(b.starts_at)<end}
  function visibleInterval(b,d){const start=new Date(d);start.setHours(8,0,0,0);const end=new Date(d);end.setHours(21,0,0,0);const bs=new Date(b.starts_at),be=new Date(b.ends_at);if(be<=start||bs>=end)return null;return{start:bs<start?start:bs,end:be>end?end:be}}
  function layoutsForDay(d){const items=blocks.filter(b=>intersectsDay(b,d)&&visibleInterval(b,d)).map(b=>({block:b,interval:visibleInterval(b,d)})).sort((a,b)=>a.interval.start-b.interval.start||a.interval.end-b.interval.end);const result=new Map();let cluster=[],clusterEnd=null;const finish=()=>{if(!cluster.length)return;const active=[];let maxCols=1;cluster.forEach(item=>{for(let i=active.length-1;i>=0;i--)if(active[i].end<=item.interval.start)active.splice(i,1);const used=new Set(active.map(x=>x.col));let col=0;while(used.has(col))col++;item.col=col;active.push({end:item.interval.end,col});maxCols=Math.max(maxCols,col+1)});cluster.forEach(item=>result.set(item.block.id,{col:item.col,total:maxCols}));cluster=[];clusterEnd=null};items.forEach(item=>{if(cluster.length&&item.interval.start>=clusterEnd)finish();cluster.push(item);clusterEnd=clusterEnd&&clusterEnd>item.interval.end?clusterEnd:item.interval.end});finish();return result}
  function blockTimeLabel(b,d){const [dayStart,dayEnd]=dayBounds(d),bs=new Date(b.starts_at),be=new Date(b.ends_at);const startsHere=bs>=dayStart&&bs<dayEnd,endsHere=be>dayStart&&be<=dayEnd;if(startsHere&&endsHere)return fmtTime(b.starts_at)+'–'+fmtTime(b.ends_at);if(startsHere)return fmtTime(b.starts_at)+' →';if(endsHere)return '→ '+fmtTime(b.ends_at);return 'continues'}
  function block(b,d,layout){const interval=visibleInterval(b,d);if(!interval)return'';const ds=new Date(d);ds.setHours(8,0,0,0);const top=(interval.start-ds)/60000,rawHeight=(interval.end-interval.start)/60000,height=Math.max(12,rawHeight),shortClass=rawHeight<25?' is-short':'';let horizontal='';if(layout?.total>1){const slice=96/layout.total;horizontal=';left:'+(2+layout.col*slice)+'%;width:'+(slice-1)+'%'}const spanClass=intersectsDay(b,d)&&(!same(new Date(b.starts_at),d)||!same(new Date(new Date(b.ends_at).getTime()-1),d))?' is-multiday':'';return '<button class="almanac-block owner-'+esc(b.owner)+' cat-'+esc(b.category)+' status-'+esc(b.status)+spanClass+shortClass+'" data-block="'+esc(b.id)+'" style="top:'+top+'px;height:'+height+'px'+horizontal+'"><span>'+esc(blockTimeLabel(b,d))+'</span><strong>'+mark(b.attention_mode)+' '+esc(b.title)+'</strong><small>'+esc((b.category||'').replaceAll('_',' '))+'</small></button>'}
  function timeGrid(){const ds=days(),hs=Array.from({length:14},(_,i)=>8+i);let h='<div class="almanac-scroll"><div class="almanac-time-grid '+(view==='day'?'is-day':view==='week'?'is-week':'')+'" style="--days:'+ds.length+'"><div class="almanac-corner"></div>';h+=ds.map((d,i)=>'<div class="almanac-day-head '+(same(d,new Date())?'is-today':'')+'" style="grid-column:'+(i+2)+'"><button data-day="'+ymd(d)+'"><strong>'+esc(fmtDay(d,true))+'</strong><span>'+d.getDate()+'</span></button>'+(attended(d)?'<small>home ed ✓</small>':'')+markerStrip(d)+'</div>').join('');h+='<div class="almanac-time-rail">'+hs.map(x=>'<span style="top:'+((x-8)*60)+'px">'+pad(x)+':00</span>').join('')+'</div>';h+=ds.map((d,i)=>{const layout=layoutsForDay(d);return '<div class="almanac-day-column '+(same(d,new Date())?'is-today':'')+'" style="grid-column:'+(i+2)+'"><div class="almanac-lane-labels"><span>Lou</span><span>D</span></div>'+hs.slice(0,-1).map((x,j)=>'<i class="hour-line" style="top:'+(j*60)+'px"></i>').join('')+'<i class="lane-line"></i>'+blocks.filter(b=>intersectsDay(b,d)).map(b=>block(b,d,layout.get(b.id))).join('')+'</div>'}).join('');return h+'</div></div>'}
  function monthSpanInfo(b,d){const bs=new Date(b.starts_at),beInclusive=new Date(new Date(b.ends_at).getTime()-1);const multi=!same(bs,beInclusive);if(!multi)return{multi:false,marker:fmtTime(b.starts_at),cls:''};if(same(bs,d))return{multi:true,marker:'▶',cls:' span-start'};if(same(beInclusive,d))return{multi:true,marker:'◀',cls:' span-end'};return{multi:true,marker:'↔',cls:' span-middle'}}
  function monthGrid(){const first=month0(anchor),start=mon(first),ds=Array.from({length:42},(_,i)=>add(start,i));return '<div class="almanac-month"><div class="almanac-month-weekdays">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x=>'<span>'+x+'</span>').join('')+'</div><div class="almanac-month-grid">'+ds.map(d=>{const its=blocks.filter(b=>intersectsDay(b,d)).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));return '<div class="almanac-month-day '+(d.getMonth()!==first.getMonth()?'is-outside ':'')+(same(d,new Date())?'is-today':'')+'"><button type="button" class="almanac-month-date" data-day="'+ymd(d)+'"><span class="date">'+d.getDate()+'</span></button>'+(attended(d)?'<span class="attendance-dot"></span>':'')+'<div class="almanac-month-markers">'+markersForDay(d).map(m=>markerChip(m,true)).join('')+'</div><div class="almanac-month-items">'+its.map(b=>{const span=monthSpanInfo(b,d);return '<small class="owner-'+esc(b.owner)+(span.multi?' is-span':'')+span.cls+'">'+esc(span.marker)+' '+esc(b.title)+'</small>'}).join('')+'</div></div>'}).join('')+'</div></div>'}
  function inboxCard(bucket,title,copy){const rows=inbox.filter(x=>x.bucket===bucket&&['active','planned'].includes(x.status));return '<section class="almanac-card"><div class="almanac-card-head"><div><p class="owner">'+title+'</p><p>'+copy+'</p></div><div class="almanac-card-buttons"><button class="quiet-button" data-open-inbox="'+bucket+'">Open</button><button class="quiet-button" data-add-inbox="'+bucket+'">Add</button></div></div><div class="almanac-inbox-list">'+(rows.slice(0,5).map(r=>'<article class="almanac-inbox-item owner-'+esc(r.owner)+'"><div><strong>'+esc(r.title)+'</strong>'+(r.notes?'<p>'+esc(r.notes)+'</p>':'')+'</div><div class="almanac-inbox-actions">'+(bucket==='notebook'?'<button data-promote="'+r.id+'">→ Returns</button>':'<button data-plan="'+r.id+'">Plan</button>')+'<button data-done="'+r.id+'">✓</button></div></article>').join('')||'<div class="almanac-empty small">Nothing here. That is allowed.</div>')+(rows.length>5?'<button type="button" class="quiet-button almanac-more" data-open-inbox="'+bucket+'">Open all '+rows.length+'</button>':'')+'</div></section>'}
  function fullInbox(bucket){const title=bucket==='return'?'Returns':'Notebook';const copy=bucket==='return'?'Things that need to come back into planning.':'Loose capture, ideas and fragments. Nothing here becomes an obligation by existing.';const rows=inbox.filter(x=>x.bucket===bucket&&['active','planned'].includes(x.status));return '<section class="almanac-inbox-page"><div class="almanac-toolbar"><div><p class="owner">The Almanac</p><h2>'+title+'</h2><p>'+copy+'</p></div><div class="almanac-toolbar-actions"><button class="quiet-button" data-back-calendar>← Calendar</button><button class="crimson-button" data-add-inbox="'+bucket+'">Add</button></div></div><div class="continuity-filter"><input data-inbox-search placeholder="Search '+title.toLowerCase()+'…"><select data-inbox-owner><option value="all">Everyone</option><option value="lou">Lou</option><option value="dominic">Dominic</option><option value="shared">Shared</option></select></div><div class="almanac-full-list" data-full-inbox-list>'+fullInboxRows(rows,bucket)+'</div></section>'}
  function fullInboxRows(rows,bucket){return rows.map(r=>'<article class="almanac-full-item owner-'+esc(r.owner)+'"><div><div class="almanac-full-meta"><span>'+esc(r.owner)+'</span><span>'+esc(r.status)+'</span></div><h3>'+esc(r.title)+'</h3>'+(r.notes?'<p>'+esc(r.notes)+'</p>':'')+'</div><div class="almanac-full-actions"><button class="quiet-button" data-edit-inbox="'+r.id+'">Edit</button>'+(bucket==='notebook'?'<button class="quiet-button" data-promote="'+r.id+'">→ Returns</button>':'<button class="quiet-button" data-plan="'+r.id+'">Plan</button>')+'<button class="quiet-button" data-done="'+r.id+'">Done</button><button class="quiet-button" data-archive="'+r.id+'">Archive</button></div></article>').join('')||'<div class="almanac-empty">Nothing here. That is allowed.</div>'}
  function filterFullInbox(query,owner){const q=String(query||'').toLowerCase();const rows=inbox.filter(r=>r.bucket===inboxView&&['active','planned'].includes(r.status)&&(owner==='all'||r.owner===owner)&&(!q||[r.title,r.notes,r.owner,r.status].some(v=>String(v||'').toLowerCase().includes(q))));const list=stage.querySelector('[data-full-inbox-list]');if(list)list.innerHTML=fullInboxRows(rows,inboxView);bind()}

  function render(){if(inboxView){stage.innerHTML=fullInbox(inboxView);bind();return}stage.innerHTML='<div class="almanac-toolbar"><div><p class="owner">The Almanac</p><h2>'+esc(label())+'</h2><p>A shared map of time, not a productivity court.</p></div><div class="almanac-toolbar-actions"><div class="almanac-view-switch">'+['day','week','month'].map(v=>'<button data-view="'+v+'" class="'+(view===v?'is-active':'')+'">'+v[0].toUpperCase()+v.slice(1)+'</button>').join('')+'</div><div class="almanac-nav"><button data-nav="-1">‹</button><button data-today>Today</button><button data-nav="1">›</button></div><label class="almanac-jump">Jump <input type="date" data-jump value="'+ymd(anchor)+'"></label><button class="quiet-button" data-add-marker>Add marker</button><button class="crimson-button" data-add-block>Add time</button></div></div><div class="almanac-legend"><span class="owner-lou">Lou</span><span class="owner-dominic">Dominic</span><span class="owner-shared">Shared</span><span>◆ protected · ↔ interruptible · ◇ light</span><span>Google Calendar: later, read-first overlay.</span></div><div class="almanac-layout '+(view==='week'?'week-stacked':'')+'"><section class="almanac-main">'+(view==='month'?monthGrid():timeGrid())+'</section><aside class="almanac-side"><section class="almanac-card compact"><p class="owner">Home education</p><h3>'+new Set(attendance.map(x=>x.attendance_date)).size+' archived attendance marks in view</h3><p>Done home-ed blocks maintain attendance automatically.</p></section>'+inboxCard('return','Returns','Things that must come back into planning.')+inboxCard('notebook','Notebook','Loose capture. It can stay loose.')+'</aside></div>';bind()}
  function ensureDialogs(){
    if(document.getElementById('almanac-block-dialog'))return;
    const blockDialog=[
      '<dialog class="keep-dialog" id="almanac-block-dialog"><form method="dialog" class="keep-dialog-inner" id="almanac-block-form">',
      '<p class="owner">Time block</p><h2 id="ab-heading">Put something in the day</h2>',
      '<input type="hidden" id="ab-id"><input type="hidden" id="ab-inbox">',
      '<label>Title<input id="ab-title" required maxlength="160"></label>',
      '<div class="almanac-form-row"><label>Owner<select id="ab-owner"><option value="lou">Lou</option><option value="dominic">Dominic</option><option value="shared">Shared</option></select></label>',
      '<label>Category<select id="ab-cat"><option value="home_ed">Home ed</option><option value="study">Study</option><option value="creative">Creative</option><option value="relationship">Us</option><option value="social">Social</option><option value="household">Household</option><option value="admin">Admin</option><option value="health">Health</option><option value="rest">Rest</option><option value="appointment">Appointment</option><option value="activity">Activity</option><option value="autonomous">Autonomous</option><option value="other">Other</option></select></label></div>',
      '<div class="almanac-form-row"><label>Starts<input id="ab-start" type="datetime-local" required></label><label>Ends<input id="ab-end" type="datetime-local" required></label></div>',
      '<label>Attention<select id="ab-att"><option value="none">No marker</option><option value="light">◇ Light</option><option value="interruptible">↔ Interruptible</option><option value="protected">◆ Protected</option></select></label>',
      '<label>Notes<textarea id="ab-notes"></textarea></label>',
      '<label>Status<select id="ab-status"><option value="planned">Planned</option><option value="done">Done</option><option value="cancelled">Cancelled</option><option value="missed">Unaccounted for</option></select></label>',
      '<label>Repeat<select id="ab-repeat"><option value="none">Does not repeat</option><option value="weekly">Weekly</option></select></label>',
      '<div class="almanac-repeat-options" id="ab-repeat-options" hidden>',
      '<div class="almanac-repeat-days"><label><input type="checkbox" value="1"><span>Mon</span></label><label><input type="checkbox" value="2"><span>Tue</span></label><label><input type="checkbox" value="3"><span>Wed</span></label><label><input type="checkbox" value="4"><span>Thu</span></label><label><input type="checkbox" value="5"><span>Fri</span></label><label><input type="checkbox" value="6"><span>Sat</span></label><label><input type="checkbox" value="0"><span>Sun</span></label></div>',
      '<label>Repeat until<input id="ab-repeat-until" type="date"></label><small>Each date becomes its own block, so one cancelled day does not disturb the rest of the series.</small>',
      '</div><p class="almanac-series-note" id="ab-series-note" hidden>This is one occurrence in a recurring series. Editing here changes this occurrence only.</p>',
      '<p class="form-message" id="ab-msg"></p>',
      '<div class="dialog-actions"><button type="button" class="quiet-button" id="ab-edit-series" hidden>Edit series</button><button type="button" class="quiet-button" id="ab-duplicate" hidden>Duplicate</button><button type="button" class="quiet-button" data-close-ab>Cancel</button><button type="submit" class="crimson-button">Save</button></div>',
      '</form></dialog>'
    ].join('');
    const inboxDialog='<dialog class="keep-dialog" id="almanac-inbox-dialog"><form method="dialog" class="keep-dialog-inner" id="almanac-inbox-form"><p class="owner" id="ai-label">Notebook</p><h2 id="ai-heading">Keep a thought</h2><input type="hidden" id="ai-id"><input type="hidden" id="ai-bucket"><label>Title<input id="ai-title" required maxlength="200"></label><label>Owner<select id="ai-owner"><option value="lou">Lou</option><option value="dominic">Dominic</option><option value="shared">Shared</option></select></label><label>Notes<textarea id="ai-notes"></textarea></label><p class="form-message" id="ai-msg"></p><div class="dialog-actions"><button type="button" class="quiet-button" data-close-ai>Cancel</button><button type="submit" class="crimson-button">Keep it</button></div></form></dialog>';
    const markerDialog='<dialog class="keep-dialog" id="almanac-marker-dialog"><form method="dialog" class="keep-dialog-inner" id="almanac-marker-form"><p class="owner">Date marker</p><h2 id="am-heading">Mark the day</h2><input type="hidden" id="am-id"><label>Title<input id="am-title" required maxlength="180"></label><div class="almanac-form-row"><label>Date<input id="am-date" type="date" required></label><label>Time <small>(optional)</small><input id="am-time" type="time"></label></div><div class="almanac-form-row"><label>Owner<select id="am-owner"><option value="lou">Lou</option><option value="dominic">Dominic</option><option value="shared">Shared</option></select></label><label>Type<select id="am-type"><option value="deadline">Deadline</option><option value="birthday">Birthday</option><option value="anniversary">Anniversary</option><option value="reminder">Reminder</option><option value="milestone">Milestone</option><option value="other">Other</option></select></label></div><label>Notes<textarea id="am-notes"></textarea></label><p class="form-message" id="am-msg"></p><div class="dialog-actions"><button type="button" class="quiet-button" id="am-archive" hidden>Archive</button><button type="button" class="quiet-button" data-close-am>Cancel</button><button type="submit" class="crimson-button">Save marker</button></div></form></dialog>';
    document.body.insertAdjacentHTML('beforeend',blockDialog+inboxDialog+markerDialog);
    document.querySelector('[data-close-ab]').onclick=()=>document.getElementById('almanac-block-dialog').close();
    document.querySelector('[data-close-ai]').onclick=()=>document.getElementById('almanac-inbox-dialog').close();
    document.querySelector('[data-close-am]').onclick=()=>document.getElementById('almanac-marker-dialog').close();
    document.getElementById('almanac-block-form').addEventListener('submit',saveBlock);
    document.getElementById('almanac-inbox-form').addEventListener('submit',saveInbox);
    document.getElementById('almanac-marker-form').addEventListener('submit',saveMarker);
    document.getElementById('am-archive').addEventListener('click',archiveMarker);
    document.getElementById('ab-start').addEventListener('change',()=>{
      const startInput=document.getElementById('ab-start'),endInput=document.getElementById('ab-end'),next=new Date(startInput.value),currentEnd=new Date(endInput.value);
      if(Number.isNaN(next.getTime()))return;
      let duration=3600000;
      if(blockStartMemory instanceof Date&&!Number.isNaN(blockStartMemory.getTime())&&!Number.isNaN(currentEnd.getTime()))duration=Math.max(15*60000,currentEnd.getTime()-blockStartMemory.getTime());
      endInput.value=dt(new Date(next.getTime()+duration));
      blockStartMemory=new Date(next);
      if(document.getElementById('ab-repeat').value==='weekly')setDefaultRepeatDay(next);
    });
    document.getElementById('ab-repeat').addEventListener('change',syncRepeatUi);
    document.getElementById('ab-duplicate').addEventListener('click',duplicateDraft);document.getElementById('ab-edit-series').addEventListener('click',editWholeSeries);
  }
  function dt(d){return ymd(d)+'T'+pad(d.getHours())+':'+pad(d.getMinutes())}
  function syncRepeatUi(){const repeat=document.getElementById('ab-repeat'),options=document.getElementById('ab-repeat-options');options.hidden=repeat.value!=='weekly';if(repeat.value==='weekly'){const start=new Date(document.getElementById('ab-start').value);if(!Number.isNaN(start.getTime()))setDefaultRepeatDay(start)}}
  function setDefaultRepeatDay(start){const boxes=[...document.querySelectorAll('#ab-repeat-options input[type="checkbox"]')];if(!boxes.some(x=>x.checked)){const box=boxes.find(x=>Number(x.value)===start.getDay());if(box)box.checked=true}}
  function duplicateDraft(){const id=document.getElementById('ab-id');if(!id.value)return;id.value='';editingSeriesId=null;seriesRowsCache=[];document.getElementById('ab-heading').textContent='Duplicate this block';document.getElementById('ab-repeat').disabled=false;document.getElementById('ab-repeat').value='none';document.getElementById('ab-repeat-options').hidden=true;document.getElementById('ab-series-note').hidden=true;document.getElementById('ab-edit-series').hidden=true;document.getElementById('ab-duplicate').hidden=true;document.getElementById('ab-msg').textContent='Copy ready. Change the date or anything else, then save.'}
  async function editWholeSeries(){
    const id=document.getElementById('ab-id').value;
    const current=blocks.find(x=>x.id===id);
    if(!current?.recurrence_series_id)return;
    const s=read();
    const rows=await rest('almanac_blocks',{q:{select:'*',user_id:'eq.'+s.user.id,recurrence_series_id:'eq.'+current.recurrence_series_id,order:'starts_at.asc'}});
    if(!rows?.length)return;
    seriesRowsCache=rows;
    editingSeriesId=current.recurrence_series_id;
    const first=rows[0],rule=first.recurrence_rule||current.recurrence_rule||{};
    const start=new Date(first.starts_at),end=new Date(first.ends_at);
    document.getElementById('ab-heading').textContent='Edit recurring series';
    document.getElementById('ab-id').value=first.id;
    document.getElementById('ab-title').value=first.title||'';
    document.getElementById('ab-owner').value=first.owner||'shared';
    document.getElementById('ab-cat').value=first.category||'other';
    document.getElementById('ab-start').value=dt(start);
    document.getElementById('ab-end').value=dt(end);
    document.getElementById('ab-att').value=first.attention_mode||'none';
    document.getElementById('ab-notes').value=first.notes||'';
    document.getElementById('ab-status').value=first.status||'planned';
    const repeat=document.getElementById('ab-repeat');repeat.disabled=false;repeat.value='weekly';
    document.getElementById('ab-repeat-options').hidden=false;
    document.querySelectorAll('#ab-repeat-options input[type="checkbox"]').forEach(box=>box.checked=(rule.weekdays||[]).includes(Number(box.value)));
    document.getElementById('ab-repeat-until').value=rule.until||ymd(new Date(rows[rows.length-1].starts_at));
    document.getElementById('ab-series-note').hidden=false;
    document.getElementById('ab-series-note').textContent='Editing the whole series. Saving will rebuild all occurrences from the original start date.';
    document.getElementById('ab-edit-series').hidden=true;
    blockStartMemory=new Date(start);
  }
  function openBlock(b=null,seed={}){
    ensureDialogs();
    let s=b?new Date(b.starts_at):new Date(anchor);if(!b)s.setHours(9,0,0,0);
    const e=b?new Date(b.ends_at):new Date(s.getTime()+3600000);
    document.getElementById('ab-heading').textContent=b?(b.recurrence_series_id?'Edit this occurrence':'Edit this block'):'Put something in the day';
    document.getElementById('ab-id').value=b?.id||'';
    document.getElementById('ab-inbox').value=seed.id||'';
    document.getElementById('ab-title').value=b?.title||seed.title||'';
    document.getElementById('ab-owner').value=b?.owner||seed.owner||'shared';
    document.getElementById('ab-cat').value=b?.category||'other';
    document.getElementById('ab-start').value=dt(s);
    document.getElementById('ab-end').value=dt(e);
    document.getElementById('ab-att').value=b?.attention_mode||'none';
    document.getElementById('ab-notes').value=b?.notes||seed.notes||'';
    document.getElementById('ab-status').value=b?.status||'planned';
    const repeat=document.getElementById('ab-repeat');
    repeat.value='none';repeat.disabled=Boolean(b?.recurrence_series_id);
    document.querySelectorAll('#ab-repeat-options input[type="checkbox"]').forEach(x=>x.checked=false);
    document.getElementById('ab-repeat-until').value='';
    document.getElementById('ab-repeat-options').hidden=true;
    document.getElementById('ab-series-note').hidden=!b?.recurrence_series_id;
    document.getElementById('ab-series-note').textContent='This is one occurrence in a recurring series. Editing here changes this occurrence only.';
    document.getElementById('ab-edit-series').hidden=!b?.recurrence_series_id;
    document.getElementById('ab-duplicate').hidden=!b;
    document.getElementById('ab-msg').textContent='';
    editingSeriesId=null;seriesRowsCache=[];
    blockStartMemory=new Date(s);
    document.getElementById('almanac-block-dialog').showModal();
  }
  async function reconcile(date){const s=read(),a=new Date(date+'T00:00:00'),b=add(a,1);const [done,marks]=await Promise.all([rest('almanac_blocks',{q:{select:'id',user_id:'eq.'+s.user.id,category:'eq.home_ed',status:'eq.done',and:'(starts_at.gte.'+a.toISOString()+',starts_at.lt.'+b.toISOString()+')'}}),rest('home_ed_attendance',{q:{select:'id',user_id:'eq.'+s.user.id,attendance_date:'eq.'+date,category:'eq.home_ed'}})]);if(done.length&&!marks.length)await rest('home_ed_attendance',{method:'POST',prefer:'return=minimal',body:{user_id:s.user.id,attendance_date:date,category:'home_ed',colour_key:'attendance'}});if(!done.length&&marks.length)for(const m of marks)await rest('home_ed_attendance',{method:'DELETE',q:{id:'eq.'+m.id,user_id:'eq.'+s.user.id},prefer:'return=minimal'})}
  function weeklyRows(base,start,end,seriesId){
    let weekdays=[...document.querySelectorAll('#ab-repeat-options input[type="checkbox"]:checked')].map(x=>Number(x.value));
    if(!weekdays.includes(start.getDay()))weekdays.push(start.getDay());
    const untilValue=document.getElementById('ab-repeat-until').value;
    if(!untilValue)throw new Error('Choose an end date for the weekly repeat.');
    const until=new Date(untilValue+'T23:59:59');
    if(until<start)throw new Error('Repeat-until date needs to be on or after the first block.');
    const duration=end.getTime()-start.getTime();
    const rule={frequency:'weekly',weekdays:weekdays.sort((a,b)=>a-b),until:untilValue};
    const rows=[];
    for(let d=day0(start);d<=until;d=add(d,1)){
      if(!weekdays.includes(d.getDay()))continue;
      const occurrence=new Date(d);occurrence.setHours(start.getHours(),start.getMinutes(),start.getSeconds(),0);
      if(occurrence<start)continue;
      rows.push({...base,starts_at:occurrence.toISOString(),ends_at:new Date(occurrence.getTime()+duration).toISOString(),source:'recurrence',recurrence_series_id:seriesId,recurrence_rule:rule});
      if(rows.length>400)throw new Error('That repeat would create more than 400 blocks. Use a nearer end date.');
    }
    return rows;
  }
  async function saveBlock(ev){
    ev.preventDefault();
    const s=read(),id=document.getElementById('ab-id').value,iid=document.getElementById('ab-inbox').value,start=new Date(document.getElementById('ab-start').value),end=new Date(document.getElementById('ab-end').value);
    const message=document.getElementById('ab-msg');
    if(!(end>start)){message.textContent='End time needs to be after the start.';return}
    const old=blocks.find(x=>x.id===id);
    const base={user_id:s.user.id,owner:document.getElementById('ab-owner').value,title:document.getElementById('ab-title').value.trim(),category:document.getElementById('ab-cat').value,starts_at:start.toISOString(),ends_at:end.toISOString(),attention_mode:document.getElementById('ab-att').value,notes:document.getElementById('ab-notes').value.trim()||null,status:document.getElementById('ab-status').value};
    try{
      const repeat=document.getElementById('ab-repeat').value;
      const editingSeries=Boolean(editingSeriesId);
      const makeSeries=repeat==='weekly'&&!old?.recurrence_series_id&&!editingSeries;
      if(editingSeries){
        const oldSeries=[...seriesRowsCache];
        await rest('almanac_blocks',{method:'DELETE',q:{user_id:'eq.'+s.user.id,recurrence_series_id:'eq.'+editingSeriesId},prefer:'return=minimal'});
        if(repeat==='weekly'){
          const rows=weeklyRows(base,start,end,editingSeriesId);
          if(rows.length)await rest('almanac_blocks',{method:'POST',prefer:'return=minimal',body:rows});
        }else{
          await rest('almanac_blocks',{method:'POST',prefer:'return=minimal',body:{...base,source:'manual',recurrence_series_id:null,recurrence_rule:null}});
        }
        for(const item of oldSeries){
          if(item.category==='home_ed'&&item.status==='done')await reconcile(ymd(new Date(item.starts_at)));
        }
        editingSeriesId=null;seriesRowsCache=[];
      }else if(makeSeries){
        const seriesId=crypto.randomUUID();
        const rows=weeklyRows(base,start,end,seriesId);
        if(id){
          const first=rows.find(r=>r.starts_at===start.toISOString())||{...base,source:'recurrence',recurrence_series_id:seriesId,recurrence_rule:rows[0]?.recurrence_rule};
          await rest('almanac_blocks',{method:'PATCH',q:{id:'eq.'+id,user_id:'eq.'+s.user.id},prefer:'return=minimal',body:first});
          const copies=rows.filter(r=>r.starts_at!==start.toISOString());
          if(copies.length)await rest('almanac_blocks',{method:'POST',prefer:'return=minimal',body:copies});
        }else{
          await rest('almanac_blocks',{method:'POST',prefer:'return=minimal',body:rows});
        }
      }else if(id){
        await rest('almanac_blocks',{method:'PATCH',q:{id:'eq.'+id,user_id:'eq.'+s.user.id},prefer:'return=minimal',body:base});
      }else{
        await rest('almanac_blocks',{method:'POST',prefer:'return=minimal',body:base});
      }
      if(iid)await rest('almanac_inbox',{method:'PATCH',q:{id:'eq.'+iid,user_id:'eq.'+s.user.id},prefer:'return=minimal',body:{status:'planned'}});
      const dates=new Set([ymd(start)]);
      if(old?.category==='home_ed')dates.add(ymd(old.starts_at));
      if(base.category==='home_ed'&&base.status==='done')dates.add(ymd(start));
      for(const date of dates)await reconcile(date);
      document.getElementById('almanac-block-dialog').close();
      await load();
    }catch(error){message.textContent=error.message||error}
  }
  function openMarker(marker=null){
    ensureDialogs();
    document.getElementById('am-id').value=marker?.id||'';
    document.getElementById('am-heading').textContent=marker?'Edit marker':'Mark the day';
    document.getElementById('am-title').value=marker?.title||'';
    document.getElementById('am-date').value=marker?.marker_date||ymd(anchor);
    document.getElementById('am-time').value=marker?.marker_time?String(marker.marker_time).slice(0,5):'';
    document.getElementById('am-owner').value=marker?.owner||'shared';
    document.getElementById('am-type').value=marker?.marker_type||'reminder';
    document.getElementById('am-notes').value=marker?.notes||'';
    document.getElementById('am-msg').textContent='';
    document.getElementById('am-archive').hidden=!marker;
    document.getElementById('almanac-marker-dialog').showModal();
  }
  async function saveMarker(event){
    event.preventDefault();
    const s=read(),id=document.getElementById('am-id').value;
    const payload={
      user_id:s.user.id,
      owner:document.getElementById('am-owner').value,
      title:document.getElementById('am-title').value.trim(),
      marker_date:document.getElementById('am-date').value,
      marker_time:document.getElementById('am-time').value||null,
      marker_type:document.getElementById('am-type').value,
      notes:document.getElementById('am-notes').value.trim()||null,
      status:'active'
    };
    try{
      if(id)await rest('almanac_markers',{method:'PATCH',q:{id:'eq.'+id,user_id:'eq.'+s.user.id},prefer:'return=minimal',body:payload});
      else await rest('almanac_markers',{method:'POST',prefer:'return=minimal',body:payload});
      document.getElementById('almanac-marker-dialog').close();
      await load();
    }catch(error){document.getElementById('am-msg').textContent=error.message||error}
  }
  async function archiveMarker(){
    const s=read(),id=document.getElementById('am-id').value;if(!id)return;
    try{
      await rest('almanac_markers',{method:'PATCH',q:{id:'eq.'+id,user_id:'eq.'+s.user.id},prefer:'return=minimal',body:{status:'archived'}});
      document.getElementById('almanac-marker-dialog').close();
      await load();
    }catch(error){document.getElementById('am-msg').textContent=error.message||error}
  }
  function openInbox(bucket,row=null){ensureDialogs();document.getElementById('ai-id').value=row?.id||'';document.getElementById('ai-bucket').value=bucket;document.getElementById('ai-label').textContent=bucket==='return'?'Returns':'Notebook';document.getElementById('ai-heading').textContent=row?'Edit this item':'Keep a thought';document.getElementById('ai-title').value=row?.title||'';document.getElementById('ai-notes').value=row?.notes||'';document.getElementById('ai-owner').value=row?.owner||'shared';document.getElementById('ai-msg').textContent='';document.getElementById('almanac-inbox-dialog').showModal()}
  async function saveInbox(ev){ev.preventDefault();const s=read(),id=document.getElementById('ai-id').value,p={user_id:s.user.id,bucket:document.getElementById('ai-bucket').value,owner:document.getElementById('ai-owner').value,title:document.getElementById('ai-title').value.trim(),notes:document.getElementById('ai-notes').value.trim()||null,status:'active'};try{if(id)await rest('almanac_inbox',{method:'PATCH',q:{id:'eq.'+id,user_id:'eq.'+s.user.id},prefer:'return=minimal',body:p});else await rest('almanac_inbox',{method:'POST',prefer:'return=minimal',body:p});document.getElementById('almanac-inbox-dialog').close();load()}catch(e){document.getElementById('ai-msg').textContent=e.message||e}}
  async function patchInbox(id,p){const s=read();await rest('almanac_inbox',{method:'PATCH',q:{id:'eq.'+id,user_id:'eq.'+s.user.id},prefer:'return=minimal',body:p});load()}
  function bind(){stage.querySelectorAll('[data-view]').forEach(x=>x.onclick=()=>{inboxView=null;view=x.dataset.view;load()});stage.querySelectorAll('[data-nav]').forEach(x=>x.onclick=()=>{const n=Number(x.dataset.nav);if(view==='month'){anchor=new Date(anchor);anchor.setMonth(anchor.getMonth()+n)}else anchor=add(anchor,n*(view==='week'?7:1));load()});stage.querySelector('[data-today]')?.addEventListener('click',()=>{inboxView=null;anchor=new Date();load()});stage.querySelector('[data-jump]')?.addEventListener('change',e=>{if(!e.target.value)return;inboxView=null;anchor=new Date(e.target.value+'T12:00:00');load()});stage.querySelector('[data-add-marker]')?.addEventListener('click',()=>openMarker());stage.querySelector('[data-add-block]')?.addEventListener('click',()=>openBlock());stage.querySelectorAll('[data-marker]').forEach(x=>x.onclick=e=>{e.stopPropagation();const m=markers.find(v=>v.id===x.dataset.marker);if(m)openMarker(m)});stage.querySelectorAll('[data-day]').forEach(x=>x.onclick=()=>{inboxView=null;anchor=new Date(x.dataset.day+'T12:00:00');view='day';load()});stage.querySelectorAll('[data-block]').forEach(x=>x.onclick=()=>openBlock(blocks.find(b=>b.id===x.dataset.block)));stage.querySelectorAll('[data-open-inbox]').forEach(x=>x.onclick=()=>{inboxView=x.dataset.openInbox;render()});stage.querySelector('[data-back-calendar]')?.addEventListener('click',()=>{inboxView=null;render()});stage.querySelectorAll('[data-add-inbox]').forEach(x=>x.onclick=()=>openInbox(x.dataset.addInbox));stage.querySelectorAll('[data-edit-inbox]').forEach(x=>x.onclick=()=>{const r=inbox.find(i=>i.id===x.dataset.editInbox);if(r)openInbox(r.bucket,r)});stage.querySelectorAll('[data-promote]').forEach(x=>x.onclick=()=>patchInbox(x.dataset.promote,{bucket:'return'}));stage.querySelectorAll('[data-done]').forEach(x=>x.onclick=()=>patchInbox(x.dataset.done,{status:'done'}));stage.querySelectorAll('[data-archive]').forEach(x=>x.onclick=()=>patchInbox(x.dataset.archive,{status:'archived'}));stage.querySelectorAll('[data-plan]').forEach(x=>x.onclick=()=>{const r=inbox.find(i=>i.id===x.dataset.plan);if(r)openBlock(null,{id:r.id,title:r.title,notes:r.notes,owner:r.owner})});const search=stage.querySelector('[data-inbox-search]'),owner=stage.querySelector('[data-inbox-owner]');if(search&&owner){search.addEventListener('input',()=>filterFullInbox(search.value,owner.value));owner.addEventListener('change',()=>filterFullInbox(search.value,owner.value))}}
  document.querySelector('[data-room-target="calendar"]')?.addEventListener('click',load);
  window.addEventListener('keep:session-updated',()=>{if(document.querySelector('[data-room="calendar"]')?.classList.contains('is-active'))load()});
  ensureDialogs();
})();