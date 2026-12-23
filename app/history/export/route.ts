import { formatDate } from "@/lib/format";
import { requireAuthenticated } from "@/lib/auth";
import { getDashboard } from "@/lib/portfolio";

function cell(value: string) {
  const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET() {
  await requireAuthenticated();
  const dashboard = await getDashboard();
  const lines = [
    "Date,Type,Summary,Amount in,Amount out",
    ...dashboard.activity.map((item) =>
      [
        cell(formatDate(item.occurredOn)),
        cell(item.type),
        cell(item.summary),
        item.amountIn ?? "",
        item.amountOut ?? "",
      ].join(","),
    ),
  ];
  return new Response(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=portfolio-history.csv",
    },
  });
}
