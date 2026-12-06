import React, { useState, useEffect, useRef } from "react";
import { auth, db, storage, CONFIG_OK } from "./firebase.js";
import { signInAnonymously, onAuthStateChanged } from "firebase/auth";
import {
  doc, collection, onSnapshot, setDoc, deleteDoc, getDocs,
  query, where, orderBy, limit,
} from "firebase/firestore";
import { ref as sref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";

/* ====== descarga APK (la publica el workflow de GitHub) ====== */
const APK_URL = "https://github.com/street20252025-dotcom/familia-segura/releases/latest/download/familia-segura.apk";

/* ====== helpers ====== */
const R = 6371000, rad = (x) => (x * Math.PI) / 180;
const dist = (a, b) => { const dla = rad(b.lat - a.lat), dlo = rad(b.lng - a.lng); const x = Math.sin(dla/2)**2 + Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dlo/2)**2; return 2*R*Math.asin(Math.sqrt(x)); };
const fmtDist = (m) => (m < 1000 ? Math.round(m/10)*10 + " m" : (m/1000).toFixed(1).replace(".", ",") + " km");
const ago = (t) => { if (!t) return "nunca"; const s = (Date.now()-t)/1000; if (s<60) return "ahora"; if (s<3600) return Math.round(s/60)+" min"; return Math.round(s/3600)+" h"; };
const hhmm = (t) => new Date(t).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
const mapSrc = (lat, lng, z=0.006) => `https://www.openstreetmap.org/export/embed.html?bbox=${lng-z},${lat-z},${lng+z},${lat+z}&marker=${lat},${lng}`;
const uid = (p="m") => p + Math.random().toString(36).slice(2, 9);
const esc = (s) => String(s==null?"":s);

/* ====== firestore ops ====== */
const dref = (p) => doc(db, p);
const cref = (p) => collection(db, p);
const setP = async (p, d) => { try { await setDoc(dref(p), d, { merge: true }); } catch (e) { console.warn("set", p, e); } };
const delP = async (p) => { try { await deleteDoc(dref(p)); } catch (e) {} };
const upload = async (path, blob) => { const r = sref(storage, path); await uploadBytes(r, blob); return await getDownloadURL(r); };

const THEMES = { Azul:"#5B8DEF", Verde:"#2FD07C", Violeta:"#A78BFA", Ámbar:"#FBB03B", Coral:"#FF6B6B" };
const DEFT = {
  sos_title: "Pide ayuda a tu familia",
  sos_lead: "Mantén pulsado el botón. Tu familia recibirá tu ubicación y empezará a escucharte en directo. Lo activas y lo paras tú.",
  panel_calm: "Todo tranquilo",
  mapa_kick: "EN TIEMPO REAL",
};

/* ====== UI atoms ====== */
function Pulse({ c }) { return (
  <span style={{ position:"relative", width:8, height:8, display:"inline-block", flex:"none" }}>
    <span style={{ position:"absolute", inset:0, borderRadius:"50%", background:c, animation:"pulseDot 1.6s infinite" }} />
    <span style={{ position:"absolute", inset:0, borderRadius:"50%", background:c }} />
  </span>); }
function Head({ kick, title, sub, ember }) { return (
  <div style={{ padding:"2px 2px 16px", animation:"screenIn .4s" }}>
    <div className="kick" style={ember?{color:"var(--ember2)"}:null}>{kick}</div>
    <h1 className="t" style={ember?{color:"#ffb4b4"}:null} dangerouslySetInnerHTML={{ __html: title }} />
    {sub && <p className="sub">{sub}</p>}
  </div>); }
function Toggle({ on, set }) { return (
  <button onClick={()=>set(!on)} style={{ width:50, height:30, borderRadius:30, padding:3, display:"flex",
    justifyContent:on?"flex-end":"flex-start", background:on?"var(--green)":"#39454f", transition:"background .3s" }}>
    <span style={{ width:24, height:24, borderRadius:"50%", background:"#fff", boxShadow:"0 2px 5px rgba(0,0,0,.4)", transition:"all .25s var(--ease)" }} />
  </button>); }
const inp = { width:"100%", background:"var(--surf2)", border:"1px solid var(--line)", color:"var(--ink)", borderRadius:11, padding:"11px 13px", fontSize:14.5, fontFamily:"inherit" };
const lbl = { fontSize:12, color:"var(--dim)", margin:"0 0 6px", fontWeight:500 };

/* ====== APP ====== */
export default function App() {
  const [authed, setAuthed] = useState(false);
  const [myUid, setMyUid] = useState(null);
  const [tab, setTab] = useState("mapa");
  const [members, setMembers] = useState({});
  const [locations, setLocations] = useState({});
  const [sosList, setSosList] = useState({});
  const [config, setConfig] = useState({ appName:"Familia Segura", tag:"Cerca, aunque estéis lejos", accent:"#5B8DEF", logoUrl:null, texts:{} });
  const [sections, setSections] = useState([]);
  const [places, setPlaces] = useState({});
  const [events, setEvents] = useState([]);
  const [meId, setMeId] = useState(localStorage.getItem("fs_id") || null);
  const [focus, setFocus] = useState(null);
  const [showAdmin, setShowAdmin] = useState(false);

  const me = meId ? members[meId] : null;
  const t = (k) => (config.texts && config.texts[k]) || DEFT[k] || "";

  /* auth */
  useEffect(() => {
    if (!CONFIG_OK) return;
    const un = onAuthStateChanged(auth, (u) => { if (u) { setAuthed(true); setMyUid(u.uid); } });
    signInAnonymously(auth).catch((e) => console.warn("auth", e));
    return un;
  }, []);

  /* subscriptions */
  useEffect(() => {
    if (!authed) return;
    const subs = [];
    subs.push(onSnapshot(dref("config/app"), s => { if (s.exists()) setConfig(c => ({ ...c, ...s.data(), texts: s.data().texts || {} })); }));
    subs.push(onSnapshot(cref("members"), s => { const m={}; s.forEach(d=>m[d.id]=d.data()); setMembers(m); }));
    subs.push(onSnapshot(cref("locations"), s => { const m={}; s.forEach(d=>m[d.id]=d.data()); setLocations(m); }));
    subs.push(onSnapshot(query(cref("sections"), orderBy("order")), s => { const a=[]; s.forEach(d=>a.push({id:d.id,...d.data()})); setSections(a); }));
    subs.push(onSnapshot(cref("places"), s => { const m={}; s.forEach(d=>m[d.id]={id:d.id,...d.data()}); setPlaces(m); }));
    subs.push(onSnapshot(query(cref("events"), orderBy("at","desc"), limit(30)), s => { const a=[]; s.forEach(d=>a.push({id:d.id,...d.data()})); setEvents(a); }));
    subs.push(onSnapshot(query(cref("sos"), where("active","==",true)), s => { const m={}; s.forEach(d=>m[d.id]={id:d.id,...d.data()}); setSosList(m); }));
    return () => subs.forEach(u => u && u());
  }, [authed]);

  /* apply accent */
  useEffect(() => { if (config.accent) document.documentElement.style.setProperty("--primary", config.accent); }, [config.accent]);

  const sosActive = Object.keys(sosList).length > 0;
  const logEvent = (kind, text) => me && setP("events/"+uid("e"), { kind, text, who: me.name, at: Date.now() });

  if (!CONFIG_OK) return <Setup />;
  if (!authed) return <Splash />;
  if (!me) return <Onboarding members={members} meId={meId} setMeId={(id)=>{ setMeId(id); localStorage.setItem("fs_id", id); }} />;

  const shared = Object.keys(locations).filter(id => locations[id]?.sharing);
  const common = { members, locations, sosList, config, sections, places, events, me, meId, t, setFocus, focus, logEvent, myUid, sosActive, setTab };

  const screen = () => {
    if (tab==="mapa") return <MapScreen {...common} />;
    if (tab==="sos") return <SosScreen {...common} />;
    if (tab==="panel") return <PanelScreen {...common} />;
    if (tab==="familia") return <FamilyScreen {...common} />;
    return <MoreScreen {...common} onAdmin={()=>setShowAdmin(true)} />;
  };
  const alarm = sosActive && tab==="panel";

  return (
    <React.Fragment>
      <div className="fill" style={{ background: alarm ? "radial-gradient(120% 60% at 50% -10%,#3a1114,var(--bg) 60%)" : "transparent" }} />
      <TopBar members={members} sosActive={sosActive} config={config} />
      <div key={tab} className="screen">{screen()}</div>
      {sosActive && tab!=="sos" && <LiveBar onOpen={()=>setTab("sos")} />}
      {!sosActive && <button className="tap" onClick={()=>setShowAdmin(true)}
        style={{ position:"absolute", left:14, bottom:"calc(env(safe-area-inset-bottom,0px) + 92px)", zIndex:58,
          display:"inline-flex", alignItems:"center", gap:7, padding:"9px 13px", borderRadius:30, fontSize:12.5, fontWeight:600,
          background:"var(--primary-soft)", color:"var(--primary2)", border:"1px solid rgba(91,141,239,.4)",
          backdropFilter:"blur(10px)", boxShadow:"0 8px 22px -10px rgba(0,0,0,.7)", animation:"up .5s var(--ease) .3s both" }}>⚙️ Administrar</button>}
      <Nav tab={tab} setTab={setTab} sosActive={sosActive} />
      {showAdmin && <Admin onClose={()=>setShowAdmin(false)} config={config} members={members} sections={sections} places={places} meId={meId} />}
    </React.Fragment>
  );
}

/* ====== Setup / Splash / Onboarding ====== */
function Setup() { return (
  <div style={{ display:"grid", placeItems:"center", height:"100%", textAlign:"center", padding:24 }}>
    <div className="card" style={{ padding:20, maxWidth:360 }}>
      <h2 style={{ fontWeight:700, fontSize:18 }}>Falta configurar Firebase</h2>
      <p className="sub" style={{ marginTop:8 }}>Pon tus claves en <b>src/firebase.js</b> (o variables VITE_FB_*). Lo tienes todo en el README.</p>
    </div>
  </div>); }
function Splash() { return (
  <div style={{ display:"grid", placeItems:"center", height:"100%" }}>
    <div style={{ textAlign:"center" }}>
      <div style={{ fontSize:48, animation:"breathe 2s ease-in-out infinite" }}>🛡️</div>
      <div style={{ color:"var(--dim)", marginTop:12 }}>Conectando…</div>
    </div>
  </div>); }
function Onboarding({ members, setMeId }) {
  const [name, setName] = useState(""); const [emoji, setEmoji] = useState("");
  const list = Object.entries(members);
  const create = async () => { if (!name.trim()) return; const first = list.length===0;
    const id = uid(); await setP("members/"+id, { name:name.trim(), emoji:emoji.trim()||"🙂", role:first?"admin":"member", createdAt:Date.now() });
    setMeId(id); };
  return (
    <div className="screen">
      <Head kick="BIENVENIDO" title="¿Quién eres<br/>en la familia?" sub="Este dispositivo quedará vinculado a tu perfil." />
      {list.length>0 && <div className="card" style={{ padding:"4px 16px", marginBottom:12 }}>
        {list.map(([id,m],i)=>(<div key={id} style={{ display:"flex", alignItems:"center", gap:13, padding:"13px 0", borderTop:i?"1px solid var(--line-soft)":"none" }}>
          <div style={{ width:44, height:44, borderRadius:"50%", background:"var(--surf2)", display:"grid", placeItems:"center", fontSize:21 }}>{m.emoji}</div>
          <div style={{ flex:1, fontWeight:600 }}>{m.name}</div>
          <button className="tap" onClick={()=>setMeId(id)} style={{ ...inp, width:"auto", padding:"8px 14px", background:"var(--primary)", color:"#fff", border:0, fontWeight:600 }}>Soy yo</button>
        </div>))}
      </div>}
      <div className="card" style={{ padding:16 }}>
        <div style={{ fontWeight:700, fontSize:15.5, marginBottom:4 }}>{list.length?"Añadir a alguien":"Crea el primer perfil"}</div>
        <div style={lbl}>Nombre</div><input style={{ ...inp, marginBottom:11 }} value={name} onChange={e=>setName(e.target.value)} placeholder="Ej. Lucía" />
        <div style={lbl}>Emoji</div><input style={{ ...inp, marginBottom:14 }} value={emoji} onChange={e=>setEmoji(e.target.value)} placeholder="👧" maxLength={4} />
        <button className="tap" onClick={create} style={{ width:"100%", padding:13, borderRadius:13, background:"var(--primary)", color:"#fff", fontWeight:700, fontSize:15, border:0 }}>Crear mi perfil</button>
      </div>
    </div>);
}

/* ====== Top bar ====== */
function TopBar({ members, sosActive, config }) {
  const arr = Object.entries(members).slice(0,4);
  const live = Object.values(members).length;
  return (
    <div style={{ position:"absolute", top:0, left:0, right:0, zIndex:40, display:"flex", alignItems:"center", gap:11,
      padding:"calc(env(safe-area-inset-top,0px) + 14px) 18px 12px", animation:"fadeIn .5s",
      background:"linear-gradient(180deg,rgba(10,13,19,.92),rgba(10,13,19,.3) 75%,transparent)", backdropFilter:"blur(14px)", WebkitBackdropFilter:"blur(14px)" }}>
      <div className="tap" style={{ width:40, height:40, borderRadius:13, display:"grid", placeItems:"center", fontSize:20, overflow:"hidden",
        background:"linear-gradient(145deg,#6f9bff,#4C78e0)", boxShadow:"0 8px 20px -8px rgba(91,141,239,.7)" }}>
        {config.logoUrl ? <img src={config.logoUrl} alt="" style={{ width:"100%", height:"100%", objectFit:"cover" }} /> : "🛡️"}
      </div>
      <div style={{ lineHeight:1 }}>
        <div style={{ fontWeight:700, fontSize:18 }}>{config.appName}</div>
        <div style={{ fontSize:11.5, color:"var(--dim)", marginTop:3 }}>{sosActive ? <span style={{ color:"var(--ember2)" }}>SOS en curso</span> : `${live} en la familia`}</div>
      </div>
      <div style={{ marginLeft:"auto", display:"flex" }}>
        {arr.map(([id,m],i)=>(<div key={id} style={{ width:30, height:30, borderRadius:"50%", marginLeft:-9, border:"2px solid var(--bg)", background:"var(--raise)",
          display:"grid", placeItems:"center", fontSize:14, animation:`popIn .5s var(--ease) ${0.05*i}s both` }}>{m.emoji}</div>))}
      </div>
    </div>);
}

/* ====== Map ====== */
function MapScreen({ members, locations, sosList, me, meId, setFocus, focus, t }) {
  const ids = Object.keys(members);
  let fId = focus && members[focus] ? focus : (locations[meId]?.sharing ? meId : (ids.find(id=>locations[id]?.lat) || meId));
  const fl = locations[fId], fm = members[fId];
  const myl = locations[meId];
  const live = ids.filter(id=>locations[id]?.sharing).length;
  const sharing = !!myl?.sharing;
  const toggleShare = (on) => {
    if (on) { navigator.geolocation?.getCurrentPosition(p => setP("locations/"+meId, { name:me.name, emoji:me.emoji, lat:p.coords.latitude, lng:p.coords.longitude, acc:p.coords.accuracy, t:Date.now(), sharing:true }), ()=>{}, { enableHighAccuracy:true }); }
    else setP("locations/"+meId, { sharing:false, t:Date.now() });
  };
  return (
    <div style={{ margin:"0 -18px" }}>
      <div style={{ position:"relative", height:"52vh", minHeight:330, overflow:"hidden", background:"#0a0e13" }}>
        {fl?.lat ? <iframe key={fId} className="mapf" src={mapSrc(fl.lat, fl.lng)} title="mapa" style={{ position:"absolute", inset:0, width:"100%", height:"100%", animation:"mapIn .5s var(--ease)" }} />
          : <div style={{ display:"grid", placeItems:"center", height:"100%", textAlign:"center", padding:30 }}><div><div style={{ fontSize:42 }}>🗺️</div><p className="sub" style={{ marginTop:10 }}>Nadie comparte ubicación. Activa “Compartir” abajo.</p></div></div>}
        <div style={{ position:"absolute", inset:0, pointerEvents:"none", background:"radial-gradient(60% 50% at 50% 45%,transparent,rgba(10,13,19,.35))" }} />
        <div style={{ position:"absolute", top:14, left:14, right:14, display:"flex", gap:8, zIndex:5 }}>
          <div style={{ background:"rgba(20,27,37,.82)", backdropFilter:"blur(10px)", border:"1px solid var(--line)", borderRadius:30, padding:"9px 15px", fontWeight:600, fontSize:13.5, display:"inline-flex", gap:8, alignItems:"center", boxShadow:"0 8px 22px -10px #000" }}>
            <span>{fm?.emoji}</span>{fm?.name}{fl?.sharing && <span style={{ color:"var(--green)", fontSize:12 }}>· en directo</span>}
          </div>
          <button className="tap" onClick={()=>setFocus(meId)} style={{ marginLeft:"auto", width:42, height:42, borderRadius:"50%", background:"rgba(20,27,37,.82)", backdropFilter:"blur(10px)", border:"1px solid var(--line)", fontSize:17, boxShadow:"0 8px 22px -10px #000" }}>◎</button>
        </div>
        <div style={{ position:"absolute", left:0, right:0, bottom:0, height:70, pointerEvents:"none", background:"linear-gradient(transparent,var(--bg))" }} />
      </div>
      <div style={{ position:"relative", zIndex:6, margin:"-26px 14px 0", animation:"up .5s var(--ease) .1s both" }} className="card">
        <div style={{ padding:"6px 16px 14px" }}>
          <div style={{ width:40, height:5, borderRadius:3, background:"#36424f", margin:"8px auto 10px" }} />
          <div style={{ display:"flex", alignItems:"center", gap:12, paddingBottom:12, borderBottom:"1px solid var(--line-soft)" }}>
            <div style={{ width:44, height:44, borderRadius:"50%", display:"grid", placeItems:"center", fontSize:20, background:sharing?"rgba(47,208,124,.14)":"var(--surf2)" }}>{sharing?"📡":"📍"}</div>
            <div style={{ flex:1 }}><div style={{ fontWeight:700, fontSize:16 }}>Tu familia</div><div style={{ fontSize:12.5, color:"var(--dim)" }}>{live} compartiendo ahora</div></div>
            <Toggle on={sharing} set={toggleShare} />
          </div>
          {ids.map((id,i)=>{
            const m=members[id], l=locations[id];
            const d = id===meId?"Tú":(l?.lat&&myl?.lat?fmtDist(dist(myl,l)):"—");
            const sel=id===fId, sosOn=Object.values(sosList).some(s=>s.memberId===id);
            return (<button key={id} className="tap" onClick={()=>setFocus(id)} style={{ display:"flex", alignItems:"center", gap:13, width:"100%", textAlign:"left", padding:12, margin:"0 -12px", borderRadius:14, background:sel?"var(--primary-soft)":"transparent", animation:`rowIn .5s var(--ease) ${0.12+0.05*i}s both` }}>
              <div style={{ width:46, height:46, borderRadius:"50%", display:"grid", placeItems:"center", fontSize:22, background:"var(--surf2)", border:`2px solid ${sel?"var(--primary)":"transparent"}`, transition:"all .3s" }}>{m.emoji}</div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontWeight:600, fontSize:15 }}>{m.name}{id===meId && <span style={{ fontSize:9.5, color:"var(--faint)" }}> · tú</span>}</div>
                <div style={{ fontSize:12.5, color:"var(--dim)", marginTop:2, display:"flex", alignItems:"center", gap:6 }}>
                  {sosOn ? <React.Fragment><Pulse c="var(--ember)" /><span style={{ color:"var(--ember2)" }}>SOS activo</span></React.Fragment>
                    : l?.sharing ? <React.Fragment><Pulse c="var(--green)" />{"En directo · "+ago(l.t)}</React.Fragment>
                    : <React.Fragment><span style={{ width:8, height:8, borderRadius:"50%", background:"#44525f" }} />Sin compartir</React.Fragment>}
                </div>
              </div>
              <div style={{ fontSize:12.5, fontWeight:600, color:"var(--faint)" }}>{d}</div>
            </button>);
          })}
        </div>
      </div>
    </div>);
}

/* ====== SOS ====== */
function SosScreen(props) { return props.sosActive && Object.values(props.sosList).some(s=>s.memberId===props.meId) ? <SosLive {...props} /> : <SosIdle {...props} />; }
function SosIdle({ t, me, meId, logEvent }) {
  const [p, setP2] = useState(0);
  const raf = useRef(0), t0 = useRef(0), hold = useRef(false);
  const HOLD=1200, C=112, circ=2*Math.PI*C;
  const start = async () => {
    const sid = "s"+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
    window.__sid = sid;
    await setP("sos/"+sid, { memberId:meId, name:me.name, emoji:me.emoji, startedAt:Date.now(), active:true, seq:0 });
    logEvent("sos", "ha activado un SOS");
    if (navigator.vibrate) navigator.vibrate([90,40,90,40,160]);
    startCapture(sid, meId);
  };
  const down = () => { hold.current=true; t0.current=performance.now(); if(navigator.vibrate)navigator.vibrate(12);
    const loop=(ts)=>{ if(!hold.current)return; const v=Math.min(1,(ts-t0.current)/HOLD); setP2(v); if(v>=1){hold.current=false;setP2(0);start();return;} raf.current=requestAnimationFrame(loop); }; raf.current=requestAnimationFrame(loop); };
  const up = () => { hold.current=false; cancelAnimationFrame(raf.current); setP2(0); };
  return (
    <div>
      <div style={{ padding:2 }}>
        <div className="kick" style={{ color:"var(--ember2)" }}>🆘 AYUDA INMEDIATA</div>
        <h1 className="t">{t("sos_title")}</h1>
        <p className="sub">{t("sos_lead")}</p>
      </div>
      <div style={{ display:"grid", placeItems:"center", marginTop:30, position:"relative" }}>
        {[0,1,2].map(i=>(<div key={i} style={{ position:"absolute", width:248, height:248, borderRadius:"50%", border:"2px solid var(--ember)", animation:`ripple 2.8s ease-out ${i*0.9}s infinite` }} />))}
        <button className="tap" onPointerDown={down} onPointerUp={up} onPointerLeave={up} onPointerCancel={up}
          style={{ position:"relative", width:248, height:248, borderRadius:"50%", color:"#fff", display:"grid", placeItems:"center", touchAction:"none",
            background:"radial-gradient(circle at 50% 36%,#ff7a73,#FF4D4D 55%,#d8382f)", boxShadow:"0 26px 70px -22px rgba(255,77,77,.7), inset 0 0 0 1px rgba(255,255,255,.18)" }}>
          <svg width="248" height="248" style={{ position:"absolute", inset:0, transform:"rotate(-90deg)" }}>
            <circle cx="124" cy="124" r={C} fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="5" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ*(1-p)} style={{ transition:"stroke-dashoffset .05s linear" }} />
          </svg>
          <div style={{ textAlign:"center" }}><div style={{ fontSize:46, fontWeight:800, letterSpacing:3 }}>SOS</div><div style={{ fontSize:12, opacity:.9, marginTop:2 }}>{p>0?"mantén…":"mantén pulsado"}</div></div>
        </button>
      </div>
      <div className="card" style={{ marginTop:34, padding:16 }}>
        <div style={{ fontSize:12.5, color:"var(--dim)", lineHeight:1.6 }}>🔒 El audio solo se graba <b style={{ color:"var(--ink)" }}>mientras el SOS está activo</b> y lo ves en pantalla. Al pulsar “Parar” deja de enviarse. Nadie puede activarlo en remoto.</div>
      </div>
    </div>);
}
/* capture: geolocation watch + mic chunks → Storage */
let capState = null;
function startCapture(sid, meId) {
  stopCapture();
  capState = { sid, seq:0, geo:null, rec:null, stream:null, timer:null, lastPos:null };
  if (navigator.geolocation) capState.geo = navigator.geolocation.watchPosition(pos => {
    capState.lastPos = { lat:pos.coords.latitude, lng:pos.coords.longitude };
    setP("sos/"+sid, { lastLat:pos.coords.latitude, lastLng:pos.coords.longitude, lastAt:Date.now() });
  }, ()=>{}, { enableHighAccuracy:true, maximumAge:3000, timeout:15000 });
  navigator.mediaDevices?.getUserMedia({ audio:true }).then(stream => {
    capState.stream = stream; loop();
    function loop() {
      if (!capState || capState.sid!==sid) return;
      const mime = ["audio/webm;codecs=opus","audio/webm","audio/mp4"].find(m=>window.MediaRecorder&&MediaRecorder.isTypeSupported(m)) || "";
      let parts=[]; let rec; try { rec = mime?new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:16000}):new MediaRecorder(stream); } catch(e){ return; }
      capState.rec = rec;
      rec.ondataavailable = e => { if(e.data&&e.data.size) parts.push(e.data); };
      rec.onstop = async () => { if(parts.length){ const blob=new Blob(parts,{type:rec.mimeType||"audio/webm"}); capState.seq++;
        const path="sos/"+sid+"/"+String(capState.seq).padStart(4,"0")+".webm"; let url=null; try{ url=await upload(path,blob);}catch(e){}
        await setP("sos/"+sid+"/chunks/c"+String(capState.seq).padStart(4,"0"), { seq:capState.seq, audioUrl:url, audioPath:path, at:Date.now(), lat:capState.lastPos?.lat||null, lng:capState.lastPos?.lng||null });
        await setP("sos/"+sid, { seq:capState.seq }); }
        if (capState && capState.sid===sid) loop(); };
      rec.start(); capState.timer = setTimeout(()=>{ if(rec.state!=="inactive") rec.stop(); }, 10000);
    }
  }).catch(()=>{});
}
function stopCapture() {
  if (!capState) return;
  if (capState.timer) clearTimeout(capState.timer);
  try { if (capState.rec && capState.rec.state!=="inactive") capState.rec.stop(); } catch(e){}
  if (capState.stream) capState.stream.getTracks().forEach(t=>t.stop());
  if (capState.geo!=null) navigator.geolocation.clearWatch(capState.geo);
  capState = null;
}
function SosLive({ sosList, meId, logEvent }) {
  const [, tick] = useState(0);
  useEffect(()=>{ const i=setInterval(()=>tick(x=>x+1),1000); return ()=>clearInterval(i); },[]);
  const mine = Object.values(sosList).find(s=>s.memberId===meId);
  const s = mine ? Math.floor((Date.now()-mine.startedAt)/1000) : 0;
  const mm=String(Math.floor(s/60)).padStart(2,"0"), ss=String(s%60).padStart(2,"0");
  const stop = async () => { if(mine){ await setP("sos/"+mine.id, { active:false, endedAt:Date.now() }); } stopCapture(); logEvent("safe","ha terminado el SOS"); if(navigator.vibrate)navigator.vibrate(30); };
  return (
    <div style={{ textAlign:"center" }}>
      <div style={{ display:"inline-flex", gap:8, alignItems:"center", background:"rgba(255,77,77,.15)", color:"var(--ember2)", padding:"7px 15px", borderRadius:30, fontWeight:700, fontSize:13, animation:"popIn .4s" }}><Pulse c="var(--ember)" /> EN DIRECTO · {mine?.seq||0} envíos</div>
      <div style={{ display:"grid", placeItems:"center", margin:"26px 0 18px", position:"relative" }}>
        {[0,1,2].map(i=>(<div key={i} style={{ position:"absolute", width:200, height:200, borderRadius:"50%", border:"2px solid var(--ember)", animation:`ripple 2.4s ${i*0.8}s infinite` }} />))}
        <div style={{ width:200, height:200, borderRadius:"50%", display:"grid", placeItems:"center", color:"#fff", animation:"breathe 2.2s ease-in-out infinite", background:"radial-gradient(circle at 50% 36%,#ff7a73,#FF4D4D 55%,#d8382f)", boxShadow:"0 22px 60px -20px rgba(255,77,77,.7)" }}>
          <div style={{ fontSize:34, fontWeight:800, fontVariantNumeric:"tabular-nums", letterSpacing:1 }}>{mm}:{ss}</div>
        </div>
      </div>
      <Bars n={26} big />
      <p className="sub" style={{ margin:"16px auto 0" }}>Tu familia ve tu ubicación y te escucha. Mantente a salvo.</p>
      <button className="tap" onClick={stop} style={{ marginTop:22, width:"100%", padding:14, borderRadius:14, background:"var(--surf2)", border:"1px solid var(--line)", fontWeight:600, fontSize:15 }}>Detener SOS · estoy a salvo</button>
    </div>);
}
function Bars({ n, big }) { return (
  <div style={{ display:"flex", gap:big?4:3, justifyContent:"center", alignItems:"center", height:big?36:20 }}>
    {Array.from({length:n}).map((_,i)=>(<span key={i} style={{ width:big?4:3, borderRadius:3, ["--h"]:(6+Math.abs(Math.sin(i*1.7))*(big?28:14))+"px", background:big?"linear-gradient(var(--ember2),var(--ember))":"var(--primary)", animation:`barDance ${.6+(i%5)*.12}s ease-in-out ${i*0.04}s infinite` }} />))}
  </div>); }

/* ====== Panel ====== */
function PanelScreen({ sosList, events, me }) {
  const [heard, setHeard] = useState([]);
  const active = Object.values(sosList);
  const sid = active[0]?.id;
  useEffect(() => { setHeard([]); if (!sid) return;
    const un = onSnapshot(query(cref("sos/"+sid+"/chunks"), orderBy("seq")), s => {
      const a=[]; s.forEach(d=>{ const c=d.data(); if(c.audioUrl) a.push({ id:d.id, ...c }); }); setHeard(a.slice(-8).reverse());
      const last = a[a.length-1]; if (last?.audioUrl) { const au = new Audio(last.audioUrl); au.play().catch(()=>{}); }
    });
    return un; }, [sid]);
  const icon = { sos:"🆘", safe:"✅", arrive:"🏠", leave:"🚶", ok:"👍" };
  if (!active.length) return (
    <div>
      <Head kick="VIGILANCIA TRANQUILA" title="El panel<br/>de la familia" sub="Aquí aparece cualquier SOS con ubicación y audio en directo." />
      <div className="card" style={{ padding:"34px 16px", textAlign:"center", marginTop:6 }}>
        <div style={{ position:"relative", width:118, height:118, margin:"0 auto 18px", display:"grid", placeItems:"center" }}>
          {[0,1].map(i=>(<div key={i} style={{ position:"absolute", inset:0, borderRadius:"50%", border:"2px solid var(--green)", animation:`ripple 4s ${i*2}s infinite` }} />))}
          <div style={{ width:118, height:118, borderRadius:"50%", background:"rgba(47,208,124,.14)", display:"grid", placeItems:"center", fontSize:44 }}>🛡️</div>
        </div>
        <div style={{ fontWeight:700, fontSize:19 }}>Todo tranquilo</div>
        <div style={{ color:"var(--dim)", marginTop:4, fontSize:14 }}>Nadie tiene un SOS activo ahora mismo.</div>
      </div>
      <div style={{ fontSize:13, fontWeight:700, color:"var(--faint)", letterSpacing:".04em", margin:"22px 4px 4px" }}>ACTIVIDAD</div>
      <div className="card" style={{ padding:"4px 16px" }}>
        {events.length===0 && <div style={{ padding:"14px 0", color:"var(--faint)", fontSize:13 }}>Sin actividad todavía.</div>}
        {events.map((e,i)=>(<div key={e.id} style={{ display:"flex", gap:11, padding:"12px 0", borderTop:i?"1px solid var(--line-soft)":"none", alignItems:"center" }}>
          <div style={{ width:32, height:32, borderRadius:"50%", background:"var(--surf2)", display:"grid", placeItems:"center", fontSize:15 }}>{icon[e.kind]||"•"}</div>
          <div style={{ flex:1, fontSize:13.5 }}><b>{e.who}</b> {e.text}<div style={{ fontSize:11.5, color:"var(--faint)", marginTop:1 }}>{ago(e.at)}</div></div>
        </div>))}
      </div>
    </div>);
  const s = active[0];
  return (
    <div>
      <Head ember kick="🆘 ALERTA ACTIVA" title="Alguien<br/>necesita ayuda" sub="El audio se reproduce automáticamente según llega." />
      <div style={{ border:"1px solid var(--ember)", background:"linear-gradient(180deg,rgba(255,77,77,.12),rgba(255,77,77,.03))", borderRadius:"var(--r)", padding:16, marginBottom:14, animation:"popIn .4s" }}>
        <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:12 }}>
          <div style={{ width:46, height:46, borderRadius:"50%", display:"grid", placeItems:"center", fontSize:22, background:"var(--surf2)" }}>{s.emoji}</div>
          <div style={{ flex:1 }}><div style={{ fontWeight:700, fontSize:16 }}>{s.name}</div><div style={{ fontSize:12.5, color:"var(--dim)", display:"flex", gap:6, alignItems:"center" }}><Pulse c="var(--ember)" /> SOS en directo · {s.seq||0} envíos</div></div>
          <div style={{ fontSize:11.5, fontWeight:700, color:"var(--ember2)", background:"rgba(255,77,77,.15)", padding:"5px 11px", borderRadius:20 }}>● VIVO</div>
        </div>
        {s.lastLat ? <div style={{ borderRadius:14, overflow:"hidden", border:"1px solid var(--line)", height:150 }}><iframe className="mapf" src={mapSrc(s.lastLat, s.lastLng, 0.004)} title="sos" style={{ width:"100%", height:"100%" }} /></div>
          : <div style={{ color:"var(--dim)", fontSize:13 }}>Obteniendo ubicación…</div>}
        {s.lastLat && <a href={`https://www.google.com/maps?q=${s.lastLat},${s.lastLng}`} target="_blank" rel="noopener" style={{ color:"var(--primary2)", fontSize:13.5, fontWeight:600, display:"inline-block", marginTop:10 }}>📍 Abrir ubicación exacta</a>}
      </div>
      <div style={{ fontSize:13, fontWeight:700, color:"var(--faint)", letterSpacing:".04em", margin:"4px 4px 4px" }}>AUDIO RECIBIDO</div>
      <div className="card" style={{ padding:"4px 16px" }}>
        {heard.length===0 && <div style={{ padding:"16px 0", color:"var(--faint)", fontSize:13 }}>Esperando audio…</div>}
        {heard.map((h,i)=>(<div key={h.id} style={{ display:"flex", gap:11, alignItems:"center", padding:"11px 0", borderTop:i?"1px solid var(--line-soft)":"none", animation:"rowIn .4s" }}>
          <button className="tap" onClick={()=>{ const a=new Audio(h.audioUrl); a.play().catch(()=>{}); }} style={{ width:30, height:30, borderRadius:"50%", background:"var(--surf2)", display:"grid", placeItems:"center", fontSize:14 }}>🔊</button>
          <div style={{ flex:1 }}><Bars n={18} /></div>
          <div style={{ fontSize:11.5, color:"var(--faint)" }}>{hhmm(h.at)}</div>
        </div>))}
      </div>
    </div>);
}

/* ====== Family ====== */
function FamilyScreen({ members, me, logEvent }) {
  const [flash, setFlash] = useState(null);
  const check = (k) => { logEvent("ok", k==="ok"?"está bien":"preguntó: ¿estáis bien?"); setFlash(k); setTimeout(()=>setFlash(null),1200); if(navigator.vibrate)navigator.vibrate(30); };
  return (
    <div>
      <Head kick="VUESTRA GENTE" title="La familia" sub="Cada persona abre la app y elige su perfil." />
      <div className="card" style={{ padding:"4px 16px" }}>
        {Object.entries(members).map(([id,m],i)=>(<div key={id} style={{ display:"flex", alignItems:"center", gap:13, padding:"13px 0", borderTop:i?"1px solid var(--line-soft)":"none" }}>
          <div style={{ width:46, height:46, borderRadius:"50%", display:"grid", placeItems:"center", fontSize:22, background:"var(--surf2)" }}>{m.emoji}</div>
          <div style={{ flex:1 }}><div style={{ fontWeight:600, fontSize:15 }}>{m.name}</div><div style={{ fontSize:12.5, color:"var(--dim)", marginTop:2 }}>{m.role==="admin"?"Administra":"Miembro"}</div></div>
        </div>))}
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginTop:14 }}>
        <button className="tap" onClick={()=>check("ok")} style={{ padding:14, borderRadius:14, border:"1px solid var(--line)", fontWeight:600, fontSize:14.5, transition:"background .3s", background:flash==="ok"?"var(--green)":"var(--surf2)", color:flash==="ok"?"#06230f":"var(--ink)" }}>👍 Estoy bien</button>
        <button className="tap" onClick={()=>check("ask")} style={{ padding:14, borderRadius:14, border:"1px solid var(--line)", fontWeight:600, fontSize:14.5, transition:"background .3s", background:flash==="ask"?"var(--primary)":"var(--surf2)", color:"var(--ink)" }}>📣 ¿Estáis bien?</button>
      </div>
    </div>);
}

/* ====== More + download ====== */
function MoreScreen({ sections, onAdmin, me }) {
  return (
    <div>
      <Head kick="TODO LO DEMÁS" title="Más" sub="Secciones y ajustes de la familia." />
      <a className="tap" href={APK_URL} style={{ display:"flex", alignItems:"center", gap:13, textDecoration:"none", color:"inherit", background:"var(--primary)", borderRadius:"var(--r)", padding:16, marginBottom:14, boxShadow:"0 10px 26px -10px rgba(91,141,239,.7)" }}>
        <div style={{ width:44, height:44, borderRadius:12, display:"grid", placeItems:"center", fontSize:22, background:"rgba(255,255,255,.2)" }}>🤖</div>
        <div style={{ flex:1, color:"#fff" }}><div style={{ fontWeight:700, fontSize:15 }}>Descargar app Android</div><div style={{ fontSize:12.5, opacity:.9 }}>Instálala en el móvil (APK)</div></div>
        <span style={{ color:"#fff", fontSize:20 }}>↓</span>
      </a>
      {sections.length>0 && <React.Fragment>
        <div style={{ fontSize:13, fontWeight:700, color:"var(--faint)", letterSpacing:".04em", margin:"8px 4px 4px" }}>SECCIONES</div>
        <div className="card" style={{ padding:"4px 16px", marginBottom:14 }}>
          {sections.map((s,i)=>(<details key={s.id} style={{ padding:"12px 0", borderTop:i?"1px solid var(--line-soft)":"none" }}>
            <summary style={{ display:"flex", alignItems:"center", gap:12, cursor:"pointer", listStyle:"none" }}>
              <div style={{ width:38, height:38, borderRadius:10, background:"var(--surf2)", display:"grid", placeItems:"center", fontSize:18 }}>{s.emoji||"📄"}</div>
              <div style={{ flex:1, fontWeight:600, fontSize:14.5 }}>{s.title}</div><span style={{ color:"var(--faint)" }}>›</span>
            </summary>
            {s.imageUrl && <img src={s.imageUrl} style={{ width:"100%", borderRadius:12, margin:"10px 0" }} />}
            <p style={{ whiteSpace:"pre-wrap", color:"var(--dim)", fontSize:13.5, lineHeight:1.6, marginTop:8 }}>{s.body}</p>
          </details>))}
        </div>
      </React.Fragment>}
      {me?.role==="admin" && <button className="tap" onClick={onAdmin} style={{ display:"flex", alignItems:"center", gap:13, width:"100%", textAlign:"left", background:"var(--surf)", border:"1px solid var(--line-soft)", borderRadius:"var(--r)", padding:"14px 16px" }}>
        <div style={{ width:44, height:44, borderRadius:12, display:"grid", placeItems:"center", fontSize:20, background:"var(--surf2)" }}>⚙️</div>
        <div style={{ flex:1 }}><div style={{ fontWeight:600, fontSize:15 }}>Administrar</div><div style={{ fontSize:12.5, color:"var(--dim)" }}>Textos, logo, secciones, miembros</div></div>
        <span style={{ color:"var(--faint)" }}>›</span>
      </button>}
      <div className="card" style={{ marginTop:14, padding:16, fontSize:12.5, color:"var(--dim)", lineHeight:1.6 }}>El SOS lo inicia siempre la propia persona. No existe activación remota de micro ni GPS. Emergencias reales: <b style={{ color:"var(--ink)" }}>112</b>.</div>
    </div>);
}

/* ====== Admin (real) ====== */
function Admin({ onClose, config, members, sections, places, meId }) {
  const [name, setName] = useState(config.appName||"");
  const [tag, setTag] = useState(config.tag||"");
  const [accent, setAccent] = useState(config.accent||"#5B8DEF");
  const [sosTitle, setSosTitle] = useState((config.texts&&config.texts.sos_title)||DEFT.sos_title);
  const [open, setOpen] = useState(false);
  const [newSec, setNewSec] = useState({ emoji:"📄", title:"", body:"" });
  const [newPlace, setNewPlace] = useState({ emoji:"🏠", name:"", radius:120 });
  const saveId = async () => { await setP("config/app", { appName:name.trim()||"Familia Segura", tag:tag.trim(), accent, texts:{ ...(config.texts||{}), sos_title:sosTitle } }); };
  const uploadLogo = async (e) => { const f=e.target.files?.[0]; if(!f)return; try{ const url=await upload("logos/"+uid("l"), f); await setP("config/app", { logoUrl:url }); }catch(err){} };
  const addSection = async () => { if(!newSec.title.trim())return; const id=uid("s"); await setP("sections/"+id, { ...newSec, title:newSec.title.trim(), order:sections.length, at:Date.now() }); setNewSec({ emoji:"📄", title:"", body:"" }); };
  const secImg = async (id, e) => { const f=e.target.files?.[0]; if(!f)return; try{ const url=await upload("sections/"+uid("si"), f); await setP("sections/"+id, { imageUrl:url }); }catch(err){} };
  const addPlace = async () => { if(!newPlace.name.trim())return; if(!navigator.geolocation)return;
    navigator.geolocation.getCurrentPosition(async p=>{ await setP("places/"+uid("p"), { ...newPlace, name:newPlace.name.trim(), radius:Number(newPlace.radius)||120, lat:p.coords.latitude, lng:p.coords.longitude }); setNewPlace({ emoji:"🏠", name:"", radius:120 }); }, ()=>{}, { enableHighAccuracy:true }); };
  const Card = ({ title, desc, children }) => (<div className="card" style={{ padding:16, marginBottom:12 }}><div style={{ fontWeight:700, fontSize:15.5 }}>{title}</div>{desc&&<div style={{ fontSize:12.5, color:"var(--dim)", margin:"3px 0 13px" }}>{desc}</div>}{children}</div>);
  return (
    <div style={{ position:"absolute", inset:0, zIndex:80, background:"var(--bg)", overflowY:"auto", animation:"up .35s var(--ease)" }}>
      <div style={{ position:"sticky", top:0, zIndex:2, display:"flex", alignItems:"center", gap:11, padding:"calc(env(safe-area-inset-top,0px) + 14px) 18px 12px", background:"linear-gradient(180deg,rgba(10,13,19,.95),rgba(10,13,19,.4) 80%,transparent)", backdropFilter:"blur(14px)" }}>
        <div style={{ width:38, height:38, borderRadius:11, display:"grid", placeItems:"center", fontSize:18, background:accent, transition:"background .3s" }}>⚙️</div>
        <div style={{ fontWeight:700, fontSize:16 }}>Administrar</div>
        <button className="tap" onClick={onClose} style={{ marginLeft:"auto", width:38, height:38, borderRadius:"50%", background:"var(--surf2)", border:"1px solid var(--line)", fontSize:17 }}>✕</button>
      </div>
      <div style={{ padding:"4px 18px 40px" }}>
        <Card title="Identidad" desc="Nombre, lema, logo y color de la app.">
          <div style={lbl}>Nombre</div><input style={{ ...inp, marginBottom:11 }} value={name} onChange={e=>setName(e.target.value)} />
          <div style={lbl}>Lema</div><input style={{ ...inp, marginBottom:14 }} value={tag} onChange={e=>setTag(e.target.value)} />
          <div style={lbl}>Logo</div>
          <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:14 }}>
            <div style={{ width:48, height:48, borderRadius:12, background:"var(--surf2)", display:"grid", placeItems:"center", fontSize:20, overflow:"hidden" }}>{config.logoUrl?<img src={config.logoUrl} style={{ width:"100%", height:"100%", objectFit:"cover" }} />:"🛡️"}</div>
            <label className="tap" style={{ ...inp, width:"auto", padding:"9px 14px", background:"var(--surf2)" }}>Subir imagen<input type="file" accept="image/*" style={{ display:"none" }} onChange={uploadLogo} /></label>
          </div>
          <div style={lbl}>Color</div>
          <div style={{ display:"flex", gap:10 }}>{Object.entries(THEMES).map(([k,c])=>(<button key={k} className="tap" onClick={()=>setAccent(c)} style={{ width:34, height:34, borderRadius:"50%", background:c, border:accent===c?"3px solid #fff":"3px solid transparent", boxShadow:accent===c?`0 0 0 2px ${c}`:"none" }} />))}</div>
          <button className="tap" onClick={saveId} style={{ marginTop:16, width:"100%", padding:12, borderRadius:12, background:"var(--primary)", color:"#fff", fontWeight:700, border:0 }}>Guardar identidad</button>
        </Card>
        <Card title="Texto del SOS" desc="El título que ve quien pide ayuda.">
          <input style={inp} value={sosTitle} onChange={e=>setSosTitle(e.target.value)} />
          <button className="tap" onClick={saveId} style={{ marginTop:12, width:"100%", padding:11, borderRadius:11, background:"var(--surf2)", border:"1px solid var(--line)", fontWeight:600 }}>Guardar texto</button>
        </Card>
        <Card title="Secciones" desc="Crea páginas para la familia (normas, teléfonos…).">
          {sections.map(s=>(<div key={s.id} style={{ display:"flex", alignItems:"center", gap:12, padding:"11px 0", borderTop:"1px solid var(--line-soft)" }}>
            <div style={{ width:38, height:38, borderRadius:10, background:"var(--surf2)", display:"grid", placeItems:"center", fontSize:18 }}>{s.emoji}</div>
            <div style={{ flex:1, fontWeight:600, fontSize:14.5 }}>{s.title}</div>
            <label className="tap" style={{ fontSize:12, color:"var(--primary2)" }}>🖼️<input type="file" accept="image/*" style={{ display:"none" }} onChange={e=>secImg(s.id,e)} /></label>
            <button className="tap" onClick={()=>delP("sections/"+s.id)} style={{ color:"var(--faint)", fontSize:18, marginLeft:8 }}>✕</button>
          </div>))}
          <div style={{ marginTop:12, display:"flex", gap:8 }}>
            <input style={{ ...inp, width:54, textAlign:"center" }} value={newSec.emoji} onChange={e=>setNewSec({ ...newSec, emoji:e.target.value })} maxLength={4} />
            <input style={inp} placeholder="Título de la sección" value={newSec.title} onChange={e=>setNewSec({ ...newSec, title:e.target.value })} />
          </div>
          <textarea style={{ ...inp, marginTop:8, minHeight:70 }} placeholder="Contenido…" value={newSec.body} onChange={e=>setNewSec({ ...newSec, body:e.target.value })} />
          <button className="tap" onClick={addSection} style={{ marginTop:8, width:"100%", padding:11, borderRadius:11, border:"1px dashed var(--line)", background:"transparent", color:"var(--primary2)", fontWeight:600 }}>＋ Añadir sección</button>
        </Card>
        <Card title="Miembros" desc="Roles y gestión de la familia.">
          {Object.entries(members).map(([id,m])=>(<div key={id} style={{ display:"flex", alignItems:"center", gap:12, padding:"11px 0", borderTop:"1px solid var(--line-soft)" }}>
            <div style={{ width:40, height:40, borderRadius:"50%", background:"var(--surf2)", display:"grid", placeItems:"center", fontSize:19 }}>{m.emoji}</div>
            <div style={{ flex:1, fontWeight:600, fontSize:14.5 }}>{m.name}</div>
            <button className="tap" onClick={()=>setP("members/"+id, { role:m.role==="admin"?"member":"admin" })} style={{ fontSize:11.5, fontWeight:700, padding:"6px 11px", borderRadius:20, background:m.role==="admin"?"var(--primary-soft)":"var(--surf2)", color:m.role==="admin"?"var(--primary2)":"var(--dim)", border:"1px solid var(--line)" }}>{m.role==="admin"?"Admin":"Miembro"}</button>
            {id!==meId && <button className="tap" onClick={()=>{ delP("members/"+id); delP("locations/"+id); }} style={{ color:"var(--faint)", fontSize:18, marginLeft:6 }}>✕</button>}
          </div>))}
        </Card>
        <Card title="Lugares y avisos" desc="Guarda un sitio con tu ubicación actual.">
          {Object.values(places).map(p=>(<div key={p.id} style={{ display:"flex", alignItems:"center", gap:12, padding:"11px 0", borderTop:"1px solid var(--line-soft)" }}>
            <div style={{ width:38, height:38, borderRadius:10, background:"var(--surf2)", display:"grid", placeItems:"center", fontSize:18 }}>{p.emoji}</div>
            <div style={{ flex:1, fontWeight:600, fontSize:14.5 }}>{p.name}</div><div style={{ fontSize:12.5, color:"var(--faint)" }}>radio {p.radius} m</div>
            <button className="tap" onClick={()=>delP("places/"+p.id)} style={{ color:"var(--faint)", fontSize:18, marginLeft:8 }}>✕</button>
          </div>))}
          <div style={{ marginTop:12, display:"flex", gap:8 }}>
            <input style={{ ...inp, width:54, textAlign:"center" }} value={newPlace.emoji} onChange={e=>setNewPlace({ ...newPlace, emoji:e.target.value })} maxLength={4} />
            <input style={inp} placeholder="Casa" value={newPlace.name} onChange={e=>setNewPlace({ ...newPlace, name:e.target.value })} />
            <input style={{ ...inp, width:80 }} type="number" value={newPlace.radius} onChange={e=>setNewPlace({ ...newPlace, radius:e.target.value })} />
          </div>
          <button className="tap" onClick={addPlace} style={{ marginTop:8, width:"100%", padding:11, borderRadius:11, border:"1px dashed var(--line)", background:"transparent", color:"var(--primary2)", fontWeight:600 }}>＋ Guardar lugar actual</button>
        </Card>
        <button className="tap" onClick={onClose} style={{ width:"100%", padding:14, borderRadius:14, background:accent, color:"#fff", fontWeight:700, fontSize:15, border:0, transition:"background .3s" }}>Volver a la app</button>
      </div>
    </div>);
}

/* ====== Live bar + Nav ====== */
function LiveBar({ onOpen }) { return (
  <div onClick={onOpen} style={{ position:"absolute", left:14, right:14, bottom:"calc(env(safe-area-inset-bottom,0px) + 90px)", zIndex:55, background:"linear-gradient(100deg,#ff5a5a,#d8382f)", borderRadius:16, padding:"13px 15px", display:"flex", alignItems:"center", gap:12, boxShadow:"0 16px 40px -10px rgba(255,77,77,.55)", animation:"slideUp .4s var(--ease)" }}>
    <span style={{ width:12, height:12, borderRadius:"50%", background:"#fff", animation:"fadeIn 1s infinite alternate" }} />
    <div style={{ flex:1, color:"#fff" }}><div style={{ fontWeight:700, fontSize:13.5 }}>SOS activo · grabando y enviando</div><div style={{ fontSize:11.5, opacity:.92 }}>Tu familia te está escuchando</div></div>
  </div>); }
function Nav({ tab, setTab, sosActive }) {
  const items = [["mapa","🗺️","Mapa"],["panel","📡","Panel"],["sos","","SOS"],["familia","👪","Familia"],["mas","⋯","Más"]];
  return (
    <div style={{ position:"absolute", left:"50%", transform:"translateX(-50%)", bottom:"calc(env(safe-area-inset-bottom,0px) + 14px)", zIndex:60, width:"min(440px,calc(100% - 24px))", height:66, display:"flex", alignItems:"center", padding:"0 6px", animation:"slideUp .5s var(--ease)", background:"rgba(20,27,37,.86)", backdropFilter:"blur(20px)", WebkitBackdropFilter:"blur(20px)", border:"1px solid var(--line)", borderRadius:22, boxShadow:"0 16px 40px -12px rgba(0,0,0,.6)" }}>
      {items.map(([id,ic,label]) => id==="sos"
        ? (<button key={id} onClick={()=>setTab("sos")} style={{ flex:"none", width:64 }}>
            <div style={{ width:60, height:60, borderRadius:"50%", marginTop:-28, display:"grid", placeItems:"center", color:"#fff", fontWeight:800, fontSize:15, background:"radial-gradient(circle at 50% 38%,#ff7a73,#FF4D4D 55%,#d8382f)", boxShadow:"0 12px 26px -6px rgba(255,77,77,.6), 0 0 0 5px var(--bg)", animation:sosActive?"breathe 1.4s ease-in-out infinite":"none" }}>SOS</div>
          </button>)
        : (<button key={id} onClick={()=>setTab(id)} style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", gap:3, padding:"8px 0", position:"relative", color:tab===id?"var(--primary2)":"var(--faint)", transition:"color .2s" }}>
            <div style={{ position:"absolute", top:2, width:30, height:30, borderRadius:10, background:"var(--primary-soft)", transition:"opacity .3s", opacity:tab===id?1:0 }} />
            <span style={{ fontSize:20, zIndex:1 }}>{ic}</span><span style={{ fontSize:10, fontWeight:600, zIndex:1 }}>{label}</span>
          </button>)) }
    </div>);
}
