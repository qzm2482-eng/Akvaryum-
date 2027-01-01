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
  c.on('connect',()=>{connAt=connAt||Date.now();c.subscribe(isHost()?[T('up'),T('state')]:[T('state'),T('p/'+me.id)],{qos:1});dot();isHost()?publish():sendJoin()});
  c.on('close',dot);c.on('error',dot);
  c.on('message',(t,buf)=>{let m;try{m=JSON.parse(buf)}catch(e){return}if(!m||seen.has(m.mid))return;seen.add(m.mid);if(seen.size>800)seen=new Set([...seen].slice(-300));
   if(t===T('up'))onUp(m);else if(t===T('state')){if(!isHost())onState(m);else if(m.host!==me.id&&(m.since||0)>(H.since||0))stepDown()}else onSecret(m)});
  return c})}
let lastRe=0,downAt=0;
function reconnect(){if(!room||!me.name||Date.now()-lastRe<4000)return;lastRe=Date.now();clients.forEach(c=>{try{c.end(true)}catch(e){}});connect();dot()}
let wl;async function awake(){try{if(isHost()&&!document.hidden&&(!wl||wl.released))wl=await navigator.wakeLock.request('screen')}catch(e){}}
addEventListener('pointerdown',awake);addEventListener('online',()=>reconnect());addEventListener('pageshow',e=>{if(e.persisted)reconnect()});
/* katılana kadar sık dene; bağlantı ölmüşse baştan kur */
setInterval(()=>{if(!clients.length)return;const joined=isHost()||S&&S.players.some(p=>p.id===me.id);
 if(!joined)sendJoin();render();
 downAt=up()?0:downAt||Date.now();
 if(downAt&&Date.now()-downAt>7000||!isHost()&&Date.now()-Math.max(lastSeen,lastRe)>12000){downAt=0;reconnect()}},1500);
const up=()=>clients.filter(c=>c.connected).length;
function dot(){NET.textContent=up()?'🟢 Bağlı':'🔴 Bağlanıyor…'}
function send(topic,msg,retain){msg.mid=rid(10);const s=JSON.stringify(msg);clients.forEach(c=>c.connected&&c.publish(T(topic),s,{qos:1,retain:!!retain}))}

/* ---------- oyuncu tarafı ---------- */
let S=null,secret=null,entered=0,sEnd=0,lastSeen=0,showRole=false,drawnKey='';
const sendJoin=()=>me.name&&room&&!isHost()&&send('up',{t:'join',id:me.id,name:me.name});
function onState(m){if(m.closed){if(!isHost())location.href=location.pathname+'?odalar';return}if(S&&m.at<S.at)return;if(S&&m.at>S.at)lastLive=Date.now();S=m;lastSeen=Date.now();sEnd=m.left==null?Infinity:Date.now()+m.left*1000;render()}
function onSecret(m){if(secret&&m.at<secret.at)return;secret=m;render()}
const act=a=>{if(isHost())onUp({t:'act',id:me.id,a,seq:S&&S.seq});else send('up',{t:'act',id:me.id,a,seq:S&&S.seq})};

/* ---------- moderatör tarafı ---------- */
const save=()=>set('host',H);
const pl=id=>H.players.find(p=>p.id===id);
let pubT=0;
function publicState(){const g=H.g;return{at:++H.at,since:H.since||0,players:H.players.map(p=>({id:p.id,name:p.name,team:p.team})),host:me.id,sel:H.sel||null,goal:H.goal||0,score:H.score,tot:H.tot||{},game:g?g.type:null,
 left:g&&g.end?Math.max(0,Math.round((g.end-Date.now())/1000)):null,seq:g?g.seq:0,round:H.round,
 info:!g?null:g.type==='is'?{letter:g.letter,done:g.done,over:g.over,win:!!g.win,table:g.over?g.table:null}:g.type==='ss'||g.type==='yk'?{teller:g.teller,pts:g.pts,pas:g.pas,over:g.over,last:g.last}:{over:g.over,dead:g.dead,result:g.result,scored:g.scored}}}
function secretFor(id){const g=H.g;if(!g||g.type==='is')return{};
 if(g.type==='ss'||g.type==='yk')return id===g.teller&&!g.over?{word:g.word,ban:g.ban,cat:g.cat}:{};
 if(g.type==='cs'){if(!g.ids.includes(id))return{};const spy=g.spies.includes(id);return{spy,loc:spy?null:g.loc}}
 return{role:g.roles[id]||null}}
const LOBI='aileoyun26/lobi-kzm9/';
function publish(){if(!isHost())return;const st=publicState();save();send('state',st,true);
 const ad=JSON.stringify({room,name:(pl(me.id)||me).name,n:H.players.length,game:H.g?H.g.type:H.sel||null});clients.forEach(c=>c.connected&&c.publish(LOBI+room,ad,{qos:0,retain:false}));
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
 H.round++;H.g={type,teller:t.id,pts:0,pas:H.pas,end:tOf(type)?Date.now()+tOf(type)*1000:0,seq:H.round*1000,over:false,last:''};nextCard();publish()}
function endTurn(){const g=H.g;if(!g||g.over)return;g.over=true;g.end=0;const p=pl(g.teller);H.score[p?p.team:0]+=g.pts;add([g.teller],g.pts);publish()}
function startSpy(){const ids=H.players.map(p=>p.id),mix=shuffle([...ids]);H.round++;H.g={type:'cs',ids,spies:mix.slice(0,ids.length>=7?H.spies:1),loc:CK[Math.random()*CK.length|0],end:tOf('cs')?Date.now()+tOf('cs')*1000:0,seq:H.round*1000,over:false};showRole=false;publish()}
function startVamp(){const ids=shuffle(H.players.filter(p=>p.id!==me.id).map(p=>p.id)),n=ids.length,v=n>=9?3:n>=6?2:1,roles={};
 const list=[...Array(v).fill('Vampir'),'Doktor','Gözcü'];ids.forEach((id,i)=>roles[id]=list[i]||'Köylü');H.round++;H.g={type:'vk',roles,dead:[],seq:H.round*1000,end:tOf('vk')?Date.now()+tOf('vk')*1000:0,over:false};publish()}
const lobby=()=>{H.g=null;H.sel=null;page=null;publish()};
const add=(ids,n)=>{H.tot=H.tot||{};ids.forEach(id=>H.tot[id]=(H.tot[id]||0)+n)};

/* ---------- İSİM ŞEHİR HAYVAN ---------- */
const CATS=['İsim','Şehir','Hayvan','Bitki','Eşya','Ülke','Meslek','Yemek','Ünlü'],LETTERS=[...'ABCÇDEFGHIİKLMNOPRSŞTUÜVYZ'];
const norm=x=>String(x||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('tr');
let draft={seq:0,a:[],done:false},typeT;
function startIS(){let L=H.letter,used=get('letters')||[];
 /* çıkan harf, bütün alfabe dönene kadar tekrar gelmez (oda değişse de) */
 if(L==='Rastgele'){let pool=LETTERS.filter(x=>!used.includes(x));if(!pool.length){used=used.slice(-8);pool=LETTERS.filter(x=>!used.includes(x))}L=pool[Math.random()*pool.length|0]}
 set('letters',used.filter(x=>x!==L).concat(L));H.letter='Rastgele';/* elle seçilen harf tek tur geçerli */
 H.round++;H.g={type:'is',letter:L,ans:{},done:[],void:[],end:tOf('is')?Date.now()+tOf('is')*1000:0,seq:H.round*1000,over:false,table:null};publish()}
function score(){const g=H.g,first=norm(g.letter),ids=H.players.map(p=>p.id).filter(id=>g.ans[id]);H.tot=H.tot||{};
 const ok=(id,k)=>{const v=norm(g.ans[id][k]);return v.startsWith(first)&&v.length>1&&!g.void.includes(id+':'+k)?v:''};
 g.table=H.players.map(p=>{const a=g.ans[p.id]||[];let sum=0;const c=CATS.map((_,k)=>{const v=g.ans[p.id]?ok(p.id,k):'';const pt=!v?0:ids.every(o=>o===p.id||!ok(o,k))?20:ids.some(o=>o!==p.id&&ok(o,k)===v)?5:10;sum+=pt;return[a[k]||'',pt]});return{id:p.id,c,sum}})}
function endIS(){const g=H.g;if(!g||g.type!=='is'||g.over)return;g.over=true;g.end=0;score();g.table.forEach(t=>H.tot[t.id]=(H.tot[t.id]||0)+t.sum);publish()}
function toggle(id,k){const g=H.g,key=id+':'+k,old=g.table;g.void=g.void.includes(key)?g.void.filter(x=>x!==key):[...g.void,key];score();g.table.forEach(t=>H.tot[t.id]+=t.sum-((old.find(o=>o.id===t.id)||{}).sum||0));publish()}
function onAns(m){const g=H.g;if(!g||g.type!=='is'||g.over||m.seq!==g.seq||!Array.isArray(m.a)||!pl(m.id))return;
 g.ans[m.id]=CATS.map((_,k)=>String(m.a[k]||'').slice(0,24));const was=g.done.includes(m.id);if(m.done&&!was)g.done.push(m.id);save();
 if(g.done.length>=H.players.length)endIS();else if(m.done&&!was)publish()}
function sendAns(){if(!S||S.game!=='is'||!S.info||S.info.over||draft.seq!==S.seq)return;const m={t:'ans',id:me.id,seq:draft.seq,a:CATS.map((_,k)=>draft.a[k]||''),done:draft.done};isHost()?onAns(m):send('up',m)}
function isView(host,g,i){
 if(i.over){
  const hit=!!S.goal&&!i.win&&Math.max(0,...Object.values(S.tot||{}))>=S.goal,declare=()=>B('🎉 Kazananı açıkla',()=>{H.g.win=true;answers=false;peek=false;publish();redraw()},'big ok'),
   warn=()=>hit?h('p',{},host?'🎯 Hedef puana ulaşıldı. Cevapları kontrol et, sonra kazananı açıkla.':'🎯 Hedef puana ulaşıldı, moderatör cevapları kontrol ediyor.'):null;
  if(!answers){show(h('h2',{},`Harf ${i.letter} • 🏆 Puan Tablosu`),table(),warn(),R(B('📝 Cevaplara bak',()=>{answers=true;catI=0;redraw()},'big'),host?(hit?declare():B('Yeni harf →',startIS,'ok')):null,host&&!hit?B('Ana sayfa',lobby):null));return}
  const n=Math.min(catI,CATS.length-1),last=n===CATS.length-1,turn=d=>{catI=n+d;redraw();scrollTo(0,0)};
  show(h('p',{},`Harf ${i.letter} • Cevaplar`),h('h1',{},`${CATS[n]} (${n+1}/${CATS.length})`),
   h('div',{class:'onecat'},(i.table||[]).map(t=>{const c=t.c[n],cut=host&&H.g.void.includes(t.id+':'+n);
    return h('div',{class:'row1 p'+c[1],on:()=>host&&c[0]&&toggle(t.id,n)},h('span',{},nameOf(t.id)),h('b',{class:cut?'cut':''},c[0]||'—'),h('span',{},c[1]+(host&&c[0]?(cut?' ↩':' ✕'):'')))})),
   host?h('p',{},'Yanlış cevaba dokun: puanı silinir.'):null,
   last?warn():null,
   R(B(n?'◀ Geri':'← Geri',()=>{if(n)turn(-1);else{answers=false;redraw()}},'big'),last&&host&&hit?declare():null,last?B('🏆 Puan Tablosu',()=>{answers=false;redraw()},'big go'):B('İleri: '+CATS[n+1]+' ▶',()=>turn(1),'big ok')));return}
 answers=false;
 if(draft.seq!==S.seq)draft={seq:S.seq,a:[],done:false};
 const count=`Bitiren: ${i.done.length}/${S.players.length}`,old=document.getElementById('isform');
 if(old&&old.dataset.seq===String(S.seq)&&old.dataset.done===String(draft.done)){document.getElementById('cnt').textContent=count;return}
 const inputs=CATS.map((cat,k)=>{const e=h('input',{placeholder:`${cat} (${i.letter})`,maxlength:'24',autocomplete:'off','aria-label':cat});e.value=draft.a[k]||'';e.disabled=draft.done;
  e.oninput=()=>{draft.a[k]=e.value;clearTimeout(typeT);typeT=setTimeout(sendAns,500)};return e});
 show(h('h2',{},NAMES.is),h('div',{class:'word'},'Harf: '+i.letter),h('h2',{id:'clock'},clockText()),
  h('div',{class:'grid',id:'isform','data-seq':S.seq,'data-done':draft.done},inputs),h('p',{id:'cnt'},count),
  draft.done?[h('h2',{},'🏆 Puan Tablosu'),table()]:null,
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
 const go=()=>{const v=i.value.trim();if(!v){i.focus();return}me.name=v;set('me',me);room?start():roomsScreen()};
 i.onkeydown=e=>{if(e.key==='Enter')go()};
 const player=room&&!isHost();
 show(h('h1',{},'🎉 Aile Oyun Gecesi'),player?h('div',{class:'role oyuncu'},'👤 OYUNCUSUN'):null,
  h('p',{},player?'Davet edildin. Adını yaz ve katıl.':'Adını yaz, sonra bir odaya katıl ya da oda kur.'),
  i,B(player?'👤 Oyuncu olarak katıl':'Odaları gör →',go,'big '+(player?'ok':'go')),me.name&&!room?B('← Geri',roomsScreen,'big'):null)}
let lob=[],rooms={},lobT,browsing=false;
const own=()=>{const o=get('host');return o&&o.room?o:null};
function leaveLobby(){clearInterval(lobT);lob.forEach(c=>{try{c.end(true)}catch(e){}});lob=[];browsing=false}
function enter(x){leaveLobby();if(x===room){menu=false;redraw();return}if(room){location.hash='o-'+x;return}room=x;location.hash='o-'+x;H=get('host');start()}
function createRoom(){leaveLobby();if(!room){start();return}location.href=location.pathname+'?yeni'}
function closeRoom(){const o=own();if(!o)return;const msg=JSON.stringify({closed:true,at:Date.now(),host:me.id,mid:rid(10)});
 lob.forEach(c=>c.publish('aileoyun26/'+o.room+'/state',msg,{qos:1,retain:true}));
 delete rooms[o.room];try{localStorage.removeItem('ao_host')}catch(e){}
 if(o.room===room){H=null;setTimeout(()=>location.href=location.pathname+'?odalar',700)}}
function roomsScreen(){
 if(!window.mqtt){show(h('h2',{},'Bağlantı yüklenmedi, sayfayı yenile'));return}
 leaveLobby();browsing=true;rooms={};document.body.classList.remove('compact');
 for(const x of['home','bar','edge'])document.getElementById(x).hidden=true;
 lob=BROKERS.map(u=>{const c=mqtt.connect(u,{reconnectPeriod:1500,connectTimeout:6000});c.on('connect',()=>c.subscribe(LOBI+'+'));c.on('error',()=>{});
  c.on('message',(t,buf,pk)=>{if(pk&&pk.retain)return;try{const m=JSON.parse(buf);if(/^[a-z0-9]{6}$/.test(m.room))rooms[m.room]={...m,t:Date.now()}}catch(e){}});return c});
 let last='',ask=false;
 const card=(x,mine)=>{const g=NAMES[x.game],[icon,...words]=(g||'⏳ Oyun seçiliyor').split(' ');
  return h('div',{class:'card'+(mine?' own':'')},mine?B(ask?'Sil?':'✕',()=>{if(!ask){ask=true;draw_();return}ask=false;closeRoom();draw_()},'close'):null,
   h('div',{class:'ico'},icon),h('b',{},words.join(' ')),h('span',{},'👑 '+String(x.name).slice(0,14)),h('small',{},mine?'Senin odan':(+x.n||1)+' kişi'),B('🚪 GİR',()=>enter(x.room),'ok'))};
 function draw_(){const o=own(),list=Object.values(rooms).filter(x=>Date.now()-x.t<12000&&!(o&&x.room===o.room)),
   mine=o?{room:o.room,name:me.name,n:o.players.length,game:o.g?o.g.type:o.sel}:null,sig=JSON.stringify([ask,mine,list.map(x=>[x.room,x.name,x.n,x.game])]);
  if(sig===last)return;last=sig;
  show(h('h2',{},'🎮 Oyun Odaları'),h('div',{class:'grid'},mine?card(mine,true):h('div',{class:'card new',on:createRoom},h('div',{class:'ico'},'➕'),h('b',{},'Oda kur')),list.map(x=>card(x,false))),
   list.length?null:h('p',{},'Başkasının odası, sayfası açıkken burada görünür.'),
   R(B('← Geri',()=>{leaveLobby();if(room){menu=false;redraw()}else nameScreen()},'sm'),B('✏️ '+me.name,()=>{leaveLobby();room?(menu=true,redraw()):nameScreen()},'sm')))}
 draw_();lobT=setInterval(draw_,1000)}
function start(){if(!room){room=rid(6);H={room,at:Date.now(),players:[{id:me.id,name:me.name,team:0}],score:[0,0],used:{},round:0,g:null,sure:60,pas:3,letter:'Rastgele',tot:{},cat:'Hepsi',teller:me.id,spies:1,min:5};save();location.hash='o-'+room}
 if(isHost()){pl(me.id).name=me.name;save()}
 connect();render();if(isHost())publish()}

let lastSig='';
let newAsk=false,inside=false,peek=false,sure=false,menu=false,newName=null,roundKey='',connAt=0,lastLive=0;
const gone=()=>connAt>0&&Date.now()-Math.max(connAt,lastLive)>10000;
function stepDown(){try{localStorage.removeItem('ao_host')}catch(e){}location.reload()}
function takeOver(){const o=S||{};set('host',{room,at:Date.now(),since:Date.now(),players:(o.players||[]).filter(p=>p.id!==me.id).concat({id:me.id,name:me.name,team:0}),score:o.score||[0,0],tot:o.tot||{},used:{},round:Date.now()%100000,g:null,sure:60,pas:3,letter:'Rastgele',cat:'Hepsi',teller:me.id,spies:1,min:5,goal:o.goal||0});location.reload()}
const takeBtn=()=>null;
function menuView(host){const close=()=>{newAsk=false;menu=false;newName=null;redraw()};
 const i=h('input',{maxlength:'14',placeholder:'Adın'});i.value=newName??me.name;i.oninput=()=>newName=i.value;
 show(h('h2',{},'🏠 Menü • '+(host?'👑 Moderatörsün':'👤 Oyuncusun')),h('p',{},'İsmin yanlışsa düzelt:'),i,
  R(B('İsmi kaydet',()=>{const v=i.value.trim().slice(0,14);if(!v)return;me.name=v;set('me',me);if(host){pl(me.id).name=v;publish()}else sendJoin();close()},'big ok'),
  host&&S.game?B('Oyunu bitir, ana sayfaya dön',()=>{menu=false;board=false;lobby()},'big no'):null,
  B('🏆 Puan Tablosu',()=>{menu=false;board=true;redraw()},'big'),
  B('🎮 Oyun odaları',()=>{menu=false;roomsScreen()},'big'),
  host?B('← Geri',()=>{page=null;board=false;close()},'big go'):B('← Geri dön',()=>{board=false;close()},'big go')))}
function render(){
 if(browsing)return;
 document.getElementById('home').hidden=!S;
 const sig=JSON.stringify([newAsk,inside,peek,sure,gone(),menu,S&&{...S,at:0,left:0},secret&&{...secret,at:0},showRole,entered,page,board,catI,answers,isHost()&&[H.sure,H.pas,H.cat,H.teller,H.spies,H.times,H.letter,H.cat,H.pas]]);
 if(sig===lastSig)return;lastSig=sig;
 document.body.classList.remove('compact');
 if(!S){show(h('h2',{},'Odaya bağlanılıyor…'),h('p',{},'Moderatörün sayfası açık olmalı.'),R(B('Yeniden dene',()=>location.reload(),'big go')),takeBtn(),backBtn());return}
 const host=isHost(),g=S.game,i=S.info;
 const nk=g?g+S.round:'';if(nk&&nk!==roundKey){menu=false;board=false}roundKey=nk;
 if(menu)return menuView(host);
 if(board)return boardView(host);
 if(!host&&!S.players.some(p=>p.id===me.id)){show(h('h2',{},'Moderatöre katılıyorsun…'),h('p',{},'5 saniyeden uzun sürerse: moderatör oyun sayfasını ekranda açık tutmalı.'),R(B('🔄 Tekrar dene',()=>{reconnect();sendJoin()},'big go'),B('✏️ İsmimi değiştir',()=>{menu=true;redraw()},'big')),takeBtn(),backBtn());return}
 const key=g?g+S.round:'';
 if(key!==drawnKey){drawnKey=key;showRole=false;try{navigator.vibrate&&navigator.vibrate(200)}catch(e){}}
 const sel=g||S.sel;
 if(!host&&!inside){if(sel){show(h('h2',{},g?'Oyun başladı!':'Moderatör oyun kurdu'),h('div',{class:'word'},NAMES[sel]),B('GİR →',()=>{inside=true;redraw()},'big go'),backBtn());return}inside=true}
 if(S.goal&&(!g||(i.over&&g!=='cs'&&(g!=='is'||i.win))||(i.scored&&(g==='cs'||g==='vk')))&&!page){const top=Math.max(0,...Object.values(S.tot||{}));
  if(top>=S.goal){if(!peek)return winView(host,top)}else peek=false}
 if(!g){entered=0;return host?hostLobby():show(h('h2',{},'Bekleme odası'),h('p',{},S.sel?'Moderatör '+NAMES[S.sel]+' oyununu hazırlıyor…':'Moderatör oyunu seçiyor…'),h('h2',{},'🏆 Puan Tablosu'),table(),backBtn())}
 ({ss:turnView,yk:turnView,is:isView,cs:spyView,vk:vampView})[g](host,g,i)}
const roster=(tap)=>R(S.players.map(p=>B(`${p.id===S.host?'👑 ':''}${p.name} (${'AB'[p.team]})`,tap?()=>tap(p.id):null)));

/* görünüm durumu (her telefon kendi) */
let page=null,board=false,catI=0,answers=false;
const redraw=()=>{lastSig='';render()};
const backBtn=()=>R(B('← Geri: Oyun odaları',roomsScreen,'sm'));
const TIMES={ss:[60,90,120,180,0],yk:[60,90,120,180,0],is:[60,90,120,180,0],cs:[180,300,480,0],vk:[120,180,300,0]};
const tOf=g=>{H.times=H.times||{ss:60,yk:60,is:60,cs:300,vk:0};return H.times[g]};
const tText=v=>!v?'Sınırsız':v%60?v+' sn':v/60+' dk';
function table(){const tot=id=>(S.tot||{})[id]||0;return h('div',{class:'tbl'},[...S.players].sort((a,b)=>tot(b.id)-tot(a.id)).map((p,n)=>h('div',{class:'line'+(p.id===me.id?' mine':'')},h('span',{},(['🥇','🥈','🥉'][n]||n+1+'.')+' '+p.name),h('b',{},tot(p.id)+' puan'))))}
const boardBtn=()=>B('🏆 Puan Tablosu',()=>{board=true;redraw()});
function boardView(host){show(h('h2',{},'🏆 Puan Tablosu'+(S.goal?' • Hedef '+S.goal:'')),host?h('div',{class:'tbl'},[...S.players].sort((a,b)=>(S.tot[b.id]||0)-(S.tot[a.id]||0)).map(p=>h('div',{class:'line'},h('span',{},p.name),h('b',{style:'margin-left:auto'},(S.tot[p.id]||0)+' puan'),B('−5',()=>{add([p.id],-5);publish()},'x'),B('+5',()=>{add([p.id],5);publish()},'x')))):table(),h('p',{},`Takımlar — A: ${S.score[0]} | B: ${S.score[1]}`),R(B('← Geri',()=>{board=false;sure=false;redraw()},'big go'),host?B(sure?'⚠️ Eminsen tekrar bas: HEPSİ SİLİNECEK':'🗑 Tüm skorları sıfırla',()=>{if(!sure){sure=true;redraw();return}sure=false;H.score=[0,0];H.tot={};publish();redraw()},'big no'):null))}
function hostLobby(){if(page)return setupView(page);
 const n=H.players.length,go=g=>()=>{page=g;H.sel=g;publish();redraw()};
 show(h('h1',{},'🎉 Aile Oyun Gecesi'),share(),h('p',{},`${n} kişi: ${H.players.map(p=>p.name).join(', ')}`),
 h('div',{class:'grid'},B(NAMES.is,go('is'),'ok wide'),B(NAMES.ss,go('ss'),'go'),B(NAMES.yk,go('yk'),'no'),B(NAMES.cs,go('cs')),B(NAMES.vk,go('vk'))),
 h('p',{},'🎯 Bitiş puanı: '+(H.goal?H.goal:'Yok')),R(B('−1000',()=>{H.goal=Math.max(0,(H.goal||0)-1000);publish();redraw()},'sm'),B('+1000',()=>{H.goal=(H.goal||0)+1000;publish();redraw()},'sm')),
 R(boardBtn()),backBtn())}
function winView(host,top){const w=S.players.filter(p=>(S.tot||{})[p.id]===top).map(p=>p.name).join(' ve ');
 show(h('h1',{},'🎉 OYUN BİTTİ'),h('div',{class:'word'},'🏆 '+w),table(),host?R(B('🔁 Yeni oyun (skorları sıfırla)',()=>{H.score=[0,0];H.tot={};lobby()},'big ok'),B('Puanları düzelt',()=>{peek=true;board=true;redraw()}),B('Son tura bak',()=>{peek=true;redraw()})):null,backBtn())}
function drop(opts,cur,f){const e=h('select',{},opts.map(([v,t])=>h('option',{value:v},t)));e.value=cur;e.onchange=()=>{f(e.value);save();redraw()};return e}
function setupView(g){tOf(g);const n=H.players.length,need={cs:3,vk:5}[g]||1,turn=g==='ss'||g==='yk';
 const pick=(label,vals,cur,f,fmt=v=>v)=>[h('p',{},label),R(vals.map(v=>B(fmt(v),()=>{f(v);save();redraw()},v===cur?'on sm':'sm')))];
 show(h('h2',{},NAMES[g]),
  pick('Süre',TIMES[g],H.times[g],v=>H.times[g]=v,tText),
  h('h2',{},'⏱ '+(H.times[g]?Math.floor(H.times[g]/60)+' dk '+H.times[g]%60+' sn':'Sınırsız')),
  R([[-60,'−1 dk'],[-10,'−10 sn'],[10,'+10 sn'],[60,'+1 dk']].map(([d,t])=>B(t,()=>{H.times[g]=Math.min(3600,Math.max(10,H.times[g]+d));save();redraw()},'sm'))),
  g==='is'?[h('p',{},'Harf'),h('div',{class:'letters'},['Rastgele',...LETTERS].map(l=>B(l==='Rastgele'?'🎲':l,()=>{H.letter=l;save();redraw()},H.letter===l?'on':'')))]:null,
  turn?[h('p',{},'Kim anlatacak?'),drop(H.players.map(p=>[p.id,p.name+' ('+'AB'[p.team]+' takımı)']),H.teller,v=>H.teller=v)]:null,
  turn?R(B('Anlatanın takımını değiştir',()=>{const p=pl(H.teller)||H.players[0];p.team=1-p.team;publish();redraw()},'sm')):null,
  turn?pick('Pas hakkı',[3,5,99],H.pas,v=>H.pas=v,v=>v===99?'Sınırsız':v):null,
  g==='ss'?[h('p',{},'Kategori'),drop(['Hepsi',...Object.keys(SSL)].map(c=>[c,c]),H.cat,v=>H.cat=v)]:null,
  g==='cs'?pick('Casus sayısı (2 için 7+ kişi)',[1,2],H.spies,v=>H.spies=v):null,
  n<need?h('p',{},`En az ${need} kişi gerekli (şu an ${n})`):null,
  R(B('▶ BAŞLAT',()=>{if(n<need)return;page=null;({ss:()=>startTurn('ss'),yk:()=>startTurn('yk'),is:startIS,cs:startSpy,vk:startVamp})[g]()},'big ok'),B('← Geri',()=>{page=null;H.sel=null;publish();redraw()})))}

function turnView(host,g,i){const mine=i.teller===me.id,p=S.players.find(x=>x.id===i.teller),team='AB'[p?p.team:0];
 const clock=h('h2',{id:'clock'},clockText());
 if(i.over){show(h('h1',{},'✅ Tur bitti!'),h('div',{class:'word'},`Takım ${team}: ${i.pts}`),table(),host?R(B('Sıradaki anlatıcıyı seç →',()=>{const k=H.players.findIndex(x=>x.id===H.g.teller);H.teller=H.players[(k+1)%H.players.length].id;const g2=H.g.type;lobby();page=g2;redraw()},'big go'),B('Ana sayfa',lobby)):h('p',{},'Moderatör sıradaki turu açacak.'));return}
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
 i.scored?table():null,
 host&&i.over&&!i.scored?R(B('Casus yakalandı (diğerlerine +10)',()=>{H.g.scored=true;add(H.g.ids.filter(x=>!H.g.spies.includes(x)),10);publish()},'ok'),B('Casus kazandı (casusa +20)',()=>{H.g.scored=true;add(H.g.spies,20);publish()},'no')):null,
 host?R(i.over?null:B('🔓 Casusu açıkla',()=>{H.g.over=true;H.g.end=0;H.g.result={who:H.g.spies.map(id=>(pl(id)||{}).name).join(' ve '),loc:H.g.loc};publish()},'big no'),B('Yeni tur',startSpy,'big ok'),B('Ana sayfa',lobby)):null)}

function vampView(host,g,i){const dead=i.dead||[],others=S.players.filter(p=>p.id!==S.host),
 v=host?Object.keys(H.g.roles).filter(id=>H.g.roles[id]==='Vampir'&&!dead.includes(id)).length:0,alive=host?Object.keys(H.g.roles).length-dead.length:0;
 if(host){const award=()=>{const vw=!!v;H.g.scored=true;add(Object.keys(H.g.roles).filter(id=>(H.g.roles[id]==='Vampir')===vw),10);publish()};show(h('h2',{id:'clock'},sEnd===Infinity?'':clockText()),h('h2',{},!v?'🎉 Köylüler kazandı!':v>=alive-v?'🧛 Vampirler kazandı!':`Vampir ${v} • Diğer ${alive-v}`),h('p',{},'Sen anlatıcısın. Ölene dokun (yanlışsa tekrar dokun).'),
  R(others.filter(p=>H.g.roles[p.id]).map(p=>B(`${p.name} ${RI[H.g.roles[p.id]][0]}${dead.includes(p.id)?' ☠':''}`,()=>{H.g.dead=dead.includes(p.id)?dead.filter(x=>x!==p.id):[...dead,p.id];publish()},dead.includes(p.id)?'no':''))),
  h('p',{},'🌙 "Herkes gözünü kapatsın. Vampirler uyansın, birini seçsin. Doktor uyansın. Gözcü uyansın."'),h('p',{},'☀️ Ölümü açıkla, tartışın, oylayın.'),R((!v||v>=alive-v)&&!i.scored?B('🏆 Kazananlara +10 puan',award,'big go'):null,B('Yeni oyun',startVamp,'ok'),boardBtn(),B('Ana sayfa',lobby)));return}
 const r=secret&&secret.role;
 show(h('h2',{},NAMES.vk),dead.includes(me.id)?h('div',{class:'word'},'☠ Öldün, sessizce izle'):!r?h('p',{},'Bu turda izleyicisin.'):
  showRole?[h('div',{class:'word'},RI[r][0]+' '+r),h('p',{},RI[r][1]),R(B('Gizle',()=>{showRole=false;render()},'big'))]:R(B('👁 Rolümü göster',()=>{showRole=true;render()},'big go')),
  h('p',{},'Ölenler: '+(dead.map(nameOf).join(', ')||'yok')),sEnd===Infinity?null:h('h2',{id:'clock'},clockText()),i.scored?table():null)}

/* saat, süre bitimi, kalp atışı */
setInterval(()=>{const c=document.getElementById('clock');if(c)c.textContent=clockText();
 if(isHost()&&H.g&&!H.g.over&&H.g.end&&Date.now()>=H.g.end){if(H.g.type==='ss'||H.g.type==='yk')endTurn();else if(H.g.type==='is'&&Date.now()>=H.g.end+2000)endIS()}
 if(S&&S.game==='is'&&sEnd!==Infinity&&Date.now()>=sEnd&&draft.seq===S.seq&&!draft.done&&!S.info.over){draft.done=true;sendAns();lastSig='';render()}},250);
setInterval(()=>{if(!clients.length)return;sendAns();if(isHost())publish();else if(!S||!S.players.some(p=>p.id===me.id)||Date.now()-lastSeen>9000)sendJoin();
 if(!isHost()&&S&&Date.now()-lastSeen>9000)NET.textContent='🟠 Moderatör bekleniyor'; else dot()},3000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&clients.length){reconnect();awake()}});
addEventListener('hashchange',()=>{const r=(location.hash.match(/^#o-([a-z0-9]{6})$/)||[])[1];if(r&&r!==room)location.reload()});

me.name&&(room||location.search==='?yeni')?start():me.name?roomsScreen():nameScreen();

/* üstte sabit süre, son 10 saniye kırmızı kenar, son 5 saniye büyük sayaç */
const VER=22,$id=x=>document.getElementById(x);
let lastSec=-1,ac;
addEventListener('pointerdown',()=>{try{ac=ac||new(window.AudioContext||window.webkitAudioContext)();ac.resume()}catch(e){}});
function beep(f,d){try{const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=f;g.gain.value=.2;o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+d)}catch(e){}try{navigator.vibrate&&navigator.vibrate(d*1000)}catch(e){}}
setInterval(()=>{const on=!browsing&&!!(S&&S.game&&S.info&&!S.info.over&&sEnd!==Infinity),l=on?Math.max(0,Math.ceil((sEnd-Date.now())/1000)):0,bar=$id('bar'),edge=$id('edge'),vv=window.visualViewport;
 bar.hidden=!on;edge.hidden=!(on&&l<=10&&l>0);$id('count').textContent=on&&l<=5&&l>0?l:'';
 bar.textContent='⏱ '+Math.floor(l/60)+':'+String(l%60).padStart(2,'0');bar.className=l<=10?'red':'';
 if(vv){bar.style.top=edge.style.top=vv.offsetTop+'px';edge.style.height=vv.height+'px';$id('count').style.top=(vv.offsetTop+44)+'px'}
 if(on&&l!==lastSec&&l<=10&&l>0)beep(l<=5?900:600,.12);lastSec=l},200);
document.getElementById('home').onclick=()=>{menu=!menu;newName=null;redraw()};
/* yeni sürüm kontrolü */
async function checkVer(){try{const j=await(await fetch('version.json?t='+Date.now(),{cache:'no-store'})).json();const busy=S&&S.game&&S.info&&!S.info.over&&S.players.some(p=>p.id===me.id),u=$id('upd');
 u.hidden=!(j.v>VER)||!!busy;u.onclick=()=>{u.textContent='⏳ Güncelleniyor…';location.replace(location.pathname+'?v='+j.v+'&t='+Date.now()+location.hash)}}catch(e){}}
setInterval(checkVer,15000);checkVer();
