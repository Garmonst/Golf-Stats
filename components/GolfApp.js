import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Flag, MapPin, Target, TrendingUp, Plus, Check, X, ChevronRight,
  ChevronLeft, Save, Trash2, Navigation, Trophy, BarChart3,
  Settings as SettingsIcon, Circle, CheckCircle2, AlertTriangle,
  Sparkles, Loader2, Edit3
} from "lucide-react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar
} from "recharts";

/* ============================= CONSTANTS ============================= */

const CLUBS = ["Driver","3W","5W","Hybrid","3I","4I","5I","6I","7I","8I","9I","PW","GW","SW","LW","Putter"];
const RESULT_OPTIONS = ["FIR","GIR","Missed Left","Missed Right","Missed Short","Missed Long","Trees","Bunker","Water","OB","Lost Ball","Punch Shot"];
const PENALTY_RESULTS = ["Water","OB","Lost Ball"];
const STRIKES = ["Perfect","Good","Chunky","Topped","Shanked","Hooked","Sliced"];
const TEE_COLORS = { Black:"#1A1A1A", Blue:"#3059A8", White:"#E9E9E4", Yellow:"#E0C23B", Red:"#C1443C", Green:"#3E8E5D" };

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371, dLat = (lat2 - lat1) * Math.PI / 180, dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function defaultHoles(n) {
  return Array.from({ length: n }, (_, i) => ({
    number: i + 1,
    par: 4,
    index: i + 1,
  }));
}

function scoreLabel(score, par) {
  const d = score - par;
  if (score === 1) return "Hole in one";
  if (d <= -2) return "Eagle";
  if (d === -1) return "Birdie";
  if (d === 0) return "Par";
  if (d === 1) return "Bogey";
  if (d === 2) return "Double";
  return `+${d}`;
}
function scoreColor(score, par) {
  const d = score - par;
  if (d <= -1) return "var(--fresh)";
  if (d === 0) return "var(--ink)";
  if (d === 1) return "var(--sand-deep)";
  return "var(--flag)";
}
function toYards(shot) {
  if (shot.distanceToPin === "" || shot.distanceToPin == null) return 0;
  const v = parseFloat(shot.distanceToPin);
  if (isNaN(v)) return 0;
  return shot.unit === "ft" ? v / 3 : v;
}

/* ============================= STORAGE (Google Sheets via API routes) ============================= */

async function loadData() {
  const res = await fetch("/api/data");
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to load data (${res.status})`);
  }
  return res.json();
}
async function saveData(data) {
  const res = await fetch("/api/data", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to save data (${res.status})`);
  }
}

// Debounce so rapid edits (e.g. typing yardages) don't hammer the Sheets API.
function useDebouncedPersist(delay = 700) {
  const timer = useRef(null);
  const [saveState, setSaveState] = useState("idle"); // idle | saving | saved | error
  const [saveError, setSaveError] = useState(null);
  const trigger = useCallback((data) => {
    if (timer.current) clearTimeout(timer.current);
    setSaveState("saving");
    timer.current = setTimeout(async () => {
      try {
        await saveData(data);
        setSaveState("saved");
        setSaveError(null);
      } catch (e) {
        setSaveState("error");
        setSaveError(e.message);
      }
    }, delay);
  }, [delay]);
  return { trigger, saveState, saveError };
}

/* ============================= ROOT APP ============================= */

export default function GolfApp() {
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [courses, setCourses] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [settings, setSettings] = useState({ handicapIndex: null });
  const [tab, setTab] = useState("play");
  const [activeRound, setActiveRound] = useState(null);
  const { trigger: persist, saveState, saveError } = useDebouncedPersist();

  useEffect(() => {
    loadData()
      .then((d) => {
        setCourses(d.courses || []);
        setRounds(d.rounds || []);
        setSettings(d.settings || { handicapIndex: null });
        setReady(true);
      })
      .catch((e) => {
        setLoadError(e.message);
        setReady(true);
      });
  }, []);

  const updateCourses = (updater) => {
    setCourses((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      persist({ courses: next, rounds, settings });
      return next;
    });
  };
  const updateRounds = (updater) => {
    setRounds((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      persist({ courses, rounds: next, settings });
      return next;
    });
  };
  const updateSettings = (updater) => {
    setSettings((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      persist({ courses, rounds, settings: next });
      return next;
    });
  };

  if (!ready) {
    return (
      <Shell>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", gap: 10, color: "var(--fairway-deep)" }}>
          <Loader2 className="spin" size={20} />
          <span style={{ fontFamily: "var(--font-body)" }}>Reading the yardage book…</span>
        </div>
        <GlobalStyle />
      </Shell>
    );
  }

  if (loadError) {
    return (
      <Shell>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: 10, padding: 24, textAlign: "center", color: "var(--flag)" }}>
          <AlertTriangle size={28} />
          <div style={{ fontFamily: "var(--font-display)", fontWeight: 600, fontSize: 16, color: "var(--ink)" }}>Couldn't reach your Google Sheet</div>
          <div style={{ fontSize: 13, color: "var(--muted)" }}>{loadError}</div>
          <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Check your .env.local credentials against README.md, then reload.</div>
        </div>
        <GlobalStyle />
      </Shell>
    );
  }

  return (
    <Shell>
      {activeRound ? (
        <PlayFlow
          round={activeRound}
          setRound={setActiveRound}
          onFinish={(finishedRound) => {
            updateRounds((prev) => [...prev, finishedRound]);
            setActiveRound(null);
          }}
          onExit={() => setActiveRound(null)}
        />
      ) : (
        <>
          <TopBar tab={tab} saveState={saveState} saveError={saveError} />
          <div className="content">
            {tab === "play" && (
              <PlayHome courses={courses} onStart={setActiveRound} rounds={rounds} />
            )}
            {tab === "stats" && <StatsView rounds={rounds} />}
            {tab === "courses" && <CoursesView courses={courses} setCourses={updateCourses} rounds={rounds} />}
            {tab === "progress" && (
              <ProgressView rounds={rounds} settings={settings} setSettings={updateSettings} />
            )}
          </div>
          <BottomNav tab={tab} setTab={setTab} />
        </>
      )}
      <GlobalStyle />
    </Shell>
  );
}

function Shell({ children }) {
  return (
    <div className="gt-app">
      {children}
    </div>
  );
}

function TopBar({ tab, saveState, saveError }) {
  const titles = { play: "Play", stats: "Statistics", courses: "Courses", progress: "Progress" };
  return (
    <div className="topbar">
      <div className="topbar-mark"><Flag size={16} strokeWidth={2.5} /></div>
      <div className="topbar-title">{titles[tab]}</div>
      <div className="topbar-save" title={saveError || ""}>
        {saveState === "saving" && <><Loader2 size={13} className="spin" /> Saving…</>}
        {saveState === "saved" && <><Check size={13} /> Saved to Sheets</>}
        {saveState === "error" && <><AlertTriangle size={13} /> Save failed</>}
      </div>
    </div>
  );
}

function BottomNav({ tab, setTab }) {
  const items = [
    { id: "play", label: "Play", icon: Flag },
    { id: "stats", label: "Stats", icon: BarChart3 },
    { id: "courses", label: "Courses", icon: MapPin },
    { id: "progress", label: "Progress", icon: TrendingUp },
  ];
  return (
    <div className="bottomnav">
      {items.map(({ id, label, icon: Icon }) => (
        <button key={id} className={"nav-btn" + (tab === id ? " active" : "")} onClick={() => setTab(id)}>
          <Icon size={20} strokeWidth={tab === id ? 2.4 : 1.8} />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

/* ============================= PLAY HOME ============================= */

function PlayHome({ courses, onStart, rounds }) {
  const [showSetup, setShowSetup] = useState(false);

  if (showSetup || courses.length === 0) {
    return (
      <RoundSetup
        courses={courses}
        onCancel={() => setShowSetup(false)}
        onBegin={(round) => { onStart(round); setShowSetup(false); }}
      />
    );
  }

  const lastRounds = [...rounds].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5);

  return (
    <div className="stack">
      <button className="cta-start" onClick={() => setShowSetup(true)}>
        <Flag size={22} strokeWidth={2.2} />
        <div>
          <div className="cta-start-title">Start a round</div>
          <div className="cta-start-sub">Pick a course, choose your tee, go</div>
        </div>
        <ChevronRight size={20} />
      </button>

      <div className="section-label">Recent rounds</div>
      {lastRounds.length === 0 && <EmptyState text="No rounds logged yet. Play one to see it here." />}
      {lastRounds.map((r) => {
        const parTotal = r.holes.reduce((s, h) => s + h.par, 0);
        const scoreTotal = r.holes.reduce((s, h) => s + (h.score || 0), 0);
        const toPar = scoreTotal - parTotal;
        return (
          <div key={r.id} className="round-row">
            <div className="round-row-flag"><Flag size={14} /></div>
            <div className="round-row-body">
              <div className="round-row-course">{r.courseName}</div>
              <div className="round-row-meta">{r.teeName} tee · {new Date(r.date).toLocaleDateString()}</div>
            </div>
            <div className="round-row-score">
              <span className="big-num">{scoreTotal}</span>
              <span className="to-par" style={{ color: toPar <= 0 ? "var(--fresh)" : "var(--flag)" }}>
                {toPar === 0 ? "E" : toPar > 0 ? `+${toPar}` : toPar}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RoundSetup({ courses, onCancel, onBegin }) {
  const [courseId, setCourseId] = useState(courses[0]?.id || "");
  const [teeName, setTeeName] = useState(courses[0]?.tees?.[0]?.name || "");
  const course = courses.find((c) => c.id === courseId);

  useEffect(() => {
    if (course && !course.tees.find((t) => t.name === teeName)) {
      setTeeName(course.tees?.[0]?.name || "");
    }
  }, [courseId]); // eslint-disable-line

  if (courses.length === 0) {
    return (
      <div className="stack">
        <EmptyState text="Add a course first, then come back to start a round." icon={MapPin} />
        <div className="hint">Go to the Courses tab to set one up — takes a couple of minutes and you'll only do it once per course.</div>
      </div>
    );
  }

  const begin = () => {
    if (!course) return;
    const tee = course.tees.find((t) => t.name === teeName) || course.tees[0];
    const holes = course.holes.map((h) => ({
      number: h.number,
      par: h.par,
      index: h.index,
      yardage: tee?.yardages?.[h.number - 1] || 0,
      shots: [],
      complete: false,
    }));
    onBegin({
      id: uid(),
      courseId: course.id,
      courseName: course.name,
      teeName: tee?.name || "—",
      date: new Date().toISOString(),
      holes,
      currentHoleIdx: 0,
    });
  };

  return (
    <div className="stack">
      {courses.length > 0 && (
        <button className="link-btn" onClick={onCancel}><ChevronLeft size={16} /> Back</button>
      )}
      <div className="section-label">Course</div>
      <div className="chip-grid">
        {courses.map((c) => (
          <button key={c.id} className={"chip-lg" + (c.id === courseId ? " active" : "")} onClick={() => setCourseId(c.id)}>
            {c.name}
          </button>
        ))}
      </div>

      {course && (
        <>
          <div className="section-label">Tee</div>
          <div className="chip-grid">
            {course.tees.map((t) => (
              <button
                key={t.name}
                className={"chip-lg tee-chip" + (t.name === teeName ? " active" : "")}
                onClick={() => setTeeName(t.name)}
                style={{ "--dot": TEE_COLORS[t.color] || t.color }}
              >
                <span className="tee-dot" />
                {t.name}
              </button>
            ))}
          </div>
          <div className="course-summary-card">
            <div><span className="cs-num">{course.holes.length}</span><span className="cs-lbl">holes</span></div>
            <div><span className="cs-num">{course.holes.reduce((s,h)=>s+h.par,0)}</span><span className="cs-lbl">par</span></div>
            <div><span className="cs-num">{course.tees.find(t=>t.name===teeName)?.yardages?.reduce((a,b)=>a+(b||0),0) || 0}</span><span className="cs-lbl">yards</span></div>
          </div>
          <button className="cta-solid" onClick={begin}>
            Begin round <ChevronRight size={18} />
          </button>
        </>
      )}
    </div>
  );
}

/* ============================= PLAY FLOW (SHOT ENTRY) ============================= */

function PlayFlow({ round, setRound, onFinish, onExit }) {
  const [phase, setPhase] = useState("hole"); // hole | scorecard
  const holeIdx = round.currentHoleIdx;
  const hole = round.holes[holeIdx];

  const [draft, setDraft] = useState(freshDraft(hole, 0));

  function freshDraft(h, shotIdx) {
    return {
      club: null,
      distanceToPin: shotIdx === 0 ? String(h.yardage || "") : "",
      unit: "yds",
      results: [],
      strike: null,
      note: "",
    };
  }

  useEffect(() => {
    setDraft(freshDraft(hole, hole.shots.length));
  }, [holeIdx]); // eslint-disable-line

  const toggleResult = (r) => {
    setDraft((d) => ({ ...d, results: d.results.includes(r) ? d.results.filter((x) => x !== r) : [...d.results, r] }));
  };

  const commitShot = (holedOut) => {
    if (!draft.club) return;
    const shot = { ...draft, id: uid() };
    const newShots = [...hole.shots, shot];
    let newHoles = round.holes.map((h, i) => (i === holeIdx ? { ...h, shots: newShots } : h));

    if (holedOut) {
      newHoles = newHoles.map((h, i) => {
        if (i !== holeIdx) return h;
        const withDistances = computeTraveled(newShots);
        return { ...h, shots: withDistances, complete: true, score: withDistances.length, putts: withDistances.filter((s) => s.club === "Putter").length };
      });
      setRound({ ...round, holes: newHoles });
      setPhase("holeComplete");
    } else {
      setRound({ ...round, holes: newHoles });
      setDraft(freshDraft(hole, newShots.length));
    }
  };

  const goNextHole = () => {
    if (holeIdx + 1 < round.holes.length) {
      setRound({ ...round, currentHoleIdx: holeIdx + 1 });
      setPhase("hole");
    } else {
      setPhase("scorecard");
    }
  };

  if (phase === "holeComplete") {
    const h = round.holes[holeIdx];
    return (
      <div className="hole-complete">
        <div className="hc-flag"><Flag size={28} strokeWidth={2} /></div>
        <div className="hc-score" style={{ color: scoreColor(h.score, h.par) }}>{h.score}</div>
        <div className="hc-label">{scoreLabel(h.score, h.par)} on hole {h.number} · par {h.par}</div>
        <div className="hc-sub">{h.putts} putt{h.putts === 1 ? "" : "s"}</div>
        <button className="cta-solid" onClick={goNextHole}>
          {holeIdx + 1 < round.holes.length ? "Next hole" : "Finish round"} <ChevronRight size={18} />
        </button>
        <button className="link-btn" onClick={() => setPhase("hole")}>Edit this hole</button>
      </div>
    );
  }

  if (phase === "scorecard") {
    return <Scorecard round={round} onSave={() => onFinish(round)} onExit={onExit} />;
  }

  const shotNum = hole.shots.length + 1;
  const isTee = shotNum === 1;

  return (
    <div className="shot-entry">
      <div className="se-topbar">
        <button className="icon-btn" onClick={onExit}><X size={18} /></button>
        <div className="se-progress">
          {round.holes.map((h, i) => (
            <span key={i} className={"se-dot" + (i === holeIdx ? " current" : h.complete ? " done" : "")} />
          ))}
        </div>
        <button className="icon-btn" onClick={() => setPhase("scorecard")}><Trophy size={16} /></button>
      </div>

      <div className="hole-banner">
        <div className="hole-banner-num">HOLE {hole.number}</div>
        <div className="hole-banner-meta">PAR {hole.par} · IDX {hole.index} · {hole.yardage} YDS</div>
      </div>

      <div className="shot-path">
        {hole.shots.map((s, i) => (
          <React.Fragment key={i}>
            <div className="path-node done">{i === 0 ? <Flag size={12} /> : <Circle size={8} fill="currentColor" />}</div>
            <div className="path-line done" />
          </React.Fragment>
        ))}
        <div className="path-node current">{shotNum}</div>
      </div>

      <div className="shot-card">
        <div className="shot-card-head">SHOT {shotNum}{isTee ? " · TEE SHOT" : ""}</div>

        <div className="field-label">Distance to pin</div>
        {isTee ? (
          <div className="tee-shot-pill"><Flag size={14} /> Tee shot · {hole.yardage} yds</div>
        ) : (
          <div className="dist-input-row">
            <input
              className="dist-input"
              type="number"
              inputMode="numeric"
              placeholder={draft.unit === "ft" ? "e.g. 8" : "e.g. 143"}
              value={draft.distanceToPin}
              onChange={(e) => setDraft((d) => ({ ...d, distanceToPin: e.target.value }))}
            />
            <div className="unit-toggle">
              <button className={draft.unit === "yds" ? "active" : ""} onClick={() => setDraft((d) => ({ ...d, unit: "yds" }))}>yds</button>
              <button className={draft.unit === "ft" ? "active" : ""} onClick={() => setDraft((d) => ({ ...d, unit: "ft" }))}>ft</button>
            </div>
          </div>
        )}

        <div className="field-label">Club</div>
        <div className="club-grid">
          {CLUBS.map((c) => (
            <button key={c} className={"club-btn" + (draft.club === c ? " active" : "")} onClick={() => setDraft((d) => ({ ...d, club: c, unit: c === "Putter" ? "ft" : d.unit }))}>
              {c}
            </button>
          ))}
        </div>

        <div className="field-label">Result</div>
        <div className="result-grid">
          {RESULT_OPTIONS.map((r) => (
            <button key={r} className={"result-chip" + (draft.results.includes(r) ? " active" : "")} onClick={() => toggleResult(r)}>
              {draft.results.includes(r) && <Check size={12} strokeWidth={3} />} {r}
            </button>
          ))}
        </div>

        <div className="field-label">Strike</div>
        <div className="strike-row">
          {STRIKES.map((s) => (
            <button key={s} className={"strike-chip" + (draft.strike === s ? " active" : "")} onClick={() => setDraft((d) => ({ ...d, strike: s }))}>
              {s}
            </button>
          ))}
        </div>

        <input
          className="note-input"
          placeholder="Note (optional) — e.g. bad lie, wind into"
          value={draft.note}
          onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
        />

        <div className="shot-actions">
          <button className="cta-ghost" disabled={!draft.club} onClick={() => commitShot(false)}>
            Next shot <ChevronRight size={16} />
          </button>
          <button className="cta-solid" disabled={!draft.club} onClick={() => commitShot(true)}>
            Holed out <Flag size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

function computeTraveled(shots) {
  return shots.map((s, i) => {
    const cur = toYards(s);
    const next = i < shots.length - 1 ? toYards(shots[i + 1]) : 0;
    const traveled = i < shots.length - 1 ? Math.max(cur - next, 0) : cur;
    return { ...s, traveledYards: traveled };
  });
}

function Scorecard({ round, onSave, onExit }) {
  const front = round.holes.slice(0, 9);
  const back = round.holes.slice(9);
  const total = (arr, key) => arr.reduce((s, h) => s + (h[key] || 0), 0);
  const scoreTotal = total(round.holes, "score");
  const parTotal = total(round.holes, "par");
  const puttsTotal = total(round.holes, "putts");
  const toPar = scoreTotal - parTotal;

  const Row = ({ h }) => (
    <div className="sc-row">
      <div className="sc-cell hole">{h.number}</div>
      <div className="sc-cell">{h.par}</div>
      <div className="sc-cell score" style={{ color: scoreColor(h.score || 0, h.par) }}>{h.score || "–"}</div>
      <div className="sc-cell">{h.shots?.some(s=>s.results.includes("FIR")) ? "✓" : (h.par===3?"—":(h.shots?.some(s=>s.results.includes("Missed Left")||s.results.includes("Missed Right"))?"✗":"—"))}</div>
      <div className="sc-cell">{h.shots?.some(s=>s.results.includes("GIR")) ? "✓" : "✗"}</div>
      <div className="sc-cell">{h.putts ?? "–"}</div>
    </div>
  );

  return (
    <div className="scorecard-view">
      <div className="se-topbar">
        <button className="icon-btn" onClick={onExit}><X size={18} /></button>
        <div className="topbar-title" style={{fontSize:14}}>Scorecard</div>
        <div style={{width:34}} />
      </div>
      <div className="sc-total-banner">
        <div className="sc-total-num">{scoreTotal}</div>
        <div className="sc-total-sub">
          <div>{round.courseName}</div>
          <div className="muted">{toPar === 0 ? "Even par" : toPar > 0 ? `${toPar} over par` : `${Math.abs(toPar)} under par`} · {puttsTotal} putts</div>
        </div>
      </div>

      {[["Front 9", front], ["Back 9", back]].filter(([,a])=>a.length>0).map(([label, arr]) => (
        <div key={label} className="sc-block">
          <div className="section-label">{label} <span className="muted">· {total(arr,"score")} ({total(arr,"score")-total(arr,"par")>=0?"+":""}{total(arr,"score")-total(arr,"par")})</span></div>
          <div className="sc-row sc-head">
            <div className="sc-cell hole">Hole</div><div className="sc-cell">Par</div><div className="sc-cell">Score</div>
            <div className="sc-cell">FIR</div><div className="sc-cell">GIR</div><div className="sc-cell">Putts</div>
          </div>
          {arr.map((h) => <Row key={h.number} h={h} />)}
        </div>
      ))}

      <button className="cta-solid" onClick={onSave}><Save size={18} /> Save round</button>
    </div>
  );
}

/* ============================= COURSES ============================= */

function CoursesView({ courses, setCourses, rounds }) {
  const [editing, setEditing] = useState(null); // course object being edited, or "new"
  const [locating, setLocating] = useState(false);

  if (editing) {
    return (
      <CourseEditor
        initial={editing === "new" ? null : editing}
        onCancel={() => setEditing(null)}
        onSave={(c) => {
          setCourses((prev) => {
            const exists = prev.find((p) => p.id === c.id);
            return exists ? prev.map((p) => (p.id === c.id ? c : p)) : [...prev, c];
          });
          setEditing(null);
        }}
        onDelete={(id) => {
          setCourses((prev) => prev.filter((c) => c.id !== id));
          setEditing(null);
        }}
      />
    );
  }

  const useGps = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        alert(`Location captured (${latitude.toFixed(3)}, ${longitude.toFixed(3)}). Add or edit a course below and it'll be sorted by distance from here.`);
        window.__gtLastLoc = { latitude, longitude };
      },
      () => setLocating(false),
      { timeout: 8000 }
    );
  };

  const loc = window.__gtLastLoc;
  const sorted = loc
    ? [...courses].sort((a, b) => {
        const da = a.lat ? haversineKm(loc.latitude, loc.longitude, a.lat, a.lon) : Infinity;
        const db = b.lat ? haversineKm(loc.latitude, loc.longitude, b.lat, b.lon) : Infinity;
        return da - db;
      })
    : courses;

  return (
    <div className="stack">
      <button className="cta-outline" onClick={useGps} disabled={locating}>
        <Navigation size={16} /> {locating ? "Finding you…" : "Use GPS to sort nearby courses"}
      </button>
      <div className="hint">Course data isn't pulled from the internet in this version — add a course once and it's saved to your Google Sheet for every future round. GPS just helps sort your saved list by distance. You can also open the sheet directly any time to browse or bulk-edit your raw data.</div>

      <button className="cta-solid" onClick={() => setEditing("new")}><Plus size={18} /> Add a course</button>

      {sorted.length === 0 && <EmptyState text="No courses yet. Add your home course to get started." icon={MapPin} />}
      {sorted.map((c) => {
        const roundsHere = rounds.filter((r) => r.courseId === c.id).length;
        return (
          <button key={c.id} className="course-row" onClick={() => setEditing(c)}>
            <div className="course-row-icon"><Flag size={16} /></div>
            <div className="course-row-body">
              <div className="course-row-name">{c.name}</div>
              <div className="course-row-meta">{c.holes.length} holes · par {c.holes.reduce((s,h)=>s+h.par,0)} · {c.tees.length} tee{c.tees.length===1?"":"s"} · {roundsHere} round{roundsHere===1?"":"s"} played</div>
            </div>
            <Edit3 size={15} className="muted" />
          </button>
        );
      })}
    </div>
  );
}

function CourseEditor({ initial, onCancel, onSave, onDelete }) {
  const [name, setName] = useState(initial?.name || "");
  const [numHoles, setNumHoles] = useState(initial?.holes?.length || 18);
  const [holes, setHoles] = useState(initial?.holes || defaultHoles(18));
  const [tees, setTees] = useState(initial?.tees || [{ name: "White", color: "White", yardages: Array(18).fill(0) }]);
  const [lat, setLat] = useState(initial?.lat || null);
  const [lon, setLon] = useState(initial?.lon || null);

  const setNumHolesAndResize = (n) => {
    setNumHoles(n);
    setHoles((prev) => {
      const arr = [...prev];
      while (arr.length < n) arr.push({ number: arr.length + 1, par: 4, index: arr.length + 1 });
      return arr.slice(0, n);
    });
    setTees((prev) => prev.map((t) => {
      const y = [...t.yardages];
      while (y.length < n) y.push(0);
      return { ...t, yardages: y.slice(0, n) };
    }));
  };

  const updateHole = (i, field, val) => {
    setHoles((prev) => prev.map((h, idx) => (idx === i ? { ...h, [field]: val } : h)));
  };
  const updateTeeYardage = (teeIdx, holeIdx, val) => {
    setTees((prev) => prev.map((t, idx) => idx === teeIdx ? { ...t, yardages: t.yardages.map((y, hi) => hi === holeIdx ? Number(val) || 0 : y) } : t));
  };
  const addTee = () => {
    const used = tees.map((t) => t.name);
    const options = Object.keys(TEE_COLORS).filter((c) => !used.includes(c));
    const name = options[0] || `Tee ${tees.length + 1}`;
    setTees((prev) => [...prev, { name, color: name, yardages: Array(numHoles).fill(0) }]);
  };

  const captureGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setLat(pos.coords.latitude);
      setLon(pos.coords.longitude);
    });
  };

  const save = () => {
    if (!name.trim() || tees.length === 0) return;
    onSave({ id: initial?.id || uid(), name: name.trim(), holes, tees, lat, lon });
  };

  return (
    <div className="stack">
      <button className="link-btn" onClick={onCancel}><ChevronLeft size={16} /> Back</button>

      <div className="field-label">Course name</div>
      <input className="text-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Riverside Golf Club" />

      <button className="cta-outline small" onClick={captureGps}>
        <Navigation size={14} /> {lat ? `Location saved (${lat.toFixed(3)}, ${lon.toFixed(3)})` : "Tag this course's location (optional)"}
      </button>

      <div className="field-label">Number of holes</div>
      <div className="chip-grid">
        {[9, 18].map((n) => (
          <button key={n} className={"chip-lg" + (numHoles === n ? " active" : "")} onClick={() => setNumHolesAndResize(n)}>{n} holes</button>
        ))}
      </div>

      <div className="section-label">Par & stroke index</div>
      <div className="hole-table">
        <div className="hole-table-row head"><div>Hole</div><div>Par</div><div>Index</div></div>
        {holes.map((h, i) => (
          <div className="hole-table-row" key={i}>
            <div>{h.number}</div>
            <div>
              <select value={h.par} onChange={(e) => updateHole(i, "par", Number(e.target.value))}>
                {[3,4,5,6].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <input type="number" min={1} max={numHoles} value={h.index} onChange={(e) => updateHole(i, "index", Number(e.target.value))} />
            </div>
          </div>
        ))}
      </div>

      <div className="section-label">Tees</div>
      {tees.map((t, ti) => (
        <div key={ti} className="tee-block">
          <div className="tee-block-head">
            <select value={t.name} onChange={(e) => setTees((prev) => prev.map((tt, idx) => idx === ti ? { ...tt, name: e.target.value, color: e.target.value } : tt))}>
              {Object.keys(TEE_COLORS).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {tees.length > 1 && (
              <button className="icon-btn small" onClick={() => setTees((prev) => prev.filter((_, idx) => idx !== ti))}><Trash2 size={14} /></button>
            )}
          </div>
          <div className="yardage-grid">
            {t.yardages.map((y, hi) => (
              <div key={hi} className="yardage-cell">
                <span>{hi + 1}</span>
                <input type="number" value={y || ""} placeholder="0" onChange={(e) => updateTeeYardage(ti, hi, e.target.value)} />
              </div>
            ))}
          </div>
        </div>
      ))}
      <button className="cta-outline small" onClick={addTee}><Plus size={14} /> Add tee</button>

      <button className="cta-solid" onClick={save}><Save size={18} /> Save course</button>
      {initial && (
        <button className="cta-danger" onClick={() => { if (confirm("Delete this course? This won't delete past rounds.")) onDelete(initial.id); }}>
          <Trash2 size={16} /> Delete course
        </button>
      )}
    </div>
  );
}

/* ============================= STATISTICS ============================= */

function StatsView({ rounds }) {
  const stats = useMemo(() => computeStats(rounds), [rounds]);

  if (rounds.length === 0) {
    return <EmptyState text="Play a round to start building your statistics." icon={BarChart3} />;
  }

  return (
    <div className="stack">
      <div className="stat-grid">
        <StatTile label="Rounds" value={stats.roundCount} />
        <StatTile label="Avg score" value={stats.avgScore.toFixed(1)} />
        <StatTile label="FIR %" value={`${stats.firPct}%`} />
        <StatTile label="GIR %" value={`${stats.girPct}%`} />
        <StatTile label="Putts / round" value={stats.avgPutts.toFixed(1)} />
        <StatTile label="Penalties / round" value={stats.avgPenalties.toFixed(1)} />
      </div>

      {stats.problems.length > 0 && (
        <>
          <div className="section-label">Your problem areas</div>
          {stats.problems.map((p, i) => (
            <div key={i} className="problem-row" style={{ borderColor: p.level === "red" ? "var(--flag)" : "var(--sand-deep)" }}>
              <AlertTriangle size={16} color={p.level === "red" ? "var(--flag)" : "var(--sand-deep)"} />
              <div>
                <div className="problem-title">{p.title}</div>
                <div className="problem-detail">{p.detail}</div>
              </div>
            </div>
          ))}
        </>
      )}

      {stats.strengths.length > 0 && (
        <>
          <div className="section-label">Your strengths</div>
          {stats.strengths.map((p, i) => (
            <div key={i} className="problem-row" style={{ borderColor: "var(--fresh)" }}>
              <Sparkles size={16} color="var(--fresh)" />
              <div>
                <div className="problem-title">{p.title}</div>
                <div className="problem-detail">{p.detail}</div>
              </div>
            </div>
          ))}
        </>
      )}

      <div className="section-label">Putting</div>
      <div className="stat-grid">
        <StatTile label="1-putt %" value={`${stats.putt1Pct}%`} />
        <StatTile label="2-putt %" value={`${stats.putt2Pct}%`} />
        <StatTile label="3-putt+ %" value={`${stats.putt3Pct}%`} />
        <StatTile label="Putts per GIR" value={stats.puttsPerGir.toFixed(2)} />
        <StatTile label="Avg 1st putt dist" value={`${stats.avgFirstPutt.toFixed(1)} ft`} />
        <StatTile label="3-putts / round" value={stats.threePuttsPerRound.toFixed(2)} />
      </div>

      <div className="section-label">Club performance</div>
      <div className="club-table">
        <div className="club-table-row head">
          <div>Club</div><div>Shots</div><div>Avg dist</div><div>Acc %</div>
        </div>
        {stats.clubRows.map((c) => (
          <div className="club-table-row" key={c.club}>
            <div>{c.club}</div>
            <div>{c.count}</div>
            <div>{c.avgDist ? `${Math.round(c.avgDist)} yds` : "—"}</div>
            <div>{c.accPct != null ? `${c.accPct}%` : "—"}</div>
          </div>
        ))}
      </div>

      <div className="section-label">Course history</div>
      {stats.courseRows.map((c) => (
        <div key={c.courseName} className="course-hist-row">
          <div className="course-hist-name">{c.courseName}</div>
          <div className="course-hist-meta">
            {c.rounds} round{c.rounds===1?"":"s"} · avg {c.avgScore.toFixed(1)} · best {c.best} · FIR {c.firPct}% · GIR {c.girPct}%
          </div>
        </div>
      ))}
    </div>
  );
}

function StatTile({ label, value }) {
  return (
    <div className="stat-tile">
      <div className="stat-tile-value">{value}</div>
      <div className="stat-tile-label">{label}</div>
    </div>
  );
}

function computeStats(rounds) {
  const allHoles = rounds.flatMap((r) => r.holes.filter((h) => h.complete || h.score));
  const allShots = allHoles.flatMap((h) => (h.shots || []).map((s) => ({ ...s, par: h.par, holeNumber: h.number })));

  const roundCount = rounds.length;
  const totalScore = allHoles.reduce((s, h) => s + (h.score || 0), 0);
  const totalPar = allHoles.reduce((s, h) => s + h.par, 0);
  const avgScore = roundCount ? rounds.reduce((s, r) => s + r.holes.reduce((a, h) => a + (h.score || 0), 0), 0) / roundCount : 0;

  const drivingHoles = allHoles.filter((h) => h.par >= 4);
  const firHit = drivingHoles.filter((h) => h.shots?.[0]?.results.includes("FIR")).length;
  const firPct = drivingHoles.length ? Math.round((firHit / drivingHoles.length) * 100) : 0;

  const girHit = allHoles.filter((h) => h.shots?.some((s) => s.results.includes("GIR"))).length;
  const girPct = allHoles.length ? Math.round((girHit / allHoles.length) * 100) : 0;

  const totalPutts = allHoles.reduce((s, h) => s + (h.putts || 0), 0);
  const avgPutts = roundCount ? totalPutts / roundCount : 0;

  const penaltyShots = allShots.filter((s) => s.results.some((r) => PENALTY_RESULTS.includes(r))).length;
  const avgPenalties = roundCount ? penaltyShots / roundCount : 0;

  const puttCounts = allHoles.map((h) => h.putts || 0);
  const holesWithPutts = puttCounts.filter((p) => p > 0);
  const putt1 = holesWithPutts.filter((p) => p === 1).length;
  const putt2 = holesWithPutts.filter((p) => p === 2).length;
  const putt3 = holesWithPutts.filter((p) => p >= 3).length;
  const denom = holesWithPutts.length || 1;
  const putt1Pct = Math.round((putt1 / denom) * 100);
  const putt2Pct = Math.round((putt2 / denom) * 100);
  const putt3Pct = Math.round((putt3 / denom) * 100);
  const puttsPerGir = girHit ? allHoles.filter(h=>h.shots?.some(s=>s.results.includes("GIR"))).reduce((s,h)=>s+(h.putts||0),0) / girHit : 0;
  const threePuttsPerRound = roundCount ? putt3 / roundCount : 0;

  const firstPutts = allHoles.map((h) => (h.shots || []).find((s) => s.club === "Putter")).filter(Boolean);
  const avgFirstPutt = firstPutts.length ? firstPutts.reduce((s, p) => s + toYards(p) * 3, 0) / firstPutts.length : 0;

  const clubMap = {};
  allShots.forEach((s) => {
    if (!s.club) return;
    if (!clubMap[s.club]) clubMap[s.club] = { shots: [], accNum: 0, accDenom: 0 };
    clubMap[s.club].shots.push(s);
  });
  const clubRows = CLUBS.filter((c) => clubMap[c]).map((club) => {
    const data = clubMap[club].shots.filter((s) => !s.results.includes("Punch Shot"));
    const dists = data.map((s) => s.traveledYards).filter((d) => d > 0);
    const avgDist = dists.length ? dists.reduce((a, b) => a + b, 0) / dists.length : null;
    let accPct = null;
    if (club === "Putter") {
      accPct = null;
    } else {
      const relevant = data.filter((s) => s.results.some((r) => ["FIR","GIR","Missed Left","Missed Right","Missed Short","Missed Long"].includes(r)));
      const good = relevant.filter((s) => s.results.includes("FIR") || s.results.includes("GIR")).length;
      accPct = relevant.length ? Math.round((good / relevant.length) * 100) : null;
    }
    return { club, count: clubMap[club].shots.length, avgDist, accPct };
  });

  const courseNames = [...new Set(rounds.map((r) => r.courseName))];
  const courseRows = courseNames.map((name) => {
    const rs = rounds.filter((r) => r.courseName === name);
    const scores = rs.map((r) => r.holes.reduce((s, h) => s + (h.score || 0), 0));
    const holesC = rs.flatMap((r) => r.holes);
    const drivingC = holesC.filter((h) => h.par >= 4);
    const firC = drivingC.filter((h) => h.shots?.[0]?.results.includes("FIR")).length;
    const girC = holesC.filter((h) => h.shots?.some((s) => s.results.includes("GIR"))).length;
    return {
      courseName: name,
      rounds: rs.length,
      avgScore: scores.reduce((a, b) => a + b, 0) / (scores.length || 1),
      best: Math.min(...scores),
      firPct: drivingC.length ? Math.round((firC / drivingC.length) * 100) : 0,
      girPct: holesC.length ? Math.round((girC / holesC.length) * 100) : 0,
    };
  });

  // Problem / strength detection
  const problems = [];
  const strengths = [];

  const approachShots = allShots.filter((s) => s.club && s.club !== "Putter" && s.club !== "Driver");
  const bucket = (lo, hi) => {
    const inBucket = allHoles.filter((h) => {
      const approach = (h.shots || []).find((s, i) => i > 0 && s.club !== "Putter" && toYards(s) >= lo && toYards(s) < hi);
      return !!approach;
    });
    if (inBucket.length < 3) return null;
    const hits = inBucket.filter((h) => h.shots.some((s) => s.results.includes("GIR"))).length;
    return { pct: Math.round((hits / inBucket.length) * 100), n: inBucket.length };
  };
  const b150 = bucket(125, 175);
  if (b150 && b150.pct < 35) problems.push({ level: "red", title: `Approach shots 125–175 yards`, detail: `GIR ${b150.pct}% from this range across ${b150.n} holes.` });
  else if (b150 && b150.pct > 60) strengths.push({ title: `Approach shots 125–175 yards`, detail: `GIR ${b150.pct}% — a real strength.` });

  if (holesWithPutts.length >= 6 && putt3Pct > 15) {
    problems.push({ level: putt3Pct > 25 ? "red" : "orange", title: "3-putting", detail: `${putt3Pct}% of holes, averaging ${threePuttsPerRound.toFixed(1)} three-putts per round.` });
  } else if (holesWithPutts.length >= 6 && putt1Pct > 25) {
    strengths.push({ title: "One-putting", detail: `You one-putt ${putt1Pct}% of holes.` });
  }

  const driverShots = allShots.filter((s) => s.club === "Driver");
  if (driverShots.length >= 6) {
    const missLeft = driverShots.filter((s) => s.results.includes("Missed Left")).length;
    const missRight = driverShots.filter((s) => s.results.includes("Missed Right")).length;
    const misses = missLeft + missRight;
    if (misses >= 4) {
      const rightPct = Math.round((missRight / misses) * 100);
      if (rightPct >= 65) problems.push({ level: "orange", title: "Driver misses right", detail: `${rightPct}% of your driver misses go right.` });
      else if (rightPct <= 35) problems.push({ level: "orange", title: "Driver misses left", detail: `${100 - rightPct}% of your driver misses go left.` });
    }
  }

  const par3s = allHoles.filter((h) => h.par === 3);
  if (par3s.length >= 3) {
    const avg = par3s.reduce((s, h) => s + (h.score || 0), 0) / par3s.length;
    if (avg - 3 > 0.6) problems.push({ level: "orange", title: "Par 3s", detail: `Averaging ${avg.toFixed(1)} against par 3.` });
    else if (avg - 3 < 0.15) strengths.push({ title: "Par 3s", detail: `Averaging ${avg.toFixed(1)} — right around par.` });
  }
  const par5s = allHoles.filter((h) => h.par === 5);
  if (par5s.length >= 3) {
    const avg = par5s.reduce((s, h) => s + (h.score || 0), 0) / par5s.length;
    if (avg - 5 < 0.3) strengths.push({ title: "Par 5s", detail: `Averaging ${avg.toFixed(1)} — a scoring opportunity you're taking.` });
  }

  return {
    roundCount, avgScore, firPct, girPct, avgPutts, avgPenalties,
    putt1Pct, putt2Pct, putt3Pct, puttsPerGir, avgFirstPutt, threePuttsPerRound,
    clubRows, courseRows, problems, strengths,
  };
}

/* ============================= PROGRESS ============================= */

function ProgressView({ rounds, settings, setSettings }) {
  const sorted = [...rounds].sort((a, b) => new Date(a.date) - new Date(b.date));
  const scoreData = sorted.map((r, i) => {
    const score = r.holes.reduce((s, h) => s + (h.score || 0), 0);
    const par = r.holes.reduce((s, h) => s + h.par, 0);
    return { round: i + 1, score, toPar: score - par, date: new Date(r.date).toLocaleDateString() };
  });
  const firGirData = sorted.map((r, i) => {
    const holes = r.holes;
    const driving = holes.filter((h) => h.par >= 4);
    const fir = driving.filter((h) => h.shots?.[0]?.results.includes("FIR")).length;
    const gir = holes.filter((h) => h.shots?.some((s) => s.results.includes("GIR"))).length;
    return { round: i + 1, FIR: driving.length ? Math.round((fir/driving.length)*100) : 0, GIR: holes.length ? Math.round((gir/holes.length)*100) : 0 };
  });

  const last10 = scoreData.slice(-10);
  const last10Avg = last10.length ? last10.reduce((s, d) => s + d.score, 0) / last10.length : 0;

  return (
    <div className="stack">
      <div className="section-label">Handicap</div>
      <div className="handicap-card">
        <div className="field-label" style={{ marginTop: 0 }}>Handicap index</div>
        <input
          className="text-input"
          type="number"
          step="0.1"
          value={settings.handicapIndex ?? ""}
          placeholder="e.g. 12.4"
          onChange={(e) => setSettings((prev) => ({ ...prev, handicapIndex: e.target.value === "" ? null : Number(e.target.value) }))}
        />
        {last10.length > 0 && (
          <div className="handicap-stats">
            <div><span className="cs-num">{last10Avg.toFixed(1)}</span><span className="cs-lbl">last 10 avg</span></div>
            {settings.handicapIndex != null && (
              <div><span className="cs-num">{(last10Avg - (scoreData[0] ? sorted[0].holes.reduce((s,h)=>s+h.par,0) : 72) - 0).toFixed(1) === "NaN" ? "—" : (last10Avg - (sorted.length? sorted[sorted.length-1].holes.reduce((s,h)=>s+h.par,0):72)).toFixed(1)}</span><span className="cs-lbl">vs par avg</span></div>
            )}
          </div>
        )}
      </div>

      {rounds.length < 2 ? (
        <EmptyState text="Log a couple more rounds to start seeing trends." icon={TrendingUp} />
      ) : (
        <>
          <div className="section-label">Score over time</div>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={scoreData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis dataKey="round" tick={{ fontSize: 11, fill: "var(--muted)" }} />
                <YAxis tick={{ fontSize: 11, fill: "var(--muted)" }} domain={["dataMin - 2", "dataMax + 2"]} />
                <Tooltip contentStyle={{ fontFamily: "var(--font-body)", fontSize: 12, borderRadius: 8, border: "1px solid var(--line)" }} />
                <Line type="monotone" dataKey="score" stroke="var(--fairway)" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="section-label">FIR / GIR trend</div>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={firGirData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis dataKey="round" tick={{ fontSize: 11, fill: "var(--muted)" }} />
                <YAxis tick={{ fontSize: 11, fill: "var(--muted)" }} domain={[0, 100]} />
                <Tooltip contentStyle={{ fontFamily: "var(--font-body)", fontSize: 12, borderRadius: 8, border: "1px solid var(--line)" }} />
                <Line type="monotone" dataKey="FIR" stroke="var(--sand-deep)" strokeWidth={2} dot={{ r: 2 }} />
                <Line type="monotone" dataKey="GIR" stroke="var(--fresh)" strokeWidth={2} dot={{ r: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </div>
  );
}

/* ============================= SHARED BITS ============================= */

function EmptyState({ text, icon: Icon = Flag }) {
  return (
    <div className="empty-state">
      <Icon size={26} strokeWidth={1.6} />
      <div>{text}</div>
    </div>
  );
}

/* ============================= STYLE ============================= */

function GlobalStyle() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500;600&display=swap');

      .gt-app {
        --ink: #16241C;
        --muted: #6B7A6F;
        --paper: #F6F7F1;
        --card: #FFFFFF;
        --fairway: #1F5E3C;
        --fairway-deep: #123B27;
        --fresh: #2E8B57;
        --sand: #E7C77E;
        --sand-deep: #B8862F;
        --flag: #C1443C;
        --sky: #4A7FA6;
        --line: #E1E4DA;
        --font-display: 'Space Grotesk', sans-serif;
        --font-body: 'Inter', sans-serif;
        --font-mono: 'IBM Plex Mono', monospace;

        font-family: var(--font-body);
        color: var(--ink);
        background: var(--paper);
        height: 100vh;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        position: relative;
      }
      @media (min-width: 481px) {
        .gt-app { max-height: 900px; margin-top: 4vh; border-radius: 20px; box-shadow: 0 8px 40px rgba(0,0,0,0.25); }
      }
      .gt-app * { box-sizing: border-box; }
      .spin { animation: spin 1s linear infinite; }
      @keyframes spin { to { transform: rotate(360deg); } }

      .topbar {
        display: flex; align-items: center; gap: 10px;
        padding: 16px 18px 12px;
        background: var(--fairway-deep);
        color: #fff;
        flex-shrink: 0;
      }
      .topbar-mark {
        width: 28px; height: 28px; border-radius: 8px;
        background: var(--fresh);
        display: flex; align-items: center; justify-content: center;
      }
      .topbar-title { font-family: var(--font-display); font-weight: 600; font-size: 18px; letter-spacing: -0.01em; flex: 1; }
      .topbar-save { display: flex; align-items: center; gap: 4px; font-size: 11px; opacity: 0.85; white-space: nowrap; }

      .content { flex: 1; overflow-y: auto; padding: 16px 16px 90px; }
      .stack { display: flex; flex-direction: column; gap: 12px; }

      .bottomnav {
        position: absolute; bottom: 0; left: 0; right: 0;
        display: flex; background: var(--card);
        border-top: 1px solid var(--line);
        padding: 6px 6px calc(6px + env(safe-area-inset-bottom, 0px));
      }
      .nav-btn {
        flex: 1; display: flex; flex-direction: column; align-items: center; gap: 3px;
        padding: 8px 4px; background: none; border: none; cursor: pointer;
        color: var(--muted); font-family: var(--font-body); font-size: 11px; font-weight: 600;
        border-radius: 10px;
      }
      .nav-btn.active { color: var(--fairway-deep); background: rgba(46,139,87,0.1); }

      .section-label {
        font-family: var(--font-display); font-weight: 600; font-size: 12.5px;
        text-transform: uppercase; letter-spacing: 0.06em; color: var(--fairway-deep);
        margin-top: 4px;
      }
      .section-label .muted { text-transform: none; letter-spacing: 0; font-weight: 500; color: var(--muted); }
      .hint { font-size: 12.5px; color: var(--muted); line-height: 1.5; }
      .muted { color: var(--muted); }

      .cta-start {
        display: flex; align-items: center; gap: 14px;
        background: var(--fairway); color: #fff; border: none; border-radius: 16px;
        padding: 18px; cursor: pointer; text-align: left;
      }
      .cta-start-title { font-family: var(--font-display); font-weight: 600; font-size: 16px; }
      .cta-start-sub { font-size: 12.5px; opacity: 0.85; margin-top: 2px; }

      .cta-solid, .cta-outline, .cta-ghost, .cta-danger {
        display: flex; align-items: center; justify-content: center; gap: 8px;
        font-family: var(--font-body); font-weight: 600; font-size: 14.5px;
        padding: 13px; border-radius: 12px; cursor: pointer; border: none;
      }
      .cta-solid { background: var(--fairway); color: #fff; }
      .cta-solid:disabled { opacity: 0.4; }
      .cta-outline { background: transparent; border: 1.5px solid var(--fairway); color: var(--fairway-deep); }
      .cta-outline.small { padding: 9px; font-size: 13px; }
      .cta-ghost { background: var(--card); border: 1.5px solid var(--line); color: var(--ink); flex: 1; }
      .cta-ghost:disabled { opacity: 0.4; }
      .cta-danger { background: transparent; color: var(--flag); border: 1.5px solid var(--flag); }

      .link-btn {
        display: flex; align-items: center; gap: 4px; background: none; border: none;
        color: var(--fairway-deep); font-family: var(--font-body); font-weight: 600; font-size: 13.5px;
        cursor: pointer; padding: 4px 0; align-self: flex-start;
      }
      .icon-btn {
        width: 34px; height: 34px; border-radius: 10px; border: none;
        background: rgba(255,255,255,0.12); color: #fff; display: flex; align-items: center; justify-content: center;
        cursor: pointer;
      }
      .icon-btn.small { width: 26px; height: 26px; background: var(--paper); color: var(--flag); }

      .round-row, .course-row {
        display: flex; align-items: center; gap: 12px;
        background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 12px 14px;
        text-align: left; cursor: pointer; width: 100%;
      }
      .round-row-flag, .course-row-icon {
        width: 32px; height: 32px; border-radius: 9px; background: var(--paper); color: var(--fairway);
        display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      }
      .round-row-body, .course-row-body { flex: 1; min-width: 0; }
      .round-row-course, .course-row-name { font-weight: 600; font-size: 14.5px; }
      .round-row-meta, .course-row-meta { font-size: 12px; color: var(--muted); margin-top: 2px; }
      .round-row-score { display: flex; align-items: baseline; gap: 6px; font-family: var(--font-mono); }
      .big-num { font-size: 20px; font-weight: 600; }
      .to-par { font-size: 12px; font-weight: 600; }

      .chip-grid { display: flex; flex-wrap: wrap; gap: 8px; }
      .chip-lg {
        padding: 10px 16px; border-radius: 11px; border: 1.5px solid var(--line);
        background: var(--card); font-weight: 600; font-size: 13.5px; cursor: pointer; color: var(--ink);
        display: flex; align-items: center; gap: 6px;
      }
      .chip-lg.active { border-color: var(--fairway); background: var(--fairway); color: #fff; }
      .tee-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--dot); border: 1px solid rgba(0,0,0,0.15); }

      .course-summary-card {
        display: flex; justify-content: space-around; background: var(--card);
        border: 1px solid var(--line); border-radius: 14px; padding: 14px;
      }
      .course-summary-card > div { display: flex; flex-direction: column; align-items: center; gap: 2px; }
      .cs-num { font-family: var(--font-mono); font-weight: 600; font-size: 19px; color: var(--fairway-deep); }
      .cs-lbl { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }

      .empty-state {
        display: flex; flex-direction: column; align-items: center; gap: 10px;
        padding: 40px 20px; color: var(--muted); text-align: center; font-size: 13.5px;
      }

      /* ---- Shot entry ---- */
      .shot-entry { display: flex; flex-direction: column; height: 100%; background: var(--paper); }
      .se-topbar { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; background: var(--fairway-deep); flex-shrink: 0; }
      .se-progress { display: flex; gap: 4px; }
      .se-dot { width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,0.25); }
      .se-dot.current { background: var(--sand); width: 8px; height: 8px; }
      .se-dot.done { background: var(--fresh); }

      .hole-banner { background: var(--fairway); color: #fff; padding: 14px 18px 16px; flex-shrink: 0; }
      .hole-banner-num { font-family: var(--font-display); font-size: 22px; font-weight: 700; letter-spacing: -0.01em; }
      .hole-banner-meta { font-family: var(--font-mono); font-size: 12px; opacity: 0.85; margin-top: 2px; }

      .shot-path { display: flex; align-items: center; padding: 14px 18px 4px; overflow-x: auto; flex-shrink: 0; }
      .path-node {
        width: 22px; height: 22px; border-radius: 50%; flex-shrink: 0;
        display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 700;
        background: var(--line); color: var(--muted);
      }
      .path-node.done { background: var(--fresh); color: #fff; }
      .path-node.current { background: var(--sand-deep); color: #fff; width: 26px; height: 26px; font-family: var(--font-mono); }
      .path-line { width: 16px; height: 2px; background: var(--line); flex-shrink: 0; }
      .path-line.done { background: var(--fresh); }

      .shot-card { flex: 1; overflow-y: auto; padding: 10px 18px 24px; }
      .shot-card-head { font-family: var(--font-display); font-weight: 600; font-size: 13px; color: var(--fairway-deep); letter-spacing: 0.03em; margin-bottom: 6px; }
      .field-label { font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; margin: 14px 0 6px; }

      .tee-shot-pill {
        display: inline-flex; align-items: center; gap: 6px;
        background: var(--fairway); color: #fff; padding: 10px 14px; border-radius: 10px;
        font-weight: 600; font-size: 14px; font-family: var(--font-mono);
      }
      .dist-input-row { display: flex; gap: 8px; }
      .dist-input {
        flex: 1; padding: 12px 14px; border-radius: 10px; border: 1.5px solid var(--line);
        font-family: var(--font-mono); font-size: 17px; font-weight: 600; color: var(--ink); background: var(--card);
      }
      .unit-toggle { display: flex; border: 1.5px solid var(--line); border-radius: 10px; overflow: hidden; }
      .unit-toggle button { padding: 0 14px; border: none; background: var(--card); font-weight: 600; font-size: 13px; color: var(--muted); cursor: pointer; }
      .unit-toggle button.active { background: var(--fairway); color: #fff; }

      .club-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px; }
      .club-btn {
        padding: 12px 4px; border-radius: 10px; border: 1.5px solid var(--line); background: var(--card);
        font-weight: 700; font-size: 13px; cursor: pointer; color: var(--ink); font-family: var(--font-mono);
      }
      .club-btn.active { background: var(--fairway-deep); border-color: var(--fairway-deep); color: #fff; }

      .result-grid { display: flex; flex-wrap: wrap; gap: 7px; }
      .result-chip {
        display: flex; align-items: center; gap: 4px;
        padding: 9px 12px; border-radius: 20px; border: 1.5px solid var(--line); background: var(--card);
        font-weight: 600; font-size: 12.5px; cursor: pointer; color: var(--ink);
      }
      .result-chip.active { background: var(--fresh); border-color: var(--fresh); color: #fff; }

      .strike-row { display: flex; flex-wrap: wrap; gap: 7px; }
      .strike-chip {
        padding: 9px 13px; border-radius: 10px; border: 1.5px solid var(--line); background: var(--card);
        font-weight: 600; font-size: 12.5px; cursor: pointer; color: var(--ink);
      }
      .strike-chip.active { background: var(--sand-deep); border-color: var(--sand-deep); color: #fff; }

      .note-input {
        width: 100%; margin-top: 14px; padding: 11px 13px; border-radius: 10px;
        border: 1.5px solid var(--line); font-size: 13.5px; background: var(--card); font-family: var(--font-body);
      }
      .shot-actions { display: flex; gap: 10px; margin-top: 18px; }
      .shot-actions .cta-solid { flex: 1; }

      .hole-complete {
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
        height: 100%; padding: 20px; text-align: center; background: var(--fairway-deep); color: #fff;
      }
      .hc-flag { margin-bottom: 6px; opacity: 0.9; }
      .hc-score { font-family: var(--font-display); font-size: 64px; font-weight: 700; line-height: 1; }
      .hc-label { font-size: 14.5px; font-weight: 600; }
      .hc-sub { font-size: 13px; opacity: 0.8; margin-bottom: 20px; }
      .hole-complete .cta-solid { background: var(--sand-deep); width: 100%; max-width: 280px; }
      .hole-complete .link-btn { color: rgba(255,255,255,0.8); margin-top: 4px; }

      /* ---- Scorecard ---- */
      .scorecard-view { display: flex; flex-direction: column; height: 100%; background: var(--paper); }
      .scorecard-view .content, .scorecard-view > .stack { overflow-y: auto; }
      .sc-total-banner { display: flex; align-items: center; gap: 16px; padding: 18px; background: var(--fairway); color: #fff; }
      .sc-total-num { font-family: var(--font-display); font-size: 42px; font-weight: 700; }
      .sc-total-sub { font-size: 13.5px; font-weight: 600; }
      .sc-total-sub .muted { color: rgba(255,255,255,0.75); font-weight: 500; font-size: 12.5px; }
      .sc-block { padding: 0 16px; margin-top: 10px; }
      .sc-row { display: grid; grid-template-columns: 0.7fr 0.7fr 0.9fr 0.7fr 0.7fr 0.8fr; padding: 9px 4px; border-bottom: 1px solid var(--line); font-family: var(--font-mono); font-size: 13px; }
      .sc-row.sc-head { font-family: var(--font-body); font-weight: 700; font-size: 10.5px; text-transform: uppercase; color: var(--muted); border-bottom: 2px solid var(--line); }
      .sc-cell { text-align: center; }
      .sc-cell.hole { font-weight: 700; }
      .sc-cell.score { font-weight: 700; font-size: 14px; }
      .scorecard-view .cta-solid { margin: 18px 16px 20px; }

      /* ---- Courses / editor ---- */
      .hole-table { border: 1px solid var(--line); border-radius: 12px; overflow: hidden; background: var(--card); }
      .hole-table-row { display: grid; grid-template-columns: 1fr 1fr 1fr; padding: 8px 12px; align-items: center; border-bottom: 1px solid var(--line); font-size: 13px; }
      .hole-table-row.head { font-weight: 700; font-size: 11px; text-transform: uppercase; color: var(--muted); background: var(--paper); }
      .hole-table-row select, .hole-table-row input {
        width: 100%; padding: 5px 6px; border-radius: 6px; border: 1px solid var(--line); font-family: var(--font-mono); font-size: 13px;
      }
      .tee-block { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 12px; }
      .tee-block-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
      .tee-block-head select { padding: 7px 10px; border-radius: 8px; border: 1px solid var(--line); font-weight: 600; }
      .yardage-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
      .yardage-cell { display: flex; flex-direction: column; align-items: center; gap: 2px; }
      .yardage-cell span { font-size: 9.5px; color: var(--muted); font-weight: 700; }
      .yardage-cell input { width: 100%; padding: 5px 2px; text-align: center; border-radius: 6px; border: 1px solid var(--line); font-family: var(--font-mono); font-size: 12px; }
      .text-input { padding: 12px 14px; border-radius: 10px; border: 1.5px solid var(--line); font-size: 14.5px; font-family: var(--font-body); background: var(--card); }

      /* ---- Stats ---- */
      .stat-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
      .stat-tile { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 12px 8px; text-align: center; }
      .stat-tile-value { font-family: var(--font-display); font-weight: 700; font-size: 19px; color: var(--fairway-deep); }
      .stat-tile-label { font-size: 10px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.03em; margin-top: 3px; }

      .problem-row { display: flex; gap: 10px; background: var(--card); border: 1px solid var(--line); border-left: 4px solid; border-radius: 10px; padding: 11px 13px; }
      .problem-title { font-weight: 700; font-size: 13.5px; }
      .problem-detail { font-size: 12px; color: var(--muted); margin-top: 2px; }

      .club-table, .course-hist-row { background: var(--card); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
      .club-table-row { display: grid; grid-template-columns: 1.1fr 0.8fr 1fr 0.8fr; padding: 9px 12px; border-bottom: 1px solid var(--line); font-family: var(--font-mono); font-size: 12.5px; align-items: center; }
      .club-table-row.head { font-family: var(--font-body); font-weight: 700; font-size: 10.5px; text-transform: uppercase; color: var(--muted); background: var(--paper); }
      .club-table-row:last-child { border-bottom: none; }
      .course-hist-row { padding: 12px 14px; margin-bottom: 8px; }
      .course-hist-name { font-weight: 700; font-size: 14px; }
      .course-hist-meta { font-size: 12px; color: var(--muted); margin-top: 3px; }

      /* ---- Progress ---- */
      .handicap-card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 14px; }
      .handicap-stats { display: flex; gap: 24px; margin-top: 12px; }
      .handicap-stats > div { display: flex; flex-direction: column; gap: 2px; }
      .chart-box { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 10px 4px; }
    `}</style>
  );
}
