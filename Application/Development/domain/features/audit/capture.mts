import { targetFor } from './targets.mjs';
import { changesFor, display } from './catalog.mjs';

const direct = {
  rental_properties: ['عقار', 'name', 'notes'],
  rental_units: ['وحدة', 'number type value_halalas', 'notes'],
  rental_contracts: ['عقد', 'number starts_on ends_on annual_rent_halalas', 'tenant_name tenant_phone notes'],
  rental_periods: ['فترة إيجار', 'starts_on ends_on due_on rent_due_halalas tax_due_halalas', 'notes'],
  utility_services: ['عداد', 'service provider archived_at', 'meter_number notes'],
  utility_accounts: ['حساب خدمة', 'effective_from', 'account_number notes'],
  utility_bills: ['فاتورة', 'month amount_halalas due_date paid_at', 'notes'],
};

function rowKey(table, row) {
  return [table, row.id ?? row.company_id, row.person_id, row.date].join('/');
}
export function captured(audit, table, row) {
  return audit.context()?.rows.get(rowKey(table, row)) ?? {};
}

export function captureRows(audit) {
  const { db } = audit;
  db.onEvent('audit_remember', (table, prior, saved) => {
    const ctx = audit.context();
    if (ctx) {
      const before = prior;
      const after = saved;
      const key = rowKey(table, after || before);
      // Stage reordering sometimes writes the same row several times.
      const first = ctx.rows.get(key);
      ctx.rows.set(key, { before: first ? first.before : before, after });
    }
    return 1;
  });
  db.onEvent('audit_change', (table, prior, saved, privateFields, actor) => {
    const before = prior;
    const after = saved;
    const [label, columns] = direct[table];
    const fields = columns.split(' ').filter((key) => before?.[key] !== after[key] && (before || after[key] != null));
    const flags = privateFields;
    fields.push(...Object.keys(flags).filter((key) => flags[key]));
    if (!before || fields.length) {
      const section = table.startsWith('rental_') ? 'rentals' : 'utilities';
      const suffix = after.name || after.number || after.starts_on || after.month || display('service', after.service) || after.effective_from;
      const context = targetFor(db, section, after.id)?.label;
      audit.write({ actor, section, action: before ? 'update' : 'create', recordId: after.id, detail: context,
        title: [label, suffix].filter(Boolean).join(' · '), changes: changesFor(fields, before, after) });
    }
    return 1;
  });
}
