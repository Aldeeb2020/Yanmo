import { createHash } from 'node:crypto';
import { DomainError } from '../../shared/domain.mjs';

const revisionOf = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function punchState(row) {
  return { status: row.status, actual_in: row.actual_in, actual_out: row.actual_out };
}

export function recordReview(prior, row, payload, actor, imported) {
  const history = JSON.parse(prior?.review_history ?? '[]');
  const original = prior && punchState(prior);
  const changed = prior && Object.keys(original).some((key) => original[key] !== row[key]);
  const incomplete = ['work', 'unrecorded'].includes(prior?.status) && Boolean(prior.actual_in) !== Boolean(prior.actual_out);
  if (Object.hasOwn(payload, 'review')) {
    const review = payload.review;
    if (!review || typeof review.reason !== 'string' || !review.reason.trim() || review.reason.length > 500) {
      throw new DomainError('اكتب سبب معالجة البصمة في حدود 500 حرف.');
    }
    if (!incomplete || review.actual_in !== prior.actual_in || review.actual_out !== prior.actual_out) {
      throw new DomainError('تغيّرت البصمات منذ فتح المراجعة. حدّث الصفحة وراجع السجل.', 409);
    }
    if (!changed || row.status === 'unrecorded' || (row.status === 'work' &&
        (!row.actual_in || !row.actual_out || row.actual_in === row.actual_out))) {
      throw new DomainError('أكمل البصمة الناقصة أو اختر حالة معتمدة لليوم.');
    }
  }
  if (changed && (incomplete || history.length)) {
    history.push({ before: original, after: punchState(row), actor, at: new Date().toISOString(),
      reason: payload.flip_punch ? 'عكس نوع البصمة' : payload.review?.reason.trim() || (imported ? 'استيراد البصمات' : 'تعديل سجل اليوم') });
  }
  return JSON.stringify(history);
}

// Recompute from effective daily inputs. A different period, revised schedule,
// changed punch or salary cannot inherit an old approval.
export function payrollReview(db, companyId, period, details) {
  const saved = new Map<string,{revision:string;approved_at:string;approved_by:string}>(db.prepare(`SELECT person_id, revision, approved_at, approved_by
    FROM attendance_payroll_approvals WHERE company_id=? AND period_start=? AND period_end=?`)
    .all(companyId, period.from, period.to).map((row) => [row.person_id, row]));
  const exceptions = [];
  const multiple_punches = [];
  for (const entry of details) {
    const { employee, summary, days, payrollPeriods } = entry;
    const id = employee.person_id;
    for (const day of days) {
      const { date, actual_in, actual_out, expected_in, expected_out, device_punches } = day;
      if (device_punches.length > 2) {
        multiple_punches.push({ person_id: id, date, actual_in, actual_out, device_punches });
      }
      if (day.incomplete) exceptions.push({ person_id: id, date, actual_in, actual_out, expected_in, expected_out });
    }
    // The raw log is evidence only. Preserve approvals when the effective day is unchanged.
    const payrollDays = days.map(({ device_punches, ...fields }) => fields);
    const revision = revisionOf([companyId, id, period.from, period.to, payrollDays, payrollPeriods, summary]);
    const previous = saved.get(id);
    const blocked = Boolean(summary.incomplete_days || summary.missing_salary_count);
    const approved = !blocked && previous?.revision === revision;
    entry.approval = { approved, blocked, revision, changed: Boolean(previous && !approved),
      approved_at: approved ? previous.approved_at : null, approved_by: approved ? previous.approved_by : null };
  }
  const approvedCount = details.filter((entry) => entry.approval.approved).length;
  const approval = {
    revision: revisionOf(details.map(({ employee, approval }) => [employee.person_id, approval.revision, approval.approved_at])),
    approved: details.length > 0 && approvedCount === details.length,
    approved_count: approvedCount, blocked: !details.length || details.some((entry) => entry.approval.blocked),
  };
  return { approval, exceptions, multiple_punches };
}

export function checkReport(query, approval) {
  if (query?.final === '1' && !approval.approved) {
    throw new DomainError('هذا الكشف مسودة. راجع الحالات المعلّقة واعتمد الرواتب أولًا.', 409);
  }
}

export function approvalLabel(approval) {
  return approval.approved ? 'معتمد' : approval.blocked ? 'مسودة قيد المراجعة' : 'مسودة';
}
