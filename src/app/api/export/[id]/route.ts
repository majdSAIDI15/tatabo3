import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { compareArabic } from "@/domain/arabic";
import { recordKey } from "@/domain/stats";
import { currentStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { can } from "@/server/permissions";
import { computeCouncil, loadCouncilData } from "@/server/services/stats";
import { CELL, MEMO, PREP, REASONS, SESSION_STATUS } from "@/ui/labels";

export const dynamic = "force-dynamic";

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF155E4B" } };
const STATUS_FILL: Record<string, string> = {
  present: "FFDCEBE4",
  late: "FFF3E3C5",
  absent_excused: "FFE3E7F0",
  absent_unexcused: "FFF4DCD5",
};

function sheet(
  wb: ExcelJS.Workbook,
  name: string,
  columns: { header: string; key: string; width: number; fmt?: string }[],
) {
  // Right-to-left sheet, frozen header row (cahier §3.8: Arabic & RTL must read correctly).
  const ws = wb.addWorksheet(name, { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width,
    style: c.fmt ? { numFmt: c.fmt } : {},
  }));
  const h = ws.getRow(1);
  h.font = { bold: true, color: { argb: "FFFBF8F1" } };
  h.fill = HEADER_FILL;
  h.alignment = { vertical: "middle", horizontal: "right" };
  h.height = 22;
  return ws;
}

/** Excel export of a council (optionally for a period): summary, members, detailed register. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await currentStaff();
  if (!can(actor, "council.view", id)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const period = { from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined };
  const data = await loadCouncilData(await getDb(), id, period);
  const { perMember, stats } = computeCouncil(data);
  const c = data.council;

  const wb = new ExcelJS.Workbook();
  wb.creator = "مجلس";
  wb.created = new Date();

  const sum = sheet(wb, "ملخص", [
    { header: "البند", key: "k", width: 34 },
    { header: "القيمة", key: "v", width: 22 },
  ]);
  sum.addRows([
    { k: "المجلس", v: c.name },
    { k: "الفترة", v: `${period.from ?? "البداية"} — ${period.to ?? data.today}` },
    { k: "الجلسات المنجزة", v: stats.completedSessions },
    { k: "نسبة الحضور", v: stats.attendanceRate ?? "" },
    ...(c.memorizationEnabled ? [{ k: "نسبة الحفظ", v: stats.memorizationRate ?? "" }] : []),
    ...(c.preparationEnabled ? [{ k: "نسبة التحضير", v: stats.preparationRate ?? "" }] : []),
    { k: "حاضر", v: stats.distribution.present },
    { k: "متأخر", v: stats.distribution.late },
    { k: "غائب بعذر", v: stats.distribution.absentExcused },
    { k: "غائب بدون عذر", v: stats.distribution.absentUnexcused },
  ]);
  sum.eachRow((row, i) => {
    if (i > 1 && typeof row.getCell(2).value === "number" && String(row.getCell(1).value).startsWith("نسبة"))
      row.getCell(2).numFmt = "0%";
  });

  const mem = sheet(wb, "الأعضاء", [
    { header: "الاسم", key: "name", width: 28 },
    { header: "الجلسات المحتسبة", key: "counted", width: 16 },
    { header: "حاضر", key: "present", width: 10 },
    { header: "متأخر", key: "late", width: 10 },
    { header: "غائب بعذر", key: "ae", width: 12 },
    { header: "غائب بدون عذر", key: "au", width: 14 },
    { header: "نسبة الحضور", key: "att", width: 13, fmt: "0%" },
    ...(c.memorizationEnabled ? [{ header: "نسبة الحفظ", key: "mem", width: 13, fmt: "0%" }] : []),
    ...(c.preparationEnabled ? [{ header: "نسبة التحضير", key: "prep", width: 13, fmt: "0%" }] : []),
    { header: "دقائق التأخر", key: "lateMin", width: 13 },
    { header: "أطول سلسلة", key: "streak", width: 12 },
  ]);
  for (const s of [...perMember].sort((a, b) => compareArabic(a.name, b.name))) {
    mem.addRow({
      name: s.name,
      counted: s.counted,
      present: s.present,
      late: s.late,
      ae: s.absentExcused,
      au: s.absentUnexcused,
      att: s.attendanceRate ?? "",
      mem: s.memorizationRate ?? "",
      prep: s.preparationRate ?? "",
      lateMin: s.totalLateMinutes,
      streak: s.bestStreak,
    });
  }

  const reg = sheet(wb, "السجل التفصيلي", [
    { header: "التاريخ", key: "date", width: 12 },
    { header: "حالة الجلسة", key: "sst", width: 14 },
    { header: "العضو", key: "name", width: 26 },
    { header: "الحضور", key: "att", width: 15 },
    { header: "وقت الوصول", key: "arr", width: 11 },
    { header: "دقائق التأخر", key: "lm", width: 12 },
    { header: "سبب الغياب", key: "reason", width: 12 },
    ...(c.memorizationEnabled ? [{ header: "الحفظ", key: "mem", width: 14 }] : []),
    ...(c.preparationEnabled ? [{ header: "التحضير", key: "prep", width: 11 }] : []),
  ]);
  const sessions = [...data.sessions].sort((a, b) => a.localDate.localeCompare(b.localDate));
  for (const s of sessions) {
    for (const m of [...data.memberships].sort((a, b) => compareArabic(a.name, b.name))) {
      const r = data.index.get(recordKey(s.id, m.id));
      if (!r?.attendance) continue;
      const cell =
        r.attendance === "absent" ? (r.absenceExcused ? "absent_excused" : "absent_unexcused") : r.attendance;
      const row = reg.addRow({
        date: s.localDate,
        sst: SESSION_STATUS[s.status].label,
        name: m.name,
        att: CELL[cell].label,
        arr: r.arrivalTime?.slice(0, 5) ?? "",
        lm: r.lateMinutes ?? "",
        reason: r.absenceReason ? REASONS[r.absenceReason] : "",
        mem: r.memorization ? MEMO[r.memorization].label : "",
        prep: r.preparation ? PREP[r.preparation].label : "",
      });
      row.getCell("att").fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: STATUS_FILL[cell] ?? "FFFFFFFF" },
      };
    }
  }

  const buf = await wb.xlsx.writeBuffer();
  const filename = encodeURIComponent(`${c.name} — ${data.today}.xlsx`);
  return new NextResponse(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="majlis.xlsx"; filename*=UTF-8''${filename}`,
      "Cache-Control": "no-store",
    },
  });
}
