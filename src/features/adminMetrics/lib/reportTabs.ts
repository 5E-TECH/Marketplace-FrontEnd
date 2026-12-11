/** Hisobot tablari (admin-hisobot-*): URL `/admin/reports/:tab`; «Yetkazish» — joy, API kutilmoqda. */
export const REPORT_TABS = ['sellers', 'operators', 'offers', 'warehouse', 'delivery'] as const;
export type ReportTab = (typeof REPORT_TABS)[number];

export const isReportTab = (value: string | undefined): value is ReportTab => REPORT_TABS.includes(value as ReportTab);
