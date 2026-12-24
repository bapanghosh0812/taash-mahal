/** The admin page. It only shows data after the admin types the ADMIN_TOKEN secret (kept in this browser tab). */
export const ADMIN_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Taash Mahal · Admin</title>
<style>
body{font-family:system-ui,sans-serif;background:#140820;color:#f6eedd;margin:0;padding:20px}
h1{color:#f3c75b;margin:0 0 12px} h2{color:#f3c75b;font-size:1.05rem;margin:22px 0 8px}
section{background:#241133;border:1px solid #4a2a5c;border-radius:12px;padding:14px;margin-bottom:14px}
input,select,textarea{background:#140820;color:#f6eedd;border:1px solid #5a3a6c;border-radius:8px;padding:7px;font:inherit}
button{background:#f3c75b;color:#2a1600;border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer;margin:2px}
table{border-collapse:collapse;width:100%;font-size:.88rem} td,th{border-bottom:1px solid #3a2148;padding:6px;text-align:left}
.stats{display:flex;gap:10px;flex-wrap:wrap}.stats div{background:#140820;border-radius:10px;padding:10px 14px}.stats b{display:block;font-size:1.4rem;color:#f3c75b}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0} .muted{opacity:.7;font-size:.85rem}
</style></head><body>
<h1>Taash Mahal admin</h1>
<section><div class="row"><input id="tok" type="password" placeholder="Admin token" size="40"><button onclick="save()">Open</button><span id="msg" class="muted"></span></div></section>
<section><h2>Now</h2><div class="stats" id="stats"></div></section>
<section><h2>Daily report</h2><p class="muted">The same PDF is mailed to you every night just after 12, for the day that ended.</p>
<div class="row"><input id="rd" type="date"><button onclick="repOpen()">Open PDF</button><button onclick="repSend()">Mail it to me</button><span id="rmsg" class="muted"></span></div></section>
<section><h2>Tournaments</h2>
<div class="row">Create: <select id="tk"><option value="weekly">Weekly Cup</option><option value="monthly">Grand Finale</option><option value="yearly">Mega Championship</option></select>
<input id="ts" type="datetime-local"><button onclick="createT()">Create (opens now)</button></div>
<table id="tl"></table></section>
<section><h2>Yearly Mega Championship: winner's special prize</h2>
<p class="muted">Players see "Secret prize, revealed on the day" until you tick Revealed. The winner gets these on the day.</p>
<div class="row">Coins <input id="mc" type="number" min="0"> Title <input id="mt" placeholder="Mega Legend"></div>
<div class="row">Item ids (comma) <input id="mi" size="50" placeholder="back.sunburst.royal, frame.galaxy"></div>
<div class="row">Text shown when revealed <input id="mx" size="50"> <label><input id="mr" type="checkbox"> Revealed</label> <button onclick="saveMega()">Save prize</button></div></section>
<section><h2>Players</h2><div class="row">Player id <input id="pid" size="38"> <button onclick="ban(true)">Block</button><button onclick="ban(false)">Unblock</button>
Coins +/- <input id="pc" type="number" size="8"><input id="pn" placeholder="note"><button onclick="coins()">Apply</button></div></section>
<section><h2>Fair-play flags</h2><p class="muted">Illegal moves (modified clients), message floods, accounts that sit together too often.</p><table id="fl"></table></section>
<script>
const T=()=>sessionStorage.getItem('tm_admin')||'';
function save(){sessionStorage.setItem('tm_admin',document.getElementById('tok').value);load()}
async function api(p,m='GET',b){const r=await fetch(p,{method:m,headers:{authorization:'Bearer '+T(),'content-type':'application/json'},body:b?JSON.stringify(b):undefined});const j=await r.json();if(!r.ok)throw new Error(j.error||r.status);return j}
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function load(){try{
 const s=await api('/admin/stats');document.getElementById('stats').innerHTML=Object.entries(s).map(([k,v])=>'<div><b>'+esc(Number(v).toLocaleString('en-IN'))+'</b>'+esc(k)+'</div>').join('');
 const t=await api('/admin/tournaments');document.getElementById('tl').innerHTML='<tr><th>Title</th><th>Status</th><th>Starts</th><th>Entry</th><th></th></tr>'+t.map(x=>'<tr><td>'+esc(x.title)+'</td><td>'+esc(x.status)+'</td><td>'+esc(new Date(x.starts_at).toLocaleString())+'</td><td>'+esc(x.entry)+'</td><td>'+((x.status==='open'||x.status==='upcoming')?'<button onclick="startT(\\''+x.id+'\\')">Start now</button>':'')+'</td></tr>').join('');
 const m=await api('/admin/mega-prize');mc.value=m.coins||'';mt.value=m.title||'';mi.value=(m.items||[]).join(', ');mx.value=m.text||'';mr.checked=!!m.revealed;
 const f=await api('/admin/flags');document.getElementById('fl').innerHTML='<tr><th>When</th><th>Player</th><th>Kind</th><th>Detail</th></tr>'+f.map(x=>'<tr><td>'+esc(new Date(x.at).toLocaleString())+'</td><td>'+esc(x.name)+'<br><span class=muted>'+esc(x.player_id)+'</span></td><td>'+esc(x.kind)+'</td><td>'+esc(JSON.stringify(x.detail))+'</td></tr>').join('');
 msg.textContent='Loaded '+new Date().toLocaleTimeString()}catch(e){msg.textContent='Error: '+e.message}}
rd.value=new Date(Date.now()+19800000).toISOString().slice(0,10);
async function repOpen(){rmsg.textContent='';const w=open('','_blank');try{const r=await fetch('/admin/report/'+rd.value,{headers:{authorization:'Bearer '+T()}});if(!r.ok)throw new Error((await r.json()).error||r.status);w.location=URL.createObjectURL(await r.blob())}catch(e){w&&w.close();rmsg.textContent='Error: '+e.message}}
async function repSend(){rmsg.textContent='Sending';try{await api('/admin/report/'+rd.value+'/send','POST');rmsg.textContent='Sent'}catch(e){rmsg.textContent='Error: '+e.message}}
async function createT(){await api('/admin/tournament','POST',{kind:tk.value,startsAt:new Date(ts.value).toISOString()});load()}
async function startT(id){if(confirm('Start this tournament now?')){await api('/admin/tournament/'+id+'/start','POST');load()}}
async function saveMega(){await api('/admin/mega-prize','PUT',{coins:+mc.value||0,title:mt.value,items:mi.value.split(',').map(s=>s.trim()).filter(Boolean),text:mx.value,revealed:mr.checked});load()}
async function ban(b){await api('/admin/ban','POST',{id:pid.value.trim(),banned:b,reason:'admin'});load()}
async function coins(){await api('/admin/coins','POST',{id:pid.value.trim(),delta:+pc.value,note:pn.value});load()}
if(T())load();
</script></body></html>`;
