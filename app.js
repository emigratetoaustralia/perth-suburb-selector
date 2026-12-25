import { match, countInRent, rentRange, bend, toPosition, toRent, SLIDER, easiestChange, monthly } from './match.js';
import { openWithCode, openWithKey } from './vault.js';

const POST = 'https://www.patreon.com/posts/perth-suburb-za-159034245';
const BUDGET = 'https://emigratetoaustralia.github.io/perth-budget/';
const FIRST = 4; // results shown before "Покажи още"

const HOMES = {
  unit2: { label: 'Апартамент с 2 спални', chip: 'Апартамент, 2 спални', row: 'Апартамент, 2 спални' },
  house3: { label: 'Къща с 3 спални', chip: 'Къща, 3 спални', row: 'Къща, 3 спални' },
  house4: { label: 'Къща с 4 спални', chip: 'Къща, 4 спални', row: 'Къща, 4 спални' },
};
const WISHES = {
  coastal: { label: 'Плаж наблизо', small: 'Плажът е в квартала или до него', chip: 'Плаж', yes: 'Близо до плажа', no: 'Не е до плажа' },
  lively: { label: 'Оживени улици', small: 'Кафенета и заведения наблизо', chip: 'Оживено', yes: 'Оживен квартал', no: 'По-спокоен, отколкото търсиш' },
  quiet: { label: 'Спокойствие', small: 'Тихи жилищни улици', chip: 'Спокойно', yes: 'Спокоен квартал', no: 'По-оживен, отколкото търсиш' },
};
const TRAINS = [25, 40, 50];
const STEPS = ['dom', 'naem', 'vlak', 'vazhno'];

// ---------- State, saved after every change ----------
const load = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const save = (key, value) => { try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch {} };

let data, vault, places;
let answers = { home: null, maxRent: null, maxTrain: undefined, wishes: [] };
let showAll = false;

function restore() {
  try {
    const a = JSON.parse(load('ea-suburbs'));
    if (!a || !HOMES[a.home]) return;
    const { min, max } = limits(a.home);
    answers = {
      home: a.home,
      maxRent: Number.isFinite(a.maxRent) ? Math.min(max, Math.max(min, a.maxRent)) : null,
      maxTrain: a.maxTrain === null || (Number.isFinite(a.maxTrain) && a.maxTrain > 0) ? a.maxTrain : undefined,
      wishes: Array.isArray(a.wishes) ? a.wishes.filter((w) => WISHES[w]) : [],
    };
  } catch {}
}
function set(change) { Object.assign(answers, change); showAll = false; save('ea-suburbs', JSON.stringify(answers)); }
const track = (path) => window.goatcounter?.count?.({ path, title: path, event: true });

// ---------- Text helpers ----------
const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
const aud = (n) => `<span class="ea-num">AUD\u00a0${number(n)}</span>`;
const suburbs = (n) => `${n} ${n === 1 ? 'квартал' : 'квартала'}`;
const inBudget = (n) => (n ? `${suburbs(n)} в бюджета ти` : 'Няма квартал в бюджета ти');
const minutes = (n) => `${n} ${n === 1 ? 'минута' : 'минути'}`;
const icon = (name, cls = '') => `<svg class="ea-icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${{
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  ext: '<path d="M7 17 17 7M8 7h9v9"/>',
  minus: '<path d="M6 12h12"/>',
  plus: '<path d="M6 12h12M12 6v12"/>',
}[name]}</svg>`;

// Slider range: from just under the cheapest suburb to just over the dearest.
function limits(home) {
  const { min, max } = rentRange(data.suburbs, home);
  const low = Math.floor((min - 1) / 50) * 50, high = Math.ceil(max / 50) * 50;
  return { min: low, mid: bend(data.suburbs, home, low, high), max: high };
}
function moveRent(by) {
  const { min, max } = limits(answers.home);
  set({ maxRent: Math.min(max, Math.max(min, answers.maxRent + by)) });
  paintRent();
}

// ---------- Screens. Each returns { html, bar, back, ready } ----------
const progress = (i) => `<div class="ea-progress"><div class="ea-progress__label"><span>Въпрос ${i} от 4</span></div>
  <div class="ea-progress__track" role="progressbar" aria-label="Напредък" aria-valuemin="0" aria-valuemax="4" aria-valuenow="${i}"><div class="ea-progress__fill" data-width="${i * 25}"></div></div></div>`;
const question = (i, title, lead, body) => `<div class="ea-stack ea-stack--lg">${progress(i)}
  <div class="ea-stack ea-stack--sm"><h1 class="ea-title" tabindex="-1">${title}</h1><p class="ea-lead">${lead}</p>${i > 1 || places ? '' : '<p class="ea-note">Накрая ще ти трябва код от Patreon.</p>'}</div>${body}</div>`;
const choice = (type, name, value, label, small, on) => `<label class="ea-choice"><input type="${type}" name="${name}" value="${value}"${on ? ' checked' : ''}>
  <span class="ea-choice__text">${label}<small>${small}</small></span></label>`;
const bar = (label, { back = true, off = false } = {}) => `<div class="ea-bar">${back ? '<button class="ea-btn ea-btn--secondary" data-do="back">Назад</button>' : ''}
  <button class="ea-btn ea-btn--primary" data-do="next"${off ? ' disabled' : ''}>${label}</button></div>`;

const screens = {
  dom() {
    const options = Object.entries(HOMES).map(([id, h]) => {
      const { min, max } = rentRange(data.suburbs, id);
      return choice('radio', 'home', id, h.label, `${aud(min)} до ${number(max)} на седмица`, answers.home === id);
    }).join('');
    return {
      html: question(1, 'Какво жилище търсиш?', 'В Австралия броят само спалните, без хола.',
        `<div class="ea-stack" role="radiogroup" aria-label="Жилище">${options}</div>
        <p class="ea-note">Най-ниският и най-високият среден наем сред кварталите в приложението. ${data.source}.</p>`),
      bar: bar('Продължи', { back: false, off: !answers.home }),
    };
  },

  naem() {
    const { min, mid, max } = limits(answers.home);
    if (answers.maxRent == null || answers.maxRent < min || answers.maxRent > max) {
      const rents = data.suburbs.map((s) => s.rent[answers.home]).filter(Boolean).sort((a, b) => a - b);
      set({ maxRent: Math.round(rents[Math.floor(rents.length / 2)] / 10) * 10 });
    }
    return {
      html: question(2, 'Колко можеш да даваш за наем?', 'Наемът в Австралия се обявява на седмица.',
        `<div class="ea-card ea-stack"><div><label class="ea-field__label" for="rent">Най-много на седмица</label>
          <div class="ea-amount" id="amount"></div><p class="ea-note" id="month"></p></div>
          <div class="stepper"><button class="ea-btn ea-btn--secondary" data-rent="-10" aria-label="С AUD 10 по-малко">${icon('minus')}</button>
          <input class="ea-slider" id="rent" type="range" min="0" max="${SLIDER}" step="1">
          <button class="ea-btn ea-btn--secondary" data-rent="10" aria-label="С AUD 10 повече">${icon('plus')}</button></div>
          <div class="scale ea-note"><span>${aud(min)}</span>${mid ? `<span>${aud(mid)}</span>` : ''}<span>${aud(max)}</span></div></div>
        <div class="ea-stack ea-stack--sm" aria-live="polite"><p class="ea-h3" id="count"></p><p class="ea-lead" id="more"></p></div>`),
      bar: bar('Продължи'),
      ready: paintRent,
    };
  },

  vlak() {
    const inRent = data.suburbs.filter((s) => s.rent[answers.home] != null && s.rent[answers.home] <= answers.maxRent);
    const count = (limit) => inRent.filter((s) => s.train?.minutes != null && s.train.minutes <= limit).length;
    const options = TRAINS.map((t) => choice('radio', 'train', t, `До ${t} минути`, inBudget(count(t)), answers.maxTrain === t)).join('');
    return {
      html: question(3, 'Колко да трае влакът до центъра?', 'Сутрин в делничен ден, без пътя до гарата.',
        `<div class="ea-stack" role="radiogroup" aria-label="Време с влак">${options}
        ${choice('radio', 'train', 'none', 'Влакът не е важен', `Ще карам кола или няма да пътувам до центъра. ${inBudget(inRent.length)}`, answers.maxTrain === null)}</div>`),
      bar: bar('Продължи', { off: answers.maxTrain === undefined }),
    };
  },

  vazhno() {
    const options = Object.entries(WISHES).map(([id, w]) => choice('checkbox', 'wish', id, w.label, w.small, answers.wishes.includes(id))).join('');
    return {
      html: question(4, 'Какво още е важно за теб?', 'Избери каквото искаш или продължи без избор.',
        `<div class="ea-stack" role="group" aria-label="Предпочитания">${options}</div>
        <p class="ea-note">Кварталите, които го имат, излизат първи. Останалите не се скриват.</p>`),
      bar: bar('Виж кварталите'),
    };
  },

  rezultati() {
    const { matches, near } = match(data.suburbs, answers);
    if (!places) return gate(matches.length, near.length);
    const chips = `<div class="ea-chips" role="group" aria-label="Промени отговорите си">${[
      ['dom', HOMES[answers.home].chip],
      ['naem', `До AUD\u00a0${number(answers.maxRent)}`],
      ['vlak', answers.maxTrain == null ? 'Без значение от влака' : `До ${answers.maxTrain} мин с влак`],
      ['vazhno', answers.wishes.map((w) => WISHES[w].chip).join(', ') || 'Без предпочитания'],
    ].map(([to, t]) => `<a class="ea-chip" href="#${to}" aria-label="Промени: ${t}">${t}${icon('edit')}</a>`).join('')}</div>`;
    const shown = showAll ? matches : matches.slice(0, FIRST);
    const change = matches.length ? null : easiestChange(data.suburbs, answers);
    const to = change && (change.key === 'rent' ? Math.ceil(change.to / 10) * 10 : change.to);
    return {
      wide: true,
      html: `<div class="ea-stack ea-stack--lg"><div class="ea-stack"><h1 class="ea-title" tabindex="-1">${matches.length ? `${suburbs(matches.length)} за теб` : 'Няма квартал в тези граници'}</h1>${chips}</div>
        ${change ? `<div class="ea-card ea-stack"><p>${change.key === 'rent' ? `Най-близкият е с наем ${aud(change.to)} на седмица.` : `Най-близкият е на ${minutes(change.to)} с влак.`}</p>
          <button class="ea-btn ea-btn--primary start" data-change="${change.key}" data-to="${to}">${change.key === 'rent' ? `Вдигни наема до AUD\u00a0${number(to)}` : `Увеличи пътуването до ${minutes(to)}`}</button></div>` : ''}
        ${shown.length ? `<div class="results">${shown.map((r) => card(r)).join('')}</div>` : ''}
        ${shown.length < matches.length ? `<button class="ea-btn ea-btn--secondary start" data-do="all">Покажи още ${matches.length - shown.length}</button>` : ''}
        ${near.length ? `<section class="ea-stack"><h2 class="ea-h2">Малко над границите ти</h2><div class="results">${near.slice(0, FIRST).map((r) => card(r, true)).join('')}</div></section>` : ''}
        <p class="ea-note">Наемът е медиана за ${HOMES[answers.home].label.toLowerCase()}: половината жилища се дават за повече. ${data.source}. Времето е само за влака, без пътя до гарата.</p>
        <button class="ea-btn ea-btn--quiet start outdent" data-do="restart">Започни отначало</button></div>`,
    };
  },

  kvartal(id) {
    if (!places) return gate();
    const index = places.findIndex((p) => p.id === id);
    if (index < 0) return null;
    const p = places[index], s = data.suburbs[index];
    const { matches, near } = match(data.suburbs, answers);
    const result = [...matches, ...near].find((r) => r.suburb === s);
    const rent = s.rent[answers.home];
    return {
      back: '#rezultati',
      html: `<div class="ea-stack ea-stack--lg"><div class="ea-stack ea-stack--sm">${result ? badge(result, near.includes(result)) : ''}
        <h1 class="ea-title" tabindex="-1">${p.name}</h1><p class="ea-lead">${p.lead}</p></div>
        ${result ? `<ul class="ea-reasons">${reasons(result)}</ul>` : ''}
        <section class="ea-card"><h2 class="ea-h3">Среден наем на седмица</h2><dl class="ea-rows">${Object.entries(HOMES).map(([h, t]) => `<div class="ea-row${h === answers.home ? ' ea-row--on' : ''}"><dt>${t.row}${h === answers.home ? '<small>Твоят избор</small>' : ''}</dt><dd>${s.rent[h] == null ? 'Няма данни' : aud(s.rent[h])}</dd></div>`).join('')}</dl>
        <p class="ea-note">${rent == null ? '' : `За твоя избор това прави ${aud(monthly(rent))} на месец. `}${data.source}.</p></section>
        <div class="ea-alert ea-alert--warn">${icon('alert')}<div><strong>Провери преди да наемеш</strong><br>${p.check}</div></div>
        <a class="ea-btn ea-btn--quiet start outdent" href="https://reiwa.com.au/suburb/${p.reiwa}/" target="_blank" rel="noopener">Виж ${p.name} в REIWA${icon('ext')}</a></div>`,
      bar: `<div class="ea-bar"><a class="ea-btn ea-btn--primary" href="${BUDGET}" target="_blank" rel="noopener">Сметни целия си бюджет</a></div>`,
    };
  },
};

function gate(found, near) {
  const title = found ? `Намерихме ${suburbs(found)} за теб` : near ? `Намерихме ${suburbs(near)} близо до границите ти` : 'Отключи кварталите';
  return {
    back: '#vazhno',
    html: `<form class="ea-stack ea-stack--lg" id="gate" novalidate><div class="ea-stack ea-stack--sm"><h1 class="ea-title" tabindex="-1">${title}</h1>
      <p class="ea-lead">Въведи кода от Patreon, за да ги видиш. Безплатен е за всички членове.</p></div>
      <div class="ea-field"><label class="ea-field__label" for="code">Код за достъп</label>
      <input class="ea-input" id="code" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="code-error">
      <p class="ea-field__error" id="code-error" role="alert"></p></div>
      <div class="ea-stack ea-stack--sm"><button class="ea-btn ea-btn--primary ea-btn--full">Отключи</button>
      <a class="ea-btn ea-btn--secondary ea-btn--full" href="${POST}" target="_blank" rel="noopener">Вземи кода от Patreon${icon('ext')}</a></div></form>`,
  };
}

function badge(r, isNear) {
  if (isNear) return '<span class="ea-badge ea-badge--warn">Малко над границите ти</span>';
  if (r.met === r.of) return `<span class="ea-badge ea-badge--good">${icon('check')}Покрива всичко</span>`;
  return `<span class="ea-badge">Покрива ${r.met} от ${r.of}</span>`;
}

function reasons(r) {
  const line = (ok, t) => `<li>${ok ? icon('check', 'ea-yes') : icon('alert', 'ea-no')}<span>${t}</span></li>`;
  const list = r.checks.map((c) => {
    if (c.key === 'rent') return line(c.ok, c.by === 0 ? 'Точно в бюджета ти' : `${aud(Math.abs(c.by))} ${c.ok ? 'под' : 'над'} бюджета ти`);
    if (c.key === 'train') return line(c.ok, `${minutes(r.train)} с влак до центъра${c.ok ? '' : `, ${-c.by} над границата ти`}`);
    return line(c.ok, WISHES[c.key][c.ok ? 'yes' : 'no']);
  });
  if (answers.maxTrain == null) list.splice(1, 0, r.suburb.train ? (r.train == null ? '' : line(true, `${minutes(r.train)} с влак до центъра`)) : line(false, 'Няма гара'));
  return list.join('');
}

function card(r, isNear) {
  const p = places[data.suburbs.indexOf(r.suburb)];
  return `<article class="ea-card ea-stack">${badge(r, isNear)}<div class="split"><h3 class="ea-h2">${p.name}</h3>
    <span><strong>${aud(r.rent)}</strong> <span class="ea-note">на седмица</span></span></div>
    <ul class="ea-reasons">${reasons(r)}</ul><a class="ea-btn ea-btn--secondary ea-btn--full" href="#kvartal/${p.id}">Виж ${p.name}</a></article>`;
}

function paintRent() {
  const position = toPosition(answers.maxRent, limits(answers.home));
  const slider = document.getElementById('rent');
  const now = countInRent(data.suburbs, answers.home, answers.maxRent);
  const more = countInRent(data.suburbs, answers.home, answers.maxRent + 50);
  const total = countInRent(data.suburbs, answers.home, Infinity);
  slider.value = Math.round(position);
  slider.style.setProperty('--fill', `${(position / SLIDER) * 100}%`);
  slider.setAttribute('aria-valuetext', `AUD ${answers.maxRent} на седмица`);
  document.getElementById('amount').innerHTML = aud(answers.maxRent);
  document.getElementById('month').innerHTML = `Около ${aud(monthly(answers.maxRent))} на месец`;
  document.getElementById('count').textContent = `${now} от ${suburbs(total)} ${now === 1 ? 'влиза' : 'влизат'} в бюджета`;
  document.getElementById('more').innerHTML = more > now ? `С ${aud(50)} повече на седмица стават ${more}.` : '';
}

// ---------- Moving between screens. The address holds the screen, so the phone's Back works ----------
const main = document.getElementById('main'), barEl = document.getElementById('bar'), back = document.getElementById('back');
const answered = { dom: () => answers.home, naem: () => answers.maxRent != null, vlak: () => answers.maxTrain !== undefined, vazhno: () => true };
const go = (to) => { location.hash = to; };
let scrolls = {}, current = null;

function render() {
  let [name, arg] = location.hash.slice(1).split('/');
  if (!screens[name]) name = answers.home && answers.maxTrain !== undefined ? 'rezultati' : 'dom';
  // An address opened too early goes to the first unanswered question.
  const last = STEPS.includes(name) ? STEPS.indexOf(name) : STEPS.length;
  const gap = STEPS.slice(0, last).find((s) => !answered[s]());
  if (gap) return location.replace(`#${gap}`);
  const screen = screens[name](arg);
  if (!screen) return location.replace('#rezultati');
  if (current) scrolls[current.at] = scrollY;
  const at = `${name}/${arg ?? ''}`, moved = current && current.at !== at;
  const returning = name === 'rezultati' && current?.at.startsWith('kvartal/');
  current = { at, name, back: screen.back };
  main.innerHTML = screen.html;
  main.classList.toggle('ea-main--wide', !!screen.wide);
  barEl.innerHTML = screen.bar ?? '';
  back.hidden = !screen.back;
  for (const el of main.querySelectorAll('[data-width]')) el.style.width = `${el.dataset.width}%`;
  screen.ready?.();
  if (moved) {
    main.querySelector('h1')?.focus({ preventScroll: true });
    scrollTo(0, returning ? scrolls[at] ?? 0 : 0);
  }
}

function next() {
  const i = STEPS.indexOf(current.name);
  track(`suburbs-${current.name}`);
  go(STEPS[i + 1] ?? 'rezultati');
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do],[data-rent],[data-change]');
  if (!el) return;
  if (el.dataset.rent) return moveRent(Number(el.dataset.rent));
  if (el.dataset.change) { set(el.dataset.change === 'rent' ? { maxRent: Number(el.dataset.to) } : { maxTrain: Number(el.dataset.to) }); render(); return main.querySelector('h1').focus(); }
  if (el.dataset.do === 'next') next();
  if (el.dataset.do === 'back') go(STEPS[STEPS.indexOf(current.name) - 1]);
  if (el.dataset.do === 'all') { showAll = true; render(); main.querySelectorAll('.results article a')[FIRST]?.focus(); }
  if (el.dataset.do === 'restart') { answers = { home: null, maxRent: null, maxTrain: undefined, wishes: [] }; save('ea-suburbs', null); go('dom'); }
});
back.addEventListener('click', () => go(current.back));

main.addEventListener('input', (e) => {
  if (e.target.id === 'rent') { set({ maxRent: toRent(Number(e.target.value), limits(answers.home)) }); paintRent(); }
});
// The slider moves in positions, not dollars, so the arrow keys are told what AUD 10 is.
main.addEventListener('keydown', (e) => {
  const by = { ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10, PageUp: 100, PageDown: -100 }[e.key];
  if (e.target.id === 'rent' && by) { e.preventDefault(); moveRent(by); }
});
main.addEventListener('change', (e) => {
  const { name, value, checked } = e.target;
  if (name === 'home') set({ home: value, maxRent: null });
  else if (name === 'train') set({ maxTrain: value === 'none' ? null : Number(value) });
  else if (name === 'wish') {
    // Lively and quiet cannot both be true, so the newer choice wins.
    const other = { lively: 'quiet', quiet: 'lively' }[value];
    const wishes = answers.wishes.filter((w) => w !== value && !(checked && w === other));
    if (checked) wishes.push(value);
    set({ wishes });
    for (const box of main.querySelectorAll('[name=wish]')) box.checked = wishes.includes(box.value);
  } else return;
  const button = barEl.querySelector('[data-do=next]');
  if (button) button.disabled = false;
});
main.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = document.getElementById('code'), error = document.getElementById('code-error'), button = e.target.querySelector('button');
  const fail = (t) => { error.textContent = t; input.setAttribute('aria-invalid', 'true'); input.focus(); };
  if (!input.value.trim()) return fail('Въведи кода от публикацията в Patreon.');
  button.disabled = true;
  const opened = await openWithCode(vault, input.value).catch(() => undefined);
  button.disabled = false;
  if (opened === undefined) return fail('Този браузър не може да отвори кварталите. Опитай с друг.');
  if (!opened) { track('suburbs-code-wrong'); return fail('Кодът не е верен. Провери го в Patreon, може да е сменен.'); }
  places = opened.places;
  save('ea-suburbs-key', opened.key);
  track('suburbs-unlocked');
  render();
  scrollTo(0, 0);
  main.querySelector('h1')?.focus();
});

// ---------- Theme ----------
const themeButton = document.getElementById('theme');
function paintTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  themeButton.innerHTML = icon(dark ? 'sun' : 'moon');
  themeButton.setAttribute('aria-label', dark ? 'Светла тема' : 'Тъмна тема');
}
themeButton.addEventListener('click', () => {
  const to = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = to;
  save('ea-theme', to);
  paintTheme();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  if (!load('ea-theme')) { document.documentElement.dataset.theme = e.matches ? 'dark' : 'light'; paintTheme(); }
});

// ---------- Start ----------
paintTheme();
try {
  const get = (file) => fetch(file).then((r) => { if (!r.ok) throw new Error(file); return r.json(); });
  [data, vault] = await Promise.all([get('data.json'), get('places.json')]);
  const key = load('ea-suburbs-key');
  if (key) { places = await openWithKey(vault, key); if (!places) save('ea-suburbs-key', null); }
  restore();
  addEventListener('hashchange', render);
  render();
} catch {
  main.innerHTML = '<div class="ea-empty"><h1 class="ea-h2">Приложението не се зареди</h1><p class="ea-lead">Провери интернета си и опитай пак.</p><a class="ea-btn ea-btn--primary" href="./">Опитай пак</a></div>';
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
