// 後場デイトレのタブ。リードラグの画面（index.html の中の処理）とは独立していて、ここが止まっても影響しない。
// データは Apps Script の action=pm（読む）と writePm（書く）。タブを開いたときだけ通信する。
(function(){
'use strict';
const root=document.getElementById('pm'); if(!root) return;
const FROM='2026-12-25', DAYS=20, STOP=-50000;   // leadlag-signal の pm_daytrade/pm_github.py と同じ決めごと
const BIZ=['2026-12-25','2026-12-28','2026-12-29','2026-12-30','2027-01-04','2027-01-05','2027-01-06','2027-01-07','2027-01-08','2027-01-12',
  '2027-01-13','2027-01-14','2027-01-15','2027-01-18','2027-01-19','2027-01-20','2027-01-21','2027-01-22','2027-01-25','2027-01-26'];   // 実験の20営業日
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
root.innerHTML='<div class="tiles" id="pmT"><div class="tile"><div class="lab">後場デイトレの累計</div><div class="val sk">…</div></div></div><div id="pmC"></div>'+
 '<div class="card"><h2>後場デイトレの損益を入力</h2><form id="pmF" class="row" novalidate>'+
 '<label class="f">日付<input id="pmD" type="date"></label>'+
 '<label class="f">結果<select id="pmK"><option value="">選ぶ</option><option value="1">利益</option><option value="-1">損失</option><option value="0">売買なし（0円）</option></select></label>'+
 '<label class="f">金額（円・空売り料を引いた後）<input id="pmY" class="num" inputmode="numeric" autocomplete="off" placeholder="例 3200"></label>'+
 '<label class="f">特別空売り料（円・なければ空欄）<input id="pmE" class="num" inputmode="numeric" autocomplete="off"></label>'+
 '<label class="f" style="flex-basis:100%">空売りできなかった銘柄（なければ空欄）<input id="pmN" autocomplete="off" placeholder="例 7267 8233"></label>'+
 '<label class="f" style="flex-basis:100%">メモ<input id="pmM" autocomplete="off"></label>'+
 '<button class="btn" type="submit">内容を確認する</button></form><div id="pmA" role="status"></div></div>'+
 '<div class="card"><h2>後場デイトレの記録</h2><div class="tbl" id="pmL"><p class="sk">読み込み中…</p></div><p class="small muted">「後場デイトレ_実売買」シートに書き込みます。売買しなかった日も、昼のボタンを押さなかった日も「売買なし」で入れてください。入れ忘れると、翌日の昼の通知は「注文しない」になります。リードラグの成績には入りません。</p></div>';
let rows=[], busy=false, seen=false;
function draw(vals){
  rows=(vals||[]).slice(1).map(v=>({raw:v,day:toDay(v[0]),pl:toN(v[1])})).filter(r=>r.raw.some(x=>String(x??'').trim()));
  const good=r=>BIZ.includes(r.day)&&isFinite(r.pl), days=rows.map(r=>r.day), t=today();
  const bad=rows.some(r=>!good(r)||days.filter(d=>d===r.day).length>1), G=rows.filter(good).sort((a,b)=>a.day<b.day?1:-1);
  let sum=0, hit=''; [...G].reverse().forEach(r=>{sum+=r.pl; if(sum<=STOP&&!hit) hit=r.day});   // 一度でも停止ラインに達したら終了。後の利益では再開しない
  const n=new Set(G.map(r=>r.day)).size, left=hit?0:sum-STOP, miss=BIZ.filter(d=>d<t&&!days.includes(d));
  const st=hit?['bad',wd(hit)+'に停止ラインに達しました。売買しない']:bad?['bad','日付か金額がおかしい行、または同じ日の行が2つあります。直るまで売買しない']:n>=DAYS||t>BIZ[DAYS-1]?['warn','20営業日終了。一度止めて見直す']:miss.length?['bad',miss.map(wd).join('・')+' が未入力です。入れるまで売買しない']:['ok','続けてよい範囲'];
  $('#pmT').innerHTML='<div class="tile"><div class="lab">後場デイトレの累計</div><div class="val '+cls(sum)+'">'+yen(sum)+'</div><div class="sub"><span class="pill '+st[0]+'">'+st[1]+'</span></div></div>'+
    '<div class="tile"><div class="lab">停止ラインまで</div><div class="val">'+Math.max(0,Math.round(left)).toLocaleString('ja-JP')+'円</div><div class="meter" aria-hidden="true"><i style="width:'+Math.max(0,Math.min(100,left/-STOP*100)).toFixed(0)+'%;background:var('+(left<-STOP*.3?'--bad':'--ok')+')"></i></div><div class="sub">累計−5万円で終了</div></div>'+
    '<div class="tile"><div class="lab">日数</div><div class="val">'+n+' / '+DAYS+'</div><div class="sub">12/25から20営業日</div></div>';
  $('#pmL').innerHTML=G.length?'<table class="tight"><thead><tr><th>日付</th><th>損益</th><th>空売り料</th><th>売れず</th></tr></thead><tbody>'+G.map(r=>'<tr><td>'+esc(wd(r.day))+'</td><td class="num '+cls(r.pl)+'">'+yen(r.pl)+'</td><td class="num">'+esc(r.raw[2]||'')+'</td><td>'+esc(r.raw[3]||'')+'</td></tr>').join('')+'</tbody></table>':'<p class="sk">まだ記録がありません。</p>';
}
async function load(){
  try{draw((await api()).data); $('#pmC').innerHTML=''; seen=true}
  catch(e){$('#pmC').innerHTML='<div class="notice warn">'+esc(e.message)+'<div class="row" style="margin-top:8px"><button class="btn ghost" type="button" id="pmR">再読み込み</button></div></div>'; $('#pmR').onclick=load; if(!seen) $('#pmL').innerHTML='<p class="sk">読み込めていません。</p>'}
}
$('#pmD').value=today();
$('#pmK').addEventListener('change',()=>{const z=$('#pmK').value==='0'; $('#pmY').disabled=$('#pmE').disabled=z; $('#pmA').innerHTML=''});
$('#pmF').addEventListener('submit',e=>{
  e.preventDefault(); if(busy) return;
  const d=$('#pmD').value, k=$('#pmK').value, y=k==='0'?0:toN($('#pmY').value), fee=k==='0'||!$('#pmE').value.trim()?'':toN($('#pmE').value);
  const err=!d?'日付を入れてください。':d<FROM?'12/25より前の日付です。':d>today()?'まだ来ていない日付です。':!BIZ.includes(d)?'実験の20営業日にない日付です（土日・祝日・年末年始、または期間後）。':k===''?'結果（利益・損失・売買なし）を選んでください。':!isFinite(y)?'金額を数字で入れてください。':y<0?'金額にマイナスは付けず、「損失」を選んでください。':fee!==''&&!(fee>=0)?'特別空売り料を数字で入れてください。':'';
  if(err){$('#pmA').innerHTML=note('bad',err);return}
  const pl=Math.round(y*Number(k))||0, old=rows.find(r=>r.day===d), b={action:'writePm',iso:d,pl,fee,ng:$('#pmN').value.trim(),memo:$('#pmM').value.trim()};
  $('#pmA').innerHTML=note('info','<b>'+esc(wd(d))+'　'+(k==='0'?'売買なし（0円）':yen(pl))+'</b> を書き込みます。'+(old?'前の記録（'+(isFinite(old.pl)?yen(old.pl):'読めない値')+'）に上書きします。':'')+(Math.abs(pl)>30000?'金額が大きめです。桁を確かめてください。':'')+'<div class="row" style="margin-top:8px"><button class="btn" type="button" id="pmW">書き込む</button><button class="btn ghost" type="button" id="pmX">やめる</button></div>');
  $('#pmX').onclick=()=>{$('#pmA').innerHTML=''};
  $('#pmW').onclick=async()=>{
    if(busy) return; busy=true; $('#pmW').disabled=true; $('#pmW').textContent='書き込み中…';
    try{draw((await api(b)).data); $('#pmA').innerHTML=note('ok',esc(wd(d))+' に '+yen(pl)+' を書き込みました。'); ['#pmY','#pmE','#pmN','#pmM','#pmK'].forEach(i=>$(i).value=''); $('#pmY').disabled=$('#pmE').disabled=false}
    catch(x){$('#pmA').innerHTML=note('bad','書き込めませんでした。'+esc(x.message)+(x.unsure?'（書き込めたか分からないので、下の記録を確かめてから押し直してください）':'')); if(x.unsure) load()}
    busy=false;
  };
});
const sec=root.closest('[data-view]'), open=()=>{if(!sec.hidden&&!busy) load()};
new MutationObserver(open).observe(sec,{attributes:true,attributeFilter:['hidden']}); open();
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible') open()});
})();
