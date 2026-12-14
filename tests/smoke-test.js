// 스모크 테스트 (Node 환경, 실제 앱에는 포함되지 않음)
// 실행: node tests/smoke-test.js   (lazy-timecard 폴더에서)
// 실제 PMS/IRIS 파일과 같은 모양의 합성 그리드(가짜 이름)로 판정 규칙을 검증한다.
global.window = global;
const fs = require("fs");
const path = require("path");
const load = (p) => eval(fs.readFileSync(path.join(__dirname, "..", p), "utf8"));

load("js/core/grid-utils.js");
load("js/core/period.js");
load("js/systems/registry.js");
load("js/systems/pms.js");
load("js/systems/iris.js");
load("js/core/compare.js");
load("js/systems/rcms.js");

const M = ["2026-04월", "2026-05월", "2026-06월", "2026-07월", "2026-08월", "2026-09월", "2026-10월", "2026-11월", "2026-12월"];
const pmsRow = (name, info, agree, exec, months, role = "참여연구원") =>
  [name, info, role, "", agree, "", exec, "", "", "", ...months.map(String)];
const pmsGrid = [
  ["참여자", "참여자", "참여자", "협약사업", "협약사업", "실행과제(99XX0001)", "실행과제(99XX0001)", "타 참여율", "타 참여율", "월별 인건비 참여율(%)", ...M.map(() => "월별 인건비 참여율(%)")],
  ["성명", "개인번호/부서/직급", "참여유형", "총참여율", "참여기간/참여율", "총참여율", "참여기간/참여율", "타과제", "타사업", "계", ...M],
  // 가나다: 완전 일치
  pmsRow("가나다", "00001/테스트실/책임연구원", "26/04/01 ~ 26/12/31 : 50%", "26/04/01 ~ 26/12/31 : 50%", [50, 50, 50, 50, 50, 50, 50, 50, 50]),
  // 라마바: 월별은 다르지만 IRIS에 연평균(20%)으로 입력 → 연평균 일치  (10*6+... 평균 20)
  pmsRow("라마바", "00002/테스트실/선임연구원", "26/04/01 ~ 26/12/31 : 20%", "", [10, 10, 10, 10, 10, 10, 40, 40, 40]),
  // 사아자: IRIS가 기간별 3구간으로 같게 입력 → 일치
  pmsRow("사아자", "00003/테스트실/위촉연구원", "", "26/04/01 ~ 26/06/30 : 40%,26/07/01 ~ 26/07/31 : 20%,26/08/01 ~ 26/12/31 : 10%", [40, 40, 40, 20, 10, 10, 10, 10, 10]),
  // 차카타: 11월부터 다름 → 불일치. 과제 책임자라서 판정과 상관없이 맨 위
  pmsRow("차카타", "00004/테스트실/연구원", "26/04/01 ~ 26/12/31 : 10%", "", [10, 10, 10, 10, 10, 10, 10, 50, 50], "사업책임자"),
  // 동명이인: PMS에 2명
  pmsRow("홍길동", "00005/가실/연구원", "", "", [10, 10, 10, 10, 10, 10, 10, 10, 10]),
  pmsRow("홍길동", "00006/나실/연구원", "", "", [20, 20, 20, 20, 20, 20, 20, 20, 20]),
  // PMS에만 (IRIS 다른 기관에 같은 이름)
  pmsRow("파하가", "00007/테스트실/연구원", "", "", [10, 10, 10, 10, 10, 10, 10, 10, 10]),
  // 부분 참여월: IRIS 08/18~ 시작, 값은 같음 → 일치 + ◐
  pmsRow("나다라", "00008/테스트실/연구연수생", "", "", [0, 0, 0, 0, 30, 30, 30, 30, 30]),
  // 기간 다름: 참여율은 같지만 PMS는 08/01~, IRIS는 08/18~
  // 평균 근사: PMS 평균 20.56% (185/9), IRIS 연평균 21% → 확인 필요
  pmsRow("평균근", "00011/테스트실/연구원", "", "", [20, 20, 20, 20, 20, 20, 20, 20, 25]),
  pmsRow("다라마", "00010/테스트실/연구원", "", "26/08/01 ~ 26/12/31 : 100%", [0, 0, 0, 0, 100, 100, 100, 100, 100]),
  // 수행종료지만 값은 같음
  pmsRow("마바사", "00009/테스트실/UST학생연구원", "", "", [10, 10, 10, 10, 10, 10, 10, 10, 10]),
];

const irisHead = [
  ["순번", "연구기관\n역할구분", "연구기관\n명", "연구자 명", "참여구분", "연구자 역할\n구분", "국가\n연구자\n번호", "수행구분", "1", "", "", "2", "", "", "3", "", ""],
  ["", "", "", "", "", "", "", "", "참여시작일", "참여종료일", "산출 근거 연봉 금액", "참여시작일", "참여종료일", "산출 근거 연봉 금액", "참여시작일", "참여종료일", "산출 근거 연봉 금액"],
  ["", "", "", "", "", "", "", "", "계상비율(현금)", "계상비율(현물)", "계상비율(미지급금)", "계상비율(현금)", "계상비율(현물)", "계상비율(미지급금)", "계상비율(현금)", "계상비율(현물)", "계상비율(미지급금)"],
];
let seq = 0;
function irisPerson(org, name, status, periods, kind = "내부연구원") {
  seq++;
  const top = [String(seq), "주관연구개발기관", org, name, kind, "참여연구자", String(10000000 + seq), status];
  const bottom = ["", "", "", "", "", "", "", ""];
  for (let i = 0; i < 3; i++) {
    const p = periods[i];
    top.push(p ? p[0] : "", p ? p[1] : "", p ? "***" : "0");
    bottom.push(p ? String(p[2]) : "", p ? "0" : "", p ? "0" : "");
  }
  return [top, bottom];
}
const ETRI = "한국전자통신연구원";
const irisGrid = [
  ...irisHead,
  ...irisPerson(ETRI, "가나다", "수행중", [["2026-04-01", "2026-12-31", 50]], "학생"),
  ...irisPerson(ETRI, "라마바", "수행중", [["2026-04-01", "2026-12-31", 20]]),
  ...irisPerson(ETRI, "사아자", "수행중", [["2026-04-01", "2026-06-30", 40], ["2026-07-01", "2026-07-31", 20], ["2026-08-01", "2026-12-31", 10]], "학생"),
  ...irisPerson(ETRI, "차카타", "수행중", [["2026-04-01", "2026-12-31", 10]]),
  ...irisPerson(ETRI, "홍길동", "수행중", [["2026-04-01", "2026-12-31", 10]]),
  ...irisPerson(ETRI, "나다라", "수행중", [["2026-08-18", "2026-12-31", 30]], "학생"),
  ...irisPerson(ETRI, "마바사", "수행종료", [["2026-04-01", "2026-12-31", 10]]),
  ...irisPerson(ETRI, "평균근", "수행중", [["2026-04-01", "2026-12-31", 21]]),
  ...irisPerson(ETRI, "다라마", "수행중", [["2026-08-18", "2026-12-31", 100]]),
  ...irisPerson(ETRI, "IRIS만", "수행중", [["2026-04-01", "2026-12-31", 5]]),
  ...irisPerson("다른연구원", "파하가", "수행중", [["2026-04-01", "2026-12-31", 10]]),
];

let failed = 0;
function expect(label, actual, expected) {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? "✅" : "❌"} ${label}: ${actual}${ok ? "" : ` (기대값 ${expected})`}`);
}

expect("PMS 판별", SystemRegistry.detectType(pmsGrid), "PMS");
expect("IRIS 판별", SystemRegistry.detectType(irisGrid), "IRIS");

const pms = SystemRegistry.get("PMS").parse(pmsGrid);
const iris = SystemRegistry.get("IRIS").parse(irisGrid);
expect("PMS 파싱", pms.ok, true);
expect("IRIS 파싱", iris.ok, true);
expect("과제번호", pms.meta.projectCode, "99XX0001");
expect("IRIS ETRI 인원", iris.people.length, 10);

const res = Compare.run(pms, iris);
expect("대조 성공", res.ok, true);
const row = (n) => res.rows.find((r) => r.name === n);

expect("가나다 완전 일치", row("가나다").verdict, "match");
expect("라마바 연평균 일치", row("라마바").verdict, "avg-match");
expect("사아자 기간별 일치", row("사아자").verdict, "match");
expect("차카타 불일치", row("차카타").verdict, "mismatch");
expect("차카타 다른 달 수", row("차카타").monthly.mismatch, 2);
expect("차카타 협약 기준", row("차카타").agreement.verdict, "match");
expect("홍길동 동명이인", row("홍길동").verdict, "duplicate");
expect("파하가 PMS에만", row("파하가").verdict, "pmsOnly");
expect("파하가 다른 기관 안내", row("파하가").flags.some((f) => f.text.includes("다른연구원")), true);
expect("IRIS만 IRIS에만", row("IRIS만").verdict, "irisOnly");
expect("나다라 부분월 일치", row("나다라").verdict, "match");
expect("나다라 8월 부분 표시", row("나다라").monthly.cells["2026-08"].partial, true);
expect("마바사 수행종료 경고", row("마바사").flags.some((f) => f.text.includes("수행종료")), true);
expect("PMS 내부 불일치 없음(사아자)", row("사아자").pms.internalIssues.length, 0);
expect("다라마 기간 다름", row("다라마").verdict, "period");
expect("다라마 기간 표시", row("다라마").monthly.periodDiff.iris, "26.08.18~26.12.31");
expect("책임자 맨 위", res.rows[0].name, "차카타");
expect("평균 근사 → 확인 필요", row("평균근").verdict, "avg-near");
expect("과제 책임자 이름", res.leaderName, "차카타");
expect("학생인데 PMS 직급 책임연구원 → 안내", row("가나다").flags.some((f) => f.text.includes("학생")), true);
const studentFlag = (n) => row(n).flags.some((f) => f.text.includes("학생"));
expect("위촉연구원 + IRIS 학생 → 안내 없음", studentFlag("사아자"), false);
expect("연구연수생 + IRIS 학생 → 안내", studentFlag("나다라"), true);
expect("UST학생연구원 + IRIS 내부연구원 → 안내", studentFlag("마바사"), true);
expect("학생 안내는 판정을 바꾸지 않음", row("가나다").verdict, "match");
expect("IRIS 미등록 수", res.summary.irisMissing, 1);
expect("PMS 미등록 수", res.summary.pmsMissing, 1);

// 자동 짝짓기: 이름이 많이 겹치는 쪽끼리, 절반 미만이면 짝 없음
const pairs = Compare.suggestPairs(
  [{ id: 1, parsed: pms }, { id: 2, parsed: { ok: true, people: [{ name: "없는사람" }] } }],
  [{ id: 10, parsed: { ok: true, people: [{ name: "가나다" }] } }, { id: 11, parsed: iris }]);
expect("짝짓기: PMS1 ↔ IRIS11", pairs[1], 11);
expect("짝짓기: 겹침 없으면 짝 없음", pairs[2], undefined);

// ---- 한 과제를 PMS 실행계정 2개로 나눈 경우: 합산해서 IRIS 하나와 대조 ----
const splitHead = (code) => [
  pmsGrid[0].map((h) => (h.startsWith("실행과제") ? `실행과제(${code})` : h)),
  pmsGrid[1],
];
const accA = [...splitHead("99XX000A"),
  pmsRow("가나다", "00001/테스트실/책임연구원", "26/04/01 ~ 26/12/31 : 50%", "26/04/01 ~ 26/12/31 : 30%", [30, 30, 30, 30, 30, 30, 30, 30, 30], "사업책임자"),
  pmsRow("라마바", "00002/테스트실/선임연구원", "", "26/04/01 ~ 26/12/31 : 10%", [10, 10, 10, 10, 10, 10, 10, 10, 10])];
const accB = [...splitHead("99XX000B"),
  pmsRow("가나다", "00001/테스트실/책임연구원", "26/04/01 ~ 26/12/31 : 50%", "26/04/01 ~ 26/12/31 : 20%", [20, 20, 20, 20, 20, 20, 20, 20, 20]),
  pmsRow("사아자", "00003/테스트실/연구원", "", "26/07/01 ~ 26/12/31 : 40%", [0, 0, 0, 40, 40, 40, 40, 40, 40])];
seq = 0;
const irisSplit = [...irisHead,
  ...irisPerson(ETRI, "가나다", "수행중", [["2026-04-01", "2026-12-31", 50]]),
  ...irisPerson(ETRI, "라마바", "수행중", [["2026-04-01", "2026-12-31", 10]]),
  ...irisPerson(ETRI, "사아자", "수행중", [["2026-07-01", "2026-12-31", 40]])];
const pA = SystemRegistry.get("PMS").parse(accA), pB = SystemRegistry.get("PMS").parse(accB);
const pI = SystemRegistry.get("IRIS").parse(irisSplit);
const splitPairs = Compare.suggestPairs([{ id: 1, parsed: pA }, { id: 2, parsed: pB }], [{ id: 9, parsed: pI }]);
expect("실행계정 2개 → 같은 IRIS로 자동 짝", `${splitPairs[1]},${splitPairs[2]}`, "9,9");
const mergedPms = Compare.mergePms([pA, pB]);
expect("합친 과제번호(짧게)", mergedPms.meta.projectCode, "99XX00xx · 실행계정 2개");
expect("합친 인원(이름 기준)", mergedPms.people.length, 3);
const splitRes = Compare.run(mergedPms, pI);
const srow = (n) => splitRes.rows.find((r) => r.name === n);
expect("가나다 30+20=50 → 일치", srow("가나다").verdict, "match");
expect("가나다 계정별 내역", srow("가나다").pms.monthly["2026-05"].parts.map((p) => p.code + ":" + p.rate).join(","), "99XX000A:30,99XX000B:20");
expect("협약은 더하지 않음", srow("가나다").agreement.verdict, "match");
expect("한쪽 계정에만 있는 사람도 일치", srow("사아자").verdict, "match");
expect("합친 과제 책임자", splitRes.leaderName, "가나다");

// ---- 실행계정끼리 사람이 안 겹치는 일반적인 경우 (XX10 / XX20) ----
const acc10 = [...splitHead("99YY0010"),
  pmsRow("가나다", "00001/테스트실/책임연구원", "", "26/04/01 ~ 26/12/31 : 50%", [50, 50, 50, 50, 50, 50, 50, 50, 50], "사업책임자"),
  pmsRow("라마바", "00002/테스트실/선임연구원", "", "26/04/01 ~ 26/12/31 : 10%", [10, 10, 10, 10, 10, 10, 10, 10, 10])];
const acc20 = [...splitHead("99YY0020"),
  pmsRow("사아자", "00003/테스트실/연구원", "", "26/07/01 ~ 26/12/31 : 40%", [0, 0, 0, 40, 40, 40, 40, 40, 40]),
  pmsRow("차카타", "00004/테스트실/연구원", "", "26/04/01 ~ 26/12/31 : 10%", [10, 10, 10, 10, 10, 10, 10, 10, 10]),
  pmsRow("새로운", "00012/테스트실/연구원", "", "26/04/01 ~ 26/12/31 : 10%", [10, 10, 10, 10, 10, 10, 10, 10, 10])];
seq = 0;
const irisFam = [...irisHead,
  ...irisPerson(ETRI, "가나다", "수행중", [["2026-04-01", "2026-12-31", 50]]),
  ...irisPerson(ETRI, "라마바", "수행중", [["2026-04-01", "2026-12-31", 10]]),
  ...irisPerson(ETRI, "사아자", "수행중", [["2026-07-01", "2026-12-31", 40]]),
  ...irisPerson(ETRI, "차카타", "수행중", [["2026-04-01", "2026-12-31", 10]])];
const p10 = SystemRegistry.get("PMS").parse(acc10), p20 = SystemRegistry.get("PMS").parse(acc20);
const pFam = SystemRegistry.get("IRIS").parse(irisFam);
// 99YY0020 은 3명 중 2명만 IRIS에 있음(67%) → 80% 미만이지만 과제번호 앞부분(99YY00)이 같아서 같은 IRIS에 붙어야 함
const famPairs = Compare.suggestPairs([{ id: 1, parsed: p10 }, { id: 2, parsed: p20 }], [{ id: 9, parsed: pFam }]);
expect("XX10·XX20 → 같은 IRIS (과제번호 규칙)", `${famPairs[1]},${famPairs[2]}`, "9,9");
// 과제번호가 다른 과제면 67% 겹침으로는 붙이지 않음
const p20other = SystemRegistry.get("PMS").parse([...splitHead("88ZZ0020"), ...acc20.slice(2)]);
const otherPairs = Compare.suggestPairs([{ id: 1, parsed: p10 }, { id: 2, parsed: p20other }], [{ id: 9, parsed: pFam }]);
expect("다른 과제번호 + 67% 겹침 → 안 붙임", otherPairs[2], undefined);
const famRes = Compare.run(Compare.mergePms([p10, p20]), pFam);
expect("계정 합산 후 IRIS 미등록 없음(새로운 제외)", famRes.summary.irisMissing, 1);
expect("계정 합산 후 일치 4명", famRes.summary.match, 4);

// ---- 재입사(새 개인번호)로 같은 이름이 두 줄 + 이름 축약(외국인) ----
const reGrid = [...splitHead("99RR0010"),
  pmsRow("가나다", "00001/테스트실/책임연구원", "", "26/04/01 ~ 26/12/31 : 50%", [50, 50, 50, 50, 50, 50, 50, 50, 50], "사업책임자"),
  pmsRow("김연수", "90001/가실/연구연수생", "", "26/04/01 ~ 26/05/31 : 100%", [100, 100, 0, 0, 0, 0, 0, 0, 0]),
  pmsRow("김연수", "90002/나실/연구연수생", "", "26/07/01 ~ 26/08/31 : 100%", [0, 0, 0, 100, 100, 0, 0, 0, 0]),
  pmsRow("마이클", "00013/테스트실/책임연구원", "", "26/04/01 ~ 26/12/31 : 30%", [30, 30, 30, 30, 30, 30, 30, 30, 30]),
  pmsRow("과제장", "00014/테스트실/책임연구원", "", "26/04/01 ~ 26/12/31 : 10%", [10, 10, 10, 10, 10, 10, 10, 10, 10], "과제책임자")];
seq = 0;
const irisRe = [...irisHead,
  ...irisPerson(ETRI, "가나다", "수행중", [["2026-04-01", "2026-12-31", 50]]),
  ...irisPerson(ETRI, "김연수", "수행중", [["2026-04-01", "2026-05-31", 100], ["2026-07-01", "2026-08-31", 100]]),
  ...irisPerson(ETRI, "존마이클스미스", "수행중", [["2026-04-01", "2026-12-31", 30]]),
  ...irisPerson(ETRI, "과제장", "수행중", [["2026-04-01", "2026-12-31", 10]])];
const reRes = Compare.run(SystemRegistry.get("PMS").parse(reGrid), SystemRegistry.get("IRIS").parse(irisRe));
const rr = (n) => reRes.rows.find((r) => r.name === n);
expect("재입사 두 줄 → 한 사람으로 합쳐 일치", rr("김연수").verdict, "match");
expect("재입사 합침 안내", rr("김연수").flags.some((f) => f.text.includes("90001")), true);
expect("축약 이름 ↔ IRIS 긴 이름 → 일치", rr("마이클").verdict, "match");

// IRIS 에 같은 사람이 두 줄(국가연구자번호 같음, 중간에 과제책임자가 됨) → 합쳐서 대조
seq = 0;
const twoIris = [...irisHead,
  ...irisPerson(ETRI, "가나다", "수행중", [["2026-04-01", "2026-12-31", 50]]),
  ...irisPerson(ETRI, "다라마", "수행중", [["2026-04-01", "2026-06-30", 20]]),
  ...irisPerson(ETRI, "다라마", "수행중", [["2026-07-01", "2026-12-31", 30]])];
twoIris[twoIris.length - 2][6] = twoIris[twoIris.length - 4][6]; // 국가연구자번호 같게
twoIris[twoIris.length - 2][5] = "과제책임자";
const twoRes = Compare.run(SystemRegistry.get("PMS").parse([...splitHead("99RR0030"),
  pmsRow("가나다", "00001/테스트실/책임연구원", "", "26/04/01 ~ 26/12/31 : 50%", [50, 50, 50, 50, 50, 50, 50, 50, 50], "사업책임자"),
  pmsRow("다라마", "00041/테스트실/책임연구원", "", "26/04/01 ~ 26/06/30 : 20%,26/07/01 ~ 26/12/31 : 30%", [20, 20, 20, 30, 30, 30, 30, 30, 30])]),
  SystemRegistry.get("IRIS").parse(twoIris));
const two = twoRes.rows.find((r) => r.name === "다라마");
expect("IRIS 같은 사람 두 줄(국가연구자번호 같음) → 합쳐서 일치", two.verdict, "match");
expect("IRIS 두 줄 합침 안내", /IRIS에 2줄로 나뉘어 있어 합쳤어요 \(국가연구자번호 \d+ 같음, 연구자 역할 참여연구자 → 과제책임자\)/.test(two.flags.map((f) => f.text).join("\n")), true);
// 국가연구자번호가 다르면 그대로 동명이인
seq = 0;
const twoIris2 = [...irisHead, ...irisPerson(ETRI, "다라마", "수행중", [["2026-04-01", "2026-06-30", 20]]), ...irisPerson(ETRI, "다라마", "수행중", [["2026-07-01", "2026-12-31", 30]])];
const twoRes2 = Compare.run(SystemRegistry.get("PMS").parse([...splitHead("99RR0030"),
  pmsRow("다라마", "00041/테스트실/책임연구원", "", "26/04/01 ~ 26/12/31 : 30%", [20, 20, 20, 30, 30, 30, 30, 30, 30], "사업책임자")]), SystemRegistry.get("IRIS").parse(twoIris2));
expect("IRIS 번호 다른 같은 이름 → 동명이인 그대로", twoRes2.rows.find((r) => r.name === "다라마").verdict, "duplicate");

// 재입사로 직급이 바뀜(연구연수생 → UST학생연구원), IRIS 참여구분은 '학생' 하나 → 경고 대신 기간별 직급 안내
seq = 0;
const rkRes = Compare.run(SystemRegistry.get("PMS").parse([...splitHead("99RR0020"),
  pmsRow("가나다", "00001/테스트실/책임연구원", "", "26/04/01 ~ 26/12/31 : 50%", [50, 50, 50, 50, 50, 50, 50, 50, 50], "사업책임자"),
  pmsRow("하나둘", "90011/가실/연구연수생", "", "26/04/01 ~ 26/05/31 : 100%", [100, 100, 0, 0, 0, 0, 0, 0, 0]),
  pmsRow("하나둘", "90012/가실/연구연수생", "", "26/07/01 ~ 26/07/31 : 100%", [0, 0, 0, 100, 0, 0, 0, 0, 0]),
  pmsRow("하나둘", "90013/가실/UST학생연구원", "", "26/09/01 ~ 26/12/31 : 100%", [0, 0, 0, 0, 0, 100, 100, 100, 100])]),
  SystemRegistry.get("IRIS").parse([...irisHead,
    ...irisPerson(ETRI, "가나다", "수행중", [["2026-04-01", "2026-12-31", 50]]),
    ...irisPerson(ETRI, "하나둘", "수행중", [["2026-04-01", "2026-05-31", 100], ["2026-07-01", "2026-07-31", 100], ["2026-09-01", "2026-12-31", 100]], "학생")]));
const rk = rkRes.rows.find((r) => r.name === "하나둘");
expect("직급 바뀐 재입사: 학생 경고(warn) 없음", rk.flags.some((f) => f.level === "warn"), false);
expect("직급 바뀐 재입사: 기간별 직급 안내", rk.flags.find((f) => f.text.startsWith("기간마다")).text.split(" — ")[1].split(".")[0], "4월~5월, 7월 연구연수생 · 9월~12월 UST학생연구원(학생연구원)");
expect("미등록 없음", reRes.summary.oneSide, 0);
expect("사업책임자만 맨 위", reRes.rows[0].name + (reRes.rows[0].isLead ? "*" : ""), "가나다*");
expect("과제책임자는 계정 책임자 태그", rr("과제장").isSubLead && !rr("과제장").isLead, true);

// ---- RCMS 캡처 글자 인식 결과(줄 텍스트) → 확인표 → 연평균 대조 ----
// 캡처 2장이 겹침(3번 줄), 인식 오류 이름(가니다 → 가나다), 머리줄·제목 줄 섞임
const rcmsLines = [
  ["No. 연구개발기관 참여구분 성명 생년월일 내/외국인구분 인건비계상률 참여시작일 참여종료일 채용형태",
   "1 과제색임자 가니다 1970.01.02 내국인 50 2026.04.01 2026.12.31 일반의무채용",
   "2 한국전자통신연구원 라마바 1980.03.04 내국인 20 2026.04.01 2026.12.31 일반의무채용",
   "3 차카타 1990.05.06 내국인 22.5 2026.04.01 2026.12.31 일반의무채용"],
  ["3 차카타 1990.05.06 내국인 22.5 2026.04.01 2026.12.31 일반의무채용",
   "4 참여연구자 사아자 1985.07.08 내국인 10 2026.07.01 2026.12.31 일반의무채용"],
];
const rcmsPms = [...splitHead("99RC0010"),
  pmsRow("가나다", "00001/테스트실/책임연구원", "", "26/04/01 ~ 26/12/31 : 50%", [50, 50, 50, 50, 50, 50, 50, 50, 50], "사업책임자"),
  pmsRow("라마바", "00002/테스트실/선임연구원", "", "26/04/01 ~ 26/12/31 : 20%", [10, 10, 10, 30, 30, 30, 20, 20, 20]),
  pmsRow("차카타", "00004/테스트실/연구원", "", "26/04/01 ~ 26/12/31 : 20%", [20, 20, 20, 20, 25, 25, 25, 25, 20]),
  pmsRow("사아자", "00003/테스트실/연구원", "", "26/07/01 ~ 26/12/31 : 40%", [0, 0, 0, 40, 40, 40, 40, 40, 40])];
const pR = SystemRegistry.get("PMS").parse(rcmsPms);
const rcRows = RcmsOcr.mergeRows(rcmsLines.map((ls) => ls.map(RcmsOcr.parseLine).filter(Boolean)), pR.people.map((p) => p.name));
expect("RCMS 줄 4명 (겹친 줄 합침)", rcRows.length, 4);
expect("RCMS 겹친 줄은 캡처 1·2", rcRows.find((r) => r.no === 3).sources.join(","), "1,2");
expect("RCMS 이름 보정 가니다 → 가나다", rcRows[0].name + "/" + rcRows[0].nameFixed, "가나다/가니다");
expect("RCMS 책임자 인식(색임자)", rcRows[0].lead, true);
expect("RCMS 계상률 소수", rcRows.find((r) => r.no === 3).rate, 22.5);
const rcRes = Compare.run(pR, RcmsOcr.toParsed(rcRows));
const rcr = (n) => rcRes.rows.find((r) => r.name === n);
expect("RCMS 대조 모드", rcRes.ext + "/" + rcRes.avgOnly, "RCMS/true");
expect("RCMS 평균 같으면 매달 달라도 일치(라마바 20)", rcr("라마바").verdict, "match");
expect("RCMS 22.5 vs PMS 평균 22.22 → 불일치", rcr("차카타").verdict, "mismatch");
expect("RCMS 사아자 40 vs 10 → 불일치", rcr("사아자").verdict, "mismatch");
expect("RCMS 가나다 일치", rcr("가나다").verdict, "match");

// ---- RCMS: 참여기간별 두 줄 + 다른 기관 줄 섞임 (캡처 3장, 앞뒤 캡처끼리 한 줄씩 겹침) ----
// 기관 칸이 합쳐진 표라 기관명은 묶음 가운데 줄에만 찍힘. 다른 기관 3줄(17~19)은 대조에서 빠져야 함.
const splitLines = [
  ["No. 연구개발기관 참여구분 성명 생년월일 내/외국인구분 인건비계상률 참여시작일 참여종료일 채용형태",
   "1 과제책임자 가나다 1975.01.01 내국인 35 2026.04.01 2026.07.31 기존인력",
   "2 가나다 1975.01.01 내국인 30 2026.08.01 2026.12.31 기존인력",
   "3 라마바 2003.02.02 내국인 100 2026.07.01 2026.08.31 기존인력",
   "4 한국전자통신연구원 참여연구자 사아자 1972.03.03 내국인 55 2026.11.01 2026.12.31 기존인력",
   "7 차카타 1963.04.04 내국인 45 2026.04.01 2026.08.31 기존인력"],
  ["No. 연구개발기관 참여구분 성명 생년월일 내/외국인구분 인건비계상률 참여시작일 참여종료일 채용형태",
   "7 차카타 1963.04.04 내국인 45 2026.04.01 2026.08.31 기존인력",
   "8 차카타 1963.04.04 내국인 40 2026.09.01 2026.12.31 기존인력",
   "13 파하가 2004.05.05 내국인 100 2026.07.01 2026.08.31 기존인력"],
  ["13 파하가 2004.05.05 내국인 100 2026.07.01 2026.08.31 기존인력",
   "16 연구지원인력 나다라 1991.06.06 내국인 25 2026.08.01 2026.12.31 기존인력",
   "17 과제책임자 마바사 1977.07.07 내국인 30 2026.04.01 2026.12.31 기존인력",
   "18 (주)테스트텍 참여연구자 아자차 1980.08.08 내국인 30 2026.04.01 2026.12.31 기존인력",
   "19 카타파 1981.09.09 내국인 20 2026.04.01 2026.12.31 기존인력"],
];
const splitPms = [...splitHead("99RC0020"),
  pmsRow("가나다", "00011/테스트실/책임연구원", "", "26/04/01 ~ 26/07/31 : 35%, 26/08/01 ~ 26/12/31 : 30%", [35, 35, 35, 35, 30, 30, 30, 30, 30], "사업책임자"),
  pmsRow("라마바", "00012/테스트실/연구원", "", "26/07/01 ~ 26/08/31 : 100%", [0, 0, 0, 100, 100, 0, 0, 0, 0]),
  pmsRow("사아자", "00013/테스트실/연구원", "", "26/11/01 ~ 26/12/31 : 55%", [0, 0, 0, 0, 0, 0, 0, 55, 55]),
  pmsRow("차카타", "00014/테스트실/연구원", "", "26/04/01 ~ 26/12/31 : 45%", [45, 45, 45, 45, 45, 45, 45, 45, 45]),
  pmsRow("파하가", "00015/테스트실/연구원", "", "26/07/01 ~ 26/08/31 : 100%", [0, 0, 0, 100, 100, 0, 0, 0, 0]),
  pmsRow("나다라", "00016/테스트실/연구원", "", "26/08/01 ~ 26/12/31 : 25%", [0, 0, 0, 0, 25, 25, 25, 25, 25])];
const sP = SystemRegistry.get("PMS").parse(splitPms);
const sRows = RcmsOcr.mergeRows(splitLines.map((ls) => ls.map(RcmsOcr.parseLine).filter(Boolean)), sP.people.map((p) => p.name));
const kept = sRows.filter((r) => !r.excluded);
console.log("\n  [RCMS 확인표] 대조에 쓰는 줄");
kept.forEach((r) => console.log(`   ${String(r.no).padStart(2)} ${r.name} ${r.birth} ${String(r.rate).padStart(3)}% ${r.start}~${r.end}${r.part ? `  (기간 ${r.part.index}/${r.part.count})` : ""}  캡처 ${r.sources.map((n) => "#" + n).join(" ")}`));
console.log("  [다른 기관으로 뺀 줄]");
sRows.filter((r) => r.excluded).forEach((r) => console.log(`   ${String(r.no).padStart(2)} ${r.name} — ${r.excluded}`));
console.log("");
expect("RCMS 다른 기관 3줄 뺌", sRows.filter((r) => r.excluded).map((r) => r.no).join(","), "17,18,19");
expect("RCMS 기관명 찍힌 줄은 그 기관명", sRows.find((r) => r.no === 18).excluded, "(주)테스트텍");
expect("RCMS 우리 기관 8줄 / 6명", `${kept.length}/${new Set(kept.map((r) => r.name)).size}`, "8/6");
expect("RCMS 기간별 두 줄은 따로 + 붙어서", kept.slice(0, 2).map((r) => `${r.name}${r.rate}`).join(","), "가나다35,가나다30");
expect("RCMS 기간별 두 줄 표시", kept.slice(0, 2).map((r) => r.part && `${r.part.index}/${r.part.count}`).join(","), "1/2,2/2");
expect("RCMS 기간별 줄은 충돌 아님", kept.filter((r) => r.name === "가나다" || r.name === "차카타").every((r) => !Object.keys(r.conflicts).length), true);
expect("RCMS 겹친 캡처의 같은 줄은 합침(7번 #1 #2)", kept.find((r) => r.no === 7).sources.join(","), "1,2");
expect("RCMS 13번도 겹친 줄 합침(#2 #3)", kept.find((r) => r.no === 13).sources.join(","), "2,3");
const sParsed = RcmsOcr.toParsed(sRows);
expect("RCMS 대조용은 사람 단위 6명", sParsed.people.length, 6);
expect("RCMS 가나다 기간 2개", sParsed.people.find((p) => p.name === "가나다").periods.length, 2);
const sRes = Compare.run(sP, sParsed);
const sr = (n) => sRes.rows.find((r) => r.name === n);
expect("RCMS 기간별 35/30 = PMS 기간별 → 일치", ["match", "avg-match"].includes(sr("가나다").verdict), true);
expect("RCMS 차카타 45/40 vs PMS 45 내내 → 불일치", sr("차카타").verdict, "mismatch");
expect("RCMS 불일치 안내에 기간별 비교", sr("차카타").monthly.avgNote, "RCMS 참여기간 2줄 — 04월~08월 RCMS 45% = PMS 45% · 09월~12월 RCMS 40% ≠ PMS 45%");
expect("RCMS 다른 기관 사람은 대조표에 없음", ["마바사", "아자차", "카타파"].some((n) => sr(n)), false);
expect("RCMS 미등록 없음", sRes.summary.oneSide, 0);

// ---- RCMS: 여러 과제 캡처를 한꺼번에 — 참여자가 똑같이 겹치는 과제 3개 (참여율만 다름) ----
// 캡처 5장(올린 순서): 과제1 [과제번호 줄 + 1~3] [3~4] / 과제2 [과제번호 줄 + 1~4] / 과제3 [1~2, 과제번호 없음] [2~4]
const team = [["가나다", "1975.01.01"], ["라마바", "1980.02.02"], ["사아자", "1985.03.03"], ["차카타", "1990.04.04"]];
const teamRates = { 1: [30, 20, 10, 40], 2: [20, 30, 40, 10], 3: [10, 10, 20, 20] };
const teamRow = (proj, i) => `${i + 1} ${team[i][0]} ${team[i][1]} 내국인 ${teamRates[proj][i]} 2026.04.01 2026.12.31 기존인력`;
const hdr = (code) => `과제선택 정상 진행 단건 테스트 과제 ${code} 0/1 테스트부 2026.04.01 ~ 2026.12.31 가나다 한국전자통신연구원`;
const multiImgs = [
  [hdr("99887701"), teamRow(1, 0), teamRow(1, 1), teamRow(1, 2)],
  [teamRow(1, 2), teamRow(1, 3)],
  [hdr("99887702"), teamRow(2, 0), teamRow(2, 1), teamRow(2, 2), teamRow(2, 3)],
  [teamRow(3, 0), teamRow(3, 1)],
  [teamRow(3, 1), teamRow(3, 2), teamRow(3, 3)],
];
const bundleKeys = RcmsOcr.assignBundles(multiImgs.map((ls) => ({ rows: ls.map(RcmsOcr.parseLine).filter(Boolean), header: RcmsOcr.projectHeader(ls) })));
expect("RCMS 과제선택 줄은 사람 줄로 안 읽음", RcmsOcr.parseLine(hdr("99887701")), null);
expect("RCMS 과제번호 읽기", RcmsOcr.projectHeader(multiImgs[0]), "99887701");
expect("RCMS 캡처 5장 → 과제 3묶음", bundleKeys.map((k) => "abc"[[...new Set(bundleKeys)].indexOf(k)]).join(""), "aabcc");
const teamPms = (code, proj) => SystemRegistry.get("PMS").parse([...splitHead(code),
  ...team.map(([n], i) => pmsRow(n, `0002${i}/테스트실/연구원`, "", `26/04/01 ~ 26/12/31 : ${teamRates[proj][i]}%`, Array(9).fill(teamRates[proj][i])))]);
const pmsFiles = [{ id: 1, parsed: teamPms("99XA0110", 1) }, { id: 2, parsed: teamPms("99XB0210", 2) }, { id: 3, parsed: teamPms("99XC0310", 3) }];
const uniq = [...new Set(bundleKeys)];
// 묶음 순서를 섞어서(3,1,2) 넘겨도 계상률로 제 짝을 찾아야 함
const extFiles = [2, 0, 1].map((b) => ({
  id: 11 + b,
  parsed: RcmsOcr.toParsed(RcmsOcr.mergeRows(multiImgs.filter((_, n) => bundleKeys[n] === uniq[b]).map((ls) => ls.map(RcmsOcr.parseLine).filter(Boolean)), team.map((t) => t[0]))),
}));
const mp = Compare.suggestPairs(pmsFiles, extFiles);
expect("RCMS 참여자 같은 과제 3개 → 계상률로 1:1 짝", `${mp[1]},${mp[2]},${mp[3]}`, "11,12,13");
expect("RCMS 과제끼리 합산 안 됨", new Set(Object.values(mp)).size, 3);
const mRes = Compare.run(pmsFiles[1].parsed, extFiles.find((e) => e.id === 12).parsed);
expect("RCMS 과제2 짝 대조 전원 일치", mRes.rows.every((r) => ["match", "avg-match"].includes(r.verdict)), true);

// ---- RCMS: 실제 캡처 OCR 에서 나온 모양 (이름만 더미) — PMS 없이 캡처만 올린 경우 ----
//  - 합쳐진 칸 글자가 따로 떨어진 줄("과제색임자", "한국전자통신연구원", "참여연구자")
//  - 이름 오독: 원→뭔(마바원/마바뭔), 의→워(나의라/나워라)
//  - 다른 기관: 17 책임자 줄부터 (주)테스트텍 묶음, 기관명은 가운데 18번 줄에만
const realLines = [
  ["1 가나다 1973.04.13 내국인 35 2026.04.01 2026.07.31 기손인력",
   "과제색임자",
   "2 가나다 1973.04.13 내국인 30 2026.08.01 2026.12.31 기손인력",
   "4 한국전자통신연구뭔 사아자 1972.03.12 내국인 55 2026.11.01 2026.12.31 기손인력",
   "7 마바뭔 1970.01.10 내국인 45 2026.04.01 2026.08.31 기손인력"],
  ["과제선택 678 6) 8 테스트 과제 99887701 0/1_ 테스트부 2026.04.01~2026.12.31 가나다 한국전자통신연구원",
   "10. 연구개발기관 참여구분 성명 생년월일 내/외국인구분 인건비계상를 참여시작일 참여종료일 채용형태",
   "7 마바원 1970.01.10 내국인 45 2026.04.01 2026.08.31 기존인력",
   "8 마바뭔 1970.01.10 내국인 40 2026.09.01 2026.12.31 기손인력",
   "13 차카타 1979.01.19 내국인 100 2026.07.01 2026.08.31 기손인력"],
  ["13 차카타 1979.01.19 내국인 100 2026.07.01 2026.08.31 기손인력",
   "14 참여연구자 나워라 1971.02.11 내국인 20 2026.04.01 2026.06.30 기존인력",
   "한국전자통신연구원",
   "15 나의라 1971.02.11 내국인 25 2026.07.01 2026.10.31 기손인력",
   "16 연구지뭔인력 파하가 1978.09.18 내국인 25 2026.08.01 2026.12.31 기손인력",
   "17 과제색임자 다라마 1975.06.15 내국인 30 2026.04.01 2026.12.31 기손인력",
   "18 (주)테스트텍 바사아 1976.07.16 내국인 30 2026.04.01 2026.12.31 기손인력",
   "참여연구자",
   "19 자차카 1977.08.17 내국인 20 2026.04.01 2026.12.31 기손인력"],
];
const realRows = RcmsOcr.mergeRows(realLines.map(RcmsOcr.parseLines), []);
const rr2 = (no) => realRows.find((r) => r.no === no);
expect("OCR 실제: 떨어진 '과제색임자' 줄 → 1·2번 책임자", [rr2(1).lead, rr2(2).lead].join(","), "true,true");
expect("OCR 실제: PMS 없으면 '명단에 없음' 표시 안 함", realRows.some((r) => r.nameUnknown), false);
expect("OCR 실제: 마바뭔/마바원 → 마바원 (7·8번)", [rr2(7).name, rr2(8).name].join(","), "마바원,마바원");
expect("OCR 실제: 마바원 기간 두 줄로 묶임", [rr2(7).part, rr2(8).part].map((p) => p && `${p.index}/${p.count}`).join(","), "1/2,2/2");
expect("OCR 실제: 나워라/나의라 → 같은 사람 기간 두 줄", [rr2(14).name, rr2(15).name, rr2(14).part && rr2(14).part.count].join(","), "나의라,나의라,2");
expect("OCR 실제: PMS 없이도 다른 기관 17~19 제외", realRows.filter((r) => r.excluded).map((r) => r.no).join(","), "17,18,19");
expect("OCR 실제: 우리 기관 16번은 남김", !!rr2(16).excluded, false);
expect("OCR 실제: 과제선택 줄의 과제번호", RcmsOcr.projectHeader(realLines[1]), "99887701");

// ---- RCMS: 같은 사람이 같은 기간으로 두 줄(계상률만 다름) — RCMS 에 실제로 있음 → 합치지 않고 안내 ----
const dupLines = [["1 과제책임자 가나다 1973.04.13 내국인 30 2026.08.01 2026.12.31 기존인력",
  "2 라마바 1974.05.14 내국인 78 2026.01.01 2026.07.31 기존인력",
  "3 라마바 1974.05.14 내국인 100 2026.01.01 2026.07.31 기존인력"]];
const dupRows = RcmsOcr.mergeRows(dupLines.map(RcmsOcr.parseLines), ["가나다", "라마바"]);
expect("RCMS 같은 기간 두 줄은 합치지 않음", dupRows.filter((r) => r.name === "라마바").length, 2);
const dupPms = SystemRegistry.get("PMS").parse([...splitHead("99RC0030"),
  pmsRow("가나다", "00031/테스트실/책임연구원", "", "26/08/01 ~ 26/12/31 : 30%", [0, 0, 0, 0, 30, 30, 30, 30, 30], "사업책임자"),
  pmsRow("라마바", "00032/테스트실/연구원", "", "26/04/01 ~ 26/07/31 : 100%", [100, 100, 100, 100, 0, 0, 0, 0, 0])]);
const dupRes = Compare.run(dupPms, RcmsOcr.toParsed(dupRows));
const dupR = dupRes.rows.find((r) => r.name === "라마바");
expect("RCMS 같은 기간 두 줄 → 불일치", dupR.verdict, "mismatch");
expect("RCMS 같은 기간 두 줄 → 평균 칸 78·100 (0 아님)", dupR.monthly.irisAvgText, "78·100");
expect("RCMS 같은 기간 두 줄 안내", /같은 기간\(.+\)에 RCMS 줄이 2개 \(78%·100%\)/.test(dupR.monthly.avgNote), true);

if (failed) { console.log(`\n❌ ${failed}개 실패`); process.exit(1); }
console.log("\n✅ 스모크 테스트 통과");
