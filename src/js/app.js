/* ============================================================
   ANEMOS — Северный Кипр под ключ
   app.js: quiz, calculators, modal, lead capture
   ============================================================ */
(function () {
  'use strict';

  /* ==========================================================
     КОНФИГУРАЦИЯ — единственное место, которое нужно править
     при подключении к реальному CRM / боту.
     ========================================================== */
  const CONFIG = {
    // Куда отправлять заявки (POST JSON). Пусто = демо-режим:
    // заявка сохраняется в localStorage и выводится в консоль.
    leadEndpoint: '',
    // Например: 'https://formspree.io/f/xxxxxxx'
    // или webhook amoCRM / Bitrix24 / Make / n8n.
    telegramBot: 'anemos_cyprus_bot',
    phone: '+90 533 000 00 00'
  };

  /* ----------------------------------------------------------
     Helpers
     ---------------------------------------------------------- */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const money = (n) =>
    '£' + Math.round(n).toLocaleString('ru-RU').replace(/\u00A0/g, ' ');
  const usd = (n) =>
    '$' + Math.round(n).toLocaleString('ru-RU').replace(/\u00A0/g, ' ');
  const pct = (n) => (Math.round(n * 10) / 10).toFixed(1).replace('.', ',') + '%';

  /* ----------------------------------------------------------
     UTM / source tracking
     ---------------------------------------------------------- */
  const params = new URLSearchParams(location.search);
  const traffic = {
    source: params.get('utm_source') || '',
    medium: params.get('utm_medium') || '',
    campaign: params.get('utm_campaign') || '',
    start: params.get('start') || ''
  };
  const utmLabel = () =>
    [traffic.source, traffic.medium, traffic.campaign].filter(Boolean).join('_') ||
    traffic.start || 'site_organic';

  /* ----------------------------------------------------------
     Telegram deep links — единая точка настройки ника бота
     ---------------------------------------------------------- */
  $$('a[href^="https://t.me/"]').forEach(function (a) {
    try {
      const u = new URL(a.getAttribute('href'));
      a.setAttribute(
        'href',
        'https://t.me/' + CONFIG.telegramBot + (u.search ? u.search : '')
      );
    } catch (e) { /* оставляем как есть */ }
  });

  /* ----------------------------------------------------------
     Header, progress, mobile nav
     ---------------------------------------------------------- */
  const header = $('#header');
  const progress = $('#progress');
  const burger = $('#burger');
  const nav = $('#nav');

  function onScroll() {
    const y = window.scrollY || document.documentElement.scrollTop;
    if (header) header.classList.toggle('is-scrolled', y > 40);
    if (progress) {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      progress.style.width = (h > 0 ? (y / h) * 100 : 0) + '%';
    }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (burger && nav) {
    burger.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open');
      burger.classList.toggle('is-open', open);
      burger.setAttribute('aria-expanded', String(open));
      document.body.style.overflow = open ? 'hidden' : '';
    });
    $$('a', nav).forEach((a) =>
      a.addEventListener('click', () => {
        nav.classList.remove('is-open');
        burger.classList.remove('is-open');
        burger.setAttribute('aria-expanded', 'false');
        document.body.style.overflow = '';
      })
    );
  }

  /* ----------------------------------------------------------
     Reveal on scroll
     ---------------------------------------------------------- */
  const revealTargets = $$(
    '.adv, .seg, .obj, .rev, .faq__item, .tour__media, .tour__body, .section__head, .calc, .quiz, .lead__text, .lead__form, .stat'
  );
  revealTargets.forEach((el) => el.classList.add('reveal'));

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    revealTargets.forEach((el, i) => {
      el.style.transitionDelay = Math.min(i % 6, 5) * 60 + 'ms';
      io.observe(el);
    });
  } else {
    revealTargets.forEach((el) => el.classList.add('is-visible'));
  }

  /* ==========================================================
     QUIZ
     ========================================================== */
  const QUESTIONS = [
    {
      id: 'goal',
      title: 'Какая у вас главная цель?',
      options: [
        { v: 'family', label: 'Переехать с семьёй / дать детям образование' },
        { v: 'invest', label: 'Инвестировать и получать доход в валюте' },
        { v: 'backup', label: 'Купить «запасной аэродром» / дом для отдыха' },
        { v: 'explore', label: 'Пока изучаю, хочу понять бюджет' }
      ]
    },
    {
      id: 'with',
      title: 'С кем планируете переезд?',
      options: [
        { v: 'alone', label: 'Один / пара' },
        { v: 'preschool', label: 'С детьми дошкольного возраста — нужен садик' },
        { v: 'school', label: 'С детьми-школьниками — нужна школа' },
        { v: 'no_move', label: 'Пока без переезда, только инвестиции' }
      ]
    },
    {
      id: 'budget',
      title: 'Какой бюджет на объект рассматриваете?',
      options: [
        { v: 'b1', label: 'До £80 000' },
        { v: 'b2', label: '£80 000–120 000' },
        { v: 'b3', label: '£120 000–200 000' },
        { v: 'b4', label: '£200 000+' },
        { v: 'b0', label: 'Пока не определился, нужна консультация' }
      ]
    },
    {
      id: 'location',
      title: 'Что для вас важнее в локации?',
      options: [
        { v: 'iskele', label: 'Море и курортная инфраструктура — Искеле / Лонг-Бич' },
        { v: 'esentepe', label: 'Спокойный «европейский» анклав — Эсентепе / Лапта' },
        { v: 'kyrenia', label: 'Город с русскоязычным сообществом и школами — Кирения' },
        { v: 'yield', label: 'Доходность и ликвидность, готов на развивающийся район' }
      ]
    },
    {
      id: 'vnzh',
      title: 'Нужна ли помощь с ВНЖ и документами?',
      options: [
        { v: 'main', label: 'Да, это главное — без ВНЖ переезд не имеет смысла' },
        { v: 'understand', label: 'Да, но хочу сначала понять процедуру' },
        { v: 'no', label: 'Нет, только подбор недвижимости' },
        { v: 'unknown', label: 'Пока не знаю' }
      ]
    },
    {
      id: 'when',
      title: 'Когда планируете первый шаг?',
      options: [
        { v: 'soon', label: 'Готов прилететь на просмотр в ближайшие 1–2 месяца' },
        { v: 'mid', label: 'Планирую через 3–6 месяцев' },
        { v: 'year', label: 'Через год+' },
        { v: 'info', label: 'Пока просто собираю информацию' }
      ]
    }
  ];

  const BUDGET_LABEL = {
    b1: 'до £80 000',
    b2: '£80 000–120 000',
    b3: '£120 000–200 000',
    b4: '£200 000+',
    b0: 'бюджет уточняется'
  };
  const LOCATION_LABEL = {
    iskele: 'Искеле / Лонг-Бич',
    esentepe: 'Эсентепе / Лапта',
    kyrenia: 'Кирения',
    yield: 'район под доходность'
  };
  const VNZH_LABEL = {
    main: 'нужна помощь с ВНЖ — приоритет',
    understand: 'нужна помощь с ВНЖ — сначала процедура',
    no: 'ВНЖ не требуется',
    unknown: 'по ВНЖ пока не определились'
  };
  const WHEN_LABEL = {
    soon: '1–2 месяца',
    mid: '3–6 месяцев',
    year: 'год+',
    info: 'собирает информацию'
  };

  const quizStage = $('#quizStage');
  const quizBar = $('#quizBar');
  const quizStepEl = $('#quizStep');
  const quizPctEl = $('#quizPct');
  const quizBack = $('#quizBack');
  const quizNext = $('#quizNext');
  const quizBox = $('#quizApp');
  const quizResult = $('#quizResult');

  const answers = {};
  let step = 0;

  function renderStep() {
    if (!quizStage) return;
    const q = QUESTIONS[step];
    const chosen = answers[q.id];

    quizStage.innerHTML =
      '<div class="q-step">' +
        '<span class="q-num">Вопрос ' + (step + 1) + '</span>' +
        '<h3 class="q-title">' + q.title + '</h3>' +
        '<div class="q-opts" role="group" aria-label="' + q.title + '">' +
          q.options.map(function (o) {
            return '<button type="button" class="q-opt' + (chosen === o.v ? ' is-selected' : '') +
              '" data-value="' + o.v + '">' + o.label + '</button>';
          }).join('') +
        '</div>' +
      '</div>';

    $$('.q-opt', quizStage).forEach(function (btn) {
      btn.addEventListener('click', function () {
        answers[q.id] = btn.dataset.value;
        $$('.q-opt', quizStage).forEach((b) => b.classList.remove('is-selected'));
        btn.classList.add('is-selected');
        quizNext.disabled = false;
        // авто-переход через мгновение
        setTimeout(function () {
          if (step < QUESTIONS.length - 1) {
            step++;
            renderStep();
          }
        }, 220);
      });
    });

    const p = Math.round((step / QUESTIONS.length) * 100);
    if (quizBar) quizBar.style.width = p + '%';
    if (quizStepEl) quizStepEl.textContent = 'Вопрос ' + (step + 1) + ' из ' + QUESTIONS.length;
    if (quizPctEl) quizPctEl.textContent = p + '%';
    if (quizBack) quizBack.disabled = step === 0;
    if (quizNext) {
      quizNext.disabled = !answers[q.id];
      quizNext.textContent = step === QUESTIONS.length - 1 ? 'Получить план' : 'Далее';
    }
  }

  function segmentOf() {
    if (answers.goal === 'invest' || answers.with === 'no_move') return 'investor';
    if (answers.with === 'preschool' || answers.with === 'school' || answers.goal === 'family') return 'family';
    if (answers.goal === 'backup') return 'relocant';
    return 'explorer';
  }

  const SEGMENT_LABEL = {
    family: 'семья с детьми',
    investor: 'инвестор',
    relocant: 'релокант / «запасной аэродром»',
    explorer: 'изучает рынок'
  };

  function renderResult() {
    const seg = segmentOf();
    const loc = LOCATION_LABEL[answers.location] || 'уточняется';
    const bud = BUDGET_LABEL[answers.budget] || 'уточняется';
    const vnzh = VNZH_LABEL[answers.vnzh] || 'уточняется';

    const title = $('#resultTitle');
    const text = $('#resultText');
    const list = $('#resultList');

    if (title) {
      title.textContent =
        'Ваш план: ' + SEGMENT_LABEL[seg] + ' · бюджет ' + bud + ' · ' + loc;
    }
    if (text) {
      text.textContent =
        'Приоритет локации — ' + loc + '. ' +
        (answers.vnzh === 'no'
          ? 'ВНЖ пока не в фокусе — сосредоточимся на подборе объекта и проверке титула.'
          : 'Помощь с ВНЖ включена в план: пакет документов, страховка, подтверждение дохода.') +
        ' Первый шаг — ' + (WHEN_LABEL[answers.when] || 'по готовности') + '.';
    }

    const steps = [
      'Шаг 1. 15-минутный созвон: фиксируем задачу, бюджет и район.',
      'Шаг 2. Подборка из 5 объектов под ваш бюджет и ' + loc.toLowerCase() + '.',
      'Шаг 3. ' + (answers.vnzh === 'no'
        ? 'Проверка титула и договора юристом до внесения депозита.'
        : 'Юрист по титулу и ВНЖ: список документов и сроки.'),
      'Шаг 4. ' + (answers.with === 'preschool' || answers.with === 'school'
        ? 'Визит в садик или школу рядом с выбранным жильём.'
        : 'Ознакомительный тур: 3 дня, показы и встреча в аэропорту.')
    ];
    if (list) list.innerHTML = steps.map((s) => '<li>' + s + '</li>').join('');

    // сохраняем для карточки лида
    window.__anemosQuiz = {
      segment: SEGMENT_LABEL[seg],
      budget: bud,
      location: loc,
      vnzh: vnzh,
      urgency: WHEN_LABEL[answers.when] || '—'
    };

    if (quizBox) quizBox.hidden = true;
    if (quizResult) {
      quizResult.hidden = false;
      quizResult.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  if (quizStage) {
    renderStep();

    quizNext.addEventListener('click', function () {
      if (!answers[QUESTIONS[step].id]) return;
      if (step === QUESTIONS.length - 1) {
        if (quizBar) quizBar.style.width = '100%';
        if (quizPctEl) quizPctEl.textContent = '100%';
        if (quizStepEl) quizStepEl.textContent = 'Готово';
        renderResult();
      } else {
        step++;
        renderStep();
      }
    });

    quizBack.addEventListener('click', function () {
      if (step > 0) {
        step--;
        renderStep();
      }
    });

    // Быстрый старт из карточек сегментов
    $$('[data-quiz-start]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const map = { family: 'family', invest: 'invest', relocate: 'backup' };
        answers.goal = map[btn.dataset.quizStart] || 'explore';
        if (btn.dataset.quizStart === 'invest') answers.with = 'no_move';
        if (btn.dataset.quizStart === 'family') answers.with = 'preschool';
        step = 0;
        if (quizBox) quizBox.hidden = false;
        if (quizResult) quizResult.hidden = true;
        renderStep();
        const target = $('#quiz');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  /* ==========================================================
     CALCULATORS
     ========================================================== */
  const DISTRICTS = {
    kyrenia: { name: 'Кирения', rent: 620, living: 1.1, grossYield: 6, schoolFactor: 1.1 },
    iskele: { name: 'Искеле', rent: 480, living: 0.95, grossYield: 8.5, schoolFactor: 0.95 },
    esentepe: { name: 'Эсентепе', rent: 560, living: 1.0, grossYield: 6.5, schoolFactor: 1.0 },
    lapta: { name: 'Лапта', rent: 540, living: 1.0, grossYield: 6, schoolFactor: 1.0 }
  };

  // --- 7.1 Бюджет переезда ---
  const budgetEls = {
    price: $('#budgetPrice'),
    priceOut: $('#budgetPriceOut'),
    district: $('#budgetDistrict'),
    school: $('#budgetSchool'),
    now: $('#budgetNow'),
    oneTime: $('#budgetOneTime'),
    monthly: $('#budgetMonthly'),
    monthlyKid: $('#budgetMonthlyKid'),
    breakdown: $('#budgetBreakdown')
  };
  let budgetFamily = 2;

  function calcBudget() {
    if (!budgetEls.price) return;
    const price = +budgetEls.price.value;
    const n = budgetFamily;
    const d = DISTRICTS[budgetEls.district.value] || DISTRICTS.iskele;
    const withKid = budgetEls.school.checked;

    const purchaseCosts = price * 0.18;          // гербовый сбор, титул, НДС, комиссия, юрист
    const permit = 1200 + 450 * (n - 1);         // госпошлина, страховка, юрист, переводы
    const flights = 400 * n;                     // перелёт
    const furniture = 2500 + 700 * (n - 1);      // мебель и техника
    const rentMonths = budgetEls.now.checked ? 3 : 2;
    const rentBuffer = d.rent * rentMonths * (n >= 3 ? 1.25 : 1);

    const oneTime = purchaseCosts + permit + flights + furniture + rentBuffer;

    const products = 260 * n;
    const utilities = 130 + 45 * n;
    const transport = 180 + (n >= 3 ? 70 : 0);
    const comms = 45;
    const personal = 95 * n;
    const baseMonthly = (products + utilities + transport + comms + personal) * d.living;

    const kidMonthly = withKid ? (n >= 3 ? 340 : 0) : 0;

    budgetEls.priceOut.textContent = money(price);
    budgetEls.oneTime.textContent = money(oneTime);
    budgetEls.monthly.textContent = money(baseMonthly);
    budgetEls.monthlyKid.textContent = money(baseMonthly + kidMonthly);

    const rows = [
      ['Расходы сверх цены объекта (~18%)', money(purchaseCosts)],
      ['ВНЖ: пошлины, страховка, юрист', money(permit)],
      ['Перелёт', money(flights)],
      ['Мебель и техника', money(furniture)],
      ['Аренда на ' + rentMonths + ' мес. в ' + d.name, money(rentBuffer)]
    ];
    if (withKid) rows.push(['Садик / школа в месяц', money(kidMonthly)]);
    rows.push(['Заморозка для ВНЖ (не расход)', usd(20000 + 5000 * (n - 1))]);

    budgetEls.breakdown.innerHTML = rows
      .map((r) => '<li><span>' + r[0] + '</span><b>' + r[1] + '</b></li>')
      .join('');
  }

  if (budgetEls.price) {
    budgetEls.price.addEventListener('input', calcBudget);
    budgetEls.district.addEventListener('change', calcBudget);
    budgetEls.school.addEventListener('change', calcBudget);
    budgetEls.now.addEventListener('change', calcBudget);
    $$('[data-group="family"] .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        $$('[data-group="family"] .chip').forEach((c) => c.classList.remove('is-active'));
        chip.classList.add('is-active');
        budgetFamily = +chip.dataset.value;
        calcBudget();
      });
    });
    calcBudget();
  }

  // --- 7.2 Доходность ---
  const yieldEls = {
    price: $('#yieldPrice'),
    priceOut: $('#yieldPriceOut'),
    district: $('#yieldDistrict'),
    net: $('#yieldNet'),
    gross: $('#yieldGross'),
    payback: $('#yieldPayback'),
    breakdown: $('#yieldBreakdown')
  };
  let yieldType = '1+1';
  let yieldMode = 'ready_long';

  function calcYield() {
    if (!yieldEls.price) return;
    const price = +yieldEls.price.value;
    const d = DISTRICTS[yieldEls.district.value] || DISTRICTS.iskele;

    const typeFactor = { studio: 1.03, '1+1': 1, '2+1': 0.97, villa: 0.9 }[yieldType];
    const modeFactor = { ready_long: 1, offplan_long: 1.08, ready_short: 1.45 }[yieldMode];
    const vacancyMonths = yieldMode === 'ready_short' ? 2 : 1;

    const grossPct = Math.min(d.grossYield * typeFactor * modeFactor, 16);
    const annualGross = (price * grossPct) / 100;
    const monthlyRent = annualGross / 12;

    const tax = annualGross * 0.10;
    const mgmt = annualGross * 0.12;
    const maintenance = price * 0.005;
    const insurance = 180;
    const vacancy = monthlyRent * vacancyMonths;

    const annualNet = annualGross - tax - mgmt - maintenance - insurance - vacancy;
    const netPct = (annualNet / price) * 100;
    const payback = annualNet > 0 ? (price * 1.18) / annualNet : 0;

    yieldEls.priceOut.textContent = money(price);
    yieldEls.net.textContent = pct(netPct);
    yieldEls.gross.textContent = pct(grossPct);
    yieldEls.payback.textContent = payback > 0 ? '~' + payback.toFixed(1).replace('.', ',') + ' лет' : '—';

    const rows = [
      ['Аренда в месяц', money(monthlyRent)],
      ['Годовой валовой доход', money(annualGross)],
      ['Налог на аренду (10%)', '−' + money(tax)],
      ['Управление (12%)', '−' + money(mgmt)],
      ['Обслуживание (0,5% цены)', '−' + money(maintenance)],
      ['Страховка', '−' + money(insurance)],
      ['Простой (' + vacancyMonths + ' мес.)', '−' + money(vacancy)],
      ['Чистый доход в год', money(annualNet)]
    ];
    yieldEls.breakdown.innerHTML = rows
      .map((r) => '<li><span>' + r[0] + '</span><b>' + r[1] + '</b></li>')
      .join('');
  }

  if (yieldEls.price) {
    yieldEls.price.addEventListener('input', calcYield);
    yieldEls.district.addEventListener('change', calcYield);
    $$('[data-group="type"] .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        $$('[data-group="type"] .chip').forEach((c) => c.classList.remove('is-active'));
        chip.classList.add('is-active');
        yieldType = chip.dataset.value;
        calcYield();
      });
    });
    $$('[data-group="mode"] .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        $$('[data-group="mode"] .chip').forEach((c) => c.classList.remove('is-active'));
        chip.classList.add('is-active');
        yieldMode = chip.dataset.value;
        calcYield();
      });
    });
    calcYield();
  }

  // --- 7.3 ВНЖ ---
  const resEls = {
    income: $('#rIncome'),
    incomeOut: $('#rIncomeOut'),
    source: $('#rSource'),
    freeze: $('#rFreeze'),
    insurance: $('#rInsurance'),
    category: $('#rCategory'),
    budget: $('#rBudget'),
    freezeSum: $('#rFreezeSum'),
    breakdown: $('#rBreakdown')
  };
  let resFamily = 2;

  function calcResidence() {
    if (!resEls.income) return;
    const income = +resEls.income.value;
    const n = resFamily;
    const source = resEls.source.value;
    const canFreeze = resEls.freeze.checked;
    const insured = resEls.insurance.checked;

    const required = 1200 + 500 * (n - 1);
    const gap = income - required;

    let category;
    if (source === 'pension') category = 'ВНЖ по пенсии (пенсионная категория)';
    else if (income >= 3500) category = 'Высокодоходный ВНЖ';
    else if (canFreeze) category = 'ВНЖ по собственности с подтверждением дохода';
    else if (source === 'savings' || source === 'sale') category = 'ВНЖ по собственности / финансовой состоятельности';
    else category = 'Семейный ВНЖ с подтверждением дохода';

    const fee = 450 + 120 * n;
    const lawyer = 700 + 150 * (n - 1);
    const translations = 180 + 40 * n;
    const insuranceCost = insured ? 0 : 320 * n;
    const permitBudget = fee + lawyer + translations + insuranceCost;
    const freezeSum = 20000 + 5000 * (n - 1);

    resEls.incomeOut.textContent = money(income);
    resEls.category.textContent = category;
    resEls.budget.textContent = money(permitBudget);
    resEls.freezeSum.textContent = usd(canFreeze ? freezeSum : freezeSum * 0.6);

    const rows = [
      ['Требуемый доход (ориентир)', money(required)],
      ['Ваш доход', money(income)],
      ['Запас / дефицит', (gap >= 0 ? '+' : '−') + money(Math.abs(gap))],
      ['Госпошлина', money(fee)],
      ['Юрист по ВНЖ', money(lawyer)],
      ['Переводы и заверение', money(translations)],
      ['Страховка', insured ? 'уже есть' : money(insuranceCost)],
      ['Готовность к заморозке', canFreeze ? 'да' : 'нет — обсудить']
    ];
    resEls.breakdown.innerHTML = rows
      .map((r) => '<li><span>' + r[0] + '</span><b>' + r[1] + '</b></li>')
      .join('');
  }

  if (resEls.income) {
    resEls.income.addEventListener('input', calcResidence);
    resEls.source.addEventListener('change', calcResidence);
    resEls.freeze.addEventListener('change', calcResidence);
    resEls.insurance.addEventListener('change', calcResidence);
    $$('[data-group="rfamily"] .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        $$('[data-group="rfamily"] .chip').forEach((c) => c.classList.remove('is-active'));
        chip.classList.add('is-active');
        resFamily = +chip.dataset.value;
        calcResidence();
      });
    });
    calcResidence();
  }

  // --- 7.4 Садик и школа ---
  const schoolEls = {
    type: $('#sType'),
    district: $('#sDistrict'),
    transfer: $('#sTransfer'),
    full: $('#sFull'),
    year: $('#sYear'),
    yearSub: $('#sYearSub'),
    month: $('#sMonth'),
    day: $('#sDay'),
    breakdown: $('#sBreakdown')
  };
  let schoolAge = '2-4';

  function calcSchool() {
    if (!schoolEls.type) return;
    const type = schoolEls.type.value;
    const d = DISTRICTS[schoolEls.district.value] || DISTRICTS.kyrenia;
    const transfer = schoolEls.transfer.checked;
    const fullDay = schoolEls.full.checked;

    const monthlyByAge = { '2-4': 280, '5-6': 320, '7-11': 380, '12+': 420 }[schoolAge];
    const britishByAge = { '2-4': 8050, '5-6': 8500, '7-11': 10500, '12+': 12300 }[schoolAge];

    let tuitionYear = 0;
    let rows = [];

    if (type === 'private') {
      const monthly = (monthlyByAge + (fullDay ? 110 : 0)) * d.schoolFactor;
      tuitionYear = monthly * 11 + 250; // 11 месяцев + регистрация
      rows.push(['Частный сад с английским (мес.)', money(monthly)]);
      rows.push(['За 11 месяцев', money(monthly * 11)]);
      rows.push(['Регистрационный взнос', money(250)]);
    } else if (type === 'british') {
      tuitionYear = britishByAge * d.schoolFactor;
      rows.push(['Британская школа (год)', money(tuitionYear)]);
      rows.push(['Регистрация и форма', money(350)]);
      tuitionYear += 350;
    } else if (type === 'local') {
      const monthly = (monthlyByAge * 0.8) * d.schoolFactor;
      tuitionYear = monthly * 11;
      rows.push(['Русскоязычный центр (мес.)', money(monthly)]);
      rows.push(['За 11 месяцев', money(monthly * 11)]);
    } else {
      tuitionYear = 0;
      rows.push(['Государственная школа', 'бесплатно']);
      rows.push(['Обучение на турецком', 'нужна подготовка']);
    }

    const transferYear = transfer ? 95 * 10 : 0;
    if (transfer) rows.push(['Трансфер (10 мес.)', money(transferYear)]);

    const total = tuitionYear + transferYear;

    schoolEls.year.textContent = money(total);
    schoolEls.yearSub.textContent =
      type === 'state' ? 'бесплатно, обучение на турецком' : 'в год за одного ребёнка';
    schoolEls.month.textContent = money(total / 12);
    schoolEls.day.textContent = money(total / 180);
    schoolEls.breakdown.innerHTML = rows
      .map((r) => '<li><span>' + r[0] + '</span><b>' + r[1] + '</b></li>')
      .join('');
  }

  if (schoolEls.type) {
    schoolEls.type.addEventListener('change', calcSchool);
    schoolEls.district.addEventListener('change', calcSchool);
    schoolEls.transfer.addEventListener('change', calcSchool);
    schoolEls.full.addEventListener('change', calcSchool);
    $$('[data-group="age"] .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        $$('[data-group="age"] .chip').forEach((c) => c.classList.remove('is-active'));
        chip.classList.add('is-active');
        schoolAge = chip.dataset.value;
        calcSchool();
      });
    });
    calcSchool();
  }

  /* ----------------------------------------------------------
     Calculator tabs
     ---------------------------------------------------------- */
  $$('.calc__tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      $$('.calc__tab').forEach((t) => {
        t.classList.remove('is-active');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('is-active');
      tab.setAttribute('aria-selected', 'true');
      $$('.calc__panel').forEach((p) => p.classList.remove('is-active'));
      const panel = $('#tab-' + tab.dataset.tab);
      if (panel) panel.classList.add('is-active');
    });
  });

  /* ==========================================================
     MODAL + LEAD CAPTURE
     ========================================================== */
  const modal = $('#modal');
  const modalForm = $('#modalForm');
  const modalBody = $('#modalBody');
  const modalSuccess = $('#modalSuccess');
  const modalTitle = $('#modalTitle');
  const modalSub = $('#modalSub');
  const leadCard = $('#leadCard');
  let leadSource = 'site';

  const SOURCE_TEXT = {
    quiz_pdf: ['Получить PDF и подборку', 'Пришлём план на 3 дня, смету и 5 объектов под ваш бюджет.'],
    calc_budget: ['Скачать смету', 'Пришлём детальную смету по вашему району и составу семьи.'],
    calc_budget_manager: ['Обсудить с менеджером', 'Менеджер свяжется в течение 15 минут в рабочее время.'],
    calc_yield: ['Объекты с такой доходностью', 'Пришлём 3 объекта с расчётом чистой доходности.'],
    calc_yield_manager: ['Созвон с инвест-менеджером', 'Разберём цифры по конкретным лотам.'],
    calc_vnzh: ['Чек-лист документов для ВНЖ', 'Пришлём чек-лист и разбор типичных ошибок.'],
    calc_vnzh_lawyer: ['Созвон с юристом по ВНЖ', 'Юрист оценит ваш кейс и назовёт сроки.'],
    calc_school: ['Гид по садам и школам', 'Пришлём гид с ценами и картой районов.'],
    calc_school_home: ['Подбор жилья рядом со школой', 'Подберём варианты в 5–10 минутах от садика или школы.'],
    objects: ['Актуальная подборка объектов', 'Пришлём 5 актуальных лотов под ваш бюджет.'],
    tour: ['Свободные даты тура', 'Назовём даты и программу на 3 дня.'],
    site: ['Получить план переезда', 'Оставьте контакт — пришлём PDF, смету и подборку объектов.']
  };

  function openModal(source) {
    leadSource = source || 'site';
    const cfg = SOURCE_TEXT[leadSource] || SOURCE_TEXT.site;
    if (modalTitle) modalTitle.textContent = cfg[0];
    if (modalSub) modalSub.textContent = cfg[1];
    if (modalBody) modalBody.hidden = false;
    if (modalSuccess) modalSuccess.hidden = true;
    if (modalForm) modalForm.reset();
    if (modal) {
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      setTimeout(() => { const f = $('#mName'); if (f) f.focus(); }, 120);
    }
  }

  function closeModal() {
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  $$('[data-open-modal]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      openModal(btn.dataset.leadSource || 'site');
    });
  });
  $$('[data-close-modal]').forEach(function (btn) {
    btn.addEventListener('click', closeModal);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modal && modal.classList.contains('is-open')) closeModal();
  });

  function buildLeadCard(data) {
    const q = window.__anemosQuiz || {};
    return [
      '🔔 <b>Новый лид</b>',
      'Имя: ' + (data.name || '—'),
      'Контакт: ' + (data.contact || '—'),
      'Сегмент: ' + (q.segment || 'не определён'),
      'Бюджет: ' + (q.budget || 'уточняется'),
      'Локация: ' + (q.location || 'уточняется'),
      'ВНЖ: ' + (q.vnzh || 'уточняется'),
      'Срочность: ' + (q.urgency || 'уточняется'),
      'Источник формы: ' + leadSource,
      'UTM: ' + utmLabel(),
      'Consent: получен',
      'Статус: new → quiz_completed'
    ].join('\n');
  }

  function saveLead(data) {
    const lead = {
      name: data.name,
      contact: data.contact,
      comment: data.comment || '',
      source: leadSource,
      utm: utmLabel(),
      quiz: window.__anemosQuiz || null,
      createdAt: new Date().toISOString()
    };

    // Демо-режим: сохраняем локально, чтобы заявка не потерялась
    try {
      const key = 'anemos_leads';
      const list = JSON.parse(localStorage.getItem(key) || '[]');
      list.push(lead);
      localStorage.setItem(key, JSON.stringify(list));
    } catch (e) { /* приватный режим — молча пропускаем */ }

    // Боевой режим: отправляем в CRM, если endpoint задан
    if (CONFIG.leadEndpoint) {
      fetch(CONFIG.leadEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lead)
      }).catch(function () {
        /* заявка уже в localStorage — менеджер увидит её при выгрузке */
      });
    } else {
      console.info('[ANEMOS] Демо-режим: заявка сохранена локально.', lead);
    }

    return lead;
  }

  function showSuccess(data) {
    if (leadCard) leadCard.innerHTML = buildLeadCard(data);
    if (modalBody) modalBody.hidden = true;
    if (modalSuccess) modalSuccess.hidden = false;
  }

  // Модальная форма
  if (modalForm) {
    modalForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const name = $('#mName');
      const contact = $('#mContact');
      const consent = $('#mConsent');
      let ok = true;

      [name, contact].forEach(function (input) {
        if (!input.value.trim()) {
          input.style.borderColor = '#e2574c';
          ok = false;
        } else {
          input.style.borderColor = '';
        }
      });
      if (contact.value.trim().length < 4) {
        contact.style.borderColor = '#e2574c';
        ok = false;
      }
      if (!consent.checked) {
        consent.parentElement.style.color = '#e2574c';
        ok = false;
      } else {
        consent.parentElement.style.color = '';
      }
      if (!ok) return;

      const data = saveLead({ name: name.value.trim(), contact: contact.value.trim() });
      showSuccess(data);
    });
  }

  // Основная форма на странице
  const leadForm = $('#leadForm');
  if (leadForm) {
    leadForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const name = $('#leadName');
      const contact = $('#leadContact');
      const consent = $('#leadConsent');
      let ok = true;

      [name, contact].forEach(function (input) {
        if (!input.value.trim()) {
          input.style.borderColor = '#e2574c';
          ok = false;
        } else {
          input.style.borderColor = '';
        }
      });
      if (!consent.checked) {
        consent.parentElement.style.color = '#e2574c';
        ok = false;
      } else {
        consent.parentElement.style.color = '';
      }
      if (!ok) return;

      leadSource = 'lead_section';
      const data = saveLead({
        name: name.value.trim(),
        contact: contact.value.trim(),
        comment: $('#leadComment') ? $('#leadComment').value.trim() : ''
      });

      openModal('site');
      showSuccess(data);
      leadForm.reset();
    });
  }

  /* ----------------------------------------------------------
     Policy modal
     ---------------------------------------------------------- */
  const policyModal = $('#policy');

  function openPolicy() {
    if (!policyModal) return;
    policyModal.classList.add('is-open');
    policyModal.setAttribute('aria-hidden', 'false');
    policyModal.querySelector('.modal__box').scrollTop = 0;
  }
  function closePolicy() {
    if (!policyModal) return;
    policyModal.classList.remove('is-open');
    policyModal.setAttribute('aria-hidden', 'true');
  }

  $$('[data-open-policy]').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      openPolicy();
    });
  });
  $$('[data-close-policy]').forEach(function (btn) {
    btn.addEventListener('click', closePolicy);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && policyModal && policyModal.classList.contains('is-open')) closePolicy();
  });

  /* ----------------------------------------------------------
     Year
     ---------------------------------------------------------- */
  const yearEl = $('#year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();
})();
