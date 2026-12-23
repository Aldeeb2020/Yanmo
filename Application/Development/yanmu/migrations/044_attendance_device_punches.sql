ALTER TABLE attendance_days ADD COLUMN device_punches TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(device_punches) AND json_type(device_punches) = 'array');
