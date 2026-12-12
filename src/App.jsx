import React from 'react';
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, ChevronRight, Clock3, Flag, Flame, ImagePlus, Medal, RefreshCw, ShieldCheck, Sparkles, Trophy, UploadCloud, UserRound, X } from "lucide-react";

const API = "/api";
const getSession = () => {
  let id = localStorage.getItem("arena_session");
  if (!id) { id = crypto.randomUUID(); localStorage.setItem("arena_session", id); }
  return id;
};
const sessionId = getSession();
const getHandle = () => localStorage.getItem("arena_handle") || "";
async function request(path, options = {}) {
  const headers = { "x-session-id": sessionId, "x-display-name": getHandle(), ...(options.headers || {}) };
  const response = await fetch(`${API}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
function App() {
  const [tab, setTab] = useState("feed");
  const [me, setMe] = useState(null);
  const [arena, setArena] = useState(null);
  const [feed, setFeed] = useState([]);
  const [leaderboard, setLeaderboard] = useState(null);
  const [week, setWeek] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [alias, setAlias] = useState(getHandle());
  const [photo, setPhoto] = useState(null);
  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const [selectedScore, setSelectedScore] = useState(8);
  const [busy, setBusy] = useState(false);
  const current = feed[0];

  async function loadInitial() {
    setLoading(true);
    try {
      const [user, a, f, board] = await Promise.all([request("/me"), request("/arena"), request("/feed"), request("/leaderboard")]);
      setMe(user); setArena(a); setFeed(f.photos); setLeaderboard(board); setWeek(board.week);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }
  async function refreshFeed() {
    try { const data = await request("/feed"); setFeed(data.photos); }
    catch (e) { setError(e.message); }
  }
  async function refreshBoard(selected = week) {
    try { const data = await request(`/leaderboard?week=${encodeURIComponent(selected || "")}`); setLeaderboard(data); setWeek(data.week); }
    catch (e) { setError(e.message); }
  }
  useEffect(() => { loadInitial(); }, []);
  useEffect(() => {
    if (!arena?.revealAt) return;
    const tick = () => setSeconds(Math.max(0, Math.floor((new Date(arena.revealAt).getTime() - Date.now()) / 1000)));
    tick(); const timer = setInterval(tick, 1000); return () => clearInterval(timer);
  }, [arena]);
  useEffect(() => { if (tab === "board") refreshBoard(week); }, [tab]);
  const countdown = useMemo(() => {
    const d = Math.floor(seconds / 86400), h = Math.floor(seconds % 86400 / 3600), m = Math.floor(seconds % 3600 / 60), s = seconds % 60;
    return [d,h,m,s].map(v => String(v).padStart(2,"0"));
  }, [seconds]);
  function flash(message, isError = false) {
    setNotice(isError ? "" : message); setError(isError ? message : "");
    setTimeout(() => { setNotice(""); setError(""); }, 3500);
  }
  async function vote() {
    if (!current || busy) return;
    setBusy(true);
    try {
      const result = await request(`/photos/${current.id}/vote`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({score:selectedScore}) });
      flash(`Rated ${selectedScore}/10 · New average ${Number(result.stats.average).toFixed(1)}`);
      setFeed(items => items.slice(1));
    } catch (e) { flash(e.message, true); await refreshFeed(); }
    finally { setBusy(false); }
  }
  async function report(id) {
    try { const r = await request(`/photos/${id}/report`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({reason:"Community report"}) }); flash(r.message); setFeed(items => items.filter(x => x.id !== id)); }
    catch (e) { flash(e.message, true); }
  }
  async function submitUpload(e) {
    e.preventDefault();
    if (!photo) return flash("Choose a photo first.", true);
    setUploading(true);
    try {
      const body = new FormData(); body.append("photo", photo); body.append("caption", caption);
      await request("/photos", { method:"POST", body });
      setPhoto(null); setCaption(""); e.target.reset(); flash("Photo uploaded and entered this week's arena."); setTab("feed"); await refreshFeed();
    } catch (e) { flash(e.message, true); }
    finally { setUploading(false); }
  }
  function saveAlias(e) {
    e.preventDefault(); const clean = alias.trim().slice(0,24);
    if (!clean) localStorage.removeItem("arena_handle"); else localStorage.setItem("arena_handle", clean);
    setAlias(clean); loadInitial(); flash("Anonymous display name updated.");
  }
  const podium = leaderboard?.photos?.filter(p => p.qualified).slice(0,3) || [];
  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#" onClick={e=>e.preventDefault()}><span className="brand-mark"><Flame size={19}/></span><span>WEEKLY<span className="brand-light">ARENA</span></span></a>
      <div className="top-right"><span className="live-dot"></span><span className="live-label">LIVE ARENA</span><button className="profile-chip" onClick={()=>setTab("profile")}><UserRound size={15}/><span>{me?.handle || "Anonymous"}</span></button></div>
    </header>
    <main className="main-wrap">
      <section className="hero">
        <div><div className="eyebrow"><span className="eyebrow-line"></span> THE WEEKLY PHOTO LEAGUE</div><h1>One frame.<br/><em>One shot</em> at the top.</h1><p className="hero-copy">Drop a photo. Rate the community. Make the weekend podium.</p></div>
        <div className="countdown-card"><div className="countdown-title"><Clock3 size={15}/> LEADERBOARD REVEAL IN</div><div className="timer">{countdown.map((n,i)=><React.Fragment key={i}><div className="time-unit"><strong>{n}</strong><small>{["DAYS","HRS","MIN","SEC"][i]}</small></div>{i!==3&&<span className="time-colon">:</span>}</React.Fragment>)}</div><div className="countdown-foot"><span className="live-dot"></span> Sunday · 11:59 PM · {arena?.timezone || "Asia/Kolkata"}</div></div>
      </section>
      <nav className="tabs">
        <button className={tab==="feed"?"active":""} onClick={()=>setTab("feed")}><Sparkles size={16}/> Rate feed</button>
        <button className={tab==="upload"?"active":""} onClick={()=>setTab("upload")}><ImagePlus size={16}/> Upload</button>
        <button className={tab==="board"?"active":""} onClick={()=>setTab("board")}><Trophy size={16}/> Weekend scoreboard</button>
      </nav>
      {(notice||error)&&<div className={`toast ${error?"toast-error":""}`}>{error||notice}<button onClick={()=>{setNotice("");setError("");}}><X size={15}/></button></div>}
      <AnimatePresence mode="wait">
        {tab==="feed"&&<motion.section key="feed" className="content-grid" initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-8}}>
          <div className="section-heading"><div><div className="eyebrow">YOUR NEXT PICK</div><h2>Rate the feed</h2></div><button className="subtle-button" onClick={refreshFeed}><RefreshCw size={15}/> Shuffle</button></div>
          {loading?<div className="empty-state"><div className="spinner"></div><p>Loading the arena…</p></div>:current?<div className="rate-layout">
            <div className="photo-card"><div className="photo-frame"><img src={current.imageUrl} alt={current.caption||"Community photo"}/><span className="photo-tag"><span className="live-dot"></span> IN THIS WEEK'S ARENA</span><button className="report-button" title="Report photo" onClick={()=>report(current.id)}><Flag size={15}/></button></div><div className="photo-meta"><div><span className="meta-label">COMMUNITY SUBMISSION</span><p>{current.caption||"Untitled moment"}</p></div><span className="vote-count">{current.votes} votes</span></div></div>
            <div className="rating-panel"><div className="rating-kicker">MAKE IT COUNT</div><h3>What's your<br/>rating?</h3><p className="muted">Go with your gut. Every vote shapes the weekly ranking.</p><div className="score-display"><strong>{selectedScore}</strong><span>/ 10</span><span className="score-word">{selectedScore>=9?"Exceptional":selectedScore>=7?"Great":selectedScore>=5?"Decent":selectedScore>=3?"Could be better":"Not for me"}</span></div><div className="score-grid">{Array.from({length:10},(_,i)=>i+1).map(n=><button key={n} onClick={()=>setSelectedScore(n)} className={selectedScore===n?"chosen":""}>{n}</button>)}</div><button className="primary-button full" disabled={busy} onClick={vote}>{busy?"Submitting…":"Submit rating"} <ChevronRight size={17}/></button><div className="privacy-note"><ShieldCheck size={14}/> Your vote is anonymous and cannot be changed.</div></div>
          </div>:<div className="empty-state"><div className="empty-icon"><Camera size={27}/></div><h3>You're all caught up.</h3><p>You've rated all available photos for this week. Check back soon or add your own photo to the arena.</p><button className="primary-button" onClick={()=>setTab("upload")}>Upload a photo <ChevronRight size={16}/></button></div>}
          <div className="feed-footer"><span>PHOTOS ARE RANDOMIZED</span><span>ONE VOTE PER PHOTO · NO SELF-RATING</span></div>
        </motion.section>}
        {tab==="upload"&&<motion.section key="upload" className="upload-section" initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-8}}>
          <div className="section-heading"><div><div className="eyebrow">ENTER THE ARENA</div><h2>Make your submission</h2></div><span className="privacy-pill"><ShieldCheck size={14}/> EXIF STRIPPED</span></div>
          <form className="upload-card" onSubmit={submitUpload}>
            <label className={`dropzone ${photo?"has-file":""}`}><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setPhoto(e.target.files?.[0]||null)}/>{photo?<><div className="upload-icon"><Camera size={25}/></div><strong>{photo.name}</strong><span>{(photo.size/1024/1024).toFixed(2)} MB · Ready to upload</span></>:<><div className="upload-icon"><UploadCloud size={27}/></div><strong>Drop your photo here</strong><span>or click to browse · JPG, PNG, WEBP · Max 5MB</span></>}<small>Images are re-encoded on the server to remove embedded metadata.</small></label>
            <label className="field-label">CAPTION <span>OPTIONAL · 140 CHARACTERS</span><textarea value={caption} onChange={e=>setCaption(e.target.value)} maxLength={140} placeholder="Give your moment a little context…" rows={3}/></label>
            <div className="upload-bottom"><div className="privacy-note"><ShieldCheck size={14}/> No profile details are shown to raters.</div><button className="primary-button" disabled={uploading||!photo}>{uploading?"Uploading…":"Enter this week's arena"} <ChevronRight size={16}/></button></div>
          </form>
          <p className="fine-print">By uploading, you confirm you have the right to share this image and that it follows applicable laws and community standards.</p>
        </motion.section>}
        {tab==="board"&&<motion.section key="board" className="board-section" initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-8}}>
          <div className="section-heading"><div><div className="eyebrow">THE COMMUNITY DECIDES</div><h2>Weekend scoreboard</h2></div><select className="week-select" value={week} onChange={e=>refreshBoard(e.target.value)}>{(leaderboard?.weeks?.length?leaderboard.weeks:[arena?.week||""]).map(w=><option key={w} value={w}>Week of {w}</option>)}</select></div>
          <div className="board-info"><span><span className="live-dot"></span> {week===arena?.week?"CURRENT WEEK":"ARCHIVED WEEK"}</span><span>Top 3 require {leaderboard?.minVotes||3}+ votes</span></div>
          {podium.length>0?<div className="podium">{podium.map((p,i)=><div className={`podium-card place-${i+1}`} key={p.id}><div className="medal"><Medal size={18}/><span>{["1ST","2ND","3RD"][i]}</span></div><img src={p.imageUrl} alt={p.caption||"Ranked photo"}/><div className="podium-details"><strong>{p.average.toFixed(1)}<small> / 10</small></strong><span>{p.votes} community votes</span></div></div>)}</div>:<div className="empty-state compact"><Trophy size={30}/><h3>The podium is waiting.</h3><p>Photos need at least {leaderboard?.minVotes||3} votes to qualify. Be part of the first ratings.</p></div>}
          <div className="ranking-header"><h3>ALL ENTRIES</h3><span>{leaderboard?.photos?.length||0} PHOTOS</span></div>
          <div className="ranking-list">{(leaderboard?.photos||[]).map(p=><div className="rank-row" key={p.id}><span className="rank-number">#{String(p.rank).padStart(2,"0")}</span><img src={p.imageUrl} alt="Entry thumbnail"/><div className="rank-caption"><strong>{p.caption||"Untitled moment"}</strong><span>{p.qualified?"Qualified":"Needs more votes"} · {p.votes} votes</span></div><div className="rank-score"><strong>{p.average.toFixed(1)}</strong><span>/ 10</span></div></div>)}</div>
          <p className="fine-print">Unqualified entries are listed for transparency but cannot claim a podium place. Scores are averages of submitted ratings.</p>
        </motion.section>}
        {tab==="profile"&&<motion.section key="profile" className="profile-section" initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-8}}><div className="eyebrow">YOUR ANONYMOUS IDENTITY</div><h2>Stay low-key.</h2><p className="muted">No account, email or public profile. Your browser session is your key to voting history.</p><form className="alias-card" onSubmit={saveAlias}><label className="field-label">DISPLAY NAME <span>OPTIONAL · MAX 24 CHARACTERS</span><input value={alias} maxLength={24} onChange={e=>setAlias(e.target.value)} placeholder={me?.handle||"Random handle assigned"}/></label><button className="primary-button">Save display name</button><div className="privacy-note"><ShieldCheck size={14}/> Session ID: {sessionId.slice(0,8)}… · Stored in this browser only.</div></form></motion.section>}
      </AnimatePresence>
    </main>
    <footer className="footer"><span>WEEKLY ARENA © 2026</span><span>BUILT FOR THE COMMUNITY <span className="footer-dot">✳</span></span></footer>
    <nav className="mobile-nav"><button className={tab==="feed"?"active":""} onClick={()=>setTab("feed")}><Sparkles/><span>Rate</span></button><button className={tab==="upload"?"active":""} onClick={()=>setTab("upload")}><ImagePlus/><span>Upload</span></button><button className={tab==="board"?"active":""} onClick={()=>setTab("board")}><Trophy/><span>Scores</span></button></nav>
  </div>;
}
export default App;
