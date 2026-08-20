import { google } from "googleapis";

const SHEET_ID = process.env.GOOGLE_SHEET_ID;

const TABS = {
  courses: { name: "Courses", headers: ["id", "name", "lat", "lon", "holesJson", "teesJson"] },
  rounds: { name: "Rounds", headers: ["id", "courseId", "courseName", "teeName", "date"] },
  holes: { name: "Holes", headers: ["roundId", "number", "par", "index", "yardage", "score", "putts", "complete"] },
  shots: { name: "Shots", headers: ["roundId", "holeNumber", "shotIndex", "club", "distanceToPin", "unit", "results", "strike", "note", "traveledYards"] },
  settings: { name: "Settings", headers: ["key", "value"] },
};

function getAuth() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = (process.env.GOOGLE_PRIVATE_KEY || "").replace(/\\n/g, "\n");
  if (!email || !key || !SHEET_ID) {
    throw new Error(
      "Missing Google Sheets credentials. Set GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, and GOOGLE_SHEET_ID in your .env.local (see README.md)."
    );
  }
  return new google.auth.JWT({
    email,
    key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
}

function getSheetsClient() {
  return google.sheets({ version: "v4", auth: getAuth() });
}

/** Makes sure every tab in TABS exists with the right header row. Safe to call every time. */
export async function ensureTabs() {
  const sheets = getSheetsClient();
  const meta = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID });
  const existing = new Set(meta.data.sheets.map((s) => s.properties.title));

  const toAdd = Object.values(TABS).filter((t) => !existing.has(t.name));
  if (toAdd.length > 0) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SHEET_ID,
      requestBody: {
        requests: toAdd.map((t) => ({ addSheet: { properties: { title: t.name } } })),
      },
    });
  }

  // Write header rows (harmless if already correct)
  await Promise.all(
    Object.values(TABS).map((t) =>
      sheets.spreadsheets.values.update({
        spreadsheetId: SHEET_ID,
        range: `${t.name}!A1:${colLetter(t.headers.length)}1`,
        valueInputOption: "RAW",
        requestBody: { values: [t.headers] },
      })
    )
  );
}

function colLetter(n) {
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - m) / 26);
  }
  return s;
}

async function readTab(sheets, tabKey) {
  const t = TABS[tabKey];
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SHEET_ID,
    range: `${t.name}!A2:${colLetter(t.headers.length)}100000`,
  });
  const rows = res.data.values || [];
  return rows
    .filter((r) => r.some((c) => c !== undefined && c !== ""))
    .map((r) => {
      const obj = {};
      t.headers.forEach((h, i) => (obj[h] = r[i] !== undefined ? r[i] : ""));
      return obj;
    });
}

async function writeTab(sheets, tabKey, rows) {
  const t = TABS[tabKey];
  // Clear everything below the header first, then write fresh rows.
  await sheets.spreadsheets.values.clear({
    spreadsheetId: SHEET_ID,
    range: `${t.name}!A2:${colLetter(t.headers.length)}100000`,
  });
  if (rows.length === 0) return;
  const values = rows.map((r) => t.headers.map((h) => (r[h] === undefined || r[h] === null ? "" : r[h])));
  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${t.name}!A2:${colLetter(t.headers.length)}${rows.length + 1}`,
    valueInputOption: "RAW",
    requestBody: { values },
  });
}

/** Reads the whole spreadsheet and reconstructs { courses, rounds, settings } for the app. */
export async function readAll() {
  await ensureTabs();
  const sheets = getSheetsClient();
  const [courseRows, roundRows, holeRows, shotRows, settingRows] = await Promise.all([
    readTab(sheets, "courses"),
    readTab(sheets, "rounds"),
    readTab(sheets, "holes"),
    readTab(sheets, "shots"),
    readTab(sheets, "settings"),
  ]);

  const courses = courseRows.map((c) => ({
    id: c.id,
    name: c.name,
    lat: c.lat ? Number(c.lat) : null,
    lon: c.lon ? Number(c.lon) : null,
    holes: safeParse(c.holesJson, []),
    tees: safeParse(c.teesJson, []),
  }));

  const shotsByRoundHole = {};
  shotRows.forEach((s) => {
    const key = `${s.roundId}::${s.holeNumber}`;
    if (!shotsByRoundHole[key]) shotsByRoundHole[key] = [];
    shotsByRoundHole[key].push({
      club: s.club,
      distanceToPin: s.distanceToPin,
      unit: s.unit || "yds",
      results: s.results ? s.results.split("|").filter(Boolean) : [],
      strike: s.strike || null,
      note: s.note || "",
      traveledYards: s.traveledYards ? Number(s.traveledYards) : 0,
      _idx: Number(s.shotIndex) || 0,
    });
  });
  Object.values(shotsByRoundHole).forEach((arr) => arr.sort((a, b) => a._idx - b._idx));

  const holesByRound = {};
  holeRows.forEach((h) => {
    if (!holesByRound[h.roundId]) holesByRound[h.roundId] = [];
    const key = `${h.roundId}::${h.number}`;
    holesByRound[h.roundId].push({
      number: Number(h.number),
      par: Number(h.par),
      index: Number(h.index),
      yardage: Number(h.yardage) || 0,
      score: h.score ? Number(h.score) : undefined,
      putts: h.putts ? Number(h.putts) : undefined,
      complete: h.complete === "true" || h.complete === true,
      shots: shotsByRoundHole[key] || [],
    });
  });
  Object.values(holesByRound).forEach((arr) => arr.sort((a, b) => a.number - b.number));

  const rounds = roundRows.map((r) => ({
    id: r.id,
    courseId: r.courseId,
    courseName: r.courseName,
    teeName: r.teeName,
    date: r.date,
    holes: holesByRound[r.id] || [],
  }));

  const settings = {};
  settingRows.forEach((s) => {
    settings[s.key] = safeParse(s.value, s.value);
  });
  if (settings.handicapIndex !== undefined && settings.handicapIndex !== "") {
    settings.handicapIndex = Number(settings.handicapIndex);
  } else {
    settings.handicapIndex = null;
  }

  return { courses, rounds, settings };
}

/** Overwrites the whole spreadsheet with the app's current in-memory state. */
export async function writeAll(data) {
  await ensureTabs();
  const sheets = getSheetsClient();

  const courseRows = (data.courses || []).map((c) => ({
    id: c.id,
    name: c.name,
    lat: c.lat ?? "",
    lon: c.lon ?? "",
    holesJson: JSON.stringify(c.holes || []),
    teesJson: JSON.stringify(c.tees || []),
  }));

  const roundRows = [];
  const holeRows = [];
  const shotRows = [];
  (data.rounds || []).forEach((r) => {
    roundRows.push({ id: r.id, courseId: r.courseId, courseName: r.courseName, teeName: r.teeName, date: r.date });
    (r.holes || []).forEach((h) => {
      holeRows.push({
        roundId: r.id,
        number: h.number,
        par: h.par,
        index: h.index,
        yardage: h.yardage,
        score: h.score ?? "",
        putts: h.putts ?? "",
        complete: !!h.complete,
      });
      (h.shots || []).forEach((s, idx) => {
        shotRows.push({
          roundId: r.id,
          holeNumber: h.number,
          shotIndex: idx,
          club: s.club,
          distanceToPin: s.distanceToPin,
          unit: s.unit || "yds",
          results: (s.results || []).join("|"),
          strike: s.strike || "",
          note: s.note || "",
          traveledYards: s.traveledYards ?? "",
        });
      });
    });
  });

  const settingRows = Object.entries(data.settings || {}).map(([key, value]) => ({
    key,
    value: typeof value === "object" ? JSON.stringify(value) : String(value ?? ""),
  }));

  await Promise.all([
    writeTab(sheets, "courses", courseRows),
    writeTab(sheets, "rounds", roundRows),
    writeTab(sheets, "holes", holeRows),
    writeTab(sheets, "shots", shotRows),
    writeTab(sheets, "settings", settingRows),
  ]);
}

function safeParse(str, fallback) {
  if (str === undefined || str === null || str === "") return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}
