import { decodeText, toParagraphs } from './text.js';
import { clampPage, firstIndex, letterAt, letterOf, pageCount, percentAt, positionAt } from './paging.js';
import { excerpt, findAll } from './search.js';
import { isPdf, NoTextError, readPdfText } from './pdf.js';
import { loadLastBook, loadPosition, saveLastBook, savePosition } from './storage.js';
import { freshSession, sessionFromHash, SignedOutError, signInUrl } from './auth.js';
import { bookId, shouldOffer, syncPosition } from './sync.js';

const MAX_PAGE_WIDTH = 680;
const GAP = 40; // style.css의 column-gap과 같아야 한다.
const SWIPE_MIN = 30; // 이보다 적게 움직이면 탭으로 본다.
const LONG_PRESS = 500;

const [fileInput, title, stage, book, totalLabel, loading, loadingName, themeButton, seek, smaller, larger, measure, notice, jump, percent, header, footer, spacing, syncButton, resumeButton, findButton, search, query, searchClose, foundLabel, results] =
  ['file', 'title', 'stage', 'book', 'total', 'loading', 'loading-name', 'theme', 'seek', 'smaller', 'larger', 'measure', 'notice', 'jump', 'percent', 'header', 'footer', 'spacing', 'sync', 'resume', 'find', 'search', 'query', 'search-close', 'found', 'results'].map((id) => document.getElementById(id));

let current = null; // 열려 있는 책 { name, bytes }
let paragraphs = []; // 열려 있는 책의 문단
let found = null; // 검색해서 찾아간 { paragraph, index, length }. 직접 쪽을 넘기면 지운다.
let page = 0;
let total = 1;
let pageWidth = 0;
let starts = [0]; // 문단마다 앞에 있는 글자 수. 마지막은 책 전체의 글자 수
let anchor = { paragraph: 0, index: 0 }; // 마지막으로 직접 넘긴 쪽의 첫 글자. 쪽이 다시 나뉘면 이 글자를 찾아간다.

// 책 전체는 보이지 않는 measure에 펼쳐 쪽을 나누는 데만 쓴다.
// 전체를 화면에 두면 큰 책은 한 쪽 넘길 때마다 브라우저가 전부 다시 훑어 1초 가까이 걸린다.
function pageOf({ paragraph, index }) {
  const text = measure.children[paragraph].firstChild;
  const range = document.createRange();
  range.setStart(text, index);
  range.setEnd(text, index + 1);
  const x = range.getBoundingClientRect().left - measure.getBoundingClientRect().left;
  return Math.floor((x + 1) / (pageWidth + GAP));
}

function firstLetter(page) {
  const paragraphs = measure.children;
  const next = firstIndex(paragraphs.length, (paragraph) => pageOf({ paragraph, index: 0 }) >= page);
  if (next === 0) return { paragraph: 0, index: 0 };
  // 앞 문단이 이 쪽까지 이어졌으면 그 문단의 중간이 첫 글자다.
  const paragraph = next - 1;
  const { length } = paragraphs[paragraph].textContent;
  const index = firstIndex(length, (i) => pageOf({ paragraph, index: i }) >= page);
  return index < length ? { paragraph, index } : { paragraph: next, index: 0 };
}

const createParagraph = (text) => {
  const p = document.createElement('p');
  p.textContent = text;
  return p;
};

let shown = { page: 1, percent: '0.0' };
const isTyping = (input) => document.activeElement === input;

function show(next) {
  page = clampPage(next, total);
  const start = firstLetter(page);
  const end = page + 1 < total ? firstLetter(page + 1) : { paragraph: measure.children.length, index: 0 };
  const paragraphs = [];
  for (let i = start.paragraph; i < measure.children.length && i <= end.paragraph; i++) {
    const text = measure.children[i].textContent
      .slice(i === start.paragraph ? start.index : 0, i === end.paragraph ? end.index : undefined);
    if (text) paragraphs.push(createParagraph(text));
  }
  if (start.index > 0) paragraphs[0].className = 'continued';
  book.replaceChildren(...paragraphs);
  seek.max = total;
  seek.value = page + 1;
  shown = { page: page + 1, percent: percentAt(starts, start) };
  if (!isTyping(jump)) jump.value = shown.page;
  if (!isTyping(percent)) percent.value = shown.percent;
  jump.style.width = `${String(total).length}ch`;
  percent.style.width = `${shown.percent.length}ch`;
  totalLabel.textContent = `/ ${total}`;
  saveScreen();
  highlight(start); // 표시는 다음에 열 때 남지 않도록 화면을 저장한 뒤에 한다.
  return start;
}

// 찾은 말이 다음 쪽까지 이어지면 이 쪽에 보이는 데까지만 표시한다.
function highlight(start) {
  const text = found && book.children[found.paragraph - start.paragraph]?.firstChild;
  if (!text) return;
  const from = found.index - (found.paragraph === start.paragraph ? start.index : 0);
  const clamp = (offset) => Math.min(Math.max(offset, 0), text.length);
  const range = document.createRange();
  range.setStart(text, clamp(from));
  range.setEnd(text, clamp(from + found.length));
  range.surroundContents(document.createElement('mark'));
}

// 다음에 열 때 index.html이 책을 읽어오기 전에 먼저 그릴 화면
function saveScreen() {
  localStorage.setItem('screen', JSON.stringify({
    style: stage.style.cssText,
    book: book.innerHTML,
    title: title.textContent,
    ...shown,
    total,
  }));
}

function relayout() {
  if (measure.hidden) return; // 떠나는 중
  layout();
  if (current) show(measure.children.length ? pageOf(anchor) : 0);
}

function toggleBars(visible = header.hidden) {
  if (!current && !header.hidden) return; // 책이 없으면 파일 열기가 보여야 한다.
  header.hidden = footer.hidden = !visible;
}

function goTo(next, match = null) {
  if (!current || measure.hidden) return;
  found = match;
  const start = show(next);
  anchor = match ?? start; // 찾아간 뒤에는 쪽이 다시 나뉘어도 찾은 말이 있는 쪽을 보인다.
  savePosition(current, anchor);
  queueUpload();
}

function layout() {
  const style = getComputedStyle(stage);
  const inner = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  pageWidth = Math.floor(Math.min(inner, MAX_PAGE_WIDTH));
  stage.style.setProperty('--page', `${pageWidth}px`);
  total = pageCount(measure.scrollWidth, pageWidth, GAP);
}

function render(book) {
  paragraphs = toParagraphs(decodeText(book.bytes));
  measure.replaceChildren(...paragraphs.map(createParagraph));
  starts = [0];
  for (const { length } of paragraphs) starts.push(starts.at(-1) + length);
  title.textContent = book.name;
  current = book;
  found = null;
  resetSearch();
  const saved = loadPosition(book);
  const exists = saved && saved.index < (paragraphs[saved.paragraph]?.length ?? 0);
  anchor = exists ? saved : { paragraph: 0, index: 0 };
  relayout();
}

const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

let latest = 0; // 여는 중에 다른 책을 열면 먼저 연 책의 결과는 버린다.
async function openBook(name, readBytes, alreadyShown = false) {
  const id = ++latest;
  loadingName.textContent = name;
  notice.hidden = true;
  loading.hidden = alreadyShown;
  try {
    await nextPaint(); // 화면을 멈추는 작업 전에 보여줄 것부터 그린다.
    const book = { name, bytes: await readBytes((done, total) => {
      if (id === latest) loadingName.textContent = `${name} (${done} / ${total}쪽)`;
    }) };
    if (id !== latest) return null;
    render(book);
    if (!alreadyShown) toggleBars(false);
    checkRemote();
    return book;
  } catch (error) {
    console.error(error);
    if (id === latest) {
      notice.textContent = error instanceof NoTextError ? error.message : '파일을 읽지 못했어요. 다시 골라주세요.';
      notice.hidden = false;
    }
    return null;
  } finally {
    if (id === latest) loading.hidden = true;
  }
}

// PDF는 뽑은 글만 책으로 삼는다. 저장할 때도 원본 대신 글만 남아 가볍다.
async function readFile(file, onProgress) {
  if (await isPdf(file)) return new TextEncoder().encode(await readPdfText(file, onProgress));
  return new Uint8Array(await file.arrayBuffer());
}

async function openFile(file) {
  if (!file) return;
  const book = await openBook(file.name, (onProgress) => readFile(file, onProgress));
  if (!book) return;
  try {
    await saveLastBook(book);
    await navigator.storage?.persist?.(); // 브라우저가 공간을 정리할 때 책을 지우지 않게 부탁한다.
  } catch (error) {
    console.error('책을 저장하지 못했다. 다음에 다시 골라야 한다.', error);
  }
}

async function resumeLastBook() {
  let book;
  try {
    book = await loadLastBook();
  } catch (error) {
    console.error('저장한 책을 불러오지 못했다.', error);
  }
  if (latest > 0) return; // 그새 다른 책을 골랐으면 그대로 둔다.
  if (book) {
    await openBook(book.name, () => book.bytes, title.textContent === book.name);
  } else if (localStorage.getItem('screen')) {
    localStorage.removeItem('screen'); // 책 없이 화면만 남았으면 넘길 수 없으니 처음 화면으로 돌아간다.
    location.reload();
  }
}

notice.addEventListener('click', () => { notice.hidden = true; });

fileInput.addEventListener('change', () => {
  openFile(fileInput.files[0]);
  fileInput.value = ''; // 같은 파일을 다시 골라도 change가 발생하게 한다.
  fileInput.blur();
});

// 기본 동작을 막지 않으면 브라우저가 놓은 파일로 이동해 버린다.
addEventListener('dragover', (event) => event.preventDefault());
addEventListener('drop', (event) => {
  event.preventDefault();
  openFile(event.dataTransfer.files[0]);
});

const keys = {
  ArrowRight: () => page + 1,
  PageDown: () => page + 1,
  ' ': () => page + 1,
  ArrowLeft: () => page - 1,
  PageUp: () => page - 1,
  Home: () => 0,
  End: () => total - 1,
};
addEventListener('keydown', (event) => {
  if (search.open) {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault(); // Chrome은 Esc를 누르면 검색창을 닫지 않고 검색어부터 지운다.
    return search.close();
  }
  // 브라우저의 찾기는 화면에 있는 한 쪽만 보므로 책 전체를 찾는 검색을 대신 연다.
  if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.code === 'KeyF' && current) {
    event.preventDefault();
    return openSearch();
  }
  if (event.target === jump || event.target === percent) return;
  if (event.key === 'Escape') return toggleBars();
  if (!keys[event.key] || event.target === fileInput || (event.key === ' ' && event.target.matches('button')) || event.metaKey || event.ctrlKey || event.altKey) return;
  event.preventDefault();
  goTo(keys[event.key]());
});

// 탭과 스와이프를 한곳에서 가른다. 손가락은 누르는 동안 조금씩 밀리므로 click에만 기대면 놓치는 탭이 생긴다.
const presses = new Map(); // 양손으로 누르면 겹칠 수 있어 손가락마다 따로 센다.
stage.addEventListener('pointerdown', (event) => {
  if (isTyping(jump) || isTyping(percent)) return document.activeElement.blur(); // 숫자 입력을 마치는 누름
  // 글자 선택을 푸는 누름은 넘기지 않는다.
  if (event.button !== 0 || !getSelection().isCollapsed) return;
  presses.set(event.pointerId, { x: event.clientX, y: event.clientY, time: event.timeStamp });
});
stage.addEventListener('pointercancel', (event) => { presses.delete(event.pointerId); });
stage.addEventListener('pointerup', (event) => {
  const press = presses.get(event.pointerId);
  if (!press) return;
  presses.delete(event.pointerId);
  const { x, y, time } = press;
  const dx = event.clientX - x;
  const dy = event.clientY - y;
  const isTouch = event.pointerType !== 'mouse';
  if (isTouch && Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy)) {
    goTo(dx < 0 ? page + 1 : page - 1);
  } else if (Math.hypot(dx, dy) < (isTouch ? SWIPE_MIN : 5) && event.timeStamp - time < LONG_PRESS && getSelection().isCollapsed) {
    // 한 손으로 들고 엄지로 아래만 눌러도 계속 읽도록 위쪽 1/3만 이전 쪽으로 쓴다.
    const { left, top, width, height } = stage.getBoundingClientRect();
    const isMiddle = (offset, size) => offset >= size / 3 && offset < size * 2 / 3;
    if (isMiddle(x - left, width) && isMiddle(y - top, height)) toggleBars();
    else goTo(y < top + height / 3 ? page - 1 : page + 1);
  }
});

seek.addEventListener('input', () => goTo(seek.valueAsNumber - 1));

for (const [input, name, move] of [
  [jump, 'page', (number) => goTo(Math.floor(number) - 1)],
  [percent, 'percent', (number) => goTo(pageOf(letterAt(starts, number)))],
]) {
  // 바로 새 숫자를 넣도록 비우고, 지금 값은 흐리게 남겨 둔다.
  input.addEventListener('focus', () => {
    input.placeholder = shown[name];
    input.value = '';
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') input.value = '';
    if (event.key === 'Escape' || event.key === 'Enter') input.blur();
  });
  // 아이폰 숫자판에는 엔터가 없어 입력칸을 떠날 때 이동한다.
  input.addEventListener('blur', () => {
    const number = input.value.trim().replace(',', '.').replace(/%$/, '');
    if (current && /^\d+(\.\d*)?$/.test(number)) move(Number(number));
    input.value = shown[name];
  });
}

const MAX_RESULTS = 300;

function createResult(match) {
  const text = paragraphs[match.paragraph];
  const { before, match: word, after } = excerpt(text, match);
  const button = document.createElement('button');
  button.type = 'button';
  const mark = document.createElement('mark');
  mark.textContent = word;
  const place = document.createElement('small');
  place.textContent = `${percentAt(starts, match)}%`;
  button.append(before, mark, after, place);
  button.addEventListener('click', () => {
    results.querySelector('[aria-current]')?.removeAttribute('aria-current');
    button.setAttribute('aria-current', 'true');
    search.close();
    toggleBars(false); // 찾은 말이 바에 가리지 않게 한다.
    goTo(pageOf(match), match);
  });
  const item = document.createElement('li');
  item.append(button);
  return item;
}

function runSearch() {
  const matches = findAll(paragraphs, query.value, MAX_RESULTS + 1);
  const isCut = matches.length > MAX_RESULTS;
  results.replaceChildren(...matches.slice(0, MAX_RESULTS).map(createResult));
  results.scrollTop = 0;
  if (!query.value.trim()) foundLabel.textContent = '';
  else if (!matches.length) foundLabel.textContent = '찾는 말이 없어요.';
  else foundLabel.textContent = isCut ? `앞에서부터 ${MAX_RESULTS}곳만 보여요. 더 길게 입력해보세요.` : `${matches.length}곳`;
}

function openSearch() {
  search.showModal();
  // 방금 본 결과가 있으면 거기서 이어 고르도록 자판을 띄우지 않는다.
  (results.querySelector('[aria-current]') ?? query).focus();
}

function resetSearch() {
  search.close();
  query.value = '';
  runSearch();
  findButton.hidden = false;
}

findButton.addEventListener('click', openSearch);
searchClose.addEventListener('click', () => search.close());
search.addEventListener('close', () => document.activeElement.blur()); // 스페이스로 쪽을 넘길 수 있게 한다.
query.addEventListener('input', runSearch);
query.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.isComposing) query.blur(); // 폰에서 자판을 내려 결과를 보인다.
});

const FONT = { min: 13, max: 35, step: 2, initial: 19 };
let fontSize = Number(localStorage.getItem('fontSize'));
if (!(fontSize >= FONT.min && fontSize <= FONT.max)) fontSize = FONT.initial;
function setFontSize(size) {
  fontSize = Math.min(Math.max(size, FONT.min), FONT.max);
  localStorage.setItem('fontSize', fontSize);
  stage.style.setProperty('--font-size', `${fontSize}px`);
  smaller.disabled = fontSize === FONT.min;
  larger.disabled = fontSize === FONT.max;
  relayout();
}
smaller.addEventListener('click', () => setFontSize(fontSize - FONT.step));
larger.addEventListener('click', () => setFontSize(fontSize + FONT.step));
setFontSize(fontSize);

const LINE_HEIGHTS = [1.5, 1.8, 2.1, 2.4];
let lineHeight = Number(localStorage.getItem('lineHeight'));
if (!LINE_HEIGHTS.includes(lineHeight)) lineHeight = 1.8;
stage.style.setProperty('--line-height', lineHeight);
spacing.addEventListener('click', () => {
  lineHeight = LINE_HEIGHTS[(LINE_HEIGHTS.indexOf(lineHeight) + 1) % LINE_HEIGHTS.length];
  localStorage.setItem('lineHeight', lineHeight);
  stage.style.setProperty('--line-height', lineHeight);
  relayout();
});

// 마우스로 버튼을 누른 뒤에도 스페이스로 페이지를 넘길 수 있게 한다.
header.addEventListener('click', (event) => {
  if (event.detail) event.target.closest('button')?.blur();
});

const systemDark = matchMedia('(prefers-color-scheme: dark)');
const isNight = () => (localStorage.getItem('theme') ?? (systemDark.matches ? 'dark' : 'light')) === 'dark';
const labelTheme = () => {
  themeButton.textContent = isNight() ? '주간' : '야간';
  // 상태 표시줄도 본문 배경과 같은 색으로 맞춘다.
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.body).backgroundColor;
};
themeButton.addEventListener('click', () => {
  const theme = isNight() ? 'light' : 'dark';
  localStorage.setItem('theme', theme);
  document.documentElement.style.colorScheme = theme;
  labelTheme();
});
systemDark.addEventListener('change', labelTheme);
labelTheme();

new ResizeObserver(relayout).observe(stage);

navigator.serviceWorker?.register('sw.js').catch((error) => console.error('오프라인 준비 실패', error));
// 펼쳐 둔 책 전체가 남아 있으면 Chrome이 새로고침할 때 정리하느라 1초 넘게 걸리므로 떠나기 전에 접는다.
addEventListener('beforeunload', () => {
  measure.hidden = true;
  setTimeout(() => { // 이동이 취소되어 이 화면에 남았으면 다시 펼친다.
    measure.hidden = false;
    relayout();
  }, 3000);
});

// 기기끼리 읽은 자리 잇기. 로그인하지 않았으면 아무것도 보내지 않는다.
let session = JSON.parse(localStorage.getItem('session') ?? 'null');
const returned = sessionFromHash(location.hash);
if (returned) { // 구글 로그인에서 막 돌아왔다.
  session = returned;
  localStorage.setItem('session', JSON.stringify(session));
  history.replaceState(null, '', location.pathname + location.search);
}
localStorage.removeItem('syncCode'); // 연결 코드를 쓰던 때의 흔적
let pending = null; // 아직 보내지 못한 { book, letter, readAt }
let uploadTimer = 0;
let renewing = null; // 토큰을 동시에 두 번 새로 받지 않는다.
const idOf = async (book) => (book.id ??= await bookId(book.bytes));

async function token() {
  renewing ??= freshSession(session).finally(() => { renewing = null; });
  const fresh = await renewing;
  if (session && fresh !== session) {
    session = fresh;
    localStorage.setItem('session', JSON.stringify(session));
  }
  return fresh.accessToken;
}

function failSync(error) {
  if (!(error instanceof SignedOutError)) return console.warn(error); // 인터넷이 없으면 다음에 다시 보낸다.
  signOut();
  notice.textContent = '로그인이 풀렸어요. 위쪽 바의 로그인을 눌러 다시 로그인해주세요.';
  notice.hidden = false;
}

function queueUpload() {
  resumeButton.hidden = true;
  if (!session) return;
  pending = { book: current, letter: letterOf(starts, anchor), readAt: Date.now() };
  clearTimeout(uploadTimer);
  uploadTimer = setTimeout(upload, 2000); // 빠르게 넘길 때마다 보내지 않는다.
}

async function upload(options) {
  if (!session || !pending) return;
  const { book, ...mine } = pending;
  pending = null;
  try {
    await syncPosition(await token(), await idOf(book), mine, fetch, options);
  } catch (error) {
    pending ??= { book, ...mine };
    failSync(error);
  }
}

// 다른 기기에서 더 나중에 읽은 곳이 이 쪽 밖이면 그리로 갈지 묻는다.
async function checkRemote() {
  const book = current;
  if (!session || !book) return;
  try {
    const latest = await syncPosition(await token(), await idOf(book));
    if (book !== current || measure.hidden) return;
    const start = letterOf(starts, firstLetter(page));
    const end = page + 1 < total ? letterOf(starts, firstLetter(page + 1)) : starts.at(-1);
    if (!shouldOffer(latest, { readAt: loadPosition(book)?.at ?? 0, start, end })) return;
    const position = positionAt(starts, latest.letter);
    resumeButton.textContent = `다른 기기에서 ${percentAt(starts, position)}%까지 읽었어요. 누르면 이어 읽어요.`;
    resumeButton.onclick = () => goTo(pageOf(position));
    resumeButton.hidden = false;
  } catch (error) {
    failSync(error);
  }
}

function signOut() {
  session = null;
  localStorage.removeItem('session');
  resumeButton.hidden = true;
  labelSync();
}
const labelSync = () => { syncButton.textContent = session ? '로그아웃' : '로그인'; };
labelSync();

syncButton.addEventListener('click', () => {
  if (!session) location.assign(signInUrl(location.origin + location.pathname));
  else if (confirm('로그아웃할까요? 다른 기기와 읽은 자리를 더 잇지 않아요.')) signOut();
});

// 다른 앱으로 가면 바로 보내고, 돌아오면 그새 다른 기기에서 읽었는지 본다.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') upload({ keepalive: true });
  else checkRemote();
});

resumeLastBook();
