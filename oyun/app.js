/* Moderatör telefonu oyunun sahibidir; diğerleri durumu anlık alır.
   Gizli bilgiler (kelime, rol) yalnızca ilgili oyuncunun kanalına gönderilir. */
const $=document.getElementById('app'),NET=document.getElementById('net');
const get=k=>{try{return JSON.parse(localStorage.getItem('ao_'+k))}catch(e){return null}};
const set=(k,v)=>{try{localStorage.setItem('ao_'+k,JSON.stringify(v))}catch(e){}};
const rid=n=>Array.from({length:n},()=>'abcdefghjkmnpqrstuvwxyz23456789'[Math.random()*31|0]).join('');
function h(tag,a,...c){const e=document.createElement(tag);for(const k in a||{})k==='on'?e.onclick=a[k]:e.setAttribute(k,a[k]);e.append(...c.flat().filter(x=>x!=null&&x!==false));return e}
const B=(t,f,c='')=>h('button',{class:c,on:f},t),R=(...n)=>h('div',{class:'row'},...n);
const show=(...n)=>$.replaceChildren(...n.flat().filter(Boolean));
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};

const me=get('me')||{id:rid(8),name:''};set('me',me);
let room=(location.hash.match(/^#o-([a-z0-9]{6})$/)||[])[1];
let H=get('host');               /* moderatörün kayıtlı durumu */
const isHost=()=>H&&H.room===room;

/* ---------- ağ: iki sunucuya birden bağlan, aynı mesajı bir kez işle ---------- */
const BROKERS=['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt'];
let clients=[],seen=new Set;
const T=s=>'aileoyun26/'+room+'/'+s;
function connect(){
 if(!window.mqtt){NET.textContent='🔴 Bağlantı dosyası yüklenmedi, sayfayı yenile';return}
 clients=BROKERS.map(url=>{const c=mqtt.connect(url,{reconnectPeriod:1500,connectTimeout:6000});
  c.on('connect',()=>{c.subscribe(isHost()?T('up'):[T('state'),T('p/'+me.id)],{qos:1});dot();isHost()?publish():sendJoin()});
  c.on('close',dot);c.on('error',dot);
  c.on('message',(t,buf)=>{let m;try{m=JSON.parse(buf)}catch(e){return}if(!m||seen.has(m.mid))return;seen.add(m.mid);if(seen.size>800)seen=new Set([...seen].slice(-300));
   if(t===T('up'))onUp(m);else if(t===T('state'))onState(m);else onSecret(m)});
  return c})}
const up=()=>clients.filter(c=>c.connected).length;
function dot(){NET.textContent=up()?'🟢 Bağlı':'🔴 Bağlanıyor…'}
function send(topic,msg,retain){msg.mid=rid(10);const s=JSON.stringify(msg);clients.forEach(c=>c.connected&&c.publish(T(topic),s,{qos:1,retain:!!retain}))}

/* ---------- oyuncu tarafı ---------- */
let S=null,secret=null,entered=0,sEnd=0,lastSeen=0,showRole=false,drawnKey='';
const sendJoin=()=>me.name&&room&&!isHost()&&send('up',{t:'join',id:me.id,name:me.name});
function onState(m){if(S&&m.at<S.at)return;S=m;lastSeen=Date.now();sEnd=m.left==null?Infinity:Date.now()+m.left*1000;render()}
function onSecret(m){if(secret&&m.at<secret.at)return;secret=m;render()}
const act=a=>{if(isHost())onUp({t:'act',id:me.id,a,seq:S&&S.seq});else send('up',{t:'act',id:me.id,a,seq:S&&S.seq})};

/* ---------- moderatör tarafı ---------- */
const save=()=>set('host',H);
const pl=id=>H.players.find(p=>p.id===id);
let pubT=0;
function publicState(){const g=H.g;return{at:++H.at,players:H.players.map(p=>({id:p.id,name:p.name,team:p.team})),host:me.id,score:H.score,tot:H.tot||{},game:g?g.type:null,
 left:g&&g.end?Math.max(0,Math.round((g.end-Date.now())/1000)):null,seq:g?g.seq:0,round:H.round,
 info:!g?null:g.type==='is'?{letter:g.letter,done:g.done,over:g.over,table:g.over?g.table:null}:g.type==='ss'||g.type==='yk'?{teller:g.teller,pts:g.pts,pas:g.pas,over:g.over,last:g.last}:{over:g.over,dead:g.dead,result:g.result}}}
function secretFor(id){const g=H.g;if(!g||g.type==='is')return{};
 if(g.type==='ss'||g.type==='yk')return id===g.teller&&!g.over?{word:g.word,ban:g.ban,cat:g.cat}:{};
 if(g.type==='cs'){if(!g.ids.includes(id))return{};const spy=g.spies.includes(id);return{spy,loc:spy?null:g.loc}}
 return{role:g.roles[id]||null}}
function publish(){if(!isHost())return;const st=publicState();save();send('state',st,true);
 H.players.forEach(p=>{if(p.id!==me.id)send('p/'+p.id,{at:st.at,...secretFor(p.id)},true)});
 secret={at:st.at,...secretFor(me.id)};onState({...st})}
function onUp(m){if(!isHost()||typeof m.id!=='string'||!/^[a-z0-9]{8}$/.test(m.id))return;
 if(m.t==='ans'){onAns(m);return}
 if(m.t==='join'){const name=String(m.name||'').trim().slice(0,14);if(!name)return;const p=pl(m.id);
  if(p){if(p.name!==name)p.name=name}else if(H.players.length<20)H.players.push({id:m.id,name,team:H.players.length%2});publish();return}
 const g=H.g;if(m.t!=='act'||!g||g.over||g.teller!==m.id||m.seq!==g.seq)return;
 if(m.a==='ok'){g.pts++;g.last='✔ Bildi!';nextCard()}else if(m.a==='no'){g.pts--;g.last='✖ Yasak!';nextCard()}
 else if(m.a==='pas'){if(g.pas===0)return;if(g.pas<99)g.pas--;g.last='⏭ Pas';nextCard()}else if(m.a==='end'){endTurn();return}else return;publish()}
function draw(key,list){let used=new Set(H.used[key]||[]),left=list.filter(x=>!used.has(x.split(':')[0]));if(!left.length){used=new Set;left=list}const x=left[Math.random()*left.length|0];used.add(x.split(':')[0]);H.used[key]=[...used];return x}
const SSL={};for(const k in SS)SSL[k]=[...new Set(SS[k].split('|').filter(w=>!w.startsWith('Domates güvesi')))];
const YKL=[...new Map(YK.split('|').map(s=>s.trim()).filter(Boolean).map(s=>[s.split(':')[0],s])).values()];
function nextCard(){const g=H.g;g.seq++;if(g.type==='ss'){const cats=H.cat==='Hepsi'?Object.keys(SSL):[H.cat];[g.word,g.cat]=draw('ss',cats.flatMap(c=>SSL[c].map(w=>w+':'+c))).split(':')}
 else{const[w,b]=draw('yk',YKL).split(':');g.word=w;g.ban=b.split(',')}}
function startTurn(type){const t=H.players.find(p=>p.id===H.teller)||H.players[0];
 H.round++;H.g={type,teller:t.id,pts:0,pas:H.pas,end:H.sure?Date.now()+H.sure*1000:0,seq:H.round*1000,over:false,last:''};nextCard();publish()}
function endTurn(){const g=H.g;if(!g||g.over)return;g.over=true;g.end=0;const p=pl(g.teller);H.score[p?p.team:0]+=g.pts;publish()}
function startSpy(){const ids=H.players.map(p=>p.id),mix=shuffle([...ids]);H.round++;H.g={type:'cs',ids,spies:mix.slice(0,ids.length>=7?H.spies:1),loc:CK[Math.random()*CK.length|0],end:H.min?Date.now()+H.min*60000:0,seq:H.round*1000,over:false};showRole=false;publish()}
function startVamp(){const ids=shuffle(H.players.filter(p=>p.id!==me.id).map(p=>p.id)),n=ids.length,v=n>=9?3:n>=6?2:1,roles={};
 const list=[...Array(v).fill('Vampir'),'Doktor','Gözcü'];ids.forEach((id,i)=>roles[id]=list[i]||'Köylü');H.round++;H.g={type:'vk',roles,dead:[],seq:H.round*1000,end:0,over:false};publish()}
const lobby=()=>{H.g=null;publish()};

/* ---------- İSİM ŞEHİR HAYVAN ---------- */
const CATS=['İsim','Şehir','Hayvan','Bitki','Eşya','Ülke','Meslek','Yemek','Ünlü'],LETTERS=[...'ABCÇDEFGHIİKLMNOPRSŞTUÜVYZ'];
const norm=x=>String(x||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('tr');
let draft={seq:0,a:[],done:false},typeT;
function startIS(){let L=H.letter;if(L==='Rastgele'){H.letters=H.letters&&H.letters.length?H.letters:shuffle([...LETTERS]);L=H.letters.pop()}
 H.round++;H.g={type:'is',letter:L,ans:{},done:[],void:[],end:H.sure?Date.now()+H.sure*1000:0,seq:H.round*1000,over:false,table:null};publish()}
function score(){const g=H.g,first=norm(g.letter),ids=H.players.map(p=>p.id).filter(id=>g.ans[id]);H.tot=H.tot||{};
 const ok=(id,k)=>{const v=norm(g.ans[id][k]);return v.startsWith(first)&&v.length>1&&!g.void.includes(id+':'+k)?v:''};
 g.table=H.players.map(p=>{const a=g.ans[p.id]||[];let sum=0;const c=CATS.map((_,k)=>{const v=g.ans[p.id]?ok(p.id,k):'';const pt=!v?0:ids.some(o=>o!==p.id&&ok(o,k)===v)?5:10;sum+=pt;return[a[k]||'',pt]});return{id:p.id,c,sum}})}
function endIS(){const g=H.g;if(!g||g.type!=='is'||g.over)return;g.over=true;g.end=0;score();g.table.forEach(t=>H.tot[t.id]=(H.tot[t.id]||0)+t.sum);publish()}
function toggle(id,k){const g=H.g,key=id+':'+k,old=g.table;g.void=g.void.includes(key)?g.void.filter(x=>x!==key):[...g.void,key];score();g.table.forEach(t=>H.tot[t.id]+=t.sum-((old.find(o=>o.id===t.id)||{}).sum||0));publish()}
function onAns(m){const g=H.g;if(!g||g.type!=='is'||g.over||m.seq!==g.seq||!Array.isArray(m.a)||!pl(m.id))return;
 g.ans[m.id]=CATS.map((_,k)=>String(m.a[k]||'').slice(0,24));const was=g.done.includes(m.id);if(m.done&&!was)g.done.push(m.id);save();
 if(g.done.length>=H.players.length)endIS();else if(m.done&&!was)publish()}
function sendAns(){if(!S||S.game!=='is'||!S.info||S.info.over||draft.seq!==S.seq)return;const m={t:'ans',id:me.id,seq:draft.seq,a:CATS.map((_,k)=>draft.a[k]||''),done:draft.done};isHost()?onAns(m):send('up',m)}
function isView(host,g,i){
 if(i.over){const tot=id=>(S.tot||{})[id]||0,rank=[...S.players].sort((a,b)=>tot(b.id)-tot(a.id));
  show(h('h1',{},`Harf: ${i.letter} • Sonuçlar`),h('div',{class:'row'},rank.map((p,n)=>h('h2',{style:'width:100%'},`${n?n+1+'.':'🏆'} ${p.name}: ${tot(p.id)} puan`))),
  host?h('p',{},'Geçersiz cevaba dokun, puanı silinsin (tekrar dokun, geri gelsin).'):null,
  CATS.map((cat,k)=>R(h('h2',{style:'width:100%'},cat),(i.table||[]).map(t=>B(`${nameOf(t.id)}: ${t.c[k][0]||'—'} (${t.c[k][1]})`,host?()=>toggle(t.id,k):null,t.c[k][1]===10?'ok':t.c[k][1]===5?'go':'no')))),
  host?R(B('Yeni harf →',startIS,'big ok'),B('Oyun seç',lobby)):h('p',{},'Moderatör yeni turu açacak.'));return}
 if(draft.seq!==S.seq)draft={seq:S.seq,a:[],done:false};
 const count=`Bitiren: ${i.done.length}/${S.players.length}`,old=document.getElementById('isform');
 if(old&&old.dataset.seq===String(S.seq)&&old.dataset.done===String(draft.done)){document.getElementById('cnt').textContent=count;return}
 const inputs=CATS.map((cat,k)=>{const e=h('input',{placeholder:`${cat} (${i.letter})`,maxlength:'24',autocomplete:'off','aria-label':cat});e.value=draft.a[k]||'';e.disabled=draft.done;
  e.oninput=()=>{draft.a[k]=e.value;clearTimeout(typeT);typeT=setTimeout(sendAns,500)};return e});
 show(h('h2',{},NAMES.is),h('div',{class:'word'},'Harf: '+i.letter),h('h2',{id:'clock'},clockText()),
  h('div',{class:'row',id:'isform','data-seq':S.seq,'data-done':draft.done},inputs),h('p',{id:'cnt'},count),
  R(draft.done?h('p',{},'Cevabın gönderildi, diğerleri bekleniyor.'):B('✔ Bitirdim',()=>{draft.done=true;sendAns();lastSig='';render()},'big ok'),host?B('Süreyi bitir',()=>{H.g.end=Date.now()+2500;publish()},'no'):null))}

/* ---------- ekranlar ---------- */
const RI={Vampir:['🧛','Gece diğer vampirlerle birini seç. Gündüz belli etme.'],Doktor:['💉','Her gece bir kişiyi koru.'],'Gözcü':['🔮','Her gece birini göster, moderatör vampir mi söylesin.'],'Köylü':['🧑‍🌾','Gece uyu, gündüz vampiri bul.']};
const NAMES={ss:'🎬 Sessiz Sinema',yk:'🚫 Yasaklı Kelime',is:'✏️ İsim Şehir Hayvan',cs:'🕵️ Casus Kim?',vk:'🧛 Vampir Köylü'};
const nameOf=id=>(S.players.find(p=>p.id===id)||{}).name||'?';
const invite=()=>location.href.split('#')[0]+'#o-'+room;
const share=()=>h('a',{class:'wa',target:'_blank',rel:'noopener',href:'https://wa.me/?text='+encodeURIComponent('🎉 '+me.name+' oyun açtı! Linke dokun, adını yaz, katıl: '+invite())},'📲 WhatsApp’tan davet et');
const clockText=()=>sEnd===Infinity?'∞':Math.max(0,Math.ceil((sEnd-Date.now())/1000))+' sn';
const chips=(label,vals,key,fmt=v=>v)=>R(h('p',{},label),vals.map(v=>B(fmt(v),()=>{H[key]=v;save();render()},H[key]===v?'on':'')));

function nameScreen(){const i=h('input',{placeholder:'Adını yaz',maxlength:'14'});i.value=me.name;
 const go=()=>{const v=i.value.trim();if(!v){i.focus();return}me.name=v;set('me',me);start()};
 i.onkeydown=e=>{if(e.key==='Enter')go()};
 show(h('h1',{},'🎉 Aile Oyun Gecesi'),h('p',{},room&&!isHost()?'Oyuna davet edildin':'Sen moderatör olacaksın'),i,B(room?'Katıl →':'Oyun odası aç →',go,'big go'))}
function start(){if(!room){room=rid(6);H={room,at:Date.now(),players:[{id:me.id,name:me.name,team:0}],score:[0,0],used:{},round:0,g:null,sure:60,pas:3,letter:'Rastgele',tot:{},cat:'Hepsi',teller:me.id,spies:1,min:5};save();location.hash='o-'+room}
 if(isHost()){pl(me.id).name=me.name;save()}
 connect();render();if(isHost())publish()}

let lastSig='';
function render(){
 const sig=JSON.stringify([S&&{...S,at:0,left:0},secret&&{...secret,at:0},showRole,entered,isHost()&&[H.sure,H.pas,H.cat,H.teller,H.spies,H.min,H.letter]]);
 if(sig===lastSig)return;lastSig=sig;
 if(!S){show(h('h2',{},'Odaya bağlanılıyor…'),h('p',{},'Moderatörün sayfası açık olmalı.'),R(B('Yeniden dene',()=>location.reload())));return}
 const host=isHost(),g=S.game,i=S.info;
 if(!host&&!S.players.some(p=>p.id===me.id)){show(h('h2',{},'Moderatöre katılıyorsun…'),h('p',{},'Birkaç saniye bekle.'));return}
 const key=g?g+S.round:'';
 if(key!==drawnKey){drawnKey=key;showRole=false;try{navigator.vibrate&&navigator.vibrate(200)}catch(e){}}
 if(!g){entered=0;return host?hostLobby():show(h('h2',{},'Bekleme odası'),h('p',{},'Moderatör oyunu seçiyor…'),roster(),h('h2',{},`A: ${S.score[0]} | B: ${S.score[1]}`))}
 if(!host&&entered!==key){show(h('h1',{},'🔔 Oyun başlıyor!'),h('div',{class:'word'},NAMES[g]),B('GİR →',()=>{entered=key;render()},'big go'));return}
 ({ss:turnView,yk:turnView,is:isView,cs:spyView,vk:vampView})[g](host,g,i)}
const roster=(tap)=>R(S.players.map(p=>B(`${p.id===S.host?'👑 ':''}${p.name} (${'AB'[p.team]})`,tap?()=>tap(p.id):null)));

function hostLobby(){const n=H.players.length;
 show(h('h2',{},'Sen moderatörsün 👑'),share(),h('p',{},`Katılanlar: ${n} kişi (takım değiştirmek için isme dokun)`),roster(id=>{pl(id).team=1-pl(id).team;publish()}),
 h('h2',{},`Takım A: ${H.score[0]} | B: ${H.score[1]}`),
 R(B(NAMES.is,startIS,'big ok')),chips('İsim Şehir harfi:',['Rastgele',...LETTERS],'letter'),chips('Süre (tüm oyunlar):',[60,90,120,0],'sure',v=>v?v+' sn':'Sınırsız'),
 h('h2',{},'Kim anlatacak? (Sinema / Yasaklı)'),R(H.players.map(p=>B(p.name,()=>{H.teller=p.id;save();render()},H.teller===p.id?'on':''))),
 chips('Pas:',[3,5,99],'pas',v=>v===99?'Sınırsız':v),
 h('p',{},'Sinema kategorisi:'),R(['Hepsi',...Object.keys(SSL)].map(c=>B(c,()=>{H.cat=c;save();render()},H.cat===c?'on':''))),
 R(B(NAMES.ss,()=>startTurn('ss'),'big go'),B(NAMES.yk,()=>startTurn('yk'),'big no')),
 chips('Casus sayısı (2 için 7+ kişi):',[1,2],'spies'),chips('Casus süresi:',[3,5,8,0],'min',v=>v?v+' dk':'Sınırsız'),
 R(B(NAMES.cs+(n<3?' (3+ kişi)':''),()=>n>=3&&startSpy(),'big ok'),B(NAMES.vk+(n<5?' (5+ kişi)':''),()=>n>=5&&startVamp(),'big')),
 R(B('Puanı sıfırla',()=>{H.score=[0,0];H.tot={};publish()})))}

function turnView(host,g,i){const mine=i.teller===me.id,p=S.players.find(x=>x.id===i.teller),team='AB'[p?p.team:0];
 const clock=h('h2',{id:'clock'},clockText());
 if(i.over){show(h('h1',{},'✅ Tur bitti!'),h('div',{class:'word'},`Takım ${team}: ${i.pts}`),h('h2',{},`A: ${S.score[0]} | B: ${S.score[1]}`),host?R(B('Sıradaki anlatıcıyı seç →',()=>{const k=H.players.findIndex(x=>x.id===H.g.teller);H.teller=H.players[(k+1)%H.players.length].id;lobby()},'big go')):h('p',{},'Moderatör sıradaki turu açacak.'));return}
 const head=[h('p',{},`${NAMES[g]} • Takım ${team} • Puan ${i.pts}`),clock];
 let body;
 if(mine&&secret&&secret.word)body=[secret.cat?h('p',{},secret.cat):null,h('div',{class:'word'},secret.word),g==='yk'&&secret.ban?R(secret.ban.map(b=>h('span',{class:'ban'},b))):null,
  R(B('✔ Bildi +1',()=>act('ok'),'big ok'),g==='yk'?B('✖ Yasak! −1',()=>act('no'),'big no'):null,B(i.pas===99?'Pas ⏭':`Pas (${i.pas}) ⏭`,()=>act('pas'),'big'),B('Turu bitir',()=>act('end')))];
 else body=[h('div',{class:'word'},mine?'…':`🎤 ${nameOf(i.teller)} anlatıyor`),h('p',{},mine?'Kelime geliyor':'Tahmin et! Kelime sadece anlatanda.'),h('h2',{},i.last||''),h('p',{},`A: ${S.score[0]} | B: ${S.score[1]}`)];
 show(head,body,host&&!mine?R(B('Turu bitir',endTurn),B('İptal',lobby,'no')):null)}

function spyView(host,g,i){const s=secret||{},inGame=s.spy!==undefined;
 show(h('h2',{},NAMES.cs),h('h2',{id:'clock'},sEnd===Infinity?'∞':clockText()),
 i.over?[h('div',{class:'word'},`Casus: ${i.result.who}`),h('h2',{},`Yer: ${i.result.loc}`)]:
 !inGame?h('p',{},'Bu tur başladıktan sonra katıldın. İzle, sonraki turda varsın.'):
 showRole?[h('div',{class:'word'},s.spy?'🕵️ CASUS SENSİN':'📍 '+s.loc),R(B('Gizle',()=>{showRole=false;render()},'big'))]:R(B('👁 Rolümü göster',()=>{showRole=true;render()},'big go')),
 h('p',{},'Sırayla soru sorun, casusu bulun.'),
 host?R(i.over?null:B('🔓 Casusu açıkla',()=>{H.g.over=true;H.g.end=0;H.g.result={who:H.g.spies.map(id=>(pl(id)||{}).name).join(' ve '),loc:H.g.loc};publish()},'big no'),B('Yeni tur',startSpy,'big ok'),B('Oyun seç',lobby)):null)}

function vampView(host,g,i){const dead=i.dead||[],others=S.players.filter(p=>p.id!==S.host),
 v=host?Object.keys(H.g.roles).filter(id=>H.g.roles[id]==='Vampir'&&!dead.includes(id)).length:0,alive=host?Object.keys(H.g.roles).length-dead.length:0;
 if(host){show(h('h2',{},!v?'🎉 Köylüler kazandı!':v>=alive-v?'🧛 Vampirler kazandı!':`Vampir ${v} • Diğer ${alive-v}`),h('p',{},'Sen anlatıcısın. Ölene dokun (yanlışsa tekrar dokun).'),
  R(others.filter(p=>H.g.roles[p.id]).map(p=>B(`${p.name} ${RI[H.g.roles[p.id]][0]}${dead.includes(p.id)?' ☠':''}`,()=>{H.g.dead=dead.includes(p.id)?dead.filter(x=>x!==p.id):[...dead,p.id];publish()},dead.includes(p.id)?'no':''))),
  h('p',{},'🌙 "Herkes gözünü kapatsın. Vampirler uyansın, birini seçsin. Doktor uyansın. Gözcü uyansın."'),h('p',{},'☀️ Ölümü açıkla, tartışın, oylayın.'),R(B('Yeni oyun',startVamp,'big ok'),B('Oyun seç',lobby)));return}
 const r=secret&&secret.role;
 show(h('h2',{},NAMES.vk),dead.includes(me.id)?h('div',{class:'word'},'☠ Öldün, sessizce izle'):!r?h('p',{},'Bu turda izleyicisin.'):
  showRole?[h('div',{class:'word'},RI[r][0]+' '+r),h('p',{},RI[r][1]),R(B('Gizle',()=>{showRole=false;render()},'big'))]:R(B('👁 Rolümü göster',()=>{showRole=true;render()},'big go')),
  h('p',{},'Ölenler: '+(dead.map(nameOf).join(', ')||'yok')))}

/* saat, süre bitimi, kalp atışı */
setInterval(()=>{const c=document.getElementById('clock');if(c)c.textContent=clockText();
 if(isHost()&&H.g&&!H.g.over&&H.g.end&&Date.now()>=H.g.end){if(H.g.type==='ss'||H.g.type==='yk')endTurn();else if(H.g.type==='is'&&Date.now()>=H.g.end+2000)endIS()}
 if(S&&S.game==='is'&&sEnd!==Infinity&&Date.now()>=sEnd&&draft.seq===S.seq&&!draft.done&&!S.info.over){draft.done=true;sendAns();lastSig='';render()}},250);
setInterval(()=>{if(!clients.length)return;sendAns();if(isHost())publish();else if(!S||!S.players.some(p=>p.id===me.id)||Date.now()-lastSeen>9000)sendJoin();
 if(!isHost()&&S&&Date.now()-lastSeen>9000)NET.textContent='🟠 Moderatör bekleniyor'; else dot()},3000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&clients.length){clients.forEach(c=>c.connected||c.reconnect());isHost()?publish():sendJoin()}});
addEventListener('hashchange',()=>{const r=(location.hash.match(/^#o-([a-z0-9]{6})$/)||[])[1];if(r&&r!==room)location.reload()});

if(H&&!room&&me.name&&Date.now()-H.at<216e5){room=H.room;location.hash='o-'+room}
me.name&&room?start():nameScreen();
