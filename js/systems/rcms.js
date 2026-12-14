// ============================================================
// systems/rcms.js
// RCMS 참여연구자 "화면 캡처" 읽기. RCMS는 엑셀 다운로드·복사가 안 돼서 캡처 이미지를 글자 인식(OCR)한다.
//
// 흐름: 캡처 이미지들 → (3배 확대·흑백) → tesseract 한글 인식 → 줄마다 "값의 모양"으로 해석
//       → 생년월일(+No.)로 여러 캡처의 같은 줄 합치기 → PMS 명단으로 이름 보정 → IRIS 와 같은 모양으로 변환
//
// 열 위치에 기대지 않는다: 사람마다 캡처 범위가 달라도, 머리줄이 없어도 읽을 수 있게.
//   - 1940~2014년 날짜 = 생년월일, 2015년 이후 날짜 두 개 = 참여시작일·참여종료일
//   - '내국인/외국인' 다음의 0~100 숫자 = 인건비계상률 (연평균 참여율)
//   - 생년월일 바로 앞의 한글 낱말 = 성명
//
// 우리 기관(한국전자통신연구원) 줄만 쓴다. RCMS 표는 기관 칸이 여러 줄에 걸쳐 합쳐져 있어서 기관명이
// 그 묶음의 가운데 한 줄에만 찍힌다. 그래서 (1) 줄에 다른 기관명이 찍혀 있거나 (2) 캡처에 다른 기관이
// 보이는데 PMS 명단에 없는 이름이면 "다른 기관" 줄로 따로 모은다 (지우지 않음 — 확인표에서 다시 넣을 수 있음).
//
// 한 사람이 참여기간별로 두 줄 이상일 수 있다 (예: 4~7월 35%, 8~12월 30%). 생년월일만 같다고 합치지 않고,
// No. 가 같거나 참여기간이 같을 때만 "같은 줄을 여러 캡처에서 찍은 것"으로 보고 합친다.
// 모든 처리는 브라우저 안에서만 한다 (tesseract 엔진·한글 데이터도 이 사이트 파일).
// ============================================================

window.RcmsOcr = (() => {
  const VP = "js/vendor/tesseract/";
  const P = window.Period;

  // ---------- OCR ----------
  let workerPromise = null;
  function getWorker() {
    if (!workerPromise) {
      workerPromise = (async () => {
        const w = await Tesseract.createWorker("kor", 1, {
          workerPath: VP + "worker.min.js", corePath: VP + "core", langPath: VP + "lang",
          workerBlobURL: false, gzip: true,
        });
        await w.setParameters({ preserve_interword_spaces: "1", tessedit_pageseg_mode: "6" });
        return w;
      })();
    }
    return workerPromise;
  }

  async function preprocess(file, scale = 3) {
    const bmp = await createImageBitmap(file);
    const c = document.createElement("canvas");
    c.width = bmp.width * scale; c.height = bmp.height * scale;
    const g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const img = g.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = y < 150 ? 0 : 255; // 선택된 줄의 연한 파랑 배경도 흰색으로
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // 캡처 한 장 → 줄 텍스트 목록
  async function readImage(file) {
    const worker = await getWorker();
    const canvas = await preprocess(file);
    const { data } = await worker.recognize(canvas);
    return data.lines.map((l) => l.text.replace(/\s+/g, " ").trim()).filter(Boolean);
  }

  // ---------- 줄 해석 ----------
  const DATE_RE = /(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/g;
  const STOP = new Set(["한국전자통신연구원", "연구개발기관", "참여구분", "참여연구자", "과제책임자", "내국인", "외국인",
    "일반의무채용", "채용형태", "성명", "생년월일", "내/외국인구분", "인건비계상률", "참여시작일", "참여종료일"]);

  // 우리 기관 외의 기관명 (OCR이 띄어 읽거나 한두 글자 틀려도 잡히게 넓게)
  const ORG_RE = /\(주\)|㈜|주식회사|\(재\)|\(사\)|[가-힣]{2,}(?:대학교|산학협력단|재단|공사|연구원|연구소|센터|협회|병원)/;
  function isOurOrg(text) { return /전자통신/.test(text); }
  function otherOrgIn(text) {
    const m = text.match(ORG_RE);
    if (!m || isOurOrg(m[0])) return "";
    // "(주)" 같은 머리 뒤에 붙은 회사 이름 한 낱말까지만 (뒤의 '참여연구자' 등은 빼고)
    const tail = text.slice(m.index).match(/^(?:\(주\)|㈜|주식회사|\(재\)|\(사\))\s?[가-힣A-Za-z0-9]+/);
    return (tail ? tail[0] : m[0]).trim();
  }

  function parseLine(text) {
    const dates = [];
    let m;
    DATE_RE.lastIndex = 0;
    while ((m = DATE_RE.exec(text)) !== null) dates.push({ y: +m[1], m: +m[2], d: +m[3], idx: m.index, len: m[0].length, raw: m[0] });
    const birth = dates.find((d) => d.y >= 1940 && d.y <= 2014);
    const work = dates.filter((d) => d.y >= 2015);
    if (!birth && work.length < 2) return null; // 머리줄·제목 줄 등
    if (!birth && /~/.test(text)) return null;  // 과제선택 줄 (과제기간 "2026.04.01 ~ 2026.12.31")

    // 숫자 낱말(날짜 아닌 것)
    const noDates = text.replace(DATE_RE, " ");
    const tokens = noDates.split(/\s+/).filter(Boolean);
    const first = text.trim().split(/\s+/)[0];
    const no = /^\d{1,3}$/.test(first) ? Number(first) : null;

    // 계상률: 내/외국인 다음 숫자 → 없으면 생년월일과 시작일 사이의 마지막 숫자
    let rate = null;
    const fm = text.match(/(내국인|외국인)/);
    const foreign = fm ? fm[1] : "";
    const region = (() => {
      const from = fm ? fm.index + fm[0].length : (birth ? birth.idx + birth.len : 0);
      const to = work.length ? work[0].idx : text.length;
      return text.slice(from, to);
    })();
    const nums = (region.match(/\d{1,3}(?:\.\d{1,2})?/g) || []).map(Number).filter((n) => n >= 0 && n <= 100);
    if (nums.length) rate = nums[nums.length - 1];

    // 성명: 생년월일 바로 앞의 한글 낱말(2~5자, 기관·구분 낱말 제외)
    let name = "";
    const beforeBirth = birth ? text.slice(0, birth.idx) : text;
    const hangul = (beforeBirth.match(/[가-힣]{2,5}/g) || []).filter((w) => !STOP.has(w) && !/연구원$|기관$|연구자$|책임자$|임자$/.test(w));
    if (hangul.length) name = hangul[hangul.length - 1];
    const lead = /책임자|임자/.test(beforeBirth); // OCR이 '과제책임자'를 '과제색임자'로 읽기도 함

    void tokens;
    const orgText = birth ? text.slice(0, birth.idx) : text;
    return {
      no, name, lead, foreign, rate, otherOrg: otherOrgIn(orgText),
      birth: birth ? `${birth.y}.${String(birth.m).padStart(2, "0")}.${String(birth.d).padStart(2, "0")}` : "",
      start: work[0] ? `${work[0].y}.${String(work[0].m).padStart(2, "0")}.${String(work[0].d).padStart(2, "0")}` : "",
      end: work[1] ? `${work[1].y}.${String(work[1].m).padStart(2, "0")}.${String(work[1].d).padStart(2, "0")}` : "",
    };
  }

  // ---------- 과제 구분 ----------
  // 캡처 위쪽 "과제선택" 줄의 과제번호 (예: "99887701 0/1 ○○부 … 2026.04.01 ~ 2026.12.31 …")
  function projectHeader(lines) {
    for (const t of lines || []) {
      if (!/~/.test(t) && !/과제선택/.test(t)) continue;
      const m = t.match(/(RS-\d{4}-\d{5,10}|(?<![\d.])\d{8,}(?![\d.]))/);
      if (m) return m[1];
    }
    return "";
  }

  // 캡처들을 과제별 묶음으로 나눈다 (올린 순서대로 본다). 반환: 캡처마다 묶음 키.
  //  - 과제번호가 찍힌 캡처는 그 번호의 묶음으로
  //  - 이미 있는 묶음과 같은 줄(생년월일·No.·계상률·기간)이 겹치면 그 묶음으로 (스크롤하며 겹쳐 찍은 캡처)
  //  - No. 1 줄이 다르면 새 과제의 첫 화면 → 새 묶음
  //  - 그 밖에는 바로 앞 캡처의 묶음에 이어 붙임
  //  - 사용자가 직접 옮긴 캡처(manual)는 그대로
  function assignBundles(images) {
    const bundles = [];
    let seq = 0, cur = null;
    // 같은 줄 = 생년월일·No.·계상률·기간이 모두 같음 (같은 연구실 과제끼리는 No.1 이 같은 사람일 수도 있어서)
    const sig = (r) => `${r.birth}|${r.no}|${r.rate}|${r.start}|${r.end}`;
    const make = (key, code) => { const b = { key: key || `b${++seq}`, code: code || "", sigs: new Set(), first: "", maxNo: 0 }; bundles.push(b); return b; };
    const add = (b, rows, code) => {
      if (code && !b.code) b.code = code;
      for (const r of rows) {
        if (r.no == null || !r.birth) continue;
        b.sigs.add(sig(r));
        if (r.no === 1 && !b.first) b.first = sig(r);
        b.maxNo = Math.max(b.maxNo, r.no);
      }
    };
    return images.map(({ rows = [], header = "", manual = "" }) => {
      let b = null;
      if (manual) b = bundles.find((x) => x.key === manual) || make(manual);
      if (!b && header) b = bundles.find((x) => x.code === header) || null;
      if (!b) b = bundles.find((x) => rows.some((r) => r.no != null && r.birth && x.sigs.has(sig(r)))) || null;
      if (!b && cur) {
        const one = rows.find((r) => r.no === 1 && r.birth);
        const restart = (one && ((cur.first && cur.first !== sig(one)) || (!cur.first && cur.maxNo > 1)))
          || (header && cur.code && cur.code !== header);
        if (!restart) b = cur;
      }
      if (!b) b = make("", header);
      add(b, rows, header);
      cur = b;
      return b.key;
    });
  }

  // ---------- 이름 보정 (자모 단위 거리) ----------
  const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ", JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ", JONG = " ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ";
  function jamo(s) {
    let out = "";
    for (const ch of s) {
      const c = ch.charCodeAt(0) - 0xac00;
      if (c < 0 || c > 11171) { out += ch; continue; }
      out += CHO[Math.floor(c / 588)] + JUNG[Math.floor((c % 588) / 28)] + (c % 28 ? JONG[c % 28] : "");
    }
    return out;
  }
  function lev(a, b) {
    const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    return dp[a.length][b.length];
  }
  function similarity(a, b) {
    const ja = jamo(a), jb = jamo(b);
    return 1 - lev(ja, jb) / Math.max(ja.length, jb.length, 1);
  }
  // PMS 이름 중 가장 비슷한 것 (확실할 때만)
  function bestName(ocrName, pmsNames) {
    if (!ocrName) return null;
    if (pmsNames.includes(ocrName)) return { name: ocrName, exact: true };
    const scored = pmsNames.map((n) => ({ n, s: similarity(ocrName, n) + (n.startsWith(ocrName) ? 0.15 : 0) })).sort((a, b) => b.s - a.s);
    if (!scored.length) return null;
    const [top, second] = scored;
    if (top.s >= 0.6 && (!second || top.s - second.s >= 0.1)) return { name: top.n, exact: false, score: top.s };
    return null;
  }

  // ---------- 여러 캡처 합치기 ----------
  // 같은 줄 = 생년월일이 같고 (No. 가 같거나, 참여시작일·종료일이 같음).
  // 생년월일만 같고 기간이 다르면 = 같은 사람의 다른 참여기간 → 따로 둔다.
  function sameRow(o, r) {
    if (!o.birth || o.birth !== r.birth) return false;
    if (o.no != null && r.no != null) return o.no === r.no;
    return !!(r.start && r.end && o.start === r.start && o.end === r.end);
  }

  function mergeRows(rowsPerImage, pmsNames) {
    const out = [];
    const orgsSeen = new Set();
    rowsPerImage.forEach((rows, imgIdx) => {
      for (const r of rows) {
        if (r.otherOrg) orgsSeen.add(r.otherOrg);
        const same = out.find((o) => sameRow(o, r));
        if (same) {
          same.sources.add(imgIdx + 1);
          if (r.name && !same.ocrNames.includes(r.name)) same.ocrNames.push(r.name);
          for (const k of ["rate", "start", "end", "foreign"]) {
            if (r[k] === null || r[k] === "") continue;
            if (same[k] === null || same[k] === "") same[k] = r[k];
            else if (String(same[k]) !== String(r[k])) (same.conflicts[k] = same.conflicts[k] || new Set([String(same[k])])).add(String(r[k]));
          }
          same.lead = same.lead || r.lead;
          same.otherOrg = same.otherOrg || r.otherOrg;
          if (same.no == null && r.no != null) same.no = r.no;
        } else {
          out.push({ ...r, ocrNames: r.name ? [r.name] : [], sources: new Set([imgIdx + 1]), conflicts: {} });
        }
      }
    });
    // 이름 정하기: 여러 캡처의 이름 중 PMS 명단에 그대로 있는 것 우선 → 없으면 가장 비슷한 PMS 이름
    for (const r of out) {
      const exact = r.ocrNames.find((n) => pmsNames.includes(n));
      if (exact) { r.name = exact; r.nameFixed = r.ocrNames.length > 1 && r.ocrNames.some((n) => n !== exact) ? r.ocrNames.filter((n) => n !== exact).join(", ") : ""; continue; }
      const best = r.ocrNames.map((n) => bestName(n, pmsNames)).filter(Boolean).sort((a, b) => (b.score || 1) - (a.score || 1))[0];
      if (best) { r.name = best.name; r.nameFixed = r.ocrNames.join(", "); }
      else { r.name = r.ocrNames[0] || ""; r.nameFixed = ""; r.nameUnknown = true; }
    }
    // 다른 기관 줄: 기관명이 그 줄에 찍혔거나, 다른 기관이 보이는 캡처에서 PMS 명단에 없는 이름
    const otherLabel = [...orgsSeen][0] || "";
    for (const r of out) {
      if (r.otherOrg) { r.excluded = r.otherOrg; continue; }
      if (orgsSeen.size && pmsNames.length && r.nameUnknown) r.excluded = otherLabel + " 추정";
    }
    // 같은 사람(생년월일+이름)의 여러 기간 줄은 붙여서: 사람은 가장 앞 No. 순, 사람 안에서는 시작일 순
    const personKey = (r) => `${r.birth}|${r.name}`;
    const firstNo = {};
    for (const r of out) {
      const k = personKey(r);
      firstNo[k] = Math.min(firstNo[k] ?? 999, r.no ?? 999);
    }
    out.sort((a, b) => (firstNo[personKey(a)] - firstNo[personKey(b)])
      || personKey(a).localeCompare(personKey(b))
      || String(a.start).localeCompare(String(b.start))
      || (a.no ?? 999) - (b.no ?? 999));
    const counts = {};
    for (const r of out) counts[personKey(r)] = (counts[personKey(r)] || 0) + 1;
    const seen = {};
    return out.map((r) => {
      const k = personKey(r);
      seen[k] = (seen[k] || 0) + 1;
      return {
        no: r.no, name: r.name, birth: r.birth, foreign: r.foreign, rate: r.rate, start: r.start, end: r.end, lead: r.lead,
        ocrNames: r.ocrNames, nameFixed: r.nameFixed || "", nameUnknown: !!r.nameUnknown,
        excluded: r.excluded || "",
        part: counts[k] > 1 ? { index: seen[k], count: counts[k] } : null,
        sources: [...r.sources], conflicts: Object.fromEntries(Object.entries(r.conflicts).map(([kk, v]) => [kk, [...v]])),
      };
    });
  }

  // ---------- 대조용 모양으로 (IRIS parse 결과와 같은 모양) ----------
  // 한 사람의 여러 기간 줄은 한 사람(기간 여러 개)으로 묶는다. 다른 기관으로 뺀 줄은 대조에서 제외.
  function toParsed(rows, meta = {}) {
    const byPerson = new Map();
    for (const r of rows.filter((x) => x.name && !x.excluded)) {
      const key = `${r.birth}|${r.name}`;
      if (!byPerson.has(key)) byPerson.set(key, []);
      byPerson.get(key).push(r);
    }
    const people = [...byPerson.values()].map((list, i) => {
      const periods = list.map((r) => {
        const start = P.parseDate(r.start), end = P.parseDate(r.end);
        const rate = Number(r.rate);
        return start && end && r.rate !== null && r.rate !== "" && Number.isFinite(rate) ? { start, end, rate } : null;
      }).filter(Boolean);
      const r = list[0];
      return {
        source: "RCMS", row: i + 1, seq: String(r.no ?? i + 1), name: r.name, org: "한국전자통신연구원",
        kind: "", role: list.some((x) => x.lead) ? "연구책임자" : "참여연구자", researcherNo: "", status: "",
        birth: r.birth, foreign: r.foreign, periods, months: P.expandToMonths(periods),
      };
    });
    const excluded = rows.filter((x) => x.excluded);
    const otherOrgCounts = {};
    for (const x of excluded) { const k = x.excluded.replace(/ 추정$/, ""); otherOrgCounts[k] = (otherOrgCounts[k] || 0) + 1; }
    if (!people.length) return { ok: false, error: "RCMS 캡처에서 참여연구자를 읽지 못했어요. 표가 보이게 다시 캡처해 주세요." };
    return {
      ok: true,
      meta: { system: "RCMS", avgOnly: true, totalCount: people.length + excluded.length, targetCount: people.length, otherOrgCounts, ...meta },
      people, others: [],
    };
  }

  return { readImage, parseLine, mergeRows, toParsed, bestName, similarity, projectHeader, assignBundles };
})();
