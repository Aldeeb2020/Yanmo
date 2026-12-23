-- Effective dates are stored independently of the monthly salary history.
ALTER TABLE attendance_employees ADD COLUMN shift_changes TEXT NOT NULL DEFAULT '[]'
    CHECK (json_valid(shift_changes) AND json_type(shift_changes) = 'array');
