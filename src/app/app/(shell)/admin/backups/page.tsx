import { DownloadSimple } from "@phosphor-icons/react/dist/ssr";
import { requireStaff } from "@/server/auth/session";
import { listBackups } from "@/server/backup";
import { fmtDateTime } from "@/ui/format";

export const metadata = { title: "النسخ الاحتياطي" };

export default async function BackupsPage() {
  await requireStaff("admin.backup");
  const backups = await listBackups();
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr]">
      <section className="card h-fit space-y-3 p-4">
        <h2 className="font-display text-lg">تصدير يدوي</h2>
        <p className="text-sm text-ink-soft">
          نسخة كاملة من قاعدة البيانات بصيغة JSON. احفظها في مكان آمن: تحتوي على بيانات شخصية.
        </p>
        <a href="/api/admin/backup" className="btn btn-primary w-full">
          <DownloadSimple size={18} /> تنزيل نسخة الآن
        </a>
      </section>
      <section className="card p-4">
        <h2 className="mb-2 font-display text-lg">النسخ التلقائية اليومية</h2>
        {backups === null ? (
          <p className="text-sm text-ink-soft">
            التخزين غير مهيأ: أضف متجر Vercel Blob خاصًا (BLOB_READ_WRITE_TOKEN) لتفعيل النسخ اليومية مع
            الاحتفاظ بآخر 30 نسخة.
          </p>
        ) : backups.length === 0 ? (
          <p className="text-sm text-ink-soft">لا نسخ بعد — تُنشأ أول نسخة في المهمة اليومية القادمة.</p>
        ) : (
          <ul className="divide-y divide-rule text-sm">
            {backups.map((b) => (
              <li key={b.pathname} className="flex items-center gap-3 py-2">
                <span className="ltr flex-1 font-mono text-xs">{b.pathname}</span>
                <span className="num text-ink-faint">{(b.size / 1024).toFixed(0)} KB</span>
                <span className="text-ink-faint">{fmtDateTime(b.uploadedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
