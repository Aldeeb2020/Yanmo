ALTER TABLE attendance_days ADD COLUMN review_history TEXT NOT NULL DEFAULT '[]'
    CHECK (json_valid(review_history) AND json_type(review_history) = 'array');

CREATE TABLE attendance_payroll_approvals (
    company_id TEXT NOT NULL,
    person_id TEXT NOT NULL,
    period_start TEXT NOT NULL,
    period_end TEXT NOT NULL CHECK (period_end >= period_start),
    revision TEXT NOT NULL,
    approved_by TEXT NOT NULL,
    approved_at TEXT NOT NULL,
    PRIMARY KEY (company_id, period_start, period_end, person_id),
    FOREIGN KEY (company_id, person_id) REFERENCES attendance_employees(company_id, person_id) ON DELETE CASCADE
);
