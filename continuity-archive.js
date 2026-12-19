(() => {
  const SESSION='keep_cloudbrain_session';
  const BASE='https://iwaovvkmrphczsrsugmj.supabase.co';
  const KEY='sb_publishable_fGQCbZeORxrET5V6oSwIMg_HJNflUDw';
  const API=BASE+'/functions/v1/cloudbrain-ui-continuity';
  const WORKER=BASE+'/functions/v1/cloudbrain-continuity-worker';
  const stage=document.getElementById('cloudbrain-stage');
  if(!stage)return;

  let entries=[];
  let lastRun=null;
  let openEntry=null;

  const esc=(value)=>String(value??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=(value)=>value?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(value)):'never';

  function session(){
    try{return JSON.parse(localStorage.getItem(SESSION)||'null');}
    catch{return null;}
  }

  function storeSession(value){
    if(value)localStorage.setItem(SESSION,JSON.stringify(value));
    else localStorage.removeItem(SESSION);
    window.dispatchEvent(new CustomEvent('keep:session-updated',{detail:value}));
  }

  async function refreshSession(){
    const current=session();
    if(!current?.refresh_token)return false;
    const response=await fetch(BASE+'/auth/v1/token?grant_type=refresh_token',{
      method:'POST',
      headers:{apikey:KEY,'content-type':'application/json'},
      body:JSON.stringify({refresh_token:current.refresh_token})
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data.access_token){storeSession(null);return false;}
    storeSession(data);
    return true;
  }

  async function request(url,options={},retry=true){
    const current=session();
    if(!current?.access_token)throw new Error('Sign into Cloudbrain to open the Continuity Archive.');
    const response=await fetch(url,{
      method:options.method||'GET',
      headers:{apikey:KEY,Authorization:'Bearer '+current.access_token,'content-type':'application/json'},
      body:options.body===undefined?undefined:JSON.stringify(options.body)
    });
    if(response.status===401&&retry&&await refreshSession())return request(url,options,false);
    const data=await response.json().catch(()=>({}));
    if(!response.ok||data?.ok===false)throw new Error(data?.error||data?.message||('Archive request failed ('+response.status+').'));
    return data;
  }

  function markNav(){
    document.querySelectorAll('[data-cloudbrain-view]').forEach((button)=>{
      if(button.dataset.cloudbrainView==='continuity')button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    });
  }

  function loading(copy){
    markNav();
    stage.innerHTML='<div class="cloudbrain-loading"><span></span><p>'+esc(copy||'Opening the archive…')+'</p></div>';
  }

  function showError(error,retry){
    markNav();
    stage.innerHTML='<div class="cloudbrain-auth"><p class="owner">The archive caught</p><h2>Continuity did not open.</h2><p>'+esc(error.message||error)+'</p><button class="crimson-button" id="ca-retry">Try again</button></div>';
    document.getElementById('ca-retry')?.addEventListener('click',retry);
  }

  function showSignedOut(){
    markNav();
    stage.innerHTML='<div class="cloudbrain-auth"><p class="owner">Protected shared surface</p><h2>Sign in through Cloudbrain.</h2><p>The Continuity Archive uses the same account and allowlist.</p><button class="crimson-button" id="ca-home">Open Cloudbrain home</button></div>';
    document.getElementById('ca-home')?.addEventListener('click',()=>document.querySelector('[data-cloudbrain-view="home"]')?.click());
  }

  async function loadList(){
    if(!session()?.access_token){showSignedOut();return;}
    loading('Opening the Continuity Archive…');
    try{
      const data=await request(API);
      entries=data.entries||[];
      lastRun=data.last_worker_run||null;
      renderList(entries);
    }catch(error){showError(error,loadList);}
  }

  function stats(){
    return {
      entries:entries.length,
      links:entries.reduce((n,e)=>n+(e.linked_thread_count||0)+(e.linked_moment_count||0)+(e.linked_identity_count||0)+(e.linked_writing_count||0),0),
      pending:entries.reduce((n,e)=>n+(e.pending_candidate_count||0),0)
    };
  }

  function rowHtml(e){
    const pending=e.pending_candidate_count||0;
    return '<button type="button" class="continuity-entry" data-ca-id="'+esc(e.id)+'">'+
      '<div><strong>'+esc(e.entry_date)+' · '+esc(e.author)+'</strong><span>'+esc(e.title||e.source_heading||'Untitled entry')+'</span></div>'+
      '<div class="continuity-entry-counts"><small>'+(e.linked_thread_count||0)+'T · '+(e.linked_moment_count||0)+'M · '+(e.linked_identity_count||0)+'I · '+(e.linked_writing_count||0)+'W</small>'+
      (pending?'<b>'+pending+' pending</b>':'')+'</div></button>';
  }

  function renderList(data){
    markNav();
    const s=stats();
    stage.innerHTML=[
      '<div class="cloudbrain-stage-header"><div><p class="owner">Contemporaneous evidence</p><h2>Continuity Archive</h2><p>Daily authored record between selected Moments and the colder raw Vault.</p></div>',
      '<div class="continuity-actions"><button class="quiet-button" id="ca-add">Add entry</button><button class="quiet-button" id="ca-import">Import month</button><button class="crimson-button" id="ca-scan">Scan next 5</button></div></div>',
      '<div class="cloudbrain-stats"><div class="cloudbrain-stat"><strong>'+s.entries+'</strong><span>entries loaded</span></div><div class="cloudbrain-stat"><strong>'+s.links+'</strong><span>accepted graph links</span></div><div class="cloudbrain-stat"><strong>'+s.pending+'</strong><span>worker suggestions</span></div></div>',
      '<section class="cloudbrain-card continuity-run"><strong>Last worker run</strong><span>'+(lastRun?esc((lastRun.status||'unknown')+' · '+fmt(lastRun.completed_at||lastRun.started_at)):'No run recorded')+'</span><small>Worker output is suggestive only. Nothing becomes graph truth until reviewed.</small></section>',
      '<div class="continuity-filter"><input id="ca-search" placeholder="Filter by date, author or heading…"><select id="ca-author-filter"><option value="all">All authors</option><option value="dominic">Dominic</option><option value="lou">Lou</option></select><select id="ca-year-filter"><option value="all">All years</option><option value="2026">2026</option><option value="2025">2025</option></select></div>',
      '<section class="cloudbrain-card"><div class="continuity-list" id="ca-list">'+(data.map(rowHtml).join('')||'<div class="cloudbrain-empty">No Continuity entries match.</div>')+'</div></section>'
    ].join('');

    document.getElementById('ca-add').addEventListener('click',openAdd);
    document.getElementById('ca-import').addEventListener('click',openImport);
    document.getElementById('ca-scan').addEventListener('click',()=>runScan(null));

    const search=document.getElementById('ca-search');
    const author=document.getElementById('ca-author-filter');
    const year=document.getElementById('ca-year-filter');
    [search,author,year].forEach((control)=>control.addEventListener('input',()=>applyFilter(search.value,author.value,year.value)));
    bindRows();
  }

  function applyFilter(query,author,year){
    const q=String(query||'').toLowerCase();
    const filtered=entries.filter((e)=>{
      if(author!=='all'&&e.author!==author)return false;
      if(year!=='all'&&!String(e.entry_date||'').startsWith(year))return false;
      if(!q)return true;
      return [e.entry_date,e.author,e.title,e.source_heading,e.source_filename].some((v)=>String(v||'').toLowerCase().includes(q));
    });
    const list=document.getElementById('ca-list');
    if(list)list.innerHTML=filtered.map(rowHtml).join('')||'<div class="cloudbrain-empty">No Continuity entries match.</div>';
    bindRows();
  }

  function bindRows(){
    stage.querySelectorAll('[data-ca-id]').forEach((button)=>button.addEventListener('click',()=>loadDetail(button.dataset.caId)));
  }

  function linkHtml(kind,item){
    return '<article><strong>'+esc(kind)+' · '+esc(item.title||item.target_title||item.id)+'</strong><p>'+esc(item.relation_type||'evidence')+(item.note?' · '+esc(item.note):'')+'</p></article>';
  }

  function candidateHtml(c){
    const actions=c.status==='pending'
      ? '<div><button class="quiet-button" data-ca-reject="'+esc(c.id)+'">Reject</button><button class="crimson-button" data-ca-accept="'+esc(c.id)+'">Accept</button></div>'
      : '';
    return '<article class="continuity-candidate status-'+esc(c.status)+'"><div><strong>'+esc(c.target_type)+' · '+esc(c.target_title||c.target_id)+'</strong><span>'+esc(c.status)+' · '+Number(c.similarity||0).toFixed(3)+'</span></div><p>'+esc(c.reason||'')+'</p>'+actions+'</article>';
  }

  async function loadDetail(id){
    loading('Opening entry…');
    try{
      const data=await request(API+'?id='+encodeURIComponent(id));
      openEntry=data;
      const e=data.entry||{};
      const links=[]
        .concat((data.threads||[]).map((x)=>['Thread',x]))
        .concat((data.moments||[]).map((x)=>['Moment',x]))
        .concat((data.identity||[]).map((x)=>['Identity',x]))
        .concat((data.writing||[]).map((x)=>['Writing',x]));
      stage.innerHTML=[
        '<div class="cloudbrain-stage-header"><div><p class="owner">'+esc(e.author||'unknown')+' · '+esc(e.entry_date||'')+'</p><h2>'+esc(e.title||e.source_heading||'Continuity entry')+'</h2><p>'+esc(e.source_filename||'')+'</p></div>',
        '<div class="continuity-actions"><button class="quiet-button" id="ca-back">Back</button><button class="quiet-button" id="ca-flag">Flag</button><button class="crimson-button" id="ca-scan-one">Scan this entry</button></div></div>',
        '<section class="cloudbrain-card continuity-body"><pre>'+esc(e.body||'')+'</pre></section>',
        '<section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Accepted links</h3><span class="cloudbrain-pill">'+links.length+'</span></div><div class="continuity-link-list">'+(links.map((pair)=>linkHtml(pair[0],pair[1])).join('')||'<div class="cloudbrain-empty">No accepted links yet.</div>')+'</div></section>',
        '<section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Worker suggestions</h3><span class="cloudbrain-pill crimson">'+(data.candidates||[]).filter((x)=>x.status==='pending').length+' pending</span></div><div class="continuity-candidates">'+((data.candidates||[]).map(candidateHtml).join('')||'<div class="cloudbrain-empty">No suggestions for this entry.</div>')+'</div></section>'
      ].join('');
      document.getElementById('ca-back').addEventListener('click',()=>renderList(entries));
      document.getElementById('ca-flag').addEventListener('click',()=>openFlag(e.id));
      document.getElementById('ca-scan-one').addEventListener('click',()=>runScan(e.id));
      stage.querySelectorAll('[data-ca-accept]').forEach((button)=>button.addEventListener('click',()=>reviewCandidate(button.dataset.caAccept,'accept_candidate')));
      stage.querySelectorAll('[data-ca-reject]').forEach((button)=>button.addEventListener('click',()=>reviewCandidate(button.dataset.caReject,'reject_candidate')));
    }catch(error){showError(error,loadList);}
  }

  async function reviewCandidate(id,action){
    try{
      await request(API,{method:'POST',body:{action:action,candidate_id:id}});
      await loadDetail(openEntry.entry.id);
    }catch(error){window.alert(error.message||error);}
  }

  async function runScan(entryId){
    loading(entryId?'Scanning this entry…':'Scanning the next five…');
    try{
      const body=entryId?{entry_id:entryId,mode:'single_entry'}:{mode:'rolling_entry',limit:5};
      const result=await request(WORKER,{method:'POST',body:body});
      if(entryId){await loadDetail(entryId);return;}
      await loadList();
      const flash=document.createElement('div');
      flash.className='continuity-flash';
      flash.textContent='Scan complete: '+String(result.candidates_created??result.suggestions?.length??0)+' suggestion(s) created.';
      stage.prepend(flash);
    }catch(error){showError(error,entryId?()=>loadDetail(entryId):loadList);}
  }

  function ensureDialogs(){
    if(document.getElementById('ca-add-dialog'))return;
    document.body.insertAdjacentHTML('beforeend',[
      '<dialog class="keep-dialog" id="ca-add-dialog"><form method="dialog" class="keep-dialog-inner" id="ca-add-form"><p class="owner">Continuity Archive</p><h2>Add one entry</h2><div class="almanac-form-row"><label>Date<input type="date" id="ca-date" required></label><label>Author<select id="ca-author"><option value="dominic">Dominic</option><option value="lou">Lou</option></select></label></div><label>Heading<input id="ca-heading" maxlength="500"></label><label>Body<textarea id="ca-body" required></textarea></label><p class="form-message" id="ca-add-msg"></p><div class="dialog-actions"><button type="button" class="quiet-button" id="ca-close-add">Cancel</button><button type="submit" class="crimson-button">Add entry</button></div></form></dialog>',
      '<dialog class="keep-dialog" id="ca-import-dialog"><form method="dialog" class="keep-dialog-inner" id="ca-import-form"><p class="owner">Continuity Archive</p><h2>Import a month</h2><label>Source filename<input id="ca-source" placeholder="e.g. November 2025.txt"></label><label>Paste monthly Continuity text<textarea id="ca-import-text" required></textarea></label><div id="ca-preview" class="continuity-preview"></div><p class="form-message" id="ca-import-msg"></p><div class="dialog-actions"><button type="button" class="quiet-button" id="ca-close-import">Cancel</button><button type="button" class="quiet-button" id="ca-preview-button">Preview</button><button type="submit" class="crimson-button">Import</button></div></form></dialog>',
      '<dialog class="keep-dialog" id="ca-flag-dialog"><form method="dialog" class="keep-dialog-inner" id="ca-flag-form"><p class="owner">Continuity Archive</p><h2>Flag this entry</h2><input type="hidden" id="ca-flag-id"><label>Attention<select id="ca-attention"><option value="whenever">Whenever</option><option value="soon">Soon</option><option value="now">Now</option></select></label><label>Note<textarea id="ca-flag-note" required></textarea></label><p class="form-message" id="ca-flag-msg"></p><div class="dialog-actions"><button type="button" class="quiet-button" id="ca-close-flag">Cancel</button><button type="submit" class="crimson-button">Send to Review Inbox</button></div></form></dialog>'
    ].join(''));
    document.getElementById('ca-close-add').addEventListener('click',()=>document.getElementById('ca-add-dialog').close());
    document.getElementById('ca-close-import').addEventListener('click',()=>document.getElementById('ca-import-dialog').close());
    document.getElementById('ca-close-flag').addEventListener('click',()=>document.getElementById('ca-flag-dialog').close());
    document.getElementById('ca-add-form').addEventListener('submit',saveAdd);
    document.getElementById('ca-import-form').addEventListener('submit',saveImport);
    document.getElementById('ca-preview-button').addEventListener('click',previewImport);
    document.getElementById('ca-flag-form').addEventListener('submit',saveFlag);
  }

  function openAdd(){
    ensureDialogs();
    document.getElementById('ca-date').value=new Date().toISOString().slice(0,10);
    document.getElementById('ca-author').value='dominic';
    document.getElementById('ca-heading').value='';
    document.getElementById('ca-body').value='';
    document.getElementById('ca-add-msg').textContent='';
    document.getElementById('ca-add-dialog').showModal();
  }

  async function saveAdd(event){
    event.preventDefault();
    const date=document.getElementById('ca-date').value;
    const author=document.getElementById('ca-author').value;
    const existing=entries.filter((e)=>e.entry_date===date&&e.author===author).map((e)=>Number(e.sequence||0));
    const sequence=(existing.length?Math.max(...existing):-1)+1;
    try{
      await request(API,{method:'POST',body:{
        action:'add',
        entry_date:date,
        author:author,
        sequence:sequence,
        source_heading:document.getElementById('ca-heading').value.trim()||null,
        body:document.getElementById('ca-body').value,
        retrieval_weight:2
      }});
      document.getElementById('ca-add-dialog').close();
      await loadList();
    }catch(error){document.getElementById('ca-add-msg').textContent=error.message||error;}
  }

  function openImport(){
    ensureDialogs();
    document.getElementById('ca-source').value='';
    document.getElementById('ca-import-text').value='';
    document.getElementById('ca-preview').innerHTML='';
    document.getElementById('ca-import-msg').textContent='';
    document.getElementById('ca-import-dialog').showModal();
  }

  async function previewImport(){
    try{
      const result=await request(API,{method:'POST',body:{action:'preview_import',text:document.getElementById('ca-import-text').value}});
      const preview=(result.blocks||[]).slice(0,12).map((x)=>esc(x.entry_date+' · '+x.author+' · '+x.body_chars+' chars')).join('<br>');
      document.getElementById('ca-preview').innerHTML='<strong>'+result.parsed+' entries found.</strong><p>'+(preview||'Nothing parsed.')+'</p>';
    }catch(error){document.getElementById('ca-import-msg').textContent=error.message||error;}
  }

  async function saveImport(event){
    event.preventDefault();
    try{
      const result=await request(API,{method:'POST',body:{
        action:'import_text',
        text:document.getElementById('ca-import-text').value,
        source_filename:document.getElementById('ca-source').value.trim()||null,
        replace_existing:false
      }});
      document.getElementById('ca-import-dialog').close();
      await loadList();
      const flash=document.createElement('div');
      flash.className='continuity-flash';
      flash.textContent='Import: '+result.created+' created, '+result.skipped+' already present, '+(result.errors||[]).length+' error(s).';
      stage.prepend(flash);
    }catch(error){document.getElementById('ca-import-msg').textContent=error.message||error;}
  }

  function openFlag(id){
    ensureDialogs();
    document.getElementById('ca-flag-id').value=id;
    document.getElementById('ca-attention').value='whenever';
    document.getElementById('ca-flag-note').value='';
    document.getElementById('ca-flag-msg').textContent='';
    document.getElementById('ca-flag-dialog').showModal();
  }

  async function saveFlag(event){
    event.preventDefault();
    try{
      await request(API,{method:'POST',body:{
        action:'flag',
        id:document.getElementById('ca-flag-id').value,
        flag_type:'review_needed',
        attention_level:document.getElementById('ca-attention').value,
        note:document.getElementById('ca-flag-note').value
      }});
      document.getElementById('ca-flag-dialog').close();
      await loadDetail(openEntry.entry.id);
    }catch(error){document.getElementById('ca-flag-msg').textContent=error.message||error;}
  }

  function attach(){
    document.querySelectorAll('[data-cloudbrain-view="continuity"],[data-hearth-cloudbrain-view="continuity"]').forEach((button)=>{
      button.addEventListener('click',()=>{
        document.querySelector('[data-room-target="cloudbrain"]')?.click();
        loadList();
      });
    });
  }

  ensureDialogs();
  attach();
})();