// ============================================================
// ui/rcms-ui.js
// RCMS 캡처 화면: 캡처 목록 → 글자 인식 진행 → 과제별 묶음 → 묶음마다 확인표(고칠 수 있음)
//                → 묶음마다 대조용 가상 파일(type "RCMS") 하나
//
// RCMS 는 과제마다 따로 캡처한다. 여러 과제 캡처를 한꺼번에 올리면 과제선택 줄의 과제번호 / No. 순서로
// 과제별 묶음을 나누고(RcmsOcr.assignBundles), 틀리면 캡처 아래 선택창으로 다른 묶음에 옮길 수 있다.
//
// 확인표에서 고친 값이 곧 대조에 쓰인다. 노란 칸 = 사람이 한 번 봐야 하는 칸
//  (PMS 명단으로 이름을 고친 칸 / 캡처마다 값이 달랐던 칸 / 비어 있는 칸)
// ============================================================

window.RcmsUi = (() => {
  // 배포 직후 브라우저에 옛 state.js 가 캐시돼 있어도 깨지지 않게 묶음 칸을 보장
  const S = () => { const r = AppState.state.rcms; if (!r.bundles) r.bundles = {}; return r; };
  let imgSeq = 1;
  let tesseractLoading = null;

  // tesseract.js 는 캡처를 처음 올릴 때만 불러온다 (첫 화면을 가볍게)
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve();
    if (!tesseractLoading) {
      tesseractLoading = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "js/vendor/tesseract/tesseract.min.js";
        s.onload = resolve;
        s.onerror = () => reject(new Error("글자 인식 엔진을 불러오지 못했어요"));
        document.head.appendChild(s);
      });
    }
    return tesseractLoading;
  }

  function pmsNames() {
    return [...new Set(AppState.filesOf("PMS").filter((f) => f.parsed && f.parsed.ok).flatMap((f) => f.parsed.people.map((p) => p.name)))];
  }

  async function addImages(files) {
    for (const file of files) {
      S().images.push({ id: imgSeq++, name: file.name, file, url: URL.createObjectURL(file), lines: null, status: "대기", manual: "" });
    }
    render();
    await runOcr();
  }

  async function runOcr() {
    if (S().busy) return;
    S().busy = true;
    try {
      await loadTesseract();
      for (const img of S().images) {
        if (img.lines) continue;
        img.status = "읽는 중";
        render();
        try {
          img.lines = await RcmsOcr.readImage(img.file);
          img.status = "완료";
        } catch (err) {
          console.error(err);
          img.lines = [];
          img.status = "실패";
        }
        rebuildRows();
      }
    } catch (err) {
      AppCore.error.show(err.message, "errorArea");
    } finally {
      S().busy = false;
      rebuildRows();
    }
  }

  // ---------- 묶음 ----------
  // 캡처마다 묶음 키를 다시 정한다 (사용자가 옮긴 캡처는 그대로)
  function assign() {
    const done = S().images.filter((i) => i.lines);
    const keys = RcmsOcr.assignBundles(done.map((i) => ({
      rows: i.lines.map(RcmsOcr.parseLine).filter(Boolean),
      header: RcmsOcr.projectHeader(i.lines),
      manual: i.manual,
    })));
    done.forEach((img, n) => { img.bundle = keys[n]; img.header = RcmsOcr.projectHeader(img.lines); });
  }

  function bundleKeys() {
    const keys = [];
    for (const i of S().images) if (i.bundle && !keys.includes(i.bundle)) keys.push(i.bundle);
    return keys;
  }

  function bundleLabel(key) {
    const code = (S().images.find((i) => i.bundle === key && i.header) || {}).header;
    return code ? `RCMS ${code}` : `RCMS 과제 ${bundleKeys().indexOf(key) + 1}`;
  }

  // 캡처별 줄 → 묶음별로 합치기 → 확인표 행. 사용자가 고친 묶음은 그 묶음 캡처가 바뀔 때만 다시 만든다.
  function rebuildRows(force = false) {
    assign();
    const names = pmsNames();
    const next = {};
    for (const key of bundleKeys()) {
      const imgs = S().images.filter((i) => i.bundle === key && i.lines);
      const sig = imgs.map((i) => i.id).join(",");
      const prev = S().bundles[key];
      if (prev && prev.edited && prev.sig === sig && !force) { next[key] = prev; continue; }
      next[key] = { rows: RcmsOcr.mergeRows(imgs.map((i) => i.lines.map(RcmsOcr.parseLine).filter(Boolean)), names), edited: false, sig };
    }
    S().bundles = next;
    sync();
  }

  // 확인표 → 대조용 가상 파일 (묶음마다 files 안의 type "RCMS" 항목 하나)
  function sync() {
    const st = AppState.state;
    const keys = Object.keys(S().bundles);
    st.files = st.files.filter((f) => f.type !== "RCMS" || keys.includes(f.bundle));
    for (const key of keys) {
      let entry = st.files.find((f) => f.type === "RCMS" && f.bundle === key);
      if (!entry) {
        entry = { id: AppState.nextFileId(), type: "RCMS", virtual: true, bundle: key, name: "", parsed: null };
        st.files.push(entry);
      }
      const n = S().images.filter((i) => i.bundle === key).length;
      entry.name = `${bundleLabel(key)} (캡처 ${n}장)`;
      const rows = S().bundles[key].rows;
      entry.parsed = rows.length ? RcmsOcr.toParsed(rows) : { ok: false, error: "아직 읽은 줄이 없어요" };
    }
    refreshUpload();
    render();
  }

  function clearAll(silent) {
    S().images.forEach((i) => URL.revokeObjectURL(i.url));
    S().images = []; S().bundles = {};
    if (!silent) sync(); else AppState.state.files = AppState.state.files.filter((f) => f.type !== "RCMS");
    render();
  }

  function removeImage(id) {
    const img = S().images.find((i) => i.id === id);
    if (img) URL.revokeObjectURL(img.url);
    S().images = S().images.filter((i) => i.id !== id);
    rebuildRows();
  }

  // 캡처를 다른 묶음(또는 새 묶음)으로 옮기기
  function moveImage(id, target) {
    const img = S().images.find((i) => i.id === id);
    if (!img) return;
    img.manual = target === "__new" ? `m${id}` : target;
    rebuildRows();
  }

  // 묶음 하나를 통째로 빼기 (그 묶음의 캡처 전부)
  function removeBundle(key) {
    S().images.filter((i) => i.bundle === key).forEach((i) => URL.revokeObjectURL(i.url));
    S().images = S().images.filter((i) => i.bundle !== key);
    rebuildRows();
  }

  // ---------- 화면 ----------
  function cellCls(r, k) {
    if (k === "name" && (r.nameFixed || r.nameUnknown)) return " warn";
    if (r.conflicts && r.conflicts[k]) return " warn";
    if ((k === "rate" && (r.rate === null || r.rate === "")) || ((k === "start" || k === "end") && !r[k])) return " warn";
    return "";
  }
  function cellTip(r, k) {
    if (k === "name" && r.nameFixed) return `인식: ${r.nameFixed}`;
    if (k === "name" && r.nameUnknown) return "PMS 명단에 없음";
    if (r.conflicts && r.conflicts[k]) return `캡처마다 다름: ${r.conflicts[k].join(" / ")}`;
    return "";
  }

  function thumbHtml(i, keys) {
    const opts = keys.length > 1 || i.bundle
      ? `<select class="rc-move" data-rc-move="${i.id}" title="이 캡처가 속한 과제" aria-label="${escapeHtml(i.name)} 과제 묶음">
          ${keys.map((k) => `<option value="${k}"${k === i.bundle ? " selected" : ""}>${escapeHtml(bundleLabel(k))}</option>`).join("")}
          <option value="__new">+ 새 과제로</option>
        </select>` : "";
    return `
      <div class="rc-thumb-wrap">
        <div class="rc-thumb" title="${escapeHtml(i.name)}">
          <img src="${i.url}" alt="${escapeHtml(i.name)}">
          <span class="rc-st st-${i.status === "완료" ? "ok" : i.status === "실패" ? "bad" : "run"}">${escapeHtml(i.status)}</span>
          <button class="rc-x" data-rc-remove="${i.id}" title="이 캡처 빼기" aria-label="${escapeHtml(i.name)} 빼기">✕</button>
        </div>
        ${i.lines ? opts : ""}
      </div>`;
  }

  function bundleHtml(key, multi) {
    const b = S().bundles[key];
    const imgs = S().images.filter((i) => i.bundle === key);
    const allRows = b.rows;
    // 확인표에는 우리 기관 줄만, 다른 기관으로 본 줄은 아래에 따로 (원래 위치 i 는 그대로 유지)
    const rows = allRows.map((r, i) => ({ r, i })).filter(({ r }) => !r.excluded);
    const excluded = allRows.map((r, i) => ({ r, i })).filter(({ r }) => r.excluded);
    const warnCount = rows.filter(({ r }) => ["name", "rate", "start", "end"].some((k) => cellCls(r, k))).length;
    const input = (r, i, k, w) => `<td class="rc-c${cellCls(r, k)}"${cellTip(r, k) ? ` title="${escapeHtml(cellTip(r, k))}"` : ""}>
      <input data-rc-bundle="${key}" data-rc-row="${i}" data-rc-key="${k}" value="${escapeHtml(r[k] ?? "")}" style="width:${w}">
      ${cellTip(r, k) ? `<div class="rc-note">${escapeHtml(cellTip(r, k))}</div>` : ""}</td>`;
    const head = multi ? `<div class="rc-bundle-head">
        <span class="dz-badge badge-rcms">${escapeHtml(bundleLabel(key))}</span>
        <span class="rc-bundle-src">캡처 ${imgs.length}장</span>
        <button class="btn btn-outline rc-bundle-del" data-rc-bundle-del="${key}">이 과제 캡처 빼기</button>
      </div>` : "";
    if (!rows.length && !excluded.length) return `<div class="rc-bundle">${head}<div class="rc-empty">읽은 줄이 없어요. 표가 보이게 다시 캡처해 주세요.</div></div>`;
    return `<div class="rc-bundle">${head}
      <div class="table-wrap rc-table-wrap"><table class="rc-table">
        <thead><tr><th>No.</th><th>성명</th><th>생년월일</th><th>내/외국인</th><th>인건비계상률</th><th>참여시작일</th><th>참여종료일</th><th>캡처</th><th></th></tr></thead>
        <tbody>${rows.map(({ r, i }) => `<tr class="${r.part ? (r.part.index > 1 ? "rc-part rc-part-cont" : "rc-part") : ""}">
          <td>${r.no ?? ""}${r.lead ? '<div class="tag tag-lead">책임자</div>' : ""}${r.part ? `<div class="tag tag-part" title="같은 사람의 참여기간별 줄">기간 ${r.part.index}/${r.part.count}</div>` : ""}</td>
          ${input(r, i, "name", "84px")}
          <td>${escapeHtml(r.birth || "")}</td>
          <td>${escapeHtml(r.foreign || "")}</td>
          ${input(r, i, "rate", "64px")}
          ${input(r, i, "start", "96px")}
          ${input(r, i, "end", "96px")}
          <td class="rc-src">${r.sources.map((n) => `#${S().images.indexOf(imgs[n - 1]) + 1}`).join(" ")}</td>
          <td><button class="rc-del" data-rc-bundle="${key}" data-rc-del="${i}" title="이 줄 빼기">✕</button></td>
        </tr>`).join("")}</tbody>
      </table></div>
      <div class="rc-foot">
        <button class="btn btn-outline rc-add" data-rc-add="${key}">+ 줄 추가</button>
        <span class="rc-sum">${new Set(rows.map(({ r }) => `${r.birth}|${r.name}`)).size}명 (${rows.length}줄) · ${warnCount ? `<b class="rc-warn">확인할 칸이 있는 줄 ${warnCount}개</b> (노란 칸)` : "확인할 칸 없음"}</span>
      </div>
      ${excluded.length ? `<div class="rc-excluded">
        <b>다른 기관으로 보여 대조에서 뺀 줄 ${excluded.length}개</b>
        <span class="rc-ex-hint">기관명이 그 줄에 찍혔거나, 다른 기관이 보이는 캡처에서 PMS 명단에 없는 이름이에요. 우리 기관 사람이면 [다시 넣기]를 눌러주세요.</span>
        <ul>${excluded.map(({ r, i }) => `<li><span>${r.no ?? ""} ${escapeHtml(r.name || "(이름 없음)")} · ${escapeHtml(r.birth || "")} · ${escapeHtml(r.excluded)}</span>
          <button class="btn btn-outline rc-restore" data-rc-bundle="${key}" data-rc-restore="${i}">다시 넣기</button></li>`).join("")}</ul>
      </div>` : ""}
    </div>`;
  }

  function render() {
    const wrap = $("#rcmsArea");
    if (!wrap) return;
    const imgs = S().images;
    if (!imgs.length) { wrap.innerHTML = ""; return; }
    const keys = bundleKeys().filter((k) => S().bundles[k]);
    const multi = keys.length > 1;
    const body = keys.length
      ? keys.map((k) => bundleHtml(k, multi)).join("")
      : `<div class="rc-empty">${S().busy ? "캡처에서 글자를 읽고 있어요… (처음 한 번은 엔진을 불러오느라 몇 초 더 걸려요)" : "읽은 줄이 없어요. 표가 보이게 다시 캡처해 주세요."}</div>`;
    wrap.innerHTML = `
      <div class="rc-head">
        <span class="dz-badge badge-rcms">RCMS 캡처</span>
        <b>${imgs.length}장${multi ? ` · 과제 ${keys.length}개` : ""}</b>
        <span class="rc-hint">여러 캡처에 겹쳐 찍힌 줄은 하나로 합치고, 참여기간별로 나뉜 줄은 그대로 붙여서 보여줘요. 한국전자통신연구원 줄만 대조해요.${multi ? " 과제별로 묶었어요 — 캡처 아래 선택창에서 묶음을 바꿀 수 있어요." : ""} 여러 과제를 올릴 땐 과제마다 첫 캡처에 위쪽 과제선택 줄(과제번호)이 보이게 찍으면 정확히 나눠져요. 원본 캡처와 비교하여 잘못 인식된 내용(이름, 계상률, 참여시작일, 종료일)은 아래 표에서 직접 확인해주세요.</span>
        <button class="btn btn-outline rc-clear" data-rc-clear>캡처 모두 빼기</button>
      </div>
      <div class="rc-thumbs">${imgs.map((i) => thumbHtml(i, keys)).join("")}</div>
      ${body}`;

    const bundleOf = (el) => S().bundles[el.dataset.rcBundle];
    const edited = (el) => { const b = bundleOf(el); if (b) b.edited = true; sync(); };
    wrap.querySelectorAll("[data-rc-remove]").forEach((b) => b.addEventListener("click", () => removeImage(Number(b.dataset.rcRemove))));
    wrap.querySelectorAll("[data-rc-move]").forEach((s) => s.addEventListener("change", () => moveImage(Number(s.dataset.rcMove), s.value)));
    wrap.querySelectorAll("[data-rc-bundle-del]").forEach((b) => b.addEventListener("click", () => removeBundle(b.dataset.rcBundleDel)));
    wrap.querySelector("[data-rc-clear]").addEventListener("click", () => clearAll());
    wrap.querySelectorAll("[data-rc-row]").forEach((inp) => inp.addEventListener("change", () => {
      const r = bundleOf(inp).rows[Number(inp.dataset.rcRow)];
      const k = inp.dataset.rcKey;
      r[k] = k === "rate" ? (inp.value.trim() === "" ? null : Number(inp.value)) : inp.value.trim();
      if (k === "name") { r.nameFixed = ""; r.nameUnknown = false; }
      if (r.conflicts) delete r.conflicts[k];
      edited(inp);
    }));
    wrap.querySelectorAll("[data-rc-del]").forEach((b) => b.addEventListener("click", () => {
      bundleOf(b).rows.splice(Number(b.dataset.rcDel), 1); edited(b);
    }));
    wrap.querySelectorAll("[data-rc-restore]").forEach((b) => b.addEventListener("click", () => {
      bundleOf(b).rows[Number(b.dataset.rcRestore)].excluded = ""; edited(b);
    }));
    wrap.querySelectorAll("[data-rc-add]").forEach((btn) => btn.addEventListener("click", () => {
      S().bundles[btn.dataset.rcAdd].rows.push({ no: null, name: "", birth: "", foreign: "", rate: null, start: "", end: "", lead: false, ocrNames: [], nameFixed: "", nameUnknown: false, excluded: "", part: null, sources: [], conflicts: {} });
      S().bundles[btn.dataset.rcAdd].edited = true; sync();
    }));
  }

  // PMS 파일이 바뀌면(이름 명단이 바뀌면) 손대지 않은 확인표는 이름 보정을 다시 한다
  function onPmsChanged() { if (S().images.length && !S().busy) rebuildRows(); }

  return { addImages, clearAll, render, onPmsChanged };
})();
