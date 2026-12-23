import { pdfReportLink } from '/company-documents.js';
import { formatHijri, formatHijriMonthRange } from '/calendars.js';

const statuses = [
  ['work', 'حضور'], ['paid_leave', 'إجازة مدفوعة'], ['unpaid_leave', 'إجازة غير مدفوعة'],
  ['absent', 'غياب'], ['off', 'راحة'], ['unrecorded', 'غير مسجل'],
];
const weekdays = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const defaultPayrollDays = 30;
const companyPeriods = new Map();
const headingSymbols = ['calendar', 'clock', 'file'];
const currency = new Intl.NumberFormat('ar-SA-u-nu-latn', {
  style: 'currency', currency: 'SAR', currencyDisplay: 'symbol',
});
const count = new Intl.NumberFormat('ar-SA-u-nu-latn');
const calendarMonth = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
});
const tileDate = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
  day: 'numeric', month: 'short', timeZone: 'UTC',
});
const calendarDate = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Riyadh', dateStyle: 'short' });
const calendarStates = {
  present: 'حضور', incomplete: 'بصمة ناقصة', absent: 'غياب',
  leave: 'إجازة', off: 'راحة', unrecorded: 'غير مسجل',
};

function payrollMonthLabel(month) {
  const gregorian = calendarMonth.format(new Date(`${month}-01T00:00:00Z`));
  return [gregorian, formatHijriMonthRange(month)].filter(Boolean).join(' · ');
}

function pathFor(company) {
  return `/api/owners/${encodeURIComponent(company)}/attendance`;
}

function employeePath(company, person) {
  return `${pathFor(company)}/employees${person ? '/' + encodeURIComponent(person) : ''}`;
}

function profileRoute(company, person) {
  return `attendance/${encodeURIComponent(company)}/${encodeURIComponent(person)}`;
}

function money(value) {
  return value == null ? '—' : currency.format(value);
}

function minutes(value) {
  if (value == null) return '—';
  const hours = Math.floor(value / 60);
  const remainder = value % 60;
  return hours ? `${count.format(hours)} س ${count.format(remainder)} د` : `${count.format(remainder)} د`;
}

function overtimeNote(summary) {
  const entries = [
    ['التأخير بعد السماح', summary.late_after_grace_minutes],
    ['خروج مبكر', summary.early_minutes],
    ['إضافي بعد الدوام', summary.overtime_minutes],
    ['تم تعويضه', summary.offset_minutes],
    ['إضافي متبقٍ', summary.remaining_overtime_minutes],
    ['صافي الوقت للخصم', summary.chargeable_minutes ?? summary.chargeable_late_minutes],
  ];
  return `<section class="attendance-balance" aria-label="تسوية الوقت">
    <dl>${entries.map(([label, value]) => `<div><dt>${label}</dt><dd><bdi>${minutes(value)}</bdi></dd></div>`).join('')}</dl>
    <p>يُعوّض الإضافي التأخير${summary.early_deduction == null ? '' : ' والخروج المبكر'} داخل الفترة فقط. ينتهي الرصيد المتبقي بنهايتها ولا يُضاف إلى الراتب.</p>
  </section>`;
}

function periodBar(context, from, to, payrollCycleDays) {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  const basis = payrollCycleDays ? 'راتب شهر كامل على أساس 30 يومًا' : 'أجر اليوم يساوي الراتب الشهري ÷ 30';
  return `<div class="attendance-period-bar">
    <div>${context.icon('calendar', 17)}<strong>${count.format(days)} يومًا فعليًا</strong><span>${basis}</span></div>
    <div class="attendance-presets">
      <button type="button" data-pay-cycle="split">من 25 السابق إلى 24</button>
      <button type="button" data-pay-cycle="calendar">الشهر الميلادي</button>
    </div>
  </div>`;
}

function option(context, value, label, selected) {
  return `<option value="${context.escape(value)}"${value === selected ? ' selected' : ''}>${context.escape(label)}</option>`;
}

function table(columns, body, name) {
  return `<div class="attendance-scroll" tabindex="0" role="region" aria-label="${name}">
    <table class="attendance-table"><thead><tr>${columns.map((column) => `<th scope="col">${column}</th>`).join('')}</tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
}

function action(context, label, symbol, attribute, style = 'record-text-button') {
  return `<button type="button" class="${style}" ${attribute}>${context.icon(symbol, 16)}${label}</button>`;
}

function download(context, label, url) {
  return `<a class="button secondary" href="${context.escape(url)}" download>${context.icon('download', 17)}${label}</a>`;
}

function range(from, to, separator = '–') {
  return `<bdi dir="ltr">${from || '—'} ${separator} ${to || '—'}</bdi>`;
}

function companySelector(context, companies, selected) {
  return `<label>الشركة<select name="company" data-attendance-company>
    ${option(context, '', 'اختر شركة', selected)}
    ${companies.map((company) => option(context, company.id, company.name, selected)).join('')}
  </select></label>`;
}

function overview(items, label) {
  return `<dl class="attendance-overview" aria-label="${label}">${items.map(([title, value, tone]) =>
    `<div class="attendance-stat${tone ? ` attendance-stat-${tone}` : ''}"><dt>${title}</dt><dd><bdi>${value}</bdi></dd></div>`).join('')}</dl>`;
}

function companyPayroll(context, company, employees) {
  if (!employees.length) return '';
  const labels = ['الموظف', 'صافي الفترة', 'الخصم', 'الاعتماد', 'بصمات ناقصة', 'بعد السماح', 'خروج مبكر', 'الإضافي', 'التعويض', 'إضافي متبقٍ', 'الوقت للخصم'];
  const rows = employees.map(({ person_id, name, employee_code, summary, approval }) => {
    const times = [summary.late_after_grace_minutes, summary.early_minutes, summary.overtime_minutes, summary.offset_minutes,
      summary.remaining_overtime_minutes, summary.chargeable_minutes ?? summary.chargeable_late_minutes];
    const id = context.escape(person_id);
    return `<tr><th scope="row"><a data-open-salary="${id}" href="#${profileRoute(company, person_id)}"><bdi>${context.escape(name)}</bdi></a><small>${context.escape(employee_code)}</small></th>
      <td data-label="الصافي"><strong><bdi>${money(summary.net)}</bdi></strong></td>
      <td data-label="الخصم"><bdi>${money(summary.deduction)}</bdi></td>
      <td data-label="الاعتماد"><span class="attendance-approval-label" data-status="${approval?.approved ? 'approved' : approval?.blocked ? 'blocked' : 'draft'}">${approvalText(approval)}</span></td>
      <td data-label="بصمات ناقصة">${summary.incomplete_days ? `<button type="button" class="record-text-button"
        data-go-review="${id}">مراجعة (${count.format(summary.incomplete_days)})</button>` : '—'}</td>
      ${times.map((time, i) => `<td data-label="${labels[i + 5]}"><bdi>${minutes(time)}</bdi></td>`).join('')}</tr>`;
  }).join('');
  return table(labels, rows, 'كشف رواتب الموظفين وتسوية الوقت');
}

function approvalText(state) {
  if (!state) return 'غير متاح';
  if (state.approved) return 'معتمد';
  if (state.blocked) return 'معلّق';
  return state.changed ? 'يتطلّب إعادة الاعتماد' : 'مسودة';
}

function approvalButton(state, individual) {
  const label = individual ? 'راتب الموظف' : 'رواتب الشركة';
  return `<button type="button" class="button ${state.approved ? 'secondary' : 'primary'}"
    data-approve="${individual ? 'person' : 'company'}"${state.blocked ? ' disabled' : ''}>
    ${state.approved ? 'إعادة فتح' : 'اعتماد'} ${label}</button>`;
}

function approvalBar(context, person, editable) {
  if (!person.approval) return '';
  const { approval, summary } = person;
  const note = approval.approved ? `اعتمده ${context.escape(approval.approved_by)} · ${localDate.format(new Date(approval.approved_at))}`
    : summary.incomplete_days ? 'راجع البصمات المعلّقة قبل الاعتماد.'
      : summary.missing_salary_count ? 'حدّد الراتب لكل أشهر الفترة.' : 'أي تغيير مؤثر في الكشف يستلزم اعتماده من جديد.';
  return `<div class="attendance-approval"><div><strong>${approvalText(approval)}</strong><p>${note}</p></div>
    ${editable ? approvalButton(approval, true) : ''}</div>`;
}

function deviceTimeline(context, day) {
  if (!day.device_punches?.length) return '';
  const times = day.device_punches.map((stamp, index, stamps) => {
    const clock = stamp.slice(11, 16);
    const label = !index && clock === day.actual_in ? 'حضور' :
      index === stamps.length - 1 && clock === day.actual_out ? 'انصراف' : '';
    const date = stamp.slice(0, 10) !== day.date ? ' · اليوم التالي' : '';
    return `<li${label ? ' class="is-used"' : ''}>${label} <bdi dir="ltr">${context.escape(stamp.slice(11))}</bdi>${date}</li>`;
  }).join('');
  return `<ol class="attendance-punches" aria-label="بصمات الجهاز بالترتيب">${times}</ol>`;
}

function flipButton(context, item, attribute) {
  return action(context, item.actual_in ? 'عكس إلى انصراف' : 'عكس إلى حضور', 'refresh', attribute, 'button secondary');
}

function reviewPanel(context, data, filters) {
  const { exceptions, multiple_punches: multiple = [] } = data;
  const options = [['pending', 'المعلّقة', exceptions.length]];
  if (data.multiple_punches) options.push(['multiple', 'بصمات متعددة', multiple.length]);
  return `<section class="panel attendance-review" data-workspace="review" data-review-panel>
    <div class="attendance-review-tools">
      <div class="attendance-review-modes" role="group" aria-label="نوع المراجعة">
        ${options.map(([key, label, n]) => `<button type="button" data-review-mode="${key}">${label} <b>${count.format(n)}</b></button>`).join('')}
      </div>
      <input type="search" data-search-review aria-label="بحث في البصمات" placeholder="اسم الموظف أو رقمه أو التاريخ" value="${context.escape(filters.text)}">
      <select data-missing-filter aria-label="البصمة الناقصة">
        ${[['all', 'كل الحالات'], ['in', 'حضور ناقص'], ['out', 'انصراف ناقص']].map(([key, name]) => option(context, key, name, filters.missing)).join('')}
      </select>
    </div>
    <div class="attendance-review-scope" data-review-scope hidden>
      <span></span><button type="button" class="record-text-button" data-clear-review>مسح التصفية ${context.icon('close', 15)}</button>
    </div>
    <p class="attendance-panel-note" data-review-note role="status"></p>
    <div class="attendance-review-content"></div>
  </section>`;
}

function bindReviewList(context, data, editable, filters) {
  const panel = context.root.querySelector('[data-review-panel]');
  if (!panel) return;
  const people = new Map(data.employees.map((person) => [person.person_id, person]));
  const search = panel.querySelector('[data-search-review]');
  const missing = panel.querySelector('[data-missing-filter]');
  const buttons = panel.querySelectorAll('[data-review-mode]');
  const results = panel.querySelector('.attendance-review-content');
  const scope = panel.querySelector('[data-review-scope]');
  if (!people.has(filters.personId)) filters.personId = null;
  const render = () => {
    const multi = filters.mode === 'multiple';
    for (const button of buttons) button.setAttribute('aria-pressed', button.dataset.reviewMode === filters.mode);
    missing.hidden = multi;
    const items = multi ? data.multiple_punches : data.exceptions;
    const personScope = people.get(filters.personId);
    scope.hidden = !personScope && !filters.text && (multi || filters.missing === 'all');
    scope.querySelector('span').textContent = personScope ? `بصمات ${personScope.name} فقط` : 'نتائج محددة';
    const words = normalizeSearch(filters.text).trim().split(/\s+/);
    const labels = multi ? ['الموظف', 'التاريخ', 'سجل الجهاز بالترتيب', 'الحضور والانصراف'] :
      ['الموظف', 'التاريخ', 'المطلوب', 'الدوام', 'البصمة المسجّلة'];
    if (editable && !multi) labels.push('الإجراء');
    const rows = [];
    items.forEach((item, index) => {
      if (personScope && item.person_id !== personScope.person_id) return;
      if (!multi && filters.missing !== 'all' && (item.actual_in ? 'out' : 'in') !== filters.missing) return;
      const person = people.get(item.person_id);
      const identity = normalizeSearch(`${person.name} ${person.employee_code} ${person.fingerprint_code ?? ''}`);
      if (!words.every((word) => identity.includes(word) || (word.length > 2 && item.date.includes(word)))) return;
      const name = `<th scope="row"><button type="button" class="record-text-button" data-open-day="${item.date}"
        data-person="${context.escape(person.person_id)}" title="فتح سجل اليوم"><bdi>${context.escape(person.name)}</bdi></button><small>${context.escape(person.employee_code)}</small></th>
        <td><bdi>${item.date}</bdi></td>`;
      if (multi) {
        rows.push(`<tr class="attendance-multiple-row">${name}<td>${deviceTimeline(context, item)}</td>
          <td data-label="الفترة المسجّلة">${range(item.actual_in, item.actual_out)}</td></tr>`);
        return;
      }
      rows.push(`<tr>${name}<td><span class="attendance-missing">${item.actual_in ? 'انصراف ناقص' : 'حضور ناقص'}</span></td>
        <td data-label="الدوام">${item.expected_in ? range(item.expected_in, item.expected_out) : 'غير محدد'}</td>
        <td data-label="البصمة">${item.actual_in ? 'حضور' : 'انصراف'} <bdi>${item.actual_in || item.actual_out}</bdi></td>
        ${editable ? `<td><div class="attendance-review-actions">
          ${data.multiple_punches ? flipButton(context, item, `data-flip="${index}"`) : ''}
          ${action(context, 'معالجة', 'pencil', `data-review="${index}"`, 'button primary')}</div></td>` : ''}</tr>`);
    });
    const note = multi ? 'أول بصمة للحضور وآخر بصمة للانصراف. البصمات الوسطى محفوظة للمراجعة فقط.' :
      'عكس النوع ينقل نفس الوقت للخانة الأخرى. تظل الحالة معلّقة حتى استكمال البصمة أو تحديد حالة اليوم.';
    panel.querySelector('[data-review-note]').textContent = rows.length ? `${count.format(rows.length)} من ${count.format(items.length)} · ${note}` : '';
    const empty = items.length ? 'لا توجد نتائج مطابقة. جرّب تغيير البحث أو التصفية.' :
      multi ? 'لا توجد أيام بأكثر من بصمتين في الفترة المحددة.' : 'لا توجد بصمات معلّقة في الفترة المحددة.';
    results.innerHTML = rows.length ? table(labels, rows.join(''), multi ? 'البصمات المتعددة' : 'البصمات المعلّقة') :
      `<div class="attendance-review-empty">${empty}</div>`;
    const list = results.querySelector('.attendance-scroll');
    if (list) {
      list.scrollTop = filters.scroll || 0;
      list.addEventListener('scroll', () => { if (list.offsetWidth) filters.scroll = list.scrollTop; });
    }
  };
  const resetResults = () => { filters.scroll = 0; render(); };
  const changeScope = (id) => {
    Object.assign(filters, { personId: id, text: '', missing: 'all' });
    search.value = '';
    missing.value = 'all';
    resetResults();
    search.focus({ preventScroll: true });
  };
  panel.querySelector('[data-clear-review]').addEventListener('click', () => changeScope(null));
  search.addEventListener('input', () => { filters.text = search.value; resetResults(); });
  missing.addEventListener('change', () => { filters.missing = missing.value; resetResults(); });
  for (const button of buttons) button.addEventListener('click', () => { filters.mode = button.dataset.reviewMode; resetResults(); });
  render();
  return (id) => {
    filters.mode = 'pending';
    changeScope(id || null);
  };
}

function dayReviewInfo(context, day, editable) {
  if (!day.review_history) return '';
  const history = day.review_history.map((item) => `<p>
    <strong>${context.escape(item.actor || 'استيراد')} · ${localDate.format(new Date(item.at))}</strong>
    · قبل ${range(item.before.actual_in, item.before.actual_out)} · بعد ${range(item.after.actual_in, item.after.actual_out)}
    · ${context.escape(statuses.find(([key]) => key === item.after.status)?.[1] || '')}
    <br>${context.escape(item.reason)}</p>`).join('');
  return `${day.incomplete ? `<div class="attendance-review-inline">
    <span>${day.actual_in ? 'بصمة الانصراف' : 'بصمة الحضور'} معلّقة · حساب الوقت متوقف حتى المراجعة.</span>
    ${editable ? `<div class="attendance-review-actions">${day.device_punches ? flipButton(context, day, `data-flip-date="${day.date}"`) : ''}
      ${action(context, 'معالجة البصمة', 'pencil', `data-review-date="${day.date}"`, 'button primary')}</div>` : ''}</div>` : ''}
    ${day.device_punches?.length ? `<div class="attendance-device-day"><strong>بصمات الجهاز · ${count.format(day.device_punches.length)}</strong>
      ${deviceTimeline(context, day)}</div>` : ''}
    ${history ? `<details class="attendance-review-history"><summary>سجل مراجعة البصمة</summary>${history}</details>` : ''}`;
}

function resolvePunch(context, company, person, item, refresh) {
  const missing = item.actual_in ? 'actual_out' : 'actual_in';
  const label = item.actual_in ? 'الانصراف' : 'الحضور';
  const scheduled = item.actual_in ? item.expected_out : item.expected_in;
  const content = `<p><strong>${context.escape(person.name)}</strong> · <bdi>${item.date}</bdi></p>
    <div class="attendance-review-facts"><span>الدوام ${range(item.expected_in, item.expected_out)}</span>
    <span>${item.actual_in ? 'حضور' : 'انصراف'} <bdi>${item.actual_in || item.actual_out}</bdi></span></div>
    <label>قرار المراجعة<select name="status">
      <option value="work">استكمال وقت ${label}</option>
      ${statuses.filter(([key]) => !['unrecorded', 'work'].includes(key)).map(([key, name]) => option(context, key, name, '')).join('')}
    </select></label>
    <div data-complete-time>${field(context, `وقت ${label} المؤكد`, 'confirmed', 'time', '', 'required dir="ltr"')}
      ${scheduled ? `<button type="button" data-expected class="record-text-button">استخدام موعد الدوام <bdi>${scheduled}</bdi></button>` : ''}</div>
    <label>سبب المعالجة<textarea name="reason" required rows="2" maxlength="500" placeholder="اكتب ما تم التحقق منه"></textarea></label>`;
  const node = formDialog(context, `مراجعة بصمة ${label}`, content, 'حفظ المعالجة', async (values) => {
    const status = values.get('status');
    const body = { status, review: { actual_in: item.actual_in, actual_out: item.actual_out, reason: values.get('reason') } };
    if (status === 'work') body[missing] = values.get('confirmed');
    await context.api(`${employeePath(company.id, person.person_id)}/days/${item.date}`, { method: 'PATCH', body });
    return { message: 'حُفظت المعالجة وأُعيد حساب الفترة.' };
  }, refresh);
  const { status, confirmed } = node.querySelector('form').elements;
  status.addEventListener('change', () => {
    node.querySelector('[data-complete-time]').hidden = confirmed.disabled = status.value !== 'work';
  });
  node.querySelector('[data-expected]')?.addEventListener('click', () => { confirmed.value = scheduled; });
}

function bindReviews(context, data, selected, states, refresh) {
  const { company, employees, from, to, exceptions } = data;
  context.root.querySelector('.attendance-page').addEventListener('click', (event) => {
    const button = event.target.closest('[data-review], [data-review-date], [data-flip], [data-flip-date], [data-approve]');
    if (!button) return;
    const date = button.dataset.reviewDate ?? button.dataset.flipDate;
    const item = date
      ? exceptions.find((day) => day.date === date && day.person_id === selected.person_id)
      : exceptions[button.dataset.review ?? button.dataset.flip];
    const person = item ? employees.find((employee) => employee.person_id === item.person_id)
      : button.dataset.approve === 'person' ? selected : null;
    if ([...states].some(([id, state]) => (!person || id === person.person_id) &&
        (state.saving || (item ? state.drafts.has(item.date) :
          state.terms.size || [...state.drafts.keys()].some((day) => day >= from && day <= to))))) {
      context.toast('احفظ تعديلات الحضور أولًا.', 'error');
      return;
    }
    if (item && button.matches('[data-flip], [data-flip-date]')) {
      button.disabled = true;
      const selector = date ? `[data-flip-date="${date}"]` : `[data-flip="${button.dataset.flip}"]`;
      const scrollTop = button.closest('.attendance-scroll')?.scrollTop;
      return context.api(`${employeePath(company.id, person.person_id)}/days/${item.date}`, {
        method: 'PATCH', body: { flip_punch: { actual_in: item.actual_in, actual_out: item.actual_out } },
      }).then(async () => {
        await refresh();
        const updated = context.root.querySelector(selector);
        const list = updated?.closest('.attendance-scroll');
        if (list && scrollTop) list.scrollTop = scrollTop;
        updated?.focus({ preventScroll: true });
        context.toast(`تم تسجيل البصمة ${item.actual_in ? 'كانصراف' : 'كحضور'}. لا يزال اليوم معلّقًا.`);
      }).catch((error) => { button.disabled = false; context.toast(error.message, 'error'); });
    }
    if (item) return resolvePunch(context, company, person, item, refresh);
    if (!button.dataset.approve) return;
    const approval = person ? person.approval : data.approval;
    const summary = person ? person.summary : data.totals;
    const label = approval.approved ? 'إعادة فتح الكشف' : 'تأكيد الاعتماد';
    formDialog(context, label, `<p><strong>${context.escape(person?.name ?? company.name)}</strong> · ${range(from, to)}</p>
      <p>صافي الفترة <bdi>${money(summary.net)}</bdi></p>
      ${summary.unrecorded_days ? `<p class="attendance-review-inline">عدد الأيام غير المسجّلة ${summary.unrecorded_days}، دون خصم.</p>` : ''}
      <p>${approval.approved ? 'سيعود الكشف إلى حالة المسودة.' : 'سيُسجّل اعتماد الكشف باسمك. لا ينفّذ الاعتماد أي عملية صرف.'}</p>`,
    label, async () => {
      await context.api(`${pathFor(company.id)}/approval`, { method: 'POST', body: {
        action: approval.approved ? 'reopen' : 'approve', from, to, person_id: person?.person_id, revision: approval.revision,
      } });
      return { message: approval.approved ? 'أُعيد فتح الكشف.' : 'تم اعتماد الكشف.' };
    }, refresh);
  });
}

function payrollStats(summary) {
  return [
    ['إجمالي الأجر للفترة', money(summary.gross)],
    ['إجمالي الخصم', money(summary.deduction)],
    ['صافي الفترة', money(summary.net), summary.net == null ? '' : summary.net < 0 ? 'negative' : 'net'],
  ];
}

function lateAfterGraceStat(summary) {
  return ['إجمالي التأخير بعد السماح', minutes(summary.late_after_grace_minutes)];
}

function actionsMenu(context, label, symbol, content) {
  return `<details class="attendance-menu"><summary class="button secondary">${context.icon(symbol, 17)}${label}${context.icon('chevronDown', 15)}</summary>
    <div class="attendance-menu-content">${content}</div></details>`;
}

function profileNavigation(context, company, employees, person) {
  const name = `<bdi>${context.escape(person.name)}</bdi>`;
  if (employees.length < 2) return `<h2 id="attendance-profile-name">${name}</h2>`;
  const index = employees.findIndex((employee) => employee.person_id === person.person_id);
  const profileStep = (neighbor, label, icon) => {
    const content = `${context.icon(icon, 16)}<span>${label}</span>`;
    return neighbor
      ? `<a class="button secondary" href="#${profileRoute(company, neighbor.person_id)}" aria-label="${label}، ${context.escape(neighbor.name)}">${content}</a>`
      : `<button type="button" class="button secondary" disabled aria-label="${label}">${content}</button>`;
  };
  return `<nav class="attendance-profile-nav" aria-label="التنقل بين ملفات الموظفين">
    <h2 id="attendance-profile-name"><button type="button" data-pick-employee class="attendance-profile-picker"
      title="اختيار موظف" aria-haspopup="dialog">${name} ${context.icon('chevronDown', 18)}</button></h2>
    <div class="attendance-profile-steps">${profileStep(employees[index - 1], 'السابق', 'chevronRight')}
      ${profileStep(employees[index + 1], 'التالي', 'chevronLeft')}</div>
  </nav>`;
}

const normalizeSearch = (value) => value.normalize('NFKC').toLowerCase().replace(/[\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) % 16));

function searchProfiles(context, company, employees, selectedPerson) {
  const node = context.dialog('اختيار ملف موظف', `<label class="attendance-profile-search">${context.icon('search', 18)}
    <input type="search" placeholder="الاسم أو رقم الموظف أو البصمة" aria-label="الاسم أو رقم الموظف أو البصمة" autofocus></label>
    <div class="attendance-profile-results"></div>`);
  const input = node.querySelector('input');
  const results = node.querySelector('.attendance-profile-results');
  const entries = employees.map((employee) => ({ employee, text: normalizeSearch(`${employee.name} ${employee.employee_code} ${employee.fingerprint_code ?? ''}`) }));
  const showMatches = () => {
    const words = normalizeSearch(input.value).trim().split(/\s+/);
    const matches = entries.filter(({ text }) => words.every((word) => text.includes(word)));
    results.innerHTML = matches.map(({ employee }) => `
      <a class="quick-row attendance-profile-option" data-profile href="#${profileRoute(company, employee.person_id)}"${employee.person_id === selectedPerson ? ' aria-current="page"' : ''}>
        <span class="list-icon">${context.icon('user', 18)}</span>
        <span><strong><bdi>${context.escape(employee.name)}</bdi></strong><small><bdi>${context.escape(employee.employee_code)}</bdi>${employee.fingerprint_code ? ` · بصمة <bdi>${context.escape(employee.fingerprint_code)}</bdi>` : ''}</small></span>
        ${context.icon('chevronLeft', 17)}</a>`).join('') || '<p class="muted" role="status">لا يوجد موظف مطابق.</p>';
  };
  input.addEventListener('input', showMatches);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) results.querySelector('[data-profile]')?.click();
  });
  results.addEventListener('click', (event) => {
    if (event.target.closest('[data-profile]') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) node.close();
  });
  showMatches();
}

function profileTabs(tabs, selectedTab) {
  const buttons = tabs.map(([id, label]) => {
    const selected = id === selectedTab;
    return `<button type="button" class="attendance-profile-tab" role="tab" id="attendance-tab-${id}"
      aria-controls="attendance-panel-${id}" aria-selected="${selected}" tabindex="${selected ? 0 : -1}"
      data-profile-tab="${id}">${label}</button>`;
  }).join('');
  const panels = tabs.map(([id, , content]) => `<div class="attendance-profile-tab-panel" role="tabpanel"
    id="attendance-panel-${id}" aria-labelledby="attendance-tab-${id}" tabindex="0"${id === selectedTab ? '' : ' hidden'}>${content}</div>`).join('');
  return `<div class="attendance-profile-tabs" role="tablist" aria-label="أقسام ملف الموظف">${buttons}</div>${panels}`;
}

function bindProfileTabs(profile, state) {
  const tabList = profile.querySelector('[role="tablist"]');
  const tabs = [...tabList.querySelectorAll('[role="tab"]')];
  const panels = new Map([...profile.querySelectorAll('[role="tabpanel"]')].map((panel) => [panel.id, panel]));
  const select = (tab) => {
    state.tab = tab.dataset.profileTab;
    for (const button of tabs) {
      const active = button === tab;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      panels.get(button.getAttribute('aria-controls')).hidden = !active;
    }
  };
  tabList.addEventListener('click', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) select(tab);
  });
  tabList.addEventListener('keydown', (event) => {
    const current = tabs.indexOf(event.target);
    if (current < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
    let next;
    if (event.key === 'Home') next = tabs[0];
    else if (event.key === 'End') next = tabs.at(-1);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const rtl = tabList.ownerDocument.defaultView.getComputedStyle(tabList).direction === 'rtl';
      const offset = (event.key === 'ArrowLeft') === rtl ? 1 : -1;
      next = tabs[(current + offset + tabs.length) % tabs.length];
    }
    if (!next) return;
    event.preventDefault();
    select(next);
    next.focus();
  });
}

function dayTone(day) {
  if (day.status === 'work') return day.actual_in && day.actual_out ? 'present' : 'incomplete';
  if (day.status === 'paid_leave' || day.status === 'unpaid_leave') return 'leave';
  return day.status;
}

function calendarTile(context, day, selected, today, draft, crossesMonths) {
  const { date, actual_in, actual_out } = day;
  const timestamp = new Date(`${date}T00:00:00Z`);
  const tone = dayTone(day);
  const dateLabel = crossesMonths ? tileDate.format(timestamp) : count.format(timestamp.getUTCDate());
  const dayLabel = weekdays[timestamp.getUTCDay()];
  const hijri = formatHijri(date);
  const title = [calendarDate.format(timestamp), hijri].filter(Boolean).join('، ');
  const label = `${title}، ${calendarStates[tone]}، حضور ${actual_in || 'غير مسجل'}، انصراف ${actual_out || 'غير مسجل'}${draft ? '، تعديل بانتظار الحفظ' : ''}`;
  return `<button type="button" class="attendance-calendar-day" data-attendance-date="${date}" data-tone="${tone}"
    aria-label="${context.escape(label)}" aria-pressed="${selected}" aria-controls="attendance-day-editor"${date === today ? ' aria-current="date"' : ''}${draft ? ' data-draft' : ''}>
    <span class="attendance-calendar-date${crossesMonths ? ' attendance-calendar-date-range' : ''}"><time datetime="${date}">${dateLabel}</time><small>${dayLabel}</small>
      ${hijri ? `<small class="attendance-calendar-hijri">${context.escape(hijri)}</small>` : ''}</span>
    <span class="attendance-calendar-times"><span><small>حضور</small><bdi dir="ltr">${context.escape(actual_in || '—')}</bdi></span>
      <span><small>انصراف</small><bdi dir="ltr">${context.escape(actual_out || '—')}</bdi></span></span>
    <span class="attendance-calendar-state">${calendarStates[tone]}${day.device_punches?.length > 2 ? ` · ${day.device_punches.length} بصمات` : ''}</span></button>`;
}

function attendanceCalendar(context, days, period, state, today, editable) {
  const { crossesMonths } = period;
  const legend = [['all', 'الكل'], ...Object.entries(calendarStates)].map(([tone, label]) =>
    `<button type="button" data-tone="${tone}" data-day-filter="${tone}" class="attendance-legend-item"
      aria-pressed="false">${label} <b></b></button>`).join('');
  const tiles = days.map((day) => {
    const draft = state.drafts.get(day.date);
    return `<li class="attendance-calendar-cell">${calendarTile(context, { ...day, ...draft }, state.date === day.date, today, draft, crossesMonths)}</li>`;
  }).join('');
  return `<section class="attendance-calendar" data-attendance-calendar aria-labelledby="attendance-calendar-title"${state.dayOpen ? ' data-day-open' : ''}>
    <div class="attendance-calendar-layout">
      <div class="attendance-calendar-list">
        <div class="attendance-calendar-header">
          <h3 id="attendance-calendar-title">تقويم الحضور</h3>
          <div class="attendance-row-actions">
            ${days.some((day) => day.date === today) ? action(context, 'اليوم', 'calendar', 'data-today') : ''}
            <button type="button" class="record-text-button" data-pending-drafts hidden></button>
          </div>
        </div>
        <div class="attendance-calendar-legend" role="group" aria-label="تصفية الأيام حسب الحالة">${legend}</div>
        <ol class="attendance-calendar-grid" aria-label="أيام الفترة">${tiles}</ol>
      </div>
      <div id="attendance-day-editor" class="attendance-day-editor" data-attendance-day-editor>
      ${dayEditor(context, days, state, editable)}
      </div>
    </div></section>`;
}

function dayEditor(context, days, state, editable) {
  const index = days.findIndex((day) => day.date === state.date);
  const original = days[index];
  if (!original) return '';
  const draft = state.drafts.get(original.date);
  const day = { ...original, ...draft };
  const status = dayTone(day) === 'incomplete' ? calendarStates.incomplete : statuses.find(([value]) => value === day.status)?.[1];
  const dateLabel = calendarDate.format(new Date(`${day.date}T00:00:00Z`));
  const hijri = formatHijri(day.date);
  const heading = `<div class="attendance-day-editor-heading"><h4 tabindex="-1" data-attendance-day-heading>${dateLabel}
    ${hijri ? `<small class="attendance-day-hijri">${context.escape(hijri)}</small>` : ''}</h4>
    <div class="attendance-day-navigation" role="group" aria-label="التنقل بين الأيام">
      <button type="button" class="icon-button" data-attendance-step="${days[index - 1]?.date || ''}" aria-label="اليوم السابق"${index === 0 ? ' disabled' : ''}>${context.icon('chevronRight', 18)}</button>
      ${action(context, 'التقويم', 'calendar', 'data-attendance-return')}
      <button type="button" class="icon-button" data-attendance-step="${days[index + 1]?.date || ''}" aria-label="اليوم التالي"${index === days.length - 1 ? ' disabled' : ''}>${context.icon('chevronLeft', 18)}</button>
    </div>
    ${action(context, 'العودة للمراجعة', 'clock', 'data-back-review hidden')}</div>`;
  const results = [
    ['الدوام المقرّر', range(original.expected_in, original.expected_out)],
    ['الإضافي', minutes(original.overtime_minutes)],
    ['مدة العمل', original.actual_in && original.actual_out ? minutes(original.worked_minutes) : '—'],
    ['خصم اليوم بعد التسوية', original.recorded ? money(original.deduction) : '—'],
  ];
  if (original.early_minutes && original.early_offset_minutes != null) {
    results.push(['الخروج المبكر', minutes(original.early_minutes)], ['تعويض الخروج', minutes(original.early_offset_minutes)],
      ['خروج مبكر للخصم', minutes(original.chargeable_early_minutes)]);
  }
  if (original.late_minutes) {
    results.push(['تأخير الوصول', minutes(original.late_minutes)],
      ['السماح المطبق', minutes(original.grace_minutes)],
      ['التأخير بعد السماح', minutes(original.late_after_grace_minutes)]);
    if (original.offset_minutes > (original.early_offset_minutes ?? 0)) results.push(['تعويض التأخير', minutes(original.offset_minutes - (original.early_offset_minutes ?? 0))]);
    if (original.chargeable_late_minutes !== original.late_after_grace_minutes) {
      results.push(['التأخير المحتسب للخصم', minutes(original.chargeable_late_minutes)]);
    }
  }
  const reviewInfo = dayReviewInfo(context, original, editable);
  if (!editable) {
    return `${heading}${reviewInfo}${overview([
      ['الحالة', status], ['الحضور', context.escape(day.actual_in || '—')],
      ['الانصراف', context.escape(day.actual_out || '—')], ...results,
    ], 'تفاصيل اليوم')}${day.notes ? `<p class="attendance-day-note">${context.escape(day.notes)}</p>` : ''}`;
  }
  return `${heading}${reviewInfo}<form data-attendance-days>
    <div class="attendance-day-plan">
      <p class="attendance-plan">${original.expected_in ? `الدوام ${range(original.expected_in, original.expected_out)} · سماح ${minutes(original.grace_minutes)}` : 'لا يوجد دوام مقرّر'}</p>
      ${action(context, 'تغيير الدوام', 'clock', 'data-day-shift')}
    </div>
    <div class="attendance-day-fields">
      ${field(context, 'وقت الحضور', 'actual_in', 'time', day.actual_in, 'dir="ltr"')}
      ${field(context, 'وقت الانصراف', 'actual_out', 'time', day.actual_out, 'dir="ltr"')}
      <label>حالة اليوم<select name="status">${statuses.map(([key, title]) => option(context, key, title, day.status)).join('')}</select></label>
    </div>
    <details class="attendance-day-extra"><summary>الدوام والتسوية والخصم والملاحظات</summary>
      ${overview(results, 'المدة والخصم')}
      <div class="attendance-form-grid">
        ${field(context, 'خصم إضافي (ريال)', 'manual_deduction', 'number', day.manual_deduction || '', 'min="0" step="0.01" dir="ltr"')}
        ${field(context, 'إجمالي خصم مخصص (ريال)', 'deduction_override', 'number', day.deduction_override, 'min="0" step="0.01" dir="ltr"')}
      </div>
      <label>ملاحظات<textarea name="notes" rows="2" maxlength="1000">${context.escape(day.notes)}</textarea></label>
      ${original.recorded ? action(context, 'حذف سجل اليوم', 'trash', 'data-delete-day', 'record-text-button record-delete') : ''}
    </details>
    <span class="attendance-draft" data-attendance-changes role="status"></span>
    <div class="attendance-editor-actions">
      <button type="submit" class="button primary" disabled>${context.icon('check', 16)}حفظ التعديلات</button>
      <button type="button" class="button secondary" data-reset-day hidden>تراجع عن تعديل اليوم</button>
    </div>
    <p class="form-error" role="alert" hidden></p></form>`;
}

function field(context, label, name, type, value, attributes = '') {
  return `<label>${label}<input type="${type}" name="${name}" value="${context.escape(value)}" ${attributes}></label>`;
}

function payrollDaysField() {
  return `<div class="attendance-payroll-field">
    <p class="muted">أجر اليوم هو الراتب الشهري ÷ 30. يُطبّق السماح على الحضور، ويُعوّض الإضافي التأخير والخروج المبكر.</p>
    <p data-payroll-preview aria-live="polite" hidden></p></div>`;
}

function bindPayrollPreview(form) {
  const salary = form.elements.monthly_salary;
  const preview = form.querySelector('[data-payroll-preview]');
  const refresh = () => {
    preview.hidden = !salary.value || !salary.validity.valid;
    preview.textContent = `أجر اليوم ${money(Number(salary.value) / defaultPayrollDays)}`;
  };
  salary.addEventListener('input', refresh);
  refresh();
}

function formDialog(context, title, content, label, submitAction, refresh) {
  const node = context.dialog(title, `<form class="attendance-form">${content}<div class="form-error" role="alert" hidden></div>
    <div class="record-form-actions"><button class="button secondary" type="button" data-cancel>إلغاء</button>
      <button class="button primary" type="submit">${label}</button></div></form>`);
  const form = node.querySelector('form');
  const submit = form.querySelector('[type="submit"]');
  const message = form.querySelector('[role="alert"]');
  form.querySelector('[data-cancel]').addEventListener('click', () => node.close());
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    message.hidden = true;
    try {
      const result = await submitAction(new FormData(form));
      node.close();
      context.toast(result?.message || 'تم الحفظ.');
      await refresh(result);
    } catch (error) {
      const fields = Object.values(error.fields || {});
      if (node.open) {
        const details = fields.length ? `\n${fields.join('\n')}` : '';
        message.textContent = error.message + details;
        message.hidden = false;
      } else context.toast(error.message, 'error');
    } finally {
      submit.disabled = false;
    }
  });
  return node;
}

function employeeFields(context, employee, choices, month, settings) {
  const personField = employee
    ? ''
    : `<label>الفرد<select name="person_id" required>${option(context, '', 'اختر فردًا مسجلًا', '')}
        ${choices.map((person) => option(context, person.id, person.name)).join('')}</select></label>`;
  return `${personField}<div class="attendance-form-grid">
    ${field(context, 'رقم الموظف', 'employee_code', 'text', employee?.employee_code, 'dir="ltr" maxlength="60" required')}
    ${field(context, 'رقم البصمة (اختياري)', 'fingerprint_code', 'text', employee?.fingerprint_code, 'dir="ltr" maxlength="60"')}
    ${field(context, 'الراتب الشهري (ريال)', 'monthly_salary', 'number', employee?.monthly_salary, 'dir="ltr" min="0" step="0.01"')}
    ${field(context, 'سريان الإعدادات من شهر', 'effective_month', 'month', month, 'required')}
    ${payrollDaysField()}
    ${field(context, 'سماح التأخير للموظف (دقيقة)', 'grace_minutes', 'number', employee?.grace_minutes_override,
      `dir="ltr" min="0" max="1439" step="1" placeholder="سماح الشركة ${settings.grace_minutes}"`)}
    ${field(context, 'الحضور الافتراضي', 'scheduled_in', 'time', employee?.scheduled_in)}
    ${field(context, 'الانصراف الافتراضي', 'scheduled_out', 'time', employee?.scheduled_out)}
    </div><fieldset><legend>الدوام الأسبوعي</legend>
    <p class="muted">اختر حالة كل يوم وحدّد وقتَي الحضور والانصراف. الخانات الفارغة تستخدم الافتراضيات. اترك السماح فارغًا لاعتماد إعداد الشركة.</p>
    <div class="attendance-weekdays">${weekdays.map((day, index) => {
      const shift = employee?.weekday_schedule?.[index];
      const inherited = settings.rest_days.includes(index) ? 'راحة' : 'دوام';
      const mode = employee?.weekday_modes?.[index] ?? '';
      return `<div class="attendance-weekday" data-weekday><label>${day}
        <select name="weekday_mode_${index}" data-weekday-mode aria-label="حالة يوم ${day}">
        ${option(context, '', `حسب الشركة · ${inherited}`, mode)}${option(context, 'work', 'دوام', mode)}${option(context, 'off', 'راحة', mode)}</select></label>
        ${field(context, 'الحضور', `weekday_in_${index}`, 'time', shift?.scheduled_in, `aria-label="حضور ${day}"`)}
        ${field(context, 'الانصراف', `weekday_out_${index}`, 'time', shift?.scheduled_out, `aria-label="انصراف ${day}"`)}</div>`;
    }).join('')}</div></fieldset>`;
}

async function saveEmployeeForm(context, companyId, employee, values) {
  const body = Object.fromEntries(values);
  body.fingerprint_code = body.fingerprint_code.trim() || null;
  body.monthly_salary = body.monthly_salary === '' ? null : Number(body.monthly_salary);
  body.grace_minutes = body.grace_minutes === '' ? null : Number(body.grace_minutes);
  body.weekday_modes = {};
  body.weekday_schedule = {};
  for (const index of weekdays.keys()) {
    const start = `weekday_in_${index}`;
    const end = `weekday_out_${index}`;
    const mode = `weekday_mode_${index}`;
    if (body[mode]) body.weekday_modes[index] = body[mode];
    if (body[mode] !== 'off' && (body[start] || body[end])) {
      body.weekday_schedule[index] = { scheduled_in: body[start], scheduled_out: body[end] };
    }
    delete body[mode];
    delete body[start];
    delete body[end];
  }
  await context.api(employeePath(companyId, employee?.person_id), { method: employee ? 'PATCH' : 'POST', body });
  return { personId: employee?.person_id || body.person_id };
}

function enableEditedWeekday(form) {
  form.addEventListener('input', (event) => {
    if (event.target.type !== 'time' || !event.target.value) return;
    const mode = event.target.closest('[data-weekday]')?.querySelector('[data-weekday-mode]');
    if (mode) mode.value = 'work';
  });
}

function editEmployee(context, companyId, employee, choices, month, settings, refresh) {
  const inputs = employeeFields(context, employee, choices, month, settings);
  const node = formDialog(context, employee ? 'تعديل الموظف وشروط الراتب' : 'ربط موظف بالشركة', inputs, 'حفظ الموظف', async (values) => {
    return saveEmployeeForm(context, companyId, employee, values);
  }, (result) => refresh(result.personId));
  enableEditedWeekday(node.querySelector('form'));
  bindPayrollPreview(node.querySelector('form'));
}

function editSettings(context, path, settings, month, refresh) {
  const fields = `<div class="attendance-form-grid">
    ${field(context, 'تسري الإعدادات من شهر', 'effective_month', 'month', month, 'required')}
    ${field(context, 'سماح التأخير (دقيقة)', 'grace_minutes', 'number', settings.grace_minutes, 'min="0" max="1439" step="1" required')}
    ${field(context, 'الحضور الافتراضي', 'scheduled_in', 'time', settings.scheduled_in)}
    ${field(context, 'الانصراف الافتراضي', 'scheduled_out', 'time', settings.scheduled_out)}
    ${payrollDaysField()}
    </div><fieldset><legend>أيام الراحة الأسبوعية</legend><div class="attendance-rest-days">
      ${weekdays.map((day, index) => `<label><input type="checkbox" name="rest_days" value="${index}"${settings.rest_days.includes(index) ? ' checked' : ''}>${day}</label>`).join('')}
    </div></fieldset>
    <p class="muted">تسري الإعدادات على الموظفين الذين يعتمدون إعدادات الشركة. يمكن تخصيص الدوام والسماح من بيانات كل موظف.</p>`;
  formDialog(context, 'إعدادات الحضور والانصراف', fields, 'حفظ إعدادات الحضور', async (values) => {
    const body = Object.fromEntries(values);
    body.rest_days = values.getAll('rest_days').map(Number);
    body.grace_minutes = Number(body.grace_minutes);
    await context.api(`${path}/settings`, { method: 'PATCH', body });
    return { message: 'تم حفظ إعدادات الحضور.' };
  }, refresh);
}

function shiftHistory(context, person, editable) {
  const changes = person.shift_changes;
  if (!changes.length) return '';
  const labels = ['يبدأ من', 'ساعات الدوام'];
  if (editable) labels.push('الإجراءات');
  const rows = changes.toReversed().map((item) => {
    const date = context.escape(item.date);
    return `<tr><th scope="row"><bdi dir="ltr">${date}</bdi></th>
      <td>${item.scheduled_in ? range(item.scheduled_in, item.scheduled_out) : 'العودة للجدول الأسبوعي'}</td>
      ${editable ? `<td><div class="attendance-row-actions">
        ${action(context, 'تعديل', 'pencil', `data-edit-shift="${date}"`)}
        ${action(context, 'حذف', 'trash', `data-remove-shift="${date}"`, 'record-text-button record-delete')}
      </div></td>` : ''}</tr>`;
  }).join('');
  return `<h3>تغييرات الدوام حسب التاريخ</h3>${table(labels, rows, 'تغييرات الدوام')}<h3>الراتب والجدول الأسبوعي</h3>`;
}

function editShift(context, person, day, existing, save, refresh) {
  const date = existing?.date ?? day.date;
  const reset = existing && !existing.scheduled_in;
  const content = `<p>${context.escape(person.name)} · يسري التغيير من التاريخ المحدد حتى التغيير التالي، مع بقاء الراتب وأيام الراحة والسماح كما هي.</p>
    <div class="attendance-form-grid">
      ${field(context, 'يبدأ من تاريخ', 'date', 'date', date, existing ? 'disabled' : 'required')}
      <label>نوع التغيير<select name="action">
        ${option(context, 'set', 'تحديد ساعات جديدة', reset ? '' : 'set')}
        ${option(context, 'reset', 'العودة للجدول الأسبوعي', reset ? 'reset' : '')}
      </select></label>
      ${field(context, 'بداية الدوام', 'scheduled_in', 'time', existing?.scheduled_in ?? day.expected_in ?? person.effective_scheduled_in, 'dir="ltr" required')}
      ${field(context, 'نهاية الدوام', 'scheduled_out', 'time', existing?.scheduled_out ?? day.expected_out ?? person.effective_scheduled_out, 'dir="ltr" required')}
    </div>
    <p class="muted">للدوام المؤقت، أضف تغييرًا آخر في تاريخ العودة واختر «العودة للجدول الأسبوعي». يمكنك مراجعة التغييرات في سجل الراتب والدوام.</p>`;
  const node = formDialog(context, 'تغيير الدوام', content, 'حفظ التغيير', async (values) => {
    const change = Object.fromEntries(values);
    if (existing) change.date = date;
    else if (person.shift_changes.some((item) => item.date === change.date)) {
      throw new Error('يوجد تغيير في هذا التاريخ. عدّله من سجل الراتب والدوام.');
    }
    await save(change);
    return { message: 'تم تحديث الدوام وإعادة حساب الفترة.' };
  }, refresh);
  const { action, scheduled_in, scheduled_out } = node.querySelector('form').elements;
  const toggle = () => {
    scheduled_in.disabled = scheduled_out.disabled = action.value === 'reset';
  };
  action.addEventListener('change', toggle);
  toggle();
}

function importFile(context, company, refresh, person) {
  const path = pathFor(company.id);
  const query = person ? '?' + new URLSearchParams({ person_id: person.person_id }) : '';
  const help = person ? `اختر ملف ${context.escape(person.name)} فقط. لرفع ملف جميع الموظفين استخدم «استيراد البصمات» أعلى الصفحة.`
    : `ارفع ملف الجهاز الأصلي لجميع موظفي ${context.escape(company.name)} مباشرة بصيغة XLS دون تحويل أو تعديل.`;
  const columns = `<div class="attendance-clock-format">
    <p>ابدأ بالبصمات من أول صف مباشرة. يقبل النظام أيضًا صف العناوين إذا كان موجودًا.</p>
    <dl aria-label="مثال على ترتيب عمودي ملف البصمة">
      <div><dt>العمود A · رقم البصمة</dt><dd><bdi>3</bdi></dd></div>
      <div><dt>العمود B · التاريخ والوقت</dt><dd><bdi dir="ltr">21/11/2026 07:25:24 م</bdi></dd></div>
    </dl>
    <p class="muted">كل بصمة في صف واحد. يُطابق الرقم برقم البصمة أو الرقم الوظيفي ويُقرأ التوقيت بصيغة ص وم أو 24 ساعة.</p>
  </div>`;
  const punchHelp = '<p class="muted">حدّد الدوام قبل الاستيراد. أول بصمة حضور وآخر بصمة انصراف، وتُحفظ كل البصمات. البصمة المنفردة قبل منتصف الدوام تُسجّل حضورًا، ومن المنتصف انصرافًا. عند غياب الدوام يُستخدم ١ ظهرًا. يمكنك عكس النوع من المراجعة.</p>';
  const templates = download(context, 'قالب الجهاز بعمودين', `${path}/template.xlsx?format=clock`) +
    (person ? download(context, 'قالب الموظف بالاسم', `${path}/template.xlsx${query}`) :
      download(context, 'قالب برقم وظيفي منفصل', `${path}/template.xlsx?format=biometric`) +
      download(context, 'قالب الحضور والانصراف المنفصلين', `${path}/template.xlsx`));
  formDialog(context, person ? 'استيراد بصمات موظف' : 'استيراد بصمات الشركة', `<p>${help}</p>
    ${columns}
    <label>ملف الحضور<input type="file" name="attendance" accept=".xls,.xlsx,.csv" required></label>
    <p class="muted">حتى 5 ميبيبايت · XLS وXLSX وCSV بترميز UTF-8. تُستورد كل تواريخ الملف حتى لو كانت خارج الفترة المعروضة.</p>
    <details><summary>طريقة احتساب البصمات والقوالب الاختيارية</summary>
      ${punchHelp}<div class="attendance-row-actions">${templates}</div></details>`,
    'استيراد السجلات', async (values) => {
      const file = values.get('attendance');
      if (file.size > 5 * 1024 * 1024) throw new Error('حجم الملف أكبر من الحد المسموح.');
      const result = await context.api(`${path}/import${query}`, { method: 'POST', file });
      const unit = result.from ? 'سجل حضور' : 'صف';
      const employees = result.employee_count == null ? '' : ` لعدد ${count.format(result.employee_count)} من الموظفين`;
      return { from: result.from, to: result.to,
        message: `تمت معالجة ${count.format(result.imported)} ${unit}${employees}. جديد ${count.format(result.created)}، معدّل ${count.format(result.updated)}، مطابق ${count.format(result.unchanged)}.` };
    }, refresh);
}

function bindCalendar(context, calendar, days, state, today, crossesMonths, editable, save, refresh, remove, onDraft) {
  const editor = calendar.querySelector('[data-attendance-day-editor]');
  const { drafts } = state;
  const originals = new Map(days.map((day) => [day.date, day]));
  const tile = (date) => calendar.querySelector(`[data-attendance-date="${date}"]`);
  const periodDrafts = () => [...drafts].filter(([date]) => originals.has(date));
  const filters = [...calendar.querySelectorAll('[data-day-filter]')];
  const cells = [...calendar.querySelectorAll('[data-attendance-date]')].map((button) => button.parentElement);
  const grid = calendar.querySelector('.attendance-calendar-grid');
  const list = calendar.querySelector('.attendance-calendar-list');
  const visibleDays = () => days.filter((day, index) => !cells[index].hidden);
  const syncSteps = () => {
    const visible = visibleDays();
    const index = visible.findIndex((day) => day.date === state.date);
    editor.querySelectorAll('[data-attendance-step]').forEach((button, i) => {
      const next = visible[index + (i ? 1 : -1)];
      button.dataset.attendanceStep = next?.date || '';
      button.disabled = !next || Boolean(state.saving);
    });
    editor.querySelector('[data-back-review]').hidden = !state.reviewDate;
  };
  const showChanges = () => {
    syncSteps();
    const form = editor.querySelector('form');
    if (!form) return;
    const pending = periodDrafts().length;
    for (const control of form.elements) control.disabled = Boolean(state.saving);
    form.querySelector('[type="submit"]').disabled = Boolean(state.saving) || pending === 0;
    const status = form.querySelector('[data-attendance-changes]');
    status.textContent = pending ? `تعديلات غير محفوظة على ${count.format(pending)} من أيام الفترة` : '';
    form.querySelector('[data-reset-day]').hidden = !drafts.has(state.date);
    const link = calendar.querySelector('[data-pending-drafts]');
    link.hidden = !pending;
    link.textContent = `تعديلات غير محفوظة (${count.format(pending)})`;
    const review = editor.querySelector('.attendance-review-inline');
    if (review) review.hidden = drafts.has(state.date);
    onDraft();
  };
  const updateFilters = () => {
    const totals = { all: days.length };
    for (const cell of cells) {
      const tone = cell.firstElementChild.dataset.tone;
      totals[tone] = (totals[tone] || 0) + 1;
    }
    if (!totals[state.filter]) state.filter = 'all';
    for (const button of filters) {
      const tone = button.dataset.dayFilter;
      button.hidden = !totals[tone];
      button.querySelector('b').textContent = count.format(totals[tone] || 0);
      button.setAttribute('aria-pressed', String(tone === state.filter));
    }
    for (const cell of cells) cell.hidden = state.filter !== 'all' && cell.firstElementChild.dataset.tone !== state.filter;
  };
  const selectDay = (date, open) => {
    if (!date || !originals.has(date)) return;
    const form = editor.querySelector('form');
    if (form && !form.reportValidity()) return;
    if (tile(date).parentElement.hidden) {
      state.filter = 'all';
      updateFilters();
    }
    if (state.date !== date) {
      tile(state.date).setAttribute('aria-pressed', 'false');
      state.date = date;
      tile(date).setAttribute('aria-pressed', 'true');
      editor.innerHTML = dayEditor(context, days, state, editable);
    }
    showChanges();
    if (!open) return;
    state.dayOpen = true;
    calendar.setAttribute('data-day-open', '');
    editor.querySelector('[data-attendance-day-heading]').focus({ preventScroll: true });
    const rect = editor.getBoundingClientRect();
    if (!list.offsetWidth || rect.top < 80 || rect.top > window.innerHeight / 2) {
      editor.scrollIntoView({ block: 'start' });
    }
    const active = tile(date);
    if (list.offsetWidth && active.offsetHeight) {
      const offset = active.getBoundingClientRect().top - grid.getBoundingClientRect().top;
      if (offset < 0 || offset + active.offsetHeight > grid.clientHeight) grid.scrollTop += offset - 5;
    }
  };
  updateFilters();
  selectDay(tile(state.date).parentElement.hidden ? visibleDays()[0].date : state.date, false);
  grid.scrollTop = state.gridTop || 0;
  grid.addEventListener('scroll', () => { if (grid.offsetWidth) state.gridTop = grid.scrollTop; });
  calendar.addEventListener('click', (event) => {
    if (state.saving) return;
    if (event.target.closest('[data-attendance-return]')) {
      state.dayOpen = false;
      calendar.removeAttribute('data-day-open');
      tile(state.date).focus({ preventScroll: true });
      tile(state.date).scrollIntoView({ block: 'nearest' });
      return;
    }
    if (event.target.closest('[data-reset-day]')) {
      drafts.delete(state.date);
      tile(state.date).outerHTML = calendarTile(context, originals.get(state.date), true, today, false, crossesMonths);
      editor.innerHTML = dayEditor(context, days, state, editable);
      state.filter = 'all';
      updateFilters();
      selectDay(state.date, true);
      return;
    }
    const filter = event.target.closest('[data-day-filter]');
    if (filter) {
      if (editor.querySelector('form')?.reportValidity() === false) return;
      state.filter = filter.dataset.dayFilter;
      updateFilters();
      grid.scrollTop = 0;
      selectDay(visibleDays()[0].date, false);
      return;
    }
    if (event.target.closest('[data-today]')) return selectDay(today, true);
    if (event.target.closest('[data-pending-drafts]')) return selectDay(periodDrafts()[0]?.[0], true);
    const button = event.target.closest('[data-attendance-date], [data-attendance-step]');
    if (button) selectDay(button.dataset.attendanceDate || button.dataset.attendanceStep, true);
  });
  if (!editable) return;
  editor.addEventListener('invalid', (event) => {
    const details = event.target.closest('details');
    if (details) details.open = true;
  }, true);
  editor.addEventListener('click', (event) => {
    if (event.target.closest('[data-delete-day]') && !state.saving) remove(state.date);
  });
  editor.addEventListener('input', (event) => {
    const form = event.target.form;
    if (!form || state.saving) return;
    const original = originals.get(state.date);
    const { status, actual_in: arrival, actual_out: departure } = form.elements;
    const correctedAbsence = original.status === 'absent' && status.value === 'absent' && arrival.value && departure.value;
    const canInferWork = ['unrecorded', 'off'].includes(status.value) || correctedAbsence;
    if (canInferWork && ['actual_in', 'actual_out'].includes(event.target.name) && event.target.value) status.value = 'work';
    const changes = {};
    for (const input of form.querySelectorAll('[name]')) {
      const { name, value } = input;
      const latest = input.type === 'number' ? (value === '' ? null : Number(value)) : value;
      const before = original[name] ?? (input.type === 'number' ? null : '');
      if (name === 'manual_deduction' ? (latest ?? 0) !== (before ?? 0) : latest !== before) changes[name] = latest;
    }
    // Keep the visible selection when the API could infer a different status from the punches.
    if (canInferWork && (changes.actual_in || changes.actual_out)) changes.status = status.value;
    if (Object.keys(changes).length) drafts.set(state.date, changes);
    else drafts.delete(state.date);
    tile(state.date).outerHTML = calendarTile(context, { ...original, ...changes }, true, today, drafts.has(state.date), crossesMonths);
    if (state.filter !== 'all' && dayTone({ ...original, ...changes }) !== state.filter) state.filter = 'all';
    updateFilters();
    showChanges();
  });
  editor.addEventListener('submit', async (event) => {
    event.preventDefault();
    const updates = periodDrafts().map(([date, values]) => ({ date, ...values }));
    if (!updates.length || state.saving) return;
    const message = event.target.querySelector('[role="alert"]');
    state.saving = save(updates);
    showChanges();
    message.hidden = true;
    let saved = false;
    try {
      await state.saving;
      for (const { date } of updates) drafts.delete(date);
      saved = true;
    } catch (error) {
      const text = [error.message, ...Object.values(error.fields || {})].join(' · ');
      if (message.isConnected) {
        message.textContent = text;
        message.hidden = false;
      } else context.toast(text, 'error');
    } finally {
      state.saving = null;
      showChanges();
    }
    if (saved || !calendar.isConnected) await refresh();
  });
}

export async function renderAttendance(context, companyId, initialPersonId) {
  const { root } = context;
  if (!context.can('owners:view') || !context.can('attendance:view')) {
    root.innerHTML = '<section class="panel attendance-empty"><h1>الحضور والرواتب</h1><p>حسابك لا يملك صلاحية عرض سجلات الحضور والرواتب.</p></section>';
    return;
  }
  const { owners } = await context.api('/api/options');
  if (!root.isConnected) return;
  const picker = companySelector(context, owners, companyId || '');
  const attachCompanyPicker = () => {
    root.querySelector('[data-attendance-company]').addEventListener('change', (event) => {
      const id = event.target.value;
      context.go(id ? `attendance/${encodeURIComponent(id)}` : 'attendance');
    });
  };
  if (!companyId) {
    root.innerHTML = `${context.featureHeading('الحضور والرواتب', '', '', headingSymbols)}
      <section class="panel attendance-empty">${owners.length ? picker : '<p>أضف شركة من سجل الشركات لبدء إدارة الحضور.</p>'}</section>`;
    if (owners.length) attachCompanyPicker();
    return;
  }
  const path = pathFor(companyId);
  const editable = context.can('attendance:edit');
  let currentPeriod = companyPeriods.get(companyId);
  let selectedPerson;
  let pendingRequest = 0;
  let loading = false;
  const employeeStates = new Map();
  const hasEdits = (item) => item && (item.drafts.size || item.terms.size || item.saving);
  const hasPending = () => [...employeeStates.values()].some(hasEdits);
  context.setAttendancePending?.(hasPending);
  let workspace = 'staff';
  let filePeriod = null;
  const filters = { mode: 'pending', text: '', missing: 'all' };
  const load = async (personId = selectedPerson, period = currentPeriod) => {
    const version = ++pendingRequest;
    loading = true;
    const params = new URLSearchParams(period);
    if (personId) params.set('person_id', personId);
    const stale = () => !root.isConnected || version !== pendingRequest;
    const fetchAttendance = async () => {
      const saving = employeeStates.get(params.get('person_id'))?.saving;
      if (saving) await saving.catch(() => {});
      if (!stale()) return context.api(`${path}?${params}`);
    };
    try {
      let data;
      let missingPerson = false;
      try {
        data = await fetchAttendance();
      } catch (error) {
        if (stale()) return;
        if (!personId || error.status !== 404) throw error;
        missingPerson = true;
        params.delete('person_id');
        data = await fetchAttendance();
      }
      if (stale()) return;
      if (!params.has('person_id') && data.employees.length) {
        params.set('person_id', data.employees[0].person_id);
        params.set('from', data.from);
        params.set('to', data.to);
        data = await fetchAttendance();
      }
      if (stale()) return;
      if (data.totals.offset_minutes === undefined) {
        root.innerHTML = '<section class="panel attendance-empty"><h1>الحضور والرواتب</h1><p>تحديث الرواتب بانتظار إعادة تشغيل خادم ينمو. بعد تشغيل النسخة الجديدة، حدّث الصفحة.</p></section>';
        return;
      }
      if (currentPeriod?.from !== data.from || currentPeriod?.to !== data.to) {
        for (const item of employeeStates.values()) {
          Object.assign(item, { filter: 'all', dayOpen: false, gridTop: 0, reviewDate: null });
        }
        Object.assign(filters, { mode: 'pending', text: '', missing: 'all', personId: null, scroll: 0 });
      }
      currentPeriod = { from: data.from, to: data.to };
      companyPeriods.set(companyId, currentPeriod);
      selectedPerson = data.selected_person_id;
      draw(data);
      if (!personId || missingPerson) context.replaceAttendanceProfile?.(selectedPerson);
      if (missingPerson) context.toast('ملف الموظف غير متاح في هذه الشركة.', 'error');
    } finally {
      if (version === pendingRequest) loading = false;
    }
  };
  const reload = (personId, period) => load(personId, period).catch((error) => context.toast(error.message, 'error'));
  const showImportedPeriod = ({ from, to }) => {
    if (!root.isConnected) return;
    workspace = 'imported';
    filePeriod = null;
    Object.assign(filters, { mode: 'pending', text: '', missing: 'all', personId: null, scroll: 0 });
    if (!from || !to) return reload();
    // Missing punches on the first/last day must not shorten a selected payroll cycle.
    const overlapsPeriod = from <= currentPeriod.to && to >= currentPeriod.from;
    const spansMonths = from.slice(0, 7) !== to.slice(0, 7);
    if (overlapsPeriod && (from < currentPeriod.from || to > currentPeriod.to)) {
      if (Date.parse(to) - Date.parse(from) < 366 * 86400000) filePeriod = { from, to };
      else context.toast(`تم استيراد أيام خارج الفترة المعروضة. نطاق الملف ${from} – ${to}.`);
    }
    const period = overlapsPeriod ? currentPeriod : spansMonths && Date.parse(to) - Date.parse(from) < 366 * 86400000
      ? { from, to } : { month: to.slice(0, 7) };
    const state = employeeStates.get(selectedPerson);
    if (state) {
      state.date = period.to && to > period.to ? period.to : to;
      state.tab = 'calendar';
    }
    return reload(selectedPerson, period);
  };

  function draw(data) {
    const { company, month, from, to, employees, person_options: choices, days, totals, settings,
      payroll_cycle_days: payrollCycleDays } = data;
    const person = employees.find((item) => item.person_id === selectedPerson);
    const crossesMonths = from.slice(0, 7) !== to.slice(0, 7);
    const period = { month, from, to, crossesMonths, payrollCycleDays };
    const periodQuery = new URLSearchParams({ from, to });
    if (data.approval?.approved) periodQuery.set('final', '1');
    const afterEnd = new Date(`${to}T00:00:00Z`);
    afterEnd.setUTCDate(afterEnd.getUTCDate() + 1);
    const partialMonth = !from.endsWith('-01') || afterEnd.getUTCDate() !== 1;
    const today = localDate.format(new Date());
    if (person && !employeeStates.has(person.person_id)) {
      employeeStates.set(person.person_id, { date: null, drafts: new Map(), terms: new Map(), saving: null, tab: 'calendar' });
    }
    const state = employeeStates.get(selectedPerson);
    if (state && !days.some((day) => day.date === state.date)) {
      state.date = days.find((day) => day.date === today)?.date ?? days[0]?.date;
    }
    const companyLink = `<a class="record-back" title="سجل الشركة" href="#owners/${encodeURIComponent(company.id)}">${context.escape(company.name)} ${context.icon('chevronLeft', 14)}</a>`;
    const report = actionsMenu(context, 'تقارير الشركة', 'file',
      pdfReportLink(context, `${path}/report.pdf?${periodQuery}`, 'معاينة وطباعة PDF') +
      download(context, 'تنزيل Excel', `${path}/report.xlsx?${periodQuery}`));
    const importButton = editable
      ? action(context, 'استيراد البصمات', 'upload', 'data-import-attendance', 'button primary') : '';
    const add = editable
      ? action(context, 'إضافة موظف', 'plus', 'data-add-employee', 'button secondary') : '';
    const editPolicy = editable
      ? action(context, 'إعدادات الدوام', 'clock', 'data-attendance-settings', 'button secondary') : '';
    const restDays = settings.rest_days.map((day) => weekdays[day]).join('، ') || 'بلا أيام راحة عامة';
    const policyMonth = payrollMonthLabel(month);
    const policy = `<section class="panel attendance-policy" aria-label="إعدادات الحضور والانصراف">
      <div><h2>إعدادات الحضور والانصراف</h2><p>${policyMonth} · الراحة الأسبوعية ${restDays} · سماح التأخير ${count.format(settings.grace_minutes)} دقيقة
        ${settings.scheduled_in ? ` · الدوام الافتراضي ${range(settings.scheduled_in, settings.scheduled_out)}` : ''}
        · قسمة الراتب على ${count.format(settings.effective_payroll_days)} يومًا</p></div>
      </section>`;
    const summary = overview([
      ['الموظفون', count.format(totals.employee_count)], ['أيام الدوام', count.format(totals.work_days)],
      ['أيام الغياب', count.format(totals.absent_days)], lateAfterGraceStat(totals), ...payrollStats(totals),
    ], 'إجمالي الشركة');
    const pending = data.exceptions?.length ?? 0;
    if (workspace === 'imported') {
      workspace = pending || data.multiple_punches?.length ? 'review' : 'staff';
      if (!pending && data.multiple_punches?.length) filters.mode = 'multiple';
    }
    if (!employees.length || (!data.approval && workspace === 'review')) workspace = 'staff';
    const companySummary = `<section class="panel attendance-panel attendance-company-summary" data-workspace="payroll">
      <div class="panel-header"><h2>كشف رواتب الشركة</h2><span>${count.format(employees.length)} موظف</span></div>
      ${data.approval ? `<div class="attendance-approval"><div>
        <strong>${pending ? 'اكتمل الكشف جزئيًا، راجع البصمات المعلّقة قبل الاعتماد' :
          totals.missing_salary_count ? 'أكمل الرواتب غير المحددة' : data.approval.approved ? 'تم اعتماد رواتب الفترة' : 'الكشف جاهز للاعتماد'}</strong>
        <p>المعتمد ${data.approval.approved_count} من ${employees.length} · ${totals.unrecorded_days} يومًا غير مسجّل دون خصم.</p></div>
        ${pending ? action(context, 'مراجعة البصمات', 'clock', 'data-go-review', 'button secondary') :
          editable ? approvalButton(data.approval, false) : ''}</div>` : ''}
      ${summary}${overtimeNote(totals)}${totals.missing_salary_count > 0 ?
        `<p class="attendance-panel-note">الراتب غير محدد لعدد ${count.format(totals.missing_salary_count)} من الموظفين في جزء من الفترة أو كلها.</p>` : ''}
      ${companyPayroll(context, company.id, employees)}
      ${partialMonth && !payrollCycleDays && employees.length ? '<p class="attendance-panel-note">يُحسب أجر الشهر الجزئي بعدد الأيام المختارة على أساس 30 يومًا.</p>' : ''}</section>`;
    const navigation = employees.length ? `<nav class="attendance-workspaces" aria-label="أقسام الحضور والرواتب">
      <button type="button" data-show-workspace="staff">${context.icon('user', 18)} سجل الموظف</button>
      ${data.approval ? `<button type="button" data-show-workspace="review">${context.icon('clock', 18)} مراجعة البصمات
        ${pending ? `<b aria-label="${pending} معلّقة">${count.format(pending)}</b>` : ''}</button>` : ''}
      <button type="button" data-show-workspace="payroll">${context.icon('file', 18)} رواتب الشركة</button>
    </nav>` : '';
    const headingActions = `<div class="record-heading-actions">${importButton}${report}</div>`;
    const heading = context.featureHeading('الحضور والرواتب', companyLink, headingActions, headingSymbols);
    root.innerHTML = `<div class="attendance-page">${heading}
      <div class="panel attendance-toolbar">${picker}
      <details class="attendance-period-picker">
        <summary aria-controls="attendance-period-fields">${context.icon('calendar', 18)}
          <span><strong>${range(from, to)}</strong><small>${payrollCycleDays ? 'راتب شهر كامل' : 'فترة مخصّصة'} · ${count.format(days.length || 1 + (Date.parse(to) - Date.parse(from)) / 86400000)} يومًا</small></span>
          <span>تغيير الفترة ${context.icon('chevronDown', 16)}</span>
        </summary>
      </details>
      <div class="attendance-admin-tools">${add}${editPolicy}</div>
      <div class="attendance-period-fields" id="attendance-period-fields">
        <form class="attendance-period" data-attendance-period>
        ${field(context, 'من تاريخ', 'from', 'date', from, 'required')}
        ${field(context, 'إلى تاريخ', 'to', 'date', to, 'required')}
        <button type="submit" class="button primary">عرض الفترة</button>
        <button type="button" class="button secondary" data-close-period>إغلاق</button>
        </form>
        ${periodBar(context, from, to, payrollCycleDays)}
      </div></div>
      ${filePeriod ? `<div class="panel attendance-approval" data-file-period>
        <div><strong>تم استيراد أيام خارج الفترة المعروضة</strong><p>فترة الملف ${range(filePeriod.from, filePeriod.to)}</p></div>
        <div class="attendance-row-actions">
          <button class="button secondary" type="button" data-show-file-period>عرض فترة الملف</button>
          <button class="record-text-button" type="button" data-hide-file-period>إبقاء الفترة الحالية</button>
        </div></div>` : ''}
      ${!data.multiple_punches ? '<p class="panel attendance-payroll-alert">أعد تشغيل خادم ينمو المحدّث قبل استيراد البصمات لتفعيل حفظ سجل الجهاز وعكس النوع.</p>' : ''}
      ${navigation}
      <div class="attendance-draft-notice" data-draft-notice hidden>
        <span role="status"></span><button type="button" class="record-text-button" data-revisit-draft>عرض التعديلات</button>
      </div>
      ${data.approval && employees.length ? reviewPanel(context, data, filters) : ''}
      ${companySummary}
      ${person ? personSection(context, person, days, editable, path, period, state, today, settings,
        profileNavigation(context, company.id, employees, person)) : '<p class="panel attendance-empty">لا يوجد موظفون مرتبطون بهذه الشركة.</p>'}
      ${policy}</div>`;
    attachCompanyPicker();
    root.querySelector('[data-show-file-period]')?.addEventListener('click', () => {
      const period = filePeriod;
      filePeriod = null;
      workspace = 'imported';
      reload(selectedPerson, period);
    });
    root.querySelector('[data-hide-file-period]')?.addEventListener('click', () => {
      filePeriod = null;
      root.querySelector('[data-file-period]').remove();
    });
    const review = root.querySelector('[data-review-panel]');
    const showWorkspace = (key) => {
      workspace = key;
      for (const section of root.querySelectorAll('[data-workspace]')) section.hidden = section.dataset.workspace !== key;
      for (const tab of root.querySelectorAll('[data-show-workspace]')) tab.setAttribute('aria-pressed', tab.dataset.showWorkspace === key);
      const list = review?.querySelector('.attendance-scroll');
      if (key === 'review' && list) list.scrollTop = filters.scroll || 0;
    };
    showWorkspace(workspace);
    const reviewEmployee = bindReviewList(context, data, editable, filters);
    if (editable && data.approval && employees.length) bindReviews(context, data, person, employeeStates, () => reload());
    for (const tab of root.querySelectorAll('[data-show-workspace]')) {
      tab.addEventListener('click', () => showWorkspace(tab.dataset.showWorkspace));
    }
    for (const link of root.querySelectorAll('[data-go-review]')) link.addEventListener('click', () => {
      showWorkspace('review');
      reviewEmployee?.(link.dataset.goReview);
      review?.scrollIntoView({ block: 'nearest' });
    });
    const openProfile = async (id, tab, date, fromReview = false) => {
      if (loading) return;
      const outside = date && (tab === 'details' ? month !== date.slice(0, 7) : date < from || date > to);
      if (id !== selectedPerson || outside) {
        await reload(id, outside ? { month: date.slice(0, 7) } : undefined);
        if (selectedPerson !== id || !root.isConnected) return;
        context.replaceAttendanceProfile?.(id);
      }
      // A change of employee replaces the entire view, including its event handlers.
      const target = employeeStates.get(id);
      if (!target) return;
      target.reviewDate = fromReview ? date : null;
      root.querySelector('[data-show-workspace="staff"]').click();
      root.querySelector(`[data-profile-tab="${tab}"]`).click();
      if (tab === 'calendar') root.querySelector(`[data-attendance-date="${date}"]`)?.click();
      else {
        const profile = root.querySelector('[data-person-detail]');
        profile.focus({ preventScroll: true });
        profile.scrollIntoView({ block: 'start' });
      }
    };
    review?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-open-day]');
      if (button) openProfile(button.dataset.person, 'calendar', button.dataset.openDay, true);
    });
    root.querySelector('[data-workspace="payroll"]').addEventListener('click', (event) => {
      const link = event.target.closest('[data-open-salary]');
      if (!link || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      openProfile(link.dataset.openSalary, 'deductions');
    });
    const notice = root.querySelector('[data-draft-notice]');
    const updateDraftNotice = () => {
      if (!notice.isConnected) return;
      let total = 0;
      let first;
      for (const employee of employees) {
        const id = employee.person_id;
        const saved = employeeStates.get(id);
        if (!saved) continue;
        total += saved.drafts.size + saved.terms.size;
        if (first || !(saved.drafts.size || saved.terms.size)) continue;
        const date = saved.drafts.keys().next().value;
        first = { id, name: employee.name, tab: date ? 'calendar' : 'details',
          date: date || saved.terms.keys().next().value + '-01' };
      }
      notice.hidden = !first;
      if (!first) return;
      notice.querySelector('span').textContent = `تعديلات غير محفوظة (${count.format(total)}) · ${first.name} · ${first.tab === 'calendar' ? first.date : 'الدوام والراتب'}`;
      notice.querySelector('button').onclick = () => openProfile(first.id, first.tab, first.date);
    };
    const page = root.querySelector('.attendance-page');
    page.addEventListener('click', (event) => {
      if (event.target.closest('[data-back-review]')) {
        showWorkspace('review');
        const origin = [...review.querySelectorAll('[data-open-day]')].find((link) =>
          link.dataset.person === selectedPerson && link.dataset.openDay === state.reviewDate);
        const target = origin ?? review.querySelector('[data-search-review]');
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'nearest' });
      }
      if (event.target.closest('[data-back-payroll]')) {
        showWorkspace('payroll');
        const link = [...page.querySelectorAll('[data-open-salary]')].find((item) => item.dataset.openSalary === selectedPerson);
        link?.focus({ preventScroll: true });
        link?.scrollIntoView({ block: 'nearest' });
      }
      const active = event.target.closest('.attendance-menu > summary')?.parentElement;
      root.querySelectorAll('.attendance-menu[open]').forEach((menu) => {
        if (menu !== active) menu.open = false;
      });
    });
    page.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      const menu = event.target.closest('.attendance-menu[open]');
      if (!menu) return;
      menu.open = false;
      menu.querySelector('summary').focus();
    });
    const periodForm = root.querySelector('[data-attendance-period]');
    root.querySelector('[data-close-period]').addEventListener('click', () => {
      const picker = root.querySelector('.attendance-period-picker');
      picker.open = false;
      picker.querySelector('summary').focus();
    });
    const endDate = periodForm.elements.to;
    root.querySelectorAll('[data-pay-cycle]').forEach((button) => button.addEventListener('click', () => {
      const endMonth = endDate.value.slice(0, 7) || month;
      const [year, index] = endMonth.split('-').map(Number);
      const date = (m, d) => new Date(Date.UTC(year, m, d)).toISOString().slice(0, 10);
      reload(selectedPerson, button.dataset.payCycle === 'split'
        ? { from: date(index - 2, 25), to: date(index - 1, 24) }
        : { from: date(index - 1, 1), to: date(index, 0) });
    }));
    periodForm.addEventListener('input', () => endDate.setCustomValidity(''));
    periodForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const start = periodForm.elements.from.value;
      const end = endDate.value;
      if (end < start) {
        endDate.setCustomValidity('اختر تاريخ نهاية يساوي تاريخ البداية أو يأتي بعده.');
        endDate.reportValidity();
        return;
      }
      reload(selectedPerson, { from: start, to: end });
    });
    root.querySelector('[data-pick-employee]')?.addEventListener('click', () => searchProfiles(context, company.id, employees, selectedPerson));
    if (person) {
      const profile = root.querySelector('[data-person-detail]');
      bindProfileTabs(profile, state);
      const calendar = profile.querySelector('[data-attendance-calendar]');
      const dayPath = `${employeePath(company.id, person.person_id)}/days`;
      bindCalendar(context, calendar, days, state, today, crossesMonths, editable, async (updates) => {
        await context.api(dayPath, { method: 'PATCH', body: { days: updates } });
        context.toast('تم حفظ تعديلات الحضور وتحديث ملخص الفترة.');
      }, async () => {
        if (!root.isConnected || loading || selectedPerson !== person.person_id) return;
        const restoreFocus = state.tab === 'calendar' && calendar.isConnected &&
          (calendar.contains(document.activeElement) || document.activeElement === document.body);
        await reload();
        if (restoreFocus && state.tab === 'calendar' && selectedPerson === person.person_id) {
          root.querySelector('[data-attendance-day-heading]')?.focus({ preventScroll: true });
        }
      }, (date) => {
        context.confirmRemoval('حذف سجل اليوم', `هل تريد حذف سجل ${person.name} ليوم ${date}؟`,
          () => context.api(`${dayPath}/${date}`, { method: 'DELETE' }),
          () => { state.drafts.delete(date); return reload(); });
      }, updateDraftNotice);
    }
    if (!editable) return;
    root.querySelector('[data-attendance-settings]').addEventListener('click', () => {
      editSettings(context, path, settings, settings.effective_month ? month : from.slice(0, 7), () => reload());
    });
    const startImport = (employee) => {
      const pending = employee ? hasEdits(employeeStates.get(employee.person_id)) : hasPending();
      if (pending && !window.confirm('توجد تعديلات غير محفوظة قد تتداخل مع البصمات المستوردة. هل تريد متابعة الاستيراد والاحتفاظ بالتعديلات للمراجعة؟')) return;
      importFile(context, company, showImportedPeriod, employee);
    };
    root.querySelector('[data-import-attendance]').addEventListener('click', () => startImport());
    root.querySelector('[data-add-employee]').addEventListener('click', () => {
      if (choices.length) editEmployee(context, company.id, null, choices, from.slice(0, 7), settings,
        (personId) => context.go(profileRoute(company.id, personId)));
      else context.dialog('إضافة موظف', `<p>لا يوجد أفراد متاحون للربط بهذه الشركة.</p>${context.can('people:edit')
        ? '<a class="button secondary" href="#people/new">إضافة سجل فرد</a>' : ''}`);
    });
    if (!person) return;
    const saveShift = (change) => context.api(employeePath(company.id, person.person_id),
      { method: 'PATCH', body: { shift_change: change } });
    const openShift = (existing) => editShift(context, person, days.find((day) => day.date === state.date) ?? days[0],
      existing, saveShift, () => reload());
    const changeSelectedShift = () => openShift(person.shift_changes.find((item) => item.date === state.date));
    root.querySelector('[data-change-shift]').addEventListener('click', changeSelectedShift);
    root.querySelector('[data-attendance-calendar]').addEventListener('click', (event) => {
      if (event.target.closest('[data-day-shift]')) changeSelectedShift();
    });
    root.querySelectorAll('[data-edit-shift]').forEach((button) => button.addEventListener('click', () =>
      openShift(person.shift_changes.find((item) => item.date === button.dataset.editShift))));
    root.querySelectorAll('[data-remove-shift]').forEach((button) => button.addEventListener('click', () => {
      const date = button.dataset.removeShift;
      context.confirmRemoval('حذف تغيير الدوام', `هل تريد إلغاء تغيير ${date} وتطبيق الدوام السابق حتى التغيير التالي؟`,
        () => saveShift({ date, action: 'remove' }), () => reload());
    }));
    root.querySelector('[data-import-person]').addEventListener('click', () => startImport(person));
    const termsForm = root.querySelector('[data-attendance-terms]');
    const initial = Object.fromEntries(new FormData(termsForm));
    const setTerms = (fields) => {
      for (const [key, value] of Object.entries(fields)) {
        if (termsForm.elements.namedItem(key)) termsForm.elements.namedItem(key).value = value;
      }
    };
    setTerms(state.terms.get(month) ?? {});
    enableEditedWeekday(termsForm);
    const trackTerms = () => {
      const edits = [...new FormData(termsForm)].filter(([key, value]) => key in initial && initial[key] !== value);
      if (edits.length) state.terms.set(month, Object.fromEntries(edits));
      else state.terms.delete(month);
      termsForm.querySelector('[data-reset-terms]').hidden = !edits.length;
      updateDraftNotice();
    };
    termsForm.addEventListener('input', trackTerms);
    termsForm.addEventListener('change', trackTerms);
    termsForm.querySelector('[data-reset-terms]').addEventListener('click', () => {
      setTerms(initial);
      termsForm.elements.monthly_salary.dispatchEvent(new Event('input', { bubbles: true }));
      termsForm.elements.effective_month.dispatchEvent(new Event('change', { bubbles: true }));
    });
    trackTerms();
    bindPayrollPreview(termsForm);
    termsForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const submit = termsForm.querySelector('[type="submit"]');
      const message = termsForm.querySelector('[role="alert"]');
      submit.disabled = true;
      message.hidden = true;
      try {
        const values = new FormData(termsForm);
        await saveEmployeeForm(context, company.id, person, values);
        state.terms.delete(month);
        updateDraftNotice();
        context.toast('تم حفظ الدوام والراتب.');
        await reload(person.person_id);
      } catch (error) {
        message.textContent = [error.message, ...Object.values(error.fields || {})].join(' · ');
        message.hidden = false;
      } finally { submit.disabled = false; }
    });
    root.querySelector('[data-delete-employee]').addEventListener('click', () => {
      context.confirmRemoval('إزالة الموظف من الشركة',
        `سيتم حذف حضور ${person.name} ورواتبه المسجلة لدى هذه الشركة. سيبقى سجله في قسم الأفراد.`,
        () => context.api(employeePath(company.id, person.person_id), { method: 'DELETE' }),
        () => {
          employeeStates.delete(person.person_id);
          return reload(null);
        });
    });
    root.querySelectorAll('[data-salary-term]').forEach((button) => button.addEventListener('click', async () => {
      const term = person.salary_terms.find((entry) => entry.effective_month === button.dataset.salaryTerm);
      try {
        const termSettings = await context.api(`${path}/settings?${new URLSearchParams({ month: term.effective_month })}`);
        if (button.isConnected) editEmployee(context, company.id, { ...person, ...term }, [], term.effective_month, termSettings, reload);
      } catch (error) { context.toast(error.message, 'error'); }
    }));
    root.querySelectorAll('[data-delete-salary]').forEach((button) => button.addEventListener('click', () => {
      const term = button.dataset.deleteSalary;
      context.confirmRemoval('حذف شروط الراتب والدوام',
        `هل تريد حذف الشروط السارية من ${term} للموظف ${person.name}؟ يُعاد حساب الشهر وفق الشروط السابقة إن وجدت.`,
        () => context.api(`${employeePath(company.id, person.person_id)}/salary/${term}`, { method: 'DELETE' }),
        () => reload());
    }));
  }

  await load(initialPersonId ?? null);
  return async (nextPersonId) => {
    workspace = 'staff';
    await reload(nextPersonId ?? null);
    root.querySelector('[data-person-detail]')?.focus({ preventScroll: true });
  };
}

function payrollBreakdown({ summary, payroll_periods: periods = [] }, payrollCycleDays) {
  const negative = summary.net < 0;
  const components = overview([
    ['خصم التأخير بعد التسوية', money(summary.late_deduction)],
    ['خصم الخروج المبكر', money(summary.early_deduction)],
    ['خصم الغياب والإجازة دون أجر', money(summary.automatic_deduction - summary.late_deduction - (summary.early_deduction ?? 0))],
    ['خصم إضافي', money(summary.manual_deduction)],
    ['فرق الخصم المعتمد', money(summary.override_adjustment)],
    ['أيام الغياب', count.format(summary.absent_days)],
  ], 'مكونات الخصم');
  const rows = periods.map(({ month, payroll_days, covered_days, calendar_days, monthly_salary, gross, daily_wage }) => {
    const monthLabel = calendarMonth.format(new Date(`${month}-01T00:00:00Z`));
    return `<tr><th scope="row">${monthLabel}</th>
      <td>${count.format(covered_days)} من ${count.format(payrollCycleDays ?? calendar_days)}</td>
      <td><bdi>${money(monthly_salary)}</bdi></td><td><bdi>${money(gross)}</bdi></td>
      <td><bdi>${money(daily_wage)}</bdi><small>القسمة على ${count.format(payroll_days)} يومًا</small></td></tr>`;
  }).join('');
  const columns = ['الشهر', payrollCycleDays ? 'الأيام من الدورة' : 'الأيام من الشهر',
    'الراتب الشهري', 'الأجر قبل الخصم للفترة', 'أجر اليوم للخصم'];
  return `<div class="attendance-payroll-breakdown">
    ${overview(payrollStats(summary), 'حساب صافي الفترة')}
    ${summary.missing_salary_count ? '<p class="attendance-panel-note">الراتب الشهري ناقص في شهر من الفترة المختارة.</p>' : ''}
    ${negative ? `<p class="attendance-payroll-alert">الخصومات تتجاوز أجر الفترة بمقدار <bdi>${money(-summary.net)}</bdi>.</p>` : ''}
    ${components}${rows ? table(columns, rows, 'حساب أجر الفترة حسب الشهر') : ''}
  </div>`;
}

function profileEmployeeDetails(context, person, editable, month, settings) {
  if (editable) {
    return `<form class="attendance-form attendance-inline-form" data-attendance-terms>${employeeFields(context, person, [], month, settings)}
      <p class="form-error" role="alert" hidden></p><div class="attendance-row-actions"><button class="button primary" type="submit">حفظ الدوام والراتب</button>
        <button type="button" class="button secondary" data-reset-terms hidden>تراجع عن التعديلات</button>
        ${action(context, 'إزالة الموظف', 'trash', 'data-delete-employee', 'record-text-button record-delete')}</div>
    </form>`;
  }
  const monthlyDetails = overview([
    ['الراتب الشهري', money(person.monthly_salary)],
    ['عدد أيام قسمة الراتب', count.format(person.effective_payroll_days)],
    ['سماح التأخير بالدقائق', count.format(person.grace_minutes)],
  ], 'بيانات الدوام والراتب');
  const rows = weekdays.map((name, index) => {
    const works = person.workdays.includes(index);
    const shift = person.weekday_schedule[index];
    const times = works ? range(shift?.scheduled_in ?? person.effective_scheduled_in, shift?.scheduled_out ?? person.effective_scheduled_out) : '—';
    return `<tr><th scope="row">${name}</th><td>${works ? 'دوام' : 'راحة'}</td><td>${times}</td></tr>`;
  }).join('');
  return `<p class="attendance-panel-note">الإعدادات السارية في ${payrollMonthLabel(month)}</p>
    ${monthlyDetails}${table(['اليوم', 'الحالة', 'ساعات الدوام'], rows, 'الدوام الأسبوعي')}`;
}

function personSection(context, person, days, editable, path, period, state, today, settings, navigation) {
  const { month, from, to, payrollCycleDays } = period;
  const unscheduled = days.filter((day) => day.status === 'work' && !day.expected_in).length;
  const graceValues = new Set(days.filter((day) => day.expected_in).map((day) => day.grace_minutes));
  const grace = graceValues.values().next().value ?? person.grace_minutes;
  const graceLabel = graceValues.size > 1 ? 'سماح التأخير حسب إعدادات كل يوم' : `سماح التأخير ${count.format(grace)} دقيقة`;
  const query = new URLSearchParams({ from, to, person_id: person.person_id });
  if (person.approval?.approved) query.set('final', '1');
  const reports = pdfReportLink(context, `${path}/report.pdf?${query}`, 'معاينة وطباعة PDF') +
    download(context, 'تنزيل Excel', `${path}/report.xlsx?${query}`);
  const { summary } = person;
  const metrics = overview([
    lateAfterGraceStat(summary),
    ...payrollStats(summary),
    ['إجازة مدفوعة', count.format(summary.paid_leave_days)], ['إجازة دون أجر', count.format(summary.unpaid_leave_days)],
    ['أيام الراحة', count.format(summary.off_days)], ['أيام غير مسجلة', count.format(summary.unrecorded_days)],
    ['بصمات ناقصة', count.format(summary.incomplete_days)], ['إجمالي مدة العمل', minutes(summary.worked_minutes)],
  ], 'ملخص أيام الموظف');
  const tabs = [
    ['calendar', 'التقويم', attendanceCalendar(context, days, period, state, today, editable)],
    ['deductions', 'الراتب والخصومات', `<button type="button" class="record-text-button" data-back-payroll>${context.icon('chevronRight', 16)} كشف رواتب الشركة</button>` + approvalBar(context, person, editable) + overtimeNote(summary) +
      payrollBreakdown(person, payrollCycleDays) + `<div class="panel-header"><h3>ملخص الموظف للفترة</h3></div>${metrics}`],
    ['details', 'بيانات الموظف والدوام', profileEmployeeDetails(context, person, editable, month, settings)],
    ['history', 'سجل الراتب والدوام', shiftHistory(context, person, editable) + salaryHistory(context, person.salary_terms || [], editable)],
  ];
  return `<section class="panel attendance-panel attendance-person" aria-labelledby="attendance-profile-name" data-person-detail data-workspace="staff" tabindex="-1">
    <div class="panel-header attendance-person-heading"><div class="attendance-identity">${navigation}
      <p>رقم الموظف <bdi>${context.escape(person.employee_code)}</bdi>
        ${person.fingerprint_code ? `· رقم البصمة <bdi>${context.escape(person.fingerprint_code)}</bdi>` : ''} · ${graceLabel}</p></div>
      <div class="attendance-row-actions">
        ${person.approval && summary.incomplete_days ? `<button type="button" class="button attendance-person-alert" data-go-review="${context.escape(person.person_id)}">مراجعة البصمات (${count.format(summary.incomplete_days)})</button>` : ''}
        ${editable ? action(context, 'تغيير الدوام', 'clock', 'data-change-shift', 'button secondary') : ''}
        ${editable ? action(context, 'استيراد للموظف', 'upload', 'data-import-person', 'button secondary') : ''}
        ${actionsMenu(context, 'تقارير الموظف', 'file', reports)}</div></div>
    ${unscheduled ? `<p class="attendance-payroll-alert">أيام حضور بلا دوام مقرّر (${count.format(unscheduled)}). راجع جدول الموظف، فهذه الأيام لا تدخل في حساب التأخير والإضافي.</p>` : ''}
    ${profileTabs(tabs, state.tab)}</section>`;
}

function salaryHistory(context, terms, editable) {
  if (!terms.length) return '<p class="attendance-panel-note">لا توجد شروط راتب ودوام محفوظة لهذا الموظف.</p>';
  const columns = ['السريان من شهر', 'الراتب الشهري', 'عدد أيام قسمة الراتب', 'الدوام المعتاد', 'دقائق السماح'];
  if (editable) columns.push('الإجراءات');
  const rows = terms.map((term) => {
    const month = context.escape(term.effective_month);
    const hijri = formatHijriMonthRange(term.effective_month);
    const actions = editable ? `<td><div class="attendance-row-actions">
      ${action(context, 'تعديل', 'pencil', `data-salary-term="${month}"`)}
      ${action(context, 'حذف', 'trash', `data-delete-salary="${month}"`, 'record-text-button record-delete')}
    </div></td>` : '';
    return `<tr><th scope="row"><bdi dir="ltr">${month}</bdi>${hijri ? `<small>${context.escape(hijri)}</small>` : ''}</th><td><bdi>${money(term.monthly_salary)}</bdi></td>
      <td>${count.format(term.effective_payroll_days)}</td><td>${range(term.scheduled_in, term.scheduled_out)}</td><td>${term.grace_minutes}</td>${actions}</tr>`;
  }).join('');
  return table(columns, rows, 'سجل شروط الراتب والدوام');
}
