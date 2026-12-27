// 後場デイトレのタブ。リードラグの画面（index.html の中の処理）とは独立していて、ここが止まっても影響しない。
// データは Apps Script の action=pm（読む）と writePm（書く）。タブを開いたときだけ通信する。
(function(){
'use strict';
const root=document.getElementById('pm'); if(!root) return;
const FROM='2026-12-28', ETF='1306';   // 2026-12-28から仮想売買だけ。ここでは空売りできたかの確認だけを記録する（注文はしない）
const $=s=>root.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const yen=v=>(v>0?'+':v<0?'−':'')+Math.abs(Math.round(v)).toLocaleString('ja-JP')+'円';
const cls=v=>v>0?'plus':v<0?'minus':'';
const toN=s=>{const t=String(s??'').normalize('NFKC').replace(/[,円\s]/g,'').replace(/[−▲ー‐]/g,'-');return t===''?NaN:Number(t)};
const today=()=>new Date(Date.now()+9*3600e3).toISOString().slice(0,10);
const toDay=s=>{const p=String(s??'').trim().replace(/-/g,'/').split('/').map(Number), z=v=>String(v).padStart(2,'0'); if(p.some(v=>!Number.isInteger(v)||!v)) return null;
  if(p.length===3) return p[0]+'-'+z(p[1])+'-'+z(p[2]); if(p.length!==2) return null; const t=today(), d=t.slice(0,4)+'-'+z(p[0])+'-'+z(p[1]); return d<=t?d:(t.slice(0,4)-1)+d.slice(4)};
const wd=d=>Number(d.slice(5,7))+'/'+Number(d.slice(8))+'（'+'日月火水木金土'[new Date(d+'T00:00:00Z').getUTCDay()]+'）';
const note=(k,h)=>'<div class="notice '+k+'" style="margin-top:10px">'+h+'</div>';
async function api(body){
  let c=null; try{c=JSON.parse(localStorage.getItem('ll-cfg'))}catch(e){}
  if(!c||!c.url||!c.token) throw new Error('「設定」でApps ScriptのURLと合言葉を入れてください');
  const ac=new AbortController(), t=setTimeout(()=>ac.abort(),45000); let j;
  try{
    const r=body?await fetch(c.url,{signal:ac.signal,method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(Object.assign({token:c.token},body))})
      :await fetch(c.url+(c.url.includes('?')?'&':'?')+'action=pm&token='+encodeURIComponent(c.token),{signal:ac.signal});
    j=await r.json();
  }catch(e){const x=new Error('つながりませんでした。少し待ってからもう一度試してください');x.unsure=true;throw x}
  finally{clearTimeout(t)}
  if(!j.ok) throw new Error(j.error==='bad_action'?'スプレッドシート側（Apps Script）に、後場デイトレ用のプログラムがまだ入っていません':j.error==='unauthorized'?'合言葉が一致しません。「設定」で入れ直してください':(j.error||'不明なエラー'));
  return j;
}
const ROWS=[['売り1位','例 2503'],['売り2位','例 7956'],['売り3位','例 4543'],['TOPIXのETF','']];
root.innerHTML='<div class="notice info"><b>仮想売買だけ</b>：注文はしません。売り候補が空売りできるかを、注文画面で見て記録します。</div>'+
 '<div class="tiles" id="pmT"><div class="tile"><div class="lab">空売りできた割合</div><div class="val sk">…</div></div></div><div id="pmC"></div>'+
 '<div class="card"><h2>空売りの確認を入力</h2><form id="pmF" class="row" novalidate>'+
 '<label class="f" style="flex-basis:100%">日付<input id="pmD" type="date"></label>'+
 ROWS.map((r,i)=>'<div style="flex-basis:100%;display:grid;grid-template-columns:1fr 1.15fr 1fr;gap:8px"><label class="f" style="min-width:0">'+r[0]+'<input id="pmN'+i+'" autocomplete="off" autocapitalize="characters" placeholder="'+r[1]+'"'+(i===3?' value="'+ETF+'" readonly':'')+'></label>'+
  '<label class="f" style="min-width:0">空売り<select id="pmO'+i+'" aria-label="'+r[0]+'の空売り"><option value="">見ていない</option><option value="○">○ できる</option><option value="×">× できない</option></select></label>'+
  '<label class="f" style="min-width:0">料金（円/株）<input id="pmY'+i+'" class="num" inputmode="decimal" autocomplete="off" placeholder="なし" aria-label="'+r[0]+'の特別空売り料"></label></div>').join('')+
 '<label class="f" style="flex-basis:100%">メモ<input id="pmM" autocomplete="off"></label>'+
 '<button class="btn" type="submit">内容を確認する</button></form><div id="pmA" role="status"></div></div>'+
 '<div class="card"><h2>空売りの確認の記録</h2><div class="tbl" id="pmL"><p class="sk">読み込み中…</p></div><p class="small muted">「後場デイトレ_実売買」シートに、損益0円（売買なし）の行として書き込みます。見られなかった日は入れなくてかまいません。仮想の成績は、昼のDiscordに届きます。</p></div>';
let rows=[], busy=false, seen=false;
// メモの「確認 2503×/5 7956○ 1306○｜自由なメモ」を読む
const parse=m=>{const h=String(m||'').match(/^確認 ([^｜]*)/); return h?h[1].trim().split(/\s+/).map(x=>x.match(/^([0-9A-Z]{4})([○×])(?:\/([0-9.]+))?$/)).filter(Boolean).map(x=>({c:x[1],ok:x[2]==='○',fee:Number(x[3]||0)})):[]};
function draw(vals){
  rows=(vals||[]).slice(1).map(v=>({raw:v,day:toDay(v[0]),pl:toN(v[1]),chk:parse(v[4])})).filter(r=>r.raw.some(x=>String(x??'').trim()));
  const G=rows.filter(r=>r.day>=FROM&&r.chk.length).sort((a,b)=>a.day<b.day?1:-1), S=G.flatMap(r=>r.chk).filter(x=>x.c!==ETF), E=G.flatMap(r=>r.chk).filter(x=>x.c===ETF);
  const past=rows.filter(r=>r.day&&r.day<FROM&&isFinite(r.pl)), sum=past.reduce((a,r)=>a+r.pl,0), ok=S.filter(x=>x.ok).length, rate=S.length?ok/S.length:NaN, fees=S.filter(x=>x.ok&&x.fee>0);
  $('#pmT').innerHTML='<div class="tile"><div class="lab">空売りできた割合</div><div class="val">'+(S.length?Math.round(rate*100)+'%':'—')+'</div><div class="sub">'+(S.length?'<span class="pill '+(S.length<30?'warn':rate>=.8?'ok':'bad')+'">'+(S.length<30?'まだ少ない':rate>=.8?'基準（8割）以上':'基準（8割）未満')+'</span> '+ok+' / '+S.length+'件':'まだ記録なし')+'</div></div>'+
    '<div class="tile"><div class="lab">1306の空売り</div><div class="val">'+(E.length?E.filter(x=>x.ok).length+' / '+E.length:'—')+'</div><div class="sub">できた日 / 見た日</div></div>'+
    '<div class="tile"><div class="lab">料金がかかった</div><div class="val">'+fees.length+'件</div><div class="sub">'+(fees.length?'平均 '+(fees.reduce((a,x)=>a+x.fee,0)/fees.length).toFixed(1)+'円/株':'売り候補のみ')+'</div></div>'+
    '<div class="tile"><div class="lab">実売買（終了）</div><div class="val '+cls(sum)+'">'+(past.length?yen(sum):'—')+'</div><div class="sub">12/25の'+past.length+'日分</div></div>';
  $('#pmL').innerHTML=G.length?'<table class="tight"><thead><tr><th>日付</th><th style="text-align:left">確認</th><th style="text-align:left">メモ</th></tr></thead><tbody>'+G.map(r=>'<tr><td>'+esc(wd(r.day))+'</td><td style="white-space:normal;text-align:left">'+r.chk.map(x=>esc(x.c)+(x.ok?'○':'<b class="minus">×</b>')+(x.fee?'<span class="muted">（'+x.fee+'円）</span>':'')).map(x=>'<span style="white-space:nowrap">'+x+'</span>').join(' ')+'</td><td style="white-space:normal;text-align:left">'+esc((String(r.raw[4]).split('｜')[1]||''))+'</td></tr>').join('')+'</tbody></table>':'<p class="sk">まだ記録がありません。</p>';
}
async function load(){
  try{draw((await api()).data); $('#pmC').innerHTML=''; seen=true}
  catch(e){$('#pmC').innerHTML='<div class="notice warn">'+esc(e.message)+'<div class="row" style="margin-top:8px"><button class="btn ghost" type="button" id="pmR">再読み込み</button></div></div>'; $('#pmR').onclick=load; if(!seen) $('#pmL').innerHTML='<p class="sk">読み込めていません。</p>'}
}
$('#pmD').value=today();
$('#pmF').addEventListener('submit',e=>{
  e.preventDefault(); if(busy) return;
  const d=$('#pmD').value, w=d?new Date(d+'T00:00:00Z').getUTCDay():0, X=[]; let err=!d?'日付を入れてください。':d<FROM?'12/28より前の日付です。':d>today()?'まだ来ていない日付です。':w===0||w===6?'土日の日付です。':'';
  ROWS.forEach((r,i)=>{
    const c=$('#pmN'+i).value.normalize('NFKC').trim().toUpperCase(), o=$('#pmO'+i).value, y=$('#pmY'+i).value.trim(), f=y?toN(y):0;
    if(err||(!o&&(i===3||!c)&&!y)) return;
    err=!/^[0-9][0-9A-Z]{3}$/.test(c)?r[0]+'の銘柄コードを4けたで入れてください。':!o?r[0]+'（'+c+'）の○×を選んでください。':!(f>=0)?r[0]+'の料金を数字で入れてください。':X.some(x=>x.c===c)?c+' が2回入っています。':'';
    X.push({c,o,f});
  });
  if(!err&&!X.length) err='○×を1つ以上選んでください。';
  if(err){$('#pmA').innerHTML=note('bad',esc(err));return}
  const old=rows.find(r=>r.day===d), memo=$('#pmM').value.replace(/｜/g,' ').trim(), t=X.map(x=>x.c+x.o+(x.f?'/'+x.f:'')).join(' ');
  if(old&&isFinite(old.pl)&&old.pl!==0){$('#pmA').innerHTML=note('bad','この日には損益の記録があるので、上書きしません。');return}
  const b={action:'writePm',iso:d,pl:0,fee:'',ng:X.filter(x=>x.o==='×').map(x=>x.c).join(' '),memo:'確認 '+t+(memo?'｜'+memo:'')};
  $('#pmA').innerHTML=note('info','<b>'+esc(wd(d))+'　'+esc(t.replace(/\/([0-9.]+)/g,'（$1円/株）'))+'</b> を書き込みます。'+(old?'この日の前の記録に上書きします。':'')+'<div class="row" style="margin-top:8px"><button class="btn" type="button" id="pmW">書き込む</button><button class="btn ghost" type="button" id="pmX">やめる</button></div>');
  $('#pmX').onclick=()=>{$('#pmA').innerHTML=''};
  $('#pmW').onclick=async()=>{
    if(busy) return; busy=true; $('#pmW').disabled=true; $('#pmW').textContent='書き込み中…';
    try{draw((await api(b)).data); $('#pmA').innerHTML=note('ok',esc(wd(d))+' の確認を書き込みました。'); ROWS.forEach((r,i)=>{if(i<3) $('#pmN'+i).value=''; $('#pmO'+i).value=$('#pmY'+i).value=''}); $('#pmM').value=''}
    catch(x){$('#pmA').innerHTML=note('bad','書き込めませんでした。'+esc(x.message)+(x.unsure?'（書き込めたか分からないので、下の記録を確かめてから押し直してください）':'')); if(x.unsure) load()}
    busy=false;
  };
});
const sec=root.closest('[data-view]'), open=()=>{if(!sec.hidden&&!busy) load()};
new MutationObserver(open).observe(sec,{attributes:true,attributeFilter:['hidden']}); open();
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible') open()});
})();
