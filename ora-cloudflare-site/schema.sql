-- אורה — טבלת הרישומים למסד הנתונים D1.
-- לא חובה להריץ ידנית: האתר יוצר את הטבלה אוטומטית ברישום הראשון.
-- הקובץ כאן לגיבוי / ליצירה ידנית בקונסולת D1 ב-Cloudflare.
CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('גברים','נשים')),
  reg_type TEXT NOT NULL DEFAULT 'participants',
  participants INTEGER NOT NULL DEFAULT 1,
  phone TEXT NOT NULL,
  course TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
